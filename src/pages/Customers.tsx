import { useRef, useState } from 'react';
import { Mail, MapPin, Pencil, Phone, Plus, ReceiptText, Trash2, Users } from 'lucide-react';
import { Avatar } from '../components/Account';
import { JobRow } from '../components/JobRow';
import { customerForJob } from '../lib/billing';
import { customersFrom, equipmentFrom, formatDateTime, relativeTime } from '../lib/insights';
import { invoiceState, invoiceTotals } from '../lib/money';
import { customers, invoices, newCustomer } from '../lib/records';
import { navigate, paths } from '../lib/router';
import { createBlankJob } from '../lib/sample-jobs';
import { useSettings } from '../lib/settings';
import { useStore } from '../lib/store';
import type { CustomerRecord, Invoice, Job } from '../lib/types';
import { useMoney } from '../lib/use-money';
import { nowMs } from '../lib/dates';
import { ConfirmDialog, Dialog, DialogHead, Empty, Link, OpenCell, PageHead } from '../ui/primitives';
import { rowOpen } from '../lib/row';
import { customerUsage } from '../lib/integrity';
import { toast } from '../ui/toast';
import { TextField } from '../ui/fields';
import { useSubmit } from '../lib/use-submit';
import { mask, normalize } from '../lib/validate';
import { CUSTOMER_RULES } from '../lib/form-rules';
import { InvoiceStatusChip } from './Invoices';

/** One row in the customer list: a saved record, or a customer only known from a job's details. */
interface Row {
  key: string;
  record?: CustomerRecord;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  jobs: Job[];
  invoices: Invoice[];
  lastVisit: number;
}

function buildRows(records: CustomerRecord[], jobs: Job[], invoiceList: Invoice[]): Row[] {
  const rows: Row[] = records.map((r) => ({
    key: r.id,
    record: r,
    name: r.name,
    company: r.company,
    email: r.email,
    phone: r.phone,
    address: r.address,
    jobs: jobs.filter((j) => customerForJob(j, records)?.id === r.id),
    invoices: invoiceList.filter((i) => i.customerId === r.id),
    lastVisit: 0,
  }));
  // Customers typed into jobs but never saved as a record still appear, so nothing is lost.
  const unlinked = jobs.filter((j) => !customerForJob(j, records));
  for (const c of customersFrom(unlinked)) {
    rows.push({ key: c.key, name: c.name, company: '', email: c.email, phone: c.phone, address: c.address, jobs: c.jobs, invoices: invoiceList.filter((i) => !i.customerId && c.jobs.some((j) => j.id === i.jobId)), lastVisit: 0 });
  }
  for (const r of rows) r.lastVisit = Math.max(r.record?.createdAt ?? 0, ...r.jobs.map((j) => j.createdAt));
  return rows.toSorted((a, b) => b.lastVisit - a.lastVisit);
}

function balances(list: Invoice[], now: number) {
  let billed = 0;
  let owed = 0;
  let overdue = 0;
  for (const i of list) {
    if (i.status !== 'sent' && i.status !== 'paid') continue;
    const t = invoiceTotals(i).totalCents;
    billed += t;
    if (i.status === 'sent') {
      owed += t;
      if (invoiceState(i, now) === 'overdue') overdue += t;
    }
  }
  return { billed, owed, overdue };
}

export function CustomerDialog({ open, initial, onClose }: { open: boolean; initial: CustomerRecord | null; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="cust-dlg-h" wide>
      {open && initial && <CustomerForm initial={initial} onClose={onClose} />}
    </Dialog>
  );
}

function CustomerForm({ initial, onClose }: { initial: CustomerRecord; onClose: () => void }) {
  const [c, setC] = useState(initial);
  const records = customers.use().items;
  const { showErrors, submit } = useSubmit();
  const root = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<CustomerRecord>) => setC((cur) => ({ ...cur, ...patch }));
  const duplicate = records.find((r) => r.id !== c.id && ((c.email && r.email.toLowerCase() === c.email.trim().toLowerCase()) || r.name.trim().toLowerCase() === c.name.trim().toLowerCase()));
  const errors = [CUSTOMER_RULES.name(c.name), CUSTOMER_RULES.email(c.email), CUSTOMER_RULES.phone(c.phone), CUSTOMER_RULES.taxId(c.taxId)];
  return (
    <div ref={root}>
      <DialogHead id="cust-dlg-h" title={initial.name ? 'Edit customer' : 'New customer'} onClose={onClose} />
      <div className="form-grid">
        <TextField label="Name" required value={c.name} onChange={(name) => set({ name })} validate={CUSTOMER_RULES.name} normalize={normalize.name} maxLength={200} autoComplete="off" showErrors={showErrors} />
        <TextField label="Company" hint="Optional. Printed on invoices." value={c.company} onChange={(company) => set({ company })} normalize={normalize.name} maxLength={200} showErrors={showErrors} />
        <TextField label="Email" type="email" inputMode="email" value={c.email} onChange={(email) => set({ email })} validate={CUSTOMER_RULES.email} normalize={normalize.email} maxLength={254} placeholder="name@example.com" showErrors={showErrors} />
        <TextField label="Phone" type="tel" inputMode="tel" value={c.phone} onChange={(phone) => set({ phone })} validate={CUSTOMER_RULES.phone} mask={mask.phone} normalize={normalize.phone} maxLength={24} placeholder="+44 20 7946 0000" showErrors={showErrors} />
        <TextField label="Tax / VAT number" hint="Optional. For business customers." value={c.taxId} onChange={(taxId) => set({ taxId })} validate={CUSTOMER_RULES.taxId} mask={mask.taxId} normalize={normalize.taxId} maxLength={24} showErrors={showErrors} />
      </div>
      <TextField label="Address" rows={2} value={c.address} onChange={(address) => set({ address })} normalize={normalize.multiline} maxLength={400} showErrors={showErrors} />
      <TextField label="Notes" rows={2} value={c.notes} onChange={(notes) => set({ notes })} normalize={normalize.multiline} maxLength={2000} placeholder="Access, pets, preferred times…" showErrors={showErrors} />
      {duplicate && (
        <p className="small warn-text" role="status">
          A customer with this {duplicate.email && duplicate.email.toLowerCase() === c.email.trim().toLowerCase() ? 'email' : 'name'} already exists: {duplicate.name}.
        </p>
      )}
      <p className="hint">Customer details are stored in your account. Before any AI step they are replaced with placeholders.</p>
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            submit(errors, root.current, () => {
              customers.save({ ...c, name: normalize.name(c.name), email: normalize.email(c.email), phone: normalize.phone(c.phone), taxId: normalize.taxId(c.taxId), updatedAt: nowMs() });
              toast(initial.name ? 'Customer updated' : 'Customer added');
              onClose();
            })
          }
        >
          Save customer
        </button>
      </div>
    </div>
  );
}

export function Customers() {
  const { jobs } = useStore();
  const records = customers.use().items;
  const invoiceList = invoices.use().items;
  const money = useMoney();
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const rows = buildRows(records, jobs, invoiceList);

  return (
    <>
      <PageHead
        title="Customers"
        sub={`${rows.length} customer${rows.length === 1 ? '' : 's'}. Details are stored in your account and replaced with placeholders before any AI step.`}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing(newCustomer())}>
            <Plus aria-hidden="true" /> New customer
          </button>
        }
      />
      <section className="card card-flush">
        {rows.length === 0 ? (
          <Empty icon={Users} title="No customers yet" action={<button type="button" className="btn btn-ghost" onClick={() => setEditing(newCustomer())}>Add a customer</button>}>
            Add customers here, or type a customer on a job and they appear automatically.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Address</th>
                  <th scope="col" className="num">
                    Jobs
                  </th>
                  <th scope="col" className="num">
                    Billed
                  </th>
                  <th scope="col" className="num">
                    Owed
                  </th>
                  <th scope="col">Last activity</th>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const b = balances(r.invoices, now);
                  return (
                    <tr key={r.key} {...rowOpen(() => navigate(paths.customer(r.key)))}>
                      <td>
                        <div className="row">
                          <Avatar name={r.name || r.email} />
                          <div style={{ minWidth: 0 }}>
                            <Link to={paths.customer(r.key)}>{r.name || r.email || 'Unnamed customer'}</Link>
                            <div className="tiny faint">
                              {r.company || r.email}
                              {!r.record && ' · from a job, not saved'}
                              {r.record?.demo && ' · sample'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="muted" data-label="Address">
                        {r.address || '–'}
                      </td>
                      <td className="num" data-label="Jobs">
                        {r.jobs.length}
                      </td>
                      <td className="num" data-label="Billed">
                        {b.billed ? money(b.billed) : '–'}
                      </td>
                      <td className={`num ${b.overdue ? 'bad-text' : ''}`} data-label="Owed">
                        {b.owed ? money(b.owed) : '–'}
                      </td>
                      <td className="muted nowrap" data-label="Last activity">
                        {r.lastVisit ? relativeTime(r.lastVisit, now) : '–'}
                      </td>
                      <OpenCell to={paths.customer(r.key)} label={r.name || 'customer'} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <CustomerDialog open={editing !== null} initial={editing} onClose={() => setEditing(null)} />
    </>
  );
}

export function CustomerPage({ ckey }: { ckey: string }) {
  const { jobs, pendingIds, ready } = useStore();
  const records = customers.use().items;
  const invoiceList = invoices.use().items;
  const settings = useSettings();
  const money = useMoney();
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [confirm, setConfirm] = useState(false);
  const row = buildRows(records, jobs, invoiceList).find((r) => r.key === ckey);
  if (!row)
    return ready ? (
      <Empty as="h1" icon={Users} title="Customer not found" action={<Link to={paths.customers} className="btn btn-ghost">All customers</Link>} />
    ) : (
      <p className="muted">Loading…</p>
    );
  const b = balances(row.invoices, now);
  // Customers referenced by jobs or invoices are part of the books and are never deleted.
  const blocker = row.record ? customerUsage(row.record, row.jobs.map(() => ({ customerId: row.record?.id })), row.invoices.map(() => ({ customerId: row.record?.id }))).blocker : '';
  const equipment = equipmentFrom(row.jobs);
  const asCustomer = { name: row.name, address: row.address, email: row.email, phone: row.phone };

  const save = () => {
    const rec = { ...newCustomer(), name: row.name, email: row.email, phone: row.phone, address: row.address };
    customers.save(rec);
    toast('Saved as a customer');
    navigate(paths.customer(rec.id), { replace: true });
  };

  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to={paths.customers}>Customers</Link>
            <span aria-hidden="true">/</span>
          </>
        }
        title={row.name || row.email || 'Customer'}
        sub={`${row.jobs.length} job${row.jobs.length === 1 ? '' : 's'} · ${row.invoices.length} invoice${row.invoices.length === 1 ? '' : 's'}${row.company ? ` · ${row.company}` : ''}`}
        actions={
          <>
            {row.record ? (
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(row.record ?? null)}>
                <Pencil aria-hidden="true" /> Edit
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={save}>
                Save as customer
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                createBlankJob(settings.defaultLanguage, asCustomer);
              }}
            >
              <Plus aria-hidden="true" /> New job
            </button>
          </>
        }
      />
      <div className="grid grid-3" style={{ marginBottom: 'var(--gap)' }}>
        <div className="card stat">
          <div className="stat-top">Billed</div>
          <div className="stat-value">{money(b.billed)}</div>
        </div>
        <div className="card stat">
          <div className="stat-top">Paid</div>
          <div className="stat-value">{money(b.billed - b.owed)}</div>
        </div>
        <div className={`card stat ${b.overdue ? 'alert' : ''}`}>
          <div className="stat-top">Owed</div>
          <div className="stat-value">{money(b.owed)}</div>
          {b.overdue > 0 && <div className="stat-note">{money(b.overdue)} overdue</div>}
        </div>
      </div>
      <div className="split">
        <div className="stack">
          <section className="card card-flush" aria-labelledby="ch-h">
            <div className="card-head">
              <h2 id="ch-h">Jobs</h2>
            </div>
            {row.jobs.length ? (
              <ul className="rows">
                {row.jobs.map((j) => (
                  <li key={j.id}>
                    <JobRow job={j} pending={pendingIds.has(j.id)} showCustomer={false} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small" style={{ padding: '0 var(--pad) var(--pad)' }}>
                No jobs yet.
              </p>
            )}
          </section>
          <section className="card card-flush" aria-labelledby="ci-h">
            <div className="card-head">
              <h2 id="ci-h">Invoices</h2>
            </div>
            {row.invoices.length ? (
              <ul className="rows">
                {row.invoices.map((i) => (
                  <li key={i.id}>
                    <Link to={paths.invoice(i.id)} className="row-link">
                      <span className="row-title">
                        <ReceiptText aria-hidden="true" style={{ width: 15, height: 15, verticalAlign: -2 }} /> {i.number}
                      </span>
                      <span className="row-sub">
                        <InvoiceStatusChip invoice={i} now={now} />
                        <span className="dotsep">{formatDateTime(i.issueDate)}</span>
                      </span>
                      <span className="row-side num">{money(invoiceTotals(i).totalCents)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small" style={{ padding: '0 var(--pad) var(--pad)' }}>
                No invoices yet. Create one from a signed-off job.
              </p>
            )}
          </section>
        </div>
        <aside>
          <section className="card">
            <h2>Contact</h2>
            <ul className="rows small">
              {row.address && (
                <li className="row" style={{ padding: '8px 0' }}>
                  <MapPin aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" /> {row.address}
                </li>
              )}
              {row.email && (
                <li className="row" style={{ padding: '8px 0' }}>
                  <Mail aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" />
                  <a href={`mailto:${row.email}`}>{row.email}</a>
                </li>
              )}
              {row.phone && (
                <li className="row" style={{ padding: '8px 0' }}>
                  <Phone aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" />
                  <a href={`tel:${row.phone.replaceAll(' ', '')}`}>{row.phone}</a>
                </li>
              )}
            </ul>
            {row.record?.taxId && <p className="small muted">Tax number: {row.record.taxId}</p>}
            {row.record?.notes && <p className="small">{row.record.notes}</p>}
            {row.record &&
              (blocker ? (
                <p className="tiny faint">{blocker}</p>
              ) : (
                <button type="button" className="btn btn-danger-quiet btn-sm" onClick={() => setConfirm(true)}>
                  <Trash2 aria-hidden="true" /> Delete customer
                </button>
              ))}
          </section>
          {equipment.length > 0 && (
            <section className="card">
              <h2>Equipment on site</h2>
              {equipment.map((e) => (
                <div key={e.key} className="stack-sm">
                  <strong>{e.label}</strong>
                  {e.nameplate?.serial_number && <span className="mono small muted">S/N {e.nameplate.serial_number}</span>}
                  <span className="tiny faint">{e.nextServiceDue ? `Next service ${new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(e.nextServiceDue)}` : 'Not serviced yet'}</span>
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>
      <CustomerDialog open={editing !== null} initial={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this customer?"
        body="The customer has no jobs or invoices. You can undo this for a few seconds afterwards."
        confirmLabel="Delete customer"
        onConfirm={() => {
          const rec = row.record;
          if (!rec) return;
          customers.remove(rec.id);
          navigate(paths.customers, { replace: true });
          toast(`${rec.name} deleted`, { action: { label: 'Undo', run: () => customers.restore(rec) } });
        }}
      />
    </>
  );
}

