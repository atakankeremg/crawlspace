import type { CustomerRecord, Job, Supplier } from './types.ts';

/** Lower-case, accent-free, punctuation-free form for loose name matching. */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Finds the customer record a job belongs to: by id, then email, then name. */
export function customerForJob(job: Job, list: CustomerRecord[]): CustomerRecord | undefined {
  if (job.customerId) {
    const byId = list.find((c) => c.id === job.customerId);
    if (byId) return byId;
  }
  const email = job.customer.email.trim().toLowerCase();
  if (email) {
    const byEmail = list.find((c) => c.email.trim().toLowerCase() === email);
    if (byEmail) return byEmail;
  }
  const name = fold(job.customer.name);
  return name ? list.find((c) => fold(c.name) === name) : undefined;
}

/** Finds a supplier by (loosely matched) name. */
export function matchSupplier(name: string, list: Supplier[]): Supplier | undefined {
  const n = fold(name);
  if (!n) return undefined;
  return list.find((s) => fold(s.name) === n) ?? list.find((s) => n.includes(fold(s.name)) || fold(s.name).includes(n));
}
