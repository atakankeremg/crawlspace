import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  jobTitle,
  allFollowUps,
  customersFrom,
  equipmentFrom,
  jobState,
  ledgerStats,
  matchesFilter,
  matchesQuery,
  overview,
} from '../src/lib/insights.ts';
import type { Job, LedgerEntry, WorkReport } from '../src/lib/types.ts';

const report = (over: Partial<WorkReport> = {}): WorkReport => ({
  equipment: 'Combi boiler',
  location: 'Kitchen',
  summary: 'Replaced PRV',
  problem: '',
  actions: [],
  parts: [],
  readings: [],
  status: 'resolved',
  follow_ups: [],
  hazards: [],
  ...over,
});

const entry = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: crypto.randomUUID(),
  step: 'structure',
  label: 'x',
  where: 'on_device',
  ms: 1000,
  sentChars: 0,
  at: 1,
  ...over,
});

let n = 0;
const job = (over: Partial<Job> = {}): Job => ({
  id: `j${++n}`,
  createdAt: 1_000 + n,
  updatedAt: 1_000 + n,
  title: '',
  customer: { name: '', address: '', email: '', phone: '' },
  language: 'English',
  rawNote: '',
  photos: [],
  hazards: [],
  ledger: [],
  ...over,
});

test('job state follows the safety guard, drafts have no report', () => {
  assert.equal(jobState(job()), 'draft');
  assert.equal(jobState(job({ report: report() })), 'resolved');
  const gas = job({ report: report(), hazards: [{ id: 'h', category: 'gas', evidence: 'gas smell', source: 'rules' }] });
  assert.equal(jobState(gas), 'unsafe');
  assert.ok(matchesFilter(gas, 'unsafe'));
  assert.ok(matchesFilter(gas, 'open'));
  assert.ok(!matchesFilter(gas, 'signed_off'));
});

test('search matches every word across note, customer and nameplate', () => {
  const j = job({
    rawNote: 'pressure low',
    customer: { name: 'Maria Lopez', address: '14 Elm Street', email: '', phone: '' },
    nameplate: { manufacturer: 'Example Thermal', model_number: 'EX-24C', serial_number: 'S1', manufacture_year: '2014', ratings: [] },
  });
  assert.ok(matchesQuery(j, 'maria example'));
  assert.ok(matchesQuery(j, '  '));
  assert.ok(!matchesQuery(j, 'maria daikin'));
});

test('customers are grouped by email, newest contact details win', () => {
  const a = job({ createdAt: 10, customer: { name: 'Dan', address: 'Old Rd', email: 'DAN@x.com', phone: '' } });
  const b = job({ createdAt: 20, customer: { name: 'Daniel Okafor', address: 'New Rd', email: 'dan@x.com', phone: '1' } });
  const c = job({ createdAt: 5, customer: { name: '', address: '', email: '', phone: '' } });
  const list = customersFrom([a, b, c]);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Daniel Okafor');
  assert.equal(list[0].address, 'New Rd');
  assert.equal(list[0].jobs.length, 2);
});

test('equipment is keyed by serial number across visits', () => {
  const np = { manufacturer: 'Example Thermal', model_number: 'EX-24C', serial_number: 'SN-1', manufacture_year: '2014', ratings: [] };
  const list = equipmentFrom([job({ createdAt: 1, nameplate: np }), job({ createdAt: 2, nameplate: np }), job({ report: report({ equipment: 'Heat pump' }) })]);
  assert.equal(list.length, 2);
  const boiler = list.find((e) => e.nameplate?.serial_number === 'SN-1');
  assert.equal(boiler?.jobs.length, 2);
  assert.equal(boiler?.label, 'Example Thermal EX-24C');
});

test('follow-ups carry their done state and feed the overview', () => {
  const j = job({ report: report({ status: 'needs_follow_up', follow_ups: ['Order part', 'Call customer'] }), followUpsDone: ['Order part'] });
  const items = allFollowUps([j]);
  assert.deepEqual(
    items.map((i) => [i.text, i.done]),
    [
      ['Order part', true],
      ['Call customer', false],
    ],
  );
  const o = overview([j], 2_000);
  assert.equal(o.openFollowUps, 1);
  assert.equal(o.awaitingSignOff, 1);
});

test('ledger stats separate on-device, cloud and rules steps', () => {
  const j = job({
    ledger: [
      entry({ where: 'rules', step: 'redact', redactions: 3 }),
      entry({ where: 'on_device', ms: 2000 }),
      entry({ where: 'on_device', ms: 4000 }),
      entry({ where: 'in_cloud', ms: 1000, sentChars: 500, step: 'customer_update', redactions: 2 }),
    ],
  });
  const s = ledgerStats([j]);
  assert.equal(s.aiSteps, 3);
  assert.equal(s.onDevice, 2);
  assert.equal(s.inCloud, 1);
  assert.equal(s.rules, 1);
  assert.equal(s.sentChars, 500);
  assert.equal(s.redactions, 5);
  assert.equal(s.avgOnDeviceMs, 3000);
  assert.ok(Math.abs(s.onDeviceShare - 2 / 3) < 1e-9);
  assert.equal(s.cloudCalls.length, 1);
});

test('only jobs with no content at all count as empty drafts', async () => {
  const { isEmptyDraft } = await import('../src/lib/insights.ts');
  assert.ok(isEmptyDraft(job()));
  assert.ok(!isEmptyDraft(job({ rawNote: 'x' })));
  assert.ok(!isEmptyDraft(job({ customer: { name: 'A', address: '', email: '', phone: '' } })));
});

test('service reminders: due a year after the last visit, overdue first', async () => {
  const { serviceDue, SERVICE_INTERVAL_MS } = await import('../src/lib/insights.ts');
  const np = (serial: string) => ({ manufacturer: 'H', model_number: 'M', serial_number: serial, manufacture_year: '', ratings: [] });
  const now = 10 * SERVICE_INTERVAL_MS;
  const day = 24 * 3600 * 1000;
  const signed = (at: number, serial: string) => job({ createdAt: at, signedOff: at, nameplate: np(serial) });
  const overdue = signed(now - SERVICE_INTERVAL_MS - 5 * day, 'A');
  const soon = signed(now - SERVICE_INTERVAL_MS + 20 * day, 'B');
  const later = signed(now - 30 * day, 'C');
  // Open, unsafe work is not a service: it never sets a due date.
  const unsigned = job({ createdAt: now - SERVICE_INTERVAL_MS - 50 * day, nameplate: np('D') });
  assert.deepEqual(serviceDue([later, soon, overdue, unsigned], now).map((e) => e.nameplate?.serial_number), ['A', 'B']);
});

test('latency is averaged per step and per place it ran', async () => {
  const { latencyByStep } = await import('../src/lib/insights.ts');
  const j = job({
    ledger: [
      entry({ step: 'structure', where: 'on_device', ms: 20000 }),
      entry({ step: 'structure', where: 'on_device', ms: 10000 }),
      entry({ step: 'structure', where: 'in_cloud', ms: 1200 }),
      entry({ step: 'safety', where: 'rules', ms: 1 }),
    ],
  });
  const l = latencyByStep([j]);
  assert.deepEqual(l.map((x) => [x.step, x.where, x.avgMs, x.runs]), [
    ['structure', 'on_device', 15000, 2],
    ['structure', 'in_cloud', 1200, 1],
  ]);
});

test('shouted nameplate text is tidied for display, codes are not', async () => {
  const { tidyCase } = await import('../src/lib/insights.ts');
  assert.equal(tidyCase('EXAMPLE THERMAL CO.'), 'Example Thermal Co.');
  assert.equal(tidyCase('Daikin'), 'Daikin');
  assert.equal(tidyCase('EX-24C'), 'EX-24C');
});

test('job titles start with a capital letter, whatever the source', () => {
  assert.equal(jobTitle(job({ title: 'air source heat pump' })), 'Air source heat pump');
  assert.equal(jobTitle(job({ title: '', rawNote: 'boiler in basement' })), 'Boiler in basement');
  assert.equal(jobTitle(job({ title: '', rawNote: '' })), 'Untitled job');
});
