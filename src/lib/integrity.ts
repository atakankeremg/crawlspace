import type { CustomerRecord, Expense, Invoice, Job, Supplier } from './types.ts';

/**
 * Referential integrity for deletes. A record that other records point to
 * (a customer with invoices, a supplier with bills, a job that was invoiced)
 * is part of the books and cannot be deleted; the reason is shown instead.
 */
export interface Usage {
  /** Why the record cannot be deleted, or '' when it can. */
  blocker: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function customerUsage(c: Pick<CustomerRecord, 'id'>, jobs: Pick<Job, 'customerId'>[], invoices: Pick<Invoice, 'customerId'>[]): Usage {
  const j = jobs.filter((x) => x.customerId === c.id).length;
  const i = invoices.filter((x) => x.customerId === c.id).length;
  if (!j && !i) return { blocker: '' };
  const parts = [i && plural(i, 'invoice'), j && plural(j, 'job')].filter(Boolean).join(' and ');
  return { blocker: `This customer has ${parts}. Customers with records are kept for your books and cannot be deleted.` };
}

export function supplierUsage(s: Pick<Supplier, 'id'>, expenses: Pick<Expense, 'supplierId'>[]): Usage {
  const n = expenses.filter((e) => e.supplierId === s.id).length;
  return n ? { blocker: `This supplier has ${plural(n, 'expense')}. Suppliers with expenses are kept for your books and cannot be deleted.` } : { blocker: '' };
}

export function jobUsage(job: Pick<Job, 'id'>, invoices: Pick<Invoice, 'jobId' | 'status' | 'number'>[], expenses: Pick<Expense, 'jobId'>[]): Usage {
  const inv = invoices.filter((i) => i.jobId === job.id);
  const issued = inv.filter((i) => i.status !== 'draft');
  if (issued.length) return { blocker: `This job was invoiced (${issued.map((i) => i.number).join(', ')}). Invoiced jobs are kept for your books and cannot be deleted.` };
  if (inv.length) return { blocker: `Delete the draft invoice ${inv.map((i) => i.number).join(', ')} first.` };
  const e = expenses.filter((x) => x.jobId === job.id).length;
  if (e) return { blocker: `This job has ${plural(e, 'expense')} booked to it. Move them to another job or to overheads first.` };
  return { blocker: '' };
}
