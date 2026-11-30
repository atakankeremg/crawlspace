import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asString, asStrings, reconcileReceiptLines, uniqueLines } from '../src/ai/values.ts';

test('empty stand-ins from the model become empty strings', () => {
  for (const v of ['[]', '{}', 'N/A', 'n/a', 'none', 'null', '-', '  [ ]  ']) assert.equal(asString(v), '');
});

test('real values are kept, numbers become strings', () => {
  assert.equal(asString('  Leaking PRV '), 'Leaking PRV');
  assert.equal(asString(1.5), '1.5');
  assert.equal(asString('None of the radiators were cold'), 'None of the radiators were cold');
});

test('lists drop stand-ins and non-strings', () => {
  assert.deepEqual(asStrings(['Replaced PRV', '[]', '', null, 'N/A']), ['Replaced PRV']);
  assert.deepEqual(asStrings('not a list'), []);
});

test('values wrapped in brackets or quotes are unwrapped', () => {
  assert.equal(asString('[Order a new PRV]'), 'Order a new PRV');
  assert.equal(asString('"Send the invoice"'), 'Send the invoice');
  assert.equal(asString('[]'), '');
});

test('things the model says were not done move out of work done', async () => {
  const { splitNotDone } = await import('../src/ai/values.ts');
  const r = splitNotDone(['Replaced the PRV.', 'Did not cap anything.', 'The technician did not test the gas smell.', 'Not able to reach the loft', 'Noted the meter reading']);
  assert.deepEqual(r.done, ['Replaced the PRV.', 'Noted the meter reading']);
  assert.equal(r.notDone.length, 3);
});

test('receipt lines: a line total read as a unit price is corrected using the printed subtotal', () => {
  // Audit Q08: "2 x PRV 15mm ... 24.00" is the line total; the model returned 24.00 as the unit price.
  const lines = [
    { description: '2 x PRV 15mm 3 bar', qty: 2, unitCents: 2400 },
    { description: '1 x Fibre washer pack', qty: 1, unitCents: 350 },
  ];
  assert.deepEqual(reconcileReceiptLines(lines, 550, 3300), [
    { description: '2 x PRV 15mm 3 bar', qty: 2, unitCents: 1200 },
    { description: '1 x Fibre washer pack', qty: 1, unitCents: 350 },
  ]);
});

test('receipt lines: correct unit prices, or no printed total, are left alone', () => {
  const right = [{ description: 'PRV', qty: 2, unitCents: 1200 }, { description: 'Washers', qty: 1, unitCents: 350 }];
  assert.deepEqual(reconcileReceiptLines(right, 550, 3300), right);
  const wrongButNoTotal = [{ description: 'PRV', qty: 2, unitCents: 2400 }];
  assert.deepEqual(reconcileReceiptLines(wrongButNoTotal, 0, 0), wrongButNoTotal);
  // Neither reading matches the total: keep what the model read rather than guess.
  const unclear = [{ description: 'PRV', qty: 2, unitCents: 999 }];
  assert.deepEqual(reconcileReceiptLines(unclear, 550, 3300), unclear);
});

test('follow-ups: the same item twice, differing only in case, spacing or a full stop, is kept once', () => {
  assert.deepEqual(uniqueLines(['Email invoice to Maria', 'email invoice to  Maria.', 'Call the gas emergency line', 'Email invoice to Maria']), ['Email invoice to Maria', 'Call the gas emergency line']);
});
