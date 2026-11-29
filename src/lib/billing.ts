import { draftInvoiceLines, readReceipt } from '../ai/engine';
import { preparePhoto } from './image';
import { nextInvoiceNumber, priceBook } from './money';
import { redact } from './redact';
import { newExpense, newId } from './records';
import type { Business } from './settings';
import type { CustomerRecord, Expense, Invoice, InvoiceLine, Job, Supplier } from './types';
import { customerForJob, matchSupplier } from './matching';

export { customerForJob, matchSupplier };

const DAY = 24 * 3600 * 1000;

function blankInvoice(job: Job, business: Business, existing: Invoice[], customerList: CustomerRecord[]): Invoice {
  const now = Date.now();
  const record = customerForJob(job, customerList);
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    number: nextInvoiceNumber(
      existing.map((i) => i.number),
      business.invoicePrefix,
    ),
    issueDate: now,
    dueDate: now + business.paymentTermsDays * DAY,
    customerId: record?.id ?? job.customerId,
    customer: { ...job.customer },
    jobId: job.id,
    lines: [],
    taxRate: business.taxRate,
    notes: business.paymentDetails ? `Payment details: ${business.paymentDetails}` : 'Thank you for your business.',
    status: 'draft',
    ledger: [],
  };
}

/**
 * Builds invoice lines without AI: call-out fee, labour at the hourly rate,
 * and one line per part from the report, priced from earlier invoices.
 */
export function invoiceFromJob(job: Job, business: Business, existing: Invoice[], customerList: CustomerRecord[]): Invoice {
  const inv = blankInvoice(job, business, existing, customerList);
  const book = priceBook(existing);
  const lines: InvoiceLine[] = [];
  if (business.calloutCents > 0) lines.push({ kind: 'callout', description: 'Call-out / visit', qty: 1, unitCents: business.calloutCents });
  lines.push({ kind: 'labour', description: `Labour${job.report?.equipment ? `: ${job.report.equipment}` : ''}`, qty: job.labourHours ?? 1, unitCents: business.labourRateCents });
  for (const p of job.report?.parts ?? []) {
    lines.push({ kind: 'part', description: p.name, qty: p.qty, unitCents: book.get(p.name.trim().toLowerCase()) ?? 0 });
  }
  return { ...inv, lines };
}

/**
 * Same, with Gemini (on the device when available) writing customer-facing
 * line descriptions and estimating labour time. Only report facts are sent,
 * after the customer's identity is replaced with placeholders; prices always
 * come from the price book and the technician's rates, never from the model.
 */
export async function aiInvoiceFromJob(job: Job, business: Business, existing: Invoice[], customerList: CustomerRecord[]): Promise<Invoice> {
  const inv = blankInvoice(job, business, existing, customerList);
  const book = priceBook(existing);
  const report = job.report;
  const facts = {
    equipment: report?.equipment ?? '',
    problem: report?.problem ?? '',
    actions: report?.actions ?? [],
    parts: report?.parts ?? [],
    labourHours: job.labourHours,
  };
  const red = redact(JSON.stringify(facts), job.customer, job.reportCustomer ? [job.reportCustomer] : []);
  const { lines: draft, labourHours, entry } = await draftInvoiceLines(JSON.parse(red.text) as typeof facts, red.count);
  const lines: InvoiceLine[] = [];
  if (business.calloutCents > 0) lines.push({ kind: 'callout', description: 'Call-out / visit', qty: 1, unitCents: business.calloutCents });
  const hours = job.labourHours ?? (labourHours || 1);
  const labour = draft.find((l) => l.kind === 'labour');
  lines.push({ kind: 'labour', description: labour?.description || 'Labour', qty: hours, unitCents: business.labourRateCents });
  const partLines = draft.filter((l) => l.kind === 'part');
  const reportParts = report?.parts ?? [];
  // Keep exactly the report's parts: the model only improves the wording.
  reportParts.forEach((p, i) => {
    const d = partLines[i];
    const description = d?.description || p.name;
    const price = book.get(p.name.trim().toLowerCase()) ?? book.get(description.trim().toLowerCase()) ?? 0;
    lines.push({ kind: 'part', description, qty: p.qty, unitCents: price });
  });
  return { ...inv, lines, ledger: [entry] };
}

/** Turns a receipt photo into an expense draft, matching the supplier when it is already known. */
export async function expenseFromReceipt(file: Blob, supplierList: Supplier[]): Promise<Expense> {
  const { inferenceJpeg, thumb } = await preparePhoto(file);
  const { reading, entry } = await readReceipt(inferenceJpeg);
  const supplier = matchSupplier(reading.supplier, supplierList);
  const base = newExpense();
  const lines = reading.lines.length ? reading.lines : [{ description: reading.supplier || 'Receipt', qty: 1, unitCents: Math.max(0, reading.totalCents - reading.taxCents) }];
  return {
    ...base,
    date: reading.date || base.date,
    supplierId: supplier?.id,
    supplierName: supplier?.name ?? reading.supplier,
    category: supplier?.category ?? reading.category,
    reference: reading.reference,
    lines,
    taxCents: reading.taxCents,
    receipt: thumb,
    ledger: [entry],
  };
}
