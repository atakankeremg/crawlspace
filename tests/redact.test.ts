import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact, restorePlaceholders } from '../src/lib/redact.ts';

const customer = { name: 'Maria Lopez', address: '14 Elm Street', email: 'maria@example.com', phone: '+1 555 010 4477' };

test('removes customer identity, contact details and stray phone numbers', () => {
  const note = 'Maria Lopez at 14 Elm Street wants invoice to maria@example.com. Her son (call 555-0142) let me in. Lopez says boiler is 12 years old.';
  const r = redact(note, customer);
  assert.doesNotMatch(r.text, /Maria|Lopez|Elm|maria@|867/);
  assert.match(r.text, /\{\{customer_name\}\}/);
  assert.match(r.text, /\{\{customer_address\}\}/);
  assert.match(r.text, /\{\{phone_1\}\}/);
  assert.ok(r.count >= 5);
});

test('measurements are not mistaken for phone numbers', () => {
  const r = redact('Pressure 1.5 bar, flow 12.4 l/min, model 2020', customer);
  assert.equal(r.text, 'Pressure 1.5 bar, flow 12.4 l/min, model 2020');
  assert.equal(r.count, 0);
});

test('restores placeholders locally, including ones the model added', () => {
  const r = redact('Call 555-0142', customer);
  const out = restorePlaceholders('Dear {{customer_name}}, we called {{phone_1}} about {{customer_address}}.', r.restore, customer);
  assert.equal(out, 'Dear Maria Lopez, we called 555-0142 about 14 Elm Street.');
});

test('empty customer fields fall back to neutral wording', () => {
  const empty = { name: '', address: '', email: '', phone: '' };
  const out = restorePlaceholders('Hi {{customer_name}}, visit at {{customer_address}}.', new Map(), empty);
  assert.equal(out, 'Hi there, visit at your property.');
});

test('report edit lines round-trip parts and readings', async () => {
  const { parsePartLine, partLine, parseReadingLine, readingLine, linesToList } = await import('../src/lib/report-text.ts');
  assert.deepEqual(parsePartLine('2 x anti-vibration feet'), { name: 'anti-vibration feet', qty: 2 });
  assert.deepEqual(parsePartLine('pressure relief valve'), { name: 'pressure relief valve', qty: 1 });
  assert.equal(partLine(parsePartLine('3 × fuse')), '3 x fuse');
  assert.deepEqual(parseReadingLine('Suction pressure: 8.1 bar'), { label: 'Suction pressure', value: '8.1', unit: 'bar' });
  assert.equal(readingLine(parseReadingLine('Flow temp: 68 C')), 'Flow temp: 68 C');
  assert.deepEqual(linesToList('- one\n\n• two \n'), ['one', 'two']);
});

test('names in the note are masked even when the customer fields are empty', () => {
  const empty = { name: '', address: '', email: '', phone: '' };
  const r = redact('at Mrs Lopez house, told Maria to call the gas line. Tom asked about price. Maria agreed.', empty);
  assert.doesNotMatch(r.text, /Lopez|Maria|Tom/);
  assert.match(restorePlaceholders(r.text, r.restore, empty), /Mrs Lopez.*told Maria.*Tom asked.*Maria agreed/);
  assert.match(redact('Customer asked for a quote', empty).text, /Customer asked/);
});

test('dates and serial-style numbers are not mistaken for phone numbers', () => {
  const r = redact('installed 2019-04-11, next service 11/04/2027, call 0532 123 45 67', customer);
  assert.match(r.text, /2019-04-11/);
  assert.match(r.text, /11\/04\/2027/);
  assert.doesNotMatch(r.text, /0532/);
});

test('Turkish names and addresses are masked', () => {
  const tr = { name: 'Ömer Çelik', address: 'Bahariye Cad. No:12 D:4, 34710 Kadıköy', email: '', phone: '' };
  const r = redact('omer celik evde yoktu, Bahariye Cad. No:12 kapıyı komşu açtı, 34710 Kadıköy', tr);
  assert.doesNotMatch(r.text, /[Öö]mer|[Çç]elik|Bahariye|No:12|34710/i);
});
