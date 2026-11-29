import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, mask, moneyText, normalize, parseMoney, rule } from '../src/lib/validate.ts';

test('money mask keeps two decimals and treats the last separator as the decimal point', () => {
  assert.equal(mask.money('12.345'), '12.34');
  assert.equal(mask.money('£1,234.50'), '1234.50');
  assert.equal(mask.money('1.234,5'), '1234.5');
  assert.equal(mask.money('12,5'), '12.5');
  assert.equal(mask.money('abc'), '');
  assert.equal(parseMoney('1,234.50'), 123450);
  assert.equal(parseMoney(''), 0);
  assert.equal(moneyText(4500), '45.00');
});

test('phone mask allows one leading plus and phone punctuation only', () => {
  assert.equal(mask.phone('+44 (0)20 7946-0000'), '+44 (0)20 7946-0000');
  assert.equal(mask.phone('0207a+946'), '0207946');
  assert.equal(normalize.phone('  +44   20 7946 0000 '), '+44 20 7946 0000');
});

test('email rule accepts normal addresses and rejects malformed ones', () => {
  const ok = rule.email();
  assert.equal(ok(''), '');
  assert.equal(ok('jane.doe+work@example.co.uk'), '');
  assert.equal(ok('çağla@örnek.com.tr'), '');
  for (const bad of ['jane', 'jane@', 'jane@example', 'jane @example.com', 'a@b.c', 'x@y..com']) assert.notEqual(ok(bad), '', bad);
  assert.notEqual(rule.email(true)(''), '');
  assert.equal(normalize.email('  Jane@Example.COM '), 'jane@example.com');
});

test('phone rule checks the digit count (7 to 15, as in E.164)', () => {
  const r = rule.phone();
  assert.equal(r(''), '');
  assert.equal(r('020 7946 0000'), '');
  assert.equal(r('+90 212 555 01 42'), '');
  assert.match(r('12345'), /too short/);
  assert.match(r('+1 234 567 890 123 456'), /at most 15/);
});

test('tax number rule and normaliser', () => {
  const r = rule.taxId();
  assert.equal(r(''), '');
  assert.equal(r('GB 123 4567 89'), '');
  assert.equal(r('1234567890'), '');
  assert.match(r('AB12'), /at least 5/);
  assert.match(r('ABCDEFG'), /digits/);
  assert.equal(normalize.taxId(' gb  123 4567 89 '), 'GB 123 4567 89');
  assert.equal(mask.taxId('GB#123/45'), 'GB123/45');
});

test('name rule needs letters and a sensible length', () => {
  const r = rule.name('the customer name');
  assert.equal(r('Jo'), '');
  assert.equal(r('Dr Priya Raman'), '');
  assert.equal(r('Şükrü Öztürk'), '');
  assert.match(r(''), /Enter the customer name/);
  assert.match(r('12345'), /letters/);
  assert.match(r('J'), /too short/);
  assert.equal(rule.name('a contact', false)(''), '');
  assert.equal(normalize.name('  Jane    Doe '), 'Jane Doe');
});

test('number and date rules', () => {
  const pct = rule.number({ min: 0, max: 50, what: 'a rate' });
  assert.equal(pct('20'), '');
  assert.equal(pct('17,5'), '');
  assert.match(pct('51'), /at most 50/);
  assert.match(pct('-1'), /at least 0/);
  assert.match(rule.number({ integer: true })('1.5'), /whole number/);
  const noFuture = rule.date({ notAfter: new Date(2026, 10, 29, 23).getTime() });
  assert.equal(noFuture('2026-11-29'), '');
  assert.match(noFuture('2026-12-01'), /future/);
  assert.match(noFuture('29/11/2026'), /Enter a date/);
  assert.match(noFuture('1999-01-01'), /between 2000 and 2100/);
});

test('check returns the first failing message', () => {
  assert.equal(check('x', rule.required('a value'), rule.maxLength(5)), '');
  assert.match(check('', rule.required('a value'), rule.maxLength(5)), /Enter a value/);
  assert.match(check('toolong', rule.required('a value'), rule.maxLength(5)), /under 5/);
  assert.equal(normalize.multiline(' a  b \n\n\n\n c '), 'a b\n\nc');
});
