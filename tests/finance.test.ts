import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expenseTotals, formatMoney, invoiceState, invoiceTotals, nextInvoiceNumber, priceBook, toCents } from '../src/lib/money.ts';
import { jobProfitability, monthlySeries, profitAndLoss, receivablesAging, summaryFacts } from '../src/lib/finance.ts';
import type { Expense, Invoice, Job } from '../src/lib/types.ts';

const DAY = 24 * 3600 * 1000;
const base = { createdAt: 0, updatedAt: 0, notes: '', ledger: [] };
const cust = { name: 'A', address: '', email: '', phone: '' };

const inv = (over: Partial<Invoice>): Invoice => ({
  ...base,
  id: crypto.randomUUID(),
  number: 'INV-0001',
  issueDate: 0,
  dueDate: 0,
  customer: cust,
  lines: [{ kind: 'labour', description: 'Labour', qty: 2, unitCents: 6000 }],
  taxRate: 20,
  status: 'sent',
  ...over,
});
const exp = (over: Partial<Expense>): Expense => ({
  ...base,
  id: crypto.randomUUID(),
  date: 0,
  supplierName: 'S',
  category: 'parts',
  reference: '',
  lines: [{ description: 'Valve', qty: 1, unitCents: 4000 }],
  taxCents: 800,
  paid: true,
  ...over,
});

test('money: parsing, formatting and totals in minor units', () => {
  assert.equal(toCents('1,234.50'), 123450);
  assert.equal(toCents('abc'), 0);
  assert.equal(formatMoney(123450, 'GBP'), '£1,234.50');
  assert.deepEqual(invoiceTotals({ lines: [{ kind: 'part', description: 'x', qty: 3, unitCents: 1999 }], taxRate: 20 }), { netCents: 5997, taxCents: 1199, totalCents: 7196 });
  assert.deepEqual(expenseTotals({ lines: [{ description: 'x', qty: 2, unitCents: 500 }], taxCents: 200 }), { netCents: 1000, taxCents: 200, totalCents: 1200 });
});

test('invoice numbers continue the series and ignore other prefixes', () => {
  assert.equal(nextInvoiceNumber([], 'INV-'), 'INV-0001');
  assert.equal(nextInvoiceNumber(['INV-0006', 'INV-0002', 'Q-0099'], 'INV-'), 'INV-0007');
});

test('invoice state: overdue only when sent and past due', () => {
  assert.equal(invoiceState({ status: 'sent', dueDate: 10 }, 20), 'overdue');
  assert.equal(invoiceState({ status: 'sent', dueDate: 30 }, 20), 'due');
  assert.equal(invoiceState({ status: 'paid', dueDate: 10 }, 20), 'paid');
});

test('price book keeps the latest price per description', () => {
  const book = priceBook([
    { issueDate: 1, lines: [{ kind: 'part', description: 'PRV 3 bar', qty: 1, unitCents: 2500 }] },
    { issueDate: 2, lines: [{ kind: 'part', description: 'prv 3 bar', qty: 1, unitCents: 2800 }] },
  ]);
  assert.equal(book.get('prv 3 bar'), 2800);
});

test('profit and loss: accrual revenue, direct costs vs overheads, drafts ignored', () => {
  const p = { from: 0, to: 100 * DAY, label: 'P' };
  const pl = profitAndLoss(
    [inv({ issueDate: DAY, status: 'paid', paidAt: 2 * DAY }), inv({ issueDate: DAY, status: 'draft' }), inv({ issueDate: 200 * DAY })],
    [exp({ date: DAY }), exp({ date: DAY, category: 'fuel', lines: [{ description: 'Diesel', qty: 1, unitCents: 3000 }], taxCents: 0 })],
    p,
  );
  assert.equal(pl.revenueCents, 12000);
  assert.equal(pl.directCostCents, 4000);
  assert.equal(pl.overheadCents, 3000);
  assert.equal(pl.netProfitCents, 5000);
  assert.equal(pl.cashInCents, 14400);
  assert.equal(pl.taxCollectedCents, 2400);
  assert.deepEqual(pl.byCategory.map((c) => c.id), ['parts', 'fuel']);
});

test('job profitability nets invoiced revenue against costs booked to the job', () => {
  const job = { id: 'j1' } as Job;
  const rows = jobProfitability([job, { id: 'j2' } as Job], [inv({ jobId: 'j1' })], [exp({ jobId: 'j1' })]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].profitCents, 8000);
});

test('receivables aging buckets unpaid sent invoices by days late', () => {
  const now = 100 * DAY;
  const a = receivablesAging([inv({ dueDate: now + DAY }), inv({ dueDate: now - 10 * DAY }), inv({ dueDate: now - 45 * DAY }), inv({ dueDate: now - 90 * DAY }), inv({ status: 'paid', dueDate: 0 })], now);
  assert.equal(a.currentCents, 14400);
  assert.equal(a.d1to30Cents, 14400);
  assert.equal(a.d31to60Cents, 14400);
  assert.equal(a.d60plusCents, 14400);
  assert.equal(a.overdue.length, 3);
});

test('monthly series and AI summary facts contain totals only, no names', () => {
  const now = new Date(2026, 10, 15);
  const s = monthlySeries([inv({ issueDate: new Date(2026, 10, 2).getTime(), customer: { ...cust, name: 'Maria Lopez' } })], [], 3, now);
  assert.deepEqual(s.map((x) => x.label), ['Sep', 'Oct', 'Nov']);
  assert.equal(s[2].revenueCents, 12000);
  const pl = profitAndLoss([inv({ customer: { ...cust, name: 'Maria Lopez' } })], [], { from: -1, to: 1, label: '' });
  const facts = summaryFacts(pl, pl, receivablesAging([]), 'Nov', 'GBP');
  assert.doesNotMatch(JSON.stringify(facts), /Maria|Lopez/);
});
