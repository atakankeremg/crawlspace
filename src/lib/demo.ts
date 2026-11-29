import { buildDemoCompany } from './demo-data';
import { customers, expenses, invoices, suppliers } from './records';
import { getSettings, updateSettings } from './settings';
import { getJobs, removeJob, saveJob } from './store';

/**
 * The sample company: a fictional heating and plumbing business with six
 * months of jobs, invoices and expenses, so every screen can be evaluated
 * without typing data in. Every record carries `demo: true` and can be
 * removed in one step. No AI ledger entries are invented: the Privacy & AI
 * figures only ever count real model calls.
 */
export function loadDemoCompany(): number {
  const d = buildDemoCompany(Date.now());
  for (const c of d.customers) customers.save(c);
  for (const s of d.suppliers) suppliers.save(s);
  for (const j of d.jobs) saveJob(j);
  for (const i of d.invoices) invoices.save(i);
  for (const e of d.expenses) expenses.save(e);
  // Fill only empty company fields, so the documents have a letterhead.
  const s = getSettings();
  const b = s.business;
  updateSettings({
    profile: { ...s.profile, name: s.profile.name || 'Sam Carter', company: s.profile.company || 'Northfield Heating & Plumbing (sample)' },
    business: {
      address: b.address || '14 Example Yard, Leeds LS1 0AA',
      email: b.email || 'office@example.com',
      phone: b.phone || '020 7946 0321',
      taxId: b.taxId || 'GB 000 0000 00',
      paymentDetails: b.paymentDetails || 'Bank transfer to Example Bank, account 00000000, sort code 00-00-00.',
    },
  });
  return d.customers.length + d.suppliers.length + d.jobs.length + d.invoices.length + d.expenses.length;
}

export function demoCount(): number {
  return [...getJobs(), ...customers.get(), ...suppliers.get(), ...invoices.get(), ...expenses.get()].filter((r) => r.demo).length;
}

export function removeDemoCompany(): number {
  let n = 0;
  for (const j of getJobs().filter((x) => x.demo)) {
    removeJob(j.id);
    n++;
  }
  for (const store of [customers, suppliers, invoices, expenses]) {
    for (const r of store.get().filter((x) => x.demo)) {
      store.remove(r.id);
      n++;
    }
  }
  return n;
}
