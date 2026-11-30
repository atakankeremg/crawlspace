/**
 * Regression tests for defects found during review of the pure modules
 * (redaction, hazard status, hazard merging).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redact, restorePlaceholders } from '../src/lib/redact.ts';
import { effectiveStatus, mergeHazards, scanHazards } from '../src/lib/safety.ts';
import type { Customer, HazardFlag } from '../src/lib/types.ts';

const cust = (over: Partial<Customer>): Customer => ({ name: '', address: '', email: '', phone: '', ...over });

test('redaction removes a first name that contains non-ASCII letters', () => {
  // \b is ASCII-only without the u flag, so "José" and "Çağrı" never match when written alone.
  const a = redact('told José to call the gas emergency line', cust({ name: 'José García' }));
  assert.doesNotMatch(a.text, /José/);
  const b = redact('Çağrı let me in, Çağrı wants an invoice', cust({ name: 'Çağrı Yılmaz' }));
  assert.doesNotMatch(b.text, /Çağrı/);
});

test('a short single-word customer name does not mangle ordinary words', () => {
  // The full-name literal is replaced with no word boundary, so "Ed" hits "replaced", "bled", "needs".
  const r = redact('replaced PRV, bled rads, needs annual service', cust({ name: 'Ed' }));
  assert.equal(r.text, 'replaced PRV, bled rads, needs annual service');
  assert.equal(r.count, 0);
});

test('a name part that is also a common word is not inserted into the report', () => {
  const customer = cust({ name: 'Will Turner' });
  const r = redact('will return tomorrow 9am, may need a new valve', customer);
  // Round trip through the model unchanged: the report text must read as the technician wrote it.
  const restored = restorePlaceholders(r.text, r.restore, customer);
  assert.equal(restored, 'will return tomorrow 9am, may need a new valve');
});

test('a job whose every hazard was made safe is not labelled "Unsafe: hazard open"', () => {
  const hazards: HazardFlag[] = scanHazards('scorch marks on socket, melted insulation').map((h) => ({ ...h, resolution: 'made_safe' }));
  assert.equal(hazards.filter((h) => !h.resolution).length, 0);
  // The model said "unsafe" when the report was written; every hazard now has a recorded action.
  assert.notEqual(effectiveStatus('unsafe', hazards).status, 'unsafe');
});

test('a new AI-flagged hazard does not inherit another hazard\'s resolution on rewrite', () => {
  const first = mergeHazards([], ['Loose handrail on basement stairs'], []);
  const resolved = first.map((h) => ({ ...h, resolution: 'made_safe' as const }));
  // Rewrite: the model now also reports a hazard the technician has never seen (same fallback category "other").
  const again = mergeHazards([], ['Loose handrail on basement stairs', 'Ladder left unsecured on the loft hatch'], resolved);
  const ladder = again.find((h) => h.evidence.includes('Ladder'));
  assert.ok(ladder);
  assert.equal(ladder.category, first[0].category);
  assert.equal(ladder.resolution, undefined, 'an unreviewed hazard was auto-resolved, unlocking sign-off');
});


test('customer update prompt: no address placeholder when no address is recorded', async () => {
  const { customerUpdatePrompt } = await import('../src/ai/prompts.ts');
  const report = { equipment: 'Boiler', location: '', summary: 'Replaced the valve.', problem: '', actions: [], parts: [], readings: [], status: 'resolved', follow_ups: [], hazards: [] } as const;
  const blank = customerUpdatePrompt({ ...report, actions: [], parts: [], readings: [], follow_ups: [], hazards: [] }, [], 'Spanish', { name: true, address: false });
  assert.doesNotMatch(blank, /\{\{customer_address\}\}/);
  assert.match(blank, /\{\{customer_name\}\}/);
  const known = customerUpdatePrompt({ ...report, actions: [], parts: [], readings: [], follow_ups: [], hazards: [] }, [], 'Spanish', { name: true, address: true });
  assert.match(known, /\{\{customer_address\}\}/);
  const nameless = customerUpdatePrompt({ ...report, actions: [], parts: [], readings: [], follow_ups: [], hazards: [] }, [], 'Spanish', { name: false, address: false });
  assert.doesNotMatch(nameless, /\{\{customer_(name|address)\}\}/);
});
