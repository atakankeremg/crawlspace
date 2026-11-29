import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDemoCompany, type DemoCompany } from '../src/lib/demo-data.ts';
import { jobProfitability, periodOf, profitAndLoss, receivablesAging } from '../src/lib/finance.ts';
import { expenseTotals, invoiceTotals } from '../src/lib/money.ts';
import { scanHazards } from '../src/lib/safety.ts';

const DAY = 24 * 3600 * 1000;
const NOW = new Date(2026, 10, 29, 15, 0).getTime();
// Edge cases: the first minutes of a month, early in a month, a leap-free February.
const NOWS = [NOW, new Date(2026, 11, 1, 0, 20).getTime(), new Date(2026, 11, 3, 9, 0).getTime(), new Date(2027, 2, 1, 0, 5).getTime(), new Date(2027, 0, 31, 23, 0).getTime()];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DRAMA_PHONE = /^(?:07700 900\d{3}|020 7946 0\d{3})$/;

const allRecords = (d: DemoCompany) => [...d.customers, ...d.suppliers, ...d.jobs, ...d.invoices, ...d.expenses];

test('demo: deterministic for the same now', () => {
  assert.deepEqual(buildDemoCompany(NOW), buildDemoCompany(NOW));
  assert.notDeepEqual(buildDemoCompany(NOW), buildDemoCompany(NOW + 3 * DAY));
});

test('demo: record counts and the demo flag', () => {
  for (const now of NOWS) {
    const d = buildDemoCompany(now);
    assert.equal(d.customers.length, 10);
    assert.equal(d.suppliers.length, 6);
    assert.equal(d.jobs.length, 14);
    assert.equal(d.invoices.length, 13);
    assert.ok(d.expenses.length >= 28 && d.expenses.length <= 34, `${d.expenses.length} expenses`);
    assert.equal(d.jobs.filter((j) => j.signedOff).length, 11);
    assert.equal(d.jobs.filter((j) => j.nameplate).length, 5);
    for (const r of allRecords(d)) assert.equal(r.demo, true);
  }
});

test('demo: ids are unique, UUID-shaped and stable across days', () => {
  const d = buildDemoCompany(NOW);
  const ids = allRecords(d).map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.match(id, UUID);
    assert.match(id, /^[0-9a-f-]{36}$/);
  }
  // Loading the sample on another day overwrites the same documents.
  const later = buildDemoCompany(NOW + 5 * DAY);
  assert.deepEqual(later.jobs.map((j) => j.id), d.jobs.map((j) => j.id));
  assert.deepEqual(later.invoices.map((i) => i.id).toSorted(), d.invoices.map((i) => i.id).toSorted());
});

test('demo: money and timestamps are integers', () => {
  for (const now of NOWS) {
    const d = buildDemoCompany(now);
    for (const inv of d.invoices) {
      for (const l of inv.lines) assert.ok(Number.isInteger(l.unitCents), `${inv.number} ${l.description}`);
      const t = invoiceTotals(inv);
      assert.ok(Number.isInteger(t.netCents) && Number.isInteger(t.taxCents) && Number.isInteger(t.totalCents));
      for (const k of ['createdAt', 'updatedAt', 'issueDate', 'dueDate', 'sentAt', 'paidAt'] as const) {
        if (k in inv) assert.ok(Number.isInteger(inv[k]), `${inv.number} ${k}`);
      }
    }
    for (const e of d.expenses) {
      assert.ok(Number.isInteger(e.taxCents));
      for (const l of e.lines) assert.ok(Number.isInteger(l.unitCents), l.description);
      assert.ok(Number.isInteger(expenseTotals(e).netCents));
      assert.ok(Number.isInteger(e.date) && Number.isInteger(e.createdAt) && Number.isInteger(e.updatedAt));
    }
    for (const j of d.jobs) {
      assert.ok(Number.isInteger(j.createdAt) && Number.isInteger(j.updatedAt));
      if (j.signedOff !== undefined) assert.ok(Number.isInteger(j.signedOff));
      for (const h of j.hazards) if (h.resolvedAt !== undefined) assert.ok(Number.isInteger(h.resolvedAt));
    }
    for (const r of [...d.customers, ...d.suppliers]) assert.ok(Number.isInteger(r.createdAt) && Number.isInteger(r.updatedAt));
  }
});

test('demo: references between records resolve', () => {
  const d = buildDemoCompany(NOW);
  const jobs = new Map(d.jobs.map((j) => [j.id, j]));
  const customers = new Map(d.customers.map((c) => [c.id, c]));
  const suppliers = new Map(d.suppliers.map((s) => [s.id, s]));
  for (const j of d.jobs) {
    const c = customers.get(j.customerId ?? '');
    assert.ok(c, j.title);
    assert.deepEqual(j.customer, { name: c.name, address: c.address, email: c.email, phone: c.phone });
  }
  for (const inv of d.invoices) {
    assert.ok(customers.has(inv.customerId ?? ''), inv.number);
    if (inv.jobId) {
      const job = jobs.get(inv.jobId);
      assert.ok(job?.signedOff, `${inv.number} belongs to a signed-off job`);
      assert.equal(inv.customerId, job.customerId);
      assert.deepEqual(inv.customer, job.customer);
    }
  }
  for (const e of d.expenses) {
    const s = suppliers.get(e.supplierId ?? '');
    assert.ok(s, e.reference);
    assert.equal(e.supplierName, s.name);
    if (e.jobId) assert.ok(jobs.has(e.jobId), e.reference);
  }
  assert.equal(d.invoices.filter((i) => i.jobId).length, 11);
  const linked = d.expenses.filter((e) => e.jobId).length;
  const bills = d.expenses.filter((e) => e.category === 'parts' || e.category === 'materials').length;
  assert.ok(linked >= bills / 2 - 1 && linked <= bills, `${linked} of ${bills} bills linked to jobs`);
});

test('demo: invoices follow the price rules, numbering and status mix', () => {
  for (const now of NOWS) {
    const d = buildDemoCompany(now);
    const jobs = new Map(d.jobs.map((j) => [j.id, j]));
    d.invoices.forEach((inv, i) => {
      assert.equal(inv.number, `INV-${String(i + 1).padStart(4, '0')}`);
      if (i > 0) assert.ok(inv.issueDate >= d.invoices[i - 1].issueDate, 'numbered in date order');
      assert.equal(inv.taxRate, 20);
      assert.equal(inv.dueDate - inv.issueDate, 14 * DAY);
      assert.ok(inv.notes.length > 0);
      const job = inv.jobId ? jobs.get(inv.jobId) : undefined;
      if (!job) return;
      assert.ok(inv.issueDate >= job.createdAt && inv.issueDate - job.createdAt <= 2 * DAY, `${inv.number} issued within 2 days`);
      assert.deepEqual(inv.lines.filter((l) => l.kind === 'callout').map((l) => [l.qty, l.unitCents]), [[1, 4500]]);
      assert.deepEqual(inv.lines.filter((l) => l.kind === 'labour').map((l) => [l.qty, l.unitCents]), [[job.labourHours, 6500]]);
      assert.deepEqual(
        inv.lines.filter((l) => l.kind === 'part').map((l) => ({ name: l.description, qty: l.qty })),
        job.report?.parts,
      );
    });
    const by = (s: string) => d.invoices.filter((i) => i.status === s);
    assert.equal(by('draft').length, 1);
    assert.equal(by('sent').length, 3);
    assert.equal(by('paid').length, 9);
    for (const inv of by('paid')) assert.ok(inv.paidAt && inv.paidAt >= inv.issueDate && inv.paymentMethod, inv.number);
    for (const inv of [...by('sent'), ...by('draft')]) assert.ok(!('paidAt' in inv) && !('paymentMethod' in inv));
    const late = by('sent').map((i) => Math.floor((now - i.dueDate) / DAY));
    assert.equal(late.filter((n) => n > 0).length, 2, `days late: ${late}`);
    assert.ok(late.some((n) => n >= 40), `days late: ${late}`);
  }
});

test('demo: job costs are below the invoiced part prices', () => {
  const d = buildDemoCompany(NOW);
  for (const e of d.expenses.filter((x) => x.jobId)) {
    const inv = d.invoices.find((i) => i.jobId === e.jobId);
    if (!inv) continue;
    for (const l of e.lines) {
      const sold = inv.lines.find((x) => x.kind === 'part' && x.description === l.description);
      if (sold) assert.ok(l.unitCents < sold.unitCents, `${l.description}: cost ${l.unitCents} vs ${sold.unitCents}`);
    }
  }
  for (const e of d.expenses) {
    const netCents = expenseTotals(e).netCents;
    assert.ok(e.taxCents === 0 || e.taxCents === Math.round(netCents * 0.2), e.reference);
  }
  assert.equal(d.expenses.filter((e) => !e.paid).length, 2);
});

test('demo: exactly one open hazard, matching the safety rules', () => {
  const d = buildDemoCompany(NOW);
  const flagged = d.jobs.filter((j) => j.hazards.length > 0);
  assert.equal(flagged.length, 2);
  assert.equal(d.jobs.filter((j) => j.hazards.some((h) => !h.resolution)).length, 1);
  const open = flagged.find((j) => j.hazards.some((h) => !h.resolution));
  assert.ok(open && !open.signedOff && open.report?.status === 'unsafe');
  const resolved = flagged.find((j) => j !== open)!;
  const h = resolved.hazards[0];
  assert.ok(h.resolution && h.resolvedAt && h.note);
  assert.ok(h.resolvedAt >= resolved.createdAt && h.resolvedAt <= (resolved.signedOff ?? Infinity));
  for (const j of d.jobs) {
    // The rules would raise the same flags (and no others) if the note were scanned again.
    assert.deepEqual(
      scanHazards(j.rawNote).map((f) => [f.id, f.category, f.evidence, f.source]),
      j.hazards.map((f) => [f.id, f.category, f.evidence, f.source]),
      j.title,
    );
    for (const f of j.hazards) assert.equal(f.id, `rules-${f.category}`);
  }
});

test('demo: contact details are fictional', () => {
  const d = buildDemoCompany(NOW);
  const emails = [...d.customers, ...d.suppliers].map((r) => r.email).concat(d.jobs.map((j) => j.customer.email), d.invoices.map((i) => i.customer.email));
  for (const e of emails) assert.match(e, /^[a-z0-9.-]+@example\.com$/);
  const phones = [...d.customers, ...d.suppliers].map((r) => r.phone);
  for (const p of phones) assert.match(p, DRAMA_PHONE);
});

test('demo: no AI ledger entries anywhere', () => {
  const d = buildDemoCompany(NOW);
  for (const r of [...d.jobs, ...d.invoices, ...d.expenses]) assert.deepEqual(r.ledger, []);
  for (const e of d.expenses) assert.ok(!('receipt' in e) && e.notes === '');
  for (const j of d.jobs) assert.deepEqual(j.photos, []);
});

// Field allowlists and size limits from firestore.rules.
const RULES = {
  job: ['id', 'createdAt', 'updatedAt', 'title', 'customer', 'language', 'rawNote', 'photos', 'report', 'reportCustomer', 'reportEditedAt', 'nameplate', 'hazards', 'customerUpdate', 'customerUpdateQueued', 'customerUpdateError', 'ledger', 'signedOff', 'followUpsDone', 'signatures', 'reopenedAt', 'customerId', 'labourHours', 'demo'],
  jobRequired: ['id', 'createdAt', 'updatedAt', 'title', 'customer', 'language', 'rawNote', 'photos', 'hazards', 'ledger'],
  report: ['equipment', 'location', 'summary', 'problem', 'actions', 'parts', 'readings', 'status', 'follow_ups', 'hazards'],
  nameplate: ['manufacturer', 'model_number', 'serial_number', 'manufacture_year', 'ratings'],
  customer: ['name', 'address', 'email', 'phone'],
  customerRecord: ['id', 'createdAt', 'updatedAt', 'name', 'company', 'email', 'phone', 'address', 'taxId', 'notes', 'demo'],
  supplier: ['id', 'createdAt', 'updatedAt', 'name', 'contact', 'email', 'phone', 'address', 'taxId', 'category', 'notes', 'demo'],
  expense: ['id', 'createdAt', 'updatedAt', 'date', 'supplierId', 'supplierName', 'category', 'reference', 'lines', 'taxCents', 'jobId', 'paid', 'receipt', 'notes', 'ledger', 'demo'],
  invoice: ['id', 'createdAt', 'updatedAt', 'number', 'issueDate', 'dueDate', 'customerId', 'customer', 'jobId', 'lines', 'taxRate', 'notes', 'status', 'sentAt', 'paidAt', 'paymentMethod', 'ledger', 'demo'],
};

function keysWithin(obj: object, allowed: string[], what: string) {
  for (const k of Object.keys(obj)) assert.ok(allowed.includes(k), `${what}: field "${k}" is not allowed by the rules`);
}
function max(v: unknown, n: number, what: string) {
  assert.equal(typeof v, 'string', what);
  assert.ok((v as string).length <= n, `${what} is ${(v as string).length} > ${n}`);
}
function noUndefined(v: unknown, path: string) {
  assert.notEqual(v, undefined, `${path} is undefined (Firestore rejects it)`);
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) noUndefined(x, `${path}.${k}`);
}
function customerOk(c: object, what: string) {
  keysWithin(c, RULES.customer, what);
  const x = c as Record<string, unknown>;
  max(x.name, 200, `${what}.name`);
  max(x.address, 400, `${what}.address`);
  max(x.email, 320, `${what}.email`);
  max(x.phone, 40, `${what}.phone`);
}

test('demo: every document fits the Firestore rules', () => {
  const d = buildDemoCompany(NOW);
  for (const r of allRecords(d)) noUndefined(r, r.id);
  for (const j of d.jobs) {
    keysWithin(j, RULES.job, j.title);
    for (const k of RULES.jobRequired) assert.ok(k in j, `${j.title} lacks ${k}`);
    max(j.title, 500, 'title');
    max(j.language, 40, 'language');
    max(j.rawNote, 20000, 'rawNote');
    max(j.customerId, 64, 'customerId');
    customerOk(j.customer, `${j.title} customer`);
    assert.ok(j.hazards.length <= 30 && j.ledger.length <= 150 && j.photos.length <= 4);
    assert.ok(typeof j.labourHours === 'number' && j.labourHours >= 0.5 && j.labourHours <= 6);
    const r = j.report;
    assert.ok(r, `${j.title} has a report`);
    keysWithin(r, RULES.report, `${j.title} report`);
    max(r.equipment, 500, 'equipment');
    max(r.location, 500, 'location');
    max(r.summary, 4000, 'summary');
    max(r.problem, 4000, 'problem');
    assert.ok(['resolved', 'needs_follow_up', 'unsafe'].includes(r.status));
    for (const list of [r.actions, r.parts, r.readings, r.follow_ups, r.hazards]) assert.ok(Array.isArray(list) && list.length <= 60);
    assert.ok(r.actions.length > 0 && r.summary && r.problem);
    for (const f of j.followUpsDone ?? []) assert.ok(r.follow_ups.includes(f), `${j.title}: ticked follow-up "${f}" exists`);
    if (j.nameplate) {
      keysWithin(j.nameplate, RULES.nameplate, `${j.title} nameplate`);
      for (const k of ['manufacturer', 'model_number', 'serial_number'] as const) max(j.nameplate[k], 200, k);
      max(j.nameplate.manufacture_year, 20, 'manufacture_year');
      assert.ok(j.nameplate.ratings.length <= 40);
    }
  }
  for (const c of d.customers) {
    keysWithin(c, RULES.customerRecord, c.name);
    max(c.name, 200, 'name');
    max(c.company, 200, 'company');
    max(c.email, 320, 'email');
    max(c.phone, 40, 'phone');
    max(c.address, 400, 'address');
    max(c.taxId, 60, 'taxId');
    max(c.notes, 2000, 'notes');
  }
  for (const s of d.suppliers) {
    keysWithin(s, RULES.supplier, s.name);
    for (const [k, n] of [['name', 200], ['contact', 200], ['email', 320], ['phone', 40], ['address', 400], ['taxId', 60], ['category', 20], ['notes', 2000]] as const) max(s[k], n, `${s.name} ${k}`);
  }
  for (const e of d.expenses) {
    keysWithin(e, RULES.expense, e.reference);
    max(e.supplierName, 200, 'supplierName');
    max(e.category, 20, 'category');
    max(e.reference, 120, 'reference');
    max(e.notes, 2000, 'notes');
    assert.ok(e.lines.length > 0 && e.lines.length <= 60 && typeof e.paid === 'boolean');
    assert.ok(Math.abs(e.taxCents) <= 100000000000);
  }
  for (const i of d.invoices) {
    keysWithin(i, RULES.invoice, i.number);
    max(i.number, 40, 'number');
    max(i.notes, 2000, 'notes');
    customerOk(i.customer, `${i.number} customer`);
    assert.ok(i.lines.length > 0 && i.lines.length <= 60);
    assert.ok(['draft', 'sent', 'paid', 'void'].includes(i.status));
    if (i.paymentMethod) assert.ok(['bank_transfer', 'card', 'cash', 'other'].includes(i.paymentMethod));
  }
});

test('demo: dates sit in the last six months, never in the future, with activity this month', () => {
  for (const now of NOWS) {
    const d = buildDemoCompany(now);
    const stamps: number[] = [];
    for (const r of allRecords(d)) stamps.push(r.createdAt, r.updatedAt);
    for (const j of d.jobs) {
      stamps.push(j.signedOff ?? j.createdAt, ...j.hazards.map((h) => h.resolvedAt ?? j.createdAt));
      assert.ok(j.updatedAt >= j.createdAt && j.updatedAt >= (j.signedOff ?? 0), j.title);
      if (j.signedOff) assert.ok(j.signedOff > j.createdAt, j.title);
    }
    for (const i of d.invoices) {
      stamps.push(i.issueDate, i.sentAt ?? i.issueDate, i.paidAt ?? i.issueDate);
      assert.ok(i.updatedAt >= i.createdAt);
    }
    for (const e of d.expenses) stamps.push(e.date);
    for (const s of stamps) {
      assert.ok(s <= now, `${new Date(s).toISOString()} is after now ${new Date(now).toISOString()}`);
      assert.ok(s >= now - 200 * DAY, `${new Date(s).toISOString()} is too old`);
    }
    const month = periodOf('this_month', new Date(now));
    assert.ok(d.jobs.filter((j) => j.createdAt >= month.from).length >= 4, 'jobs this month');
    assert.ok(profitAndLoss(d.invoices, d.expenses, month).revenueCents > 0, 'revenue this month');
    // More activity recently: the last two months hold at least as many jobs as the first two.
    const recent = d.jobs.filter((j) => j.createdAt >= now - 60 * DAY).length;
    const early = d.jobs.filter((j) => j.createdAt < now - 120 * DAY).length;
    assert.ok(recent >= early, `${recent} recent vs ${early} early`);
  }
});

test('demo: finance reports look lived-in', () => {
  for (const now of NOWS) {
    const d = buildDemoCompany(now);
    const pl = profitAndLoss(d.invoices, d.expenses, periodOf('last_12', new Date(now)));
    assert.ok(pl.revenueCents > 0);
    const costShare = (pl.directCostCents + pl.overheadCents) / pl.revenueCents;
    assert.ok(costShare >= 0.45 && costShare <= 0.65, `costs are ${Math.round(costShare * 100)} % of revenue`);
    assert.ok(pl.byCategory.length >= 6);
    const profitable = jobProfitability(d.jobs, d.invoices, d.expenses).filter((r) => r.profitCents > 0);
    assert.ok(profitable.length >= 6, `${profitable.length} profitable jobs`);
    assert.ok(receivablesAging(d.invoices, now).overdue.length >= 2);
  }
});
