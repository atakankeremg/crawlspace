import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invoiceEmailText, serviceEmailText } from '../src/lib/documents.ts';
import { customerForJob, matchSupplier } from '../src/lib/matching.ts';
import type { CustomerRecord, Invoice, Job, Supplier } from '../src/lib/types.ts';

const settings = {
  profile: { name: 'Sam Field', company: 'Example Heating', trade: 'Heating & plumbing' },
  theme: 'system',
  accent: 'amber',
  density: 'comfortable',
  aiMode: 'hybrid',
  cloudVoice: false,
  dictationLang: 'en-GB',
  defaultLanguage: 'English',
  autoReport: false,
  business: {
    address: '1 Example Yard',
    email: 'office@example.com',
    phone: '020 7946 0000',
    taxId: 'GB 000',
    currency: 'GBP',
    taxLabel: 'VAT',
    taxRate: 20,
    labourRateCents: 6500,
    calloutCents: 4500,
    paymentTermsDays: 14,
    invoicePrefix: 'INV-',
    paymentDetails: 'Account 00000000',
  },
} as unknown as Parameters<typeof invoiceEmailText>[1];

const record = (over: Partial<CustomerRecord>): CustomerRecord => ({
  id: 'c1',
  createdAt: 0,
  updatedAt: 0,
  name: '',
  company: '',
  email: '',
  phone: '',
  address: '',
  taxId: '',
  notes: '',
  ...over,
});

const job = (over: Partial<Job> = {}): Job => ({
  id: 'j1',
  createdAt: Date.UTC(2026, 10, 2),
  updatedAt: 0,
  title: 'Boiler service',
  customer: { name: 'Jane Doe', address: '2 Test Road', email: 'jane@example.com', phone: '' },
  language: 'English',
  rawNote: '',
  photos: [],
  hazards: [],
  ledger: [],
  ...over,
});

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: 'i1',
  createdAt: 0,
  updatedAt: 0,
  number: 'INV-0007',
  issueDate: Date.UTC(2026, 10, 3),
  dueDate: Date.UTC(2026, 10, 17),
  customer: { name: 'Jane Doe', address: '', email: 'jane@example.com', phone: '' },
  lines: [
    { kind: 'labour', description: 'Boiler service', qty: 1.5, unitCents: 6500 },
    { kind: 'part', description: 'Pressure relief valve', qty: 1, unitCents: 2450 },
  ],
  taxRate: 20,
  notes: '',
  status: 'sent',
  ledger: [],
  ...over,
});

test('customerForJob prefers id, then email, then a loose name match', () => {
  const list = [record({ id: 'a', name: 'José Álvarez' }), record({ id: 'b', name: 'Other', email: 'Jane@Example.com' })];
  assert.equal(customerForJob(job({ customerId: 'a' }), list)?.id, 'a');
  assert.equal(customerForJob(job(), list)?.id, 'b');
  assert.equal(customerForJob(job({ customer: { name: 'jose alvarez', address: '', email: '', phone: '' } }), list)?.id, 'a');
  assert.equal(customerForJob(job({ customer: { name: '', address: '', email: '', phone: '' } }), list), undefined);
});

test('matchSupplier tolerates case, punctuation and extra words from a receipt', () => {
  const list = [{ id: 's1', name: 'Example Plumb Supply' }, { id: 's2', name: 'Volt Wholesale' }] as Supplier[];
  assert.equal(matchSupplier('EXAMPLE PLUMB SUPPLY LTD.', list)?.id, 's1');
  assert.equal(matchSupplier('volt wholesale', list)?.id, 's2');
  assert.equal(matchSupplier('Unknown Merchant', list), undefined);
  assert.equal(matchSupplier('', list), undefined);
});

test('invoice email states totals with tax, due date and payment reference', () => {
  const { subject, body } = invoiceEmailText(invoice(), settings);
  assert.equal(subject, 'Invoice INV-0007 from Example Heating');
  assert.match(body, /Dear Jane Doe,/);
  // 1.5 h × £65 + £24.50 = £122.00 net, £24.40 VAT, £146.40 total
  assert.match(body, /Subtotal: £122\.00/);
  assert.match(body, /VAT 20%: £24\.40/);
  assert.match(body, /Total due: £146\.40/);
  assert.match(body, /Due date: /);
  assert.match(body, /quote INV-0007/);
});

test('a paid invoice is emailed as a receipt without payment instructions', () => {
  const { subject, body } = invoiceEmailText(invoice({ status: 'paid', paidAt: Date.UTC(2026, 10, 10), paymentMethod: 'card' }), settings);
  assert.equal(subject, 'Receipt INV-0007 from Example Heating');
  assert.match(body, /Total paid: £146\.40/);
  assert.doesNotMatch(body, /Due date|Payment details/);
});

test('service report email lists work, parts, readings and open hazards', () => {
  const j = job({
    report: {
      equipment: 'Combi boiler',
      location: 'Kitchen',
      summary: '',
      problem: 'Low pressure',
      actions: ['Replaced the PRV'],
      parts: [{ name: 'PRV 15mm', qty: 1 }],
      readings: [{ label: 'System pressure', value: '1.5', unit: 'bar' }],
      status: 'needs_follow_up',
      follow_ups: ['Book a flue check'],
      hazards: [],
    },
    hazards: [{ id: 'rules-gas', category: 'gas', evidence: 'smell of gas', source: 'rules' }],
  });
  const { subject, body } = serviceEmailText(j, settings);
  assert.equal(subject, 'Service report: Boiler service');
  assert.match(body, /Equipment: Combi boiler \(Kitchen\)/);
  assert.match(body, /- Replaced the PRV/);
  assert.match(body, /- PRV 15mm × 1/);
  assert.match(body, /- System pressure: 1\.5 bar/);
  assert.match(body, /not yet resolved/);
  assert.match(body, /- Book a flue check/);
});
