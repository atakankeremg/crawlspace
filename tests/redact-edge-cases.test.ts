// Adversarial redaction cases: identity written in ways the customer fields do not match exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact, restorePlaceholders } from '../src/lib/redact.ts';
import type { Customer } from '../src/lib/types.ts';

const C = (name: string, address = '', email = '', phone = ''): Customer => ({ name, address, email, phone });

// ---------- Expected behaviour ----------

test('ok: first name only, possessive and upper case are masked', () => {
  const r = redact("told maria to call. Maria's son, LOPEZ's dog, MARIA LOPEZ signed", C('Maria Lopez'));
  assert.doesNotMatch(r.text, /maria|lopez/i);
});

test('ok: UK, US and TR phone formats are masked', () => {
  for (const p of ['+44 7700 900123', '07700 900123', '(555) 010-4477', '555.010.4477', '0532 123 45 67', '+90 (532) 123-4567']) {
    const r = redact(`call ${p} later`, C('X Y'));
    assert.doesNotMatch(r.text, /\d{3}/, p);
  }
});

test('ok: emails with tags and upper case are masked', () => {
  const r = redact('MARIA.LOPEZ@EXAMPLE.CO.UK and maria+bills@example.com', C('X Y'));
  assert.doesNotMatch(r.text, /@/);
});

// ---------- Identity that must be masked ----------

test('name parts that start or end with a non-ASCII letter are never matched', () => {
  const r = redact('Ömer said the Çelik family is away; Şahin bey called', C('Ömer Çelik'));
  assert.doesNotMatch(r.text, /Ömer|Çelik/);
  const t = redact('Şahin bey called', C('İsmail Şahin'));
  assert.doesNotMatch(t.text, /Şahin/);
});

test('accent variants of the customer name pass through', () => {
  const r = redact('María López called about the boiler', C('Maria Lopez'));
  assert.doesNotMatch(r.text, /Mar[ií]a|L[oó]pez/);
});

test('name parts shorter than 3 letters are ignored', () => {
  const r = redact('Mr Li let me in, the Wu family was out', C('Li Wu'));
  assert.doesNotMatch(r.text, /\bLi\b|\bWu\b/);
});


test('partial or abbreviated customer address passes through', () => {
  const r = redact('parked at 14 Elm St, side door', C('X Y', '14 Elm Street, Springfield IL 62704'));
  assert.doesNotMatch(r.text, /14 Elm/i);
  const s = redact('Springfield IL 62704', C('X Y', '14 Elm Street, Springfield IL 62704'));
  assert.doesNotMatch(s.text, /62704/);
});

test('postcodes are not detected (UK, TR)', () => {
  assert.doesNotMatch(redact('flat 2, SW1A 1AA', C('X Y')).text, /SW1A/);
  assert.doesNotMatch(redact('Bahariye Cad. No:12 D:4 34710 Kadıköy', C('X Y')).text, /34710|No:12/);
});

test('internationalised email addresses pass through', () => {
  assert.doesNotMatch(redact('ayşe@örnek.com.tr', C('X Y')).text, /@/);
});

test('a slash-separated phone keeps its area code', () => {
  assert.doesNotMatch(redact('0212/555 12 34', C('X Y')).text, /0212/);
});

// ---------- Corruption (not a leak, but breaks reports) ----------

test('a 2-letter name is replaced inside ordinary words', () => {
  const r = redact('valve replaced, annual service', C('Al'));
  assert.equal(r.text, 'valve replaced, annual service');
});

// ---------- Stored report is re-sent with the old identity ----------

test('customer edited after the report, the old identity is still masked', () => {
  // buildReport(): note redacted with customer A, report restored with A and stored.
  const before = C('Maria Lopez', '14 Elm Street');
  const red = redact('told Maria to call the gas line', before);
  const modelOut = { summary: 'Advised {{customer_name}} to call the gas emergency line.', location: '{{customer_address}}' };
  const stored = {
    summary: restorePlaceholders(modelOut.summary, red.restore, before),
    location: restorePlaceholders(modelOut.location, red.restore, before),
  };
  // Technician fixes the customer record (married name, typo, wrong job) and drafts the update.
  const after = C('Maria Garcia', '16 Elm Street');
  const sent = redact(JSON.stringify(stored), after, [before]).text; // what buildCustomerUpdate() sends
  assert.doesNotMatch(sent, /Lopez|14 Elm/);
});
