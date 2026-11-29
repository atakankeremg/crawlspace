import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asString, asStrings } from '../src/ai/values.ts';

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
