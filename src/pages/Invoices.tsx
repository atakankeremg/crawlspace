import { useRef, useState } from 'react';
import { Ban, CircleCheck, Copy, Mail, Plus, Printer, ReceiptText, Send, Share2, Sparkles, Trash2, TriangleAlert, Wallet } from 'lucide-react';
import { InvoiceDocument } from '../components/Documents';
import { emailDocument, invoiceEmailText, shareDocument } from '../lib/documents';
import { usePrintDocument } from '../lib/print';
import { fromIso, isoDate, nowMs } from '../lib/dates';
import { aiInvoiceFromJob, customerForJob, invoiceFromJob } from '../lib/billing';
import { errorText } from '../lib/errors';
import { jobTitle, relativeTime } from '../lib/insights';
import { invoiceState, invoiceTotals, lineTotal, nextInvoiceNumber, type InvoiceState } from '../lib/money';
import { customers, invoices, newId } from '../lib/records';
import { navigate, paths } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useStore } from '../lib/store';
import type { Invoice, InvoiceLine, InvoiceLineKind, Job, PaymentMethod } from '../lib/types';
import { useMoney } from '../lib/use-money';
import { ConfirmDialog, Dialog, DialogHead, Empty, Link, OpenCell, PageHead, Stat, WhereBadge } from '../ui/primitives';
import { rowOpen } from '../lib/row';
import { toast } from '../ui/toast';
import { DateField, MoneyField, NumberField, TextField } from '../ui/fields';
import { useSubmit } from '../lib/use-submit';
import { normalize, rule } from '../lib/validate';
import { CUSTOMER_RULES } from '../lib/form-rules';

const DAY = 24 * 3600 * 1000;

const STATE_LABEL: Record<InvoiceState, string> = { draft: 'Draft', due: 'Unpaid', overdue: 'Overdue', paid: 'Paid', void: 'Void' };

export function InvoiceStatusChip({ invoice, now }: { invoice: Invoice; now: number }) {
  const s = invoiceState(invoice, now);
  const late = s === 'overdue' ? Math.floor((now - invoice.dueDate) / DAY) : 0;
  return (
    <span className={`status status-inv-${s}`}>
      {s === 'paid' && <CircleCheck aria-hidden="true" />}
      {s === 'overdue' && <TriangleAlert aria-hidden="true" />}
      {STATE_LABEL[s]}
      {late > 0 && ` · ${late} d`}
    </span>
  );
}

const FILTERS: { id: string; label: string; test: (s: InvoiceState) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'draft', label: 'Drafts', test: (s) => s === 'draft' },
  { id: 'unpaid', label: 'Unpaid', test: (s) => s === 'due' || s === 'overdue' },
  { id: 'overdue', label: 'Overdue', test: (s) => s === 'overdue' },
  { id: 'paid', label: 'Paid', test: (s) => s === 'paid' },
];

export function Invoices({ status }: { status: string }) {
  const list = invoices.use().items;
  const { jobs } = useStore();
  const money = useMoney();
  const [now] = useState(() => nowMs());
  const [creating, setCreating] = useState(false);
  const filter = FILTERS.find((f) => f.id === status) ?? FILTERS[0];
  const shown = list.filter((i) => filter.test(invoiceState(i, now)));
  const monthStart = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime();
  let outstanding = 0;
  let overdue = 0;
  let paidMonth = 0;
  for (const i of list) {
    const s = invoiceState(i, now);
    const t = invoiceTotals(i).totalCents;
    if (s === 'due' || s === 'overdue') outstanding += t;
    if (s === 'overdue') overdue += t;
    if (s === 'paid' && (i.paidAt ?? 0) >= monthStart) paidMonth += t;
  }
  const drafts = list.filter((i) => i.status === 'draft').length;
  const toBill = jobs.filter((j) => j.signedOff && !list.some((i) => i.jobId === j.id && i.status !== 'void')).length;

  return (
    <>
      <PageHead
        title="Invoices"
        sub="Bill signed-off jobs, send them by email, and record payments. Paid invoices print as receipts."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" /> New invoice
          </button>
        }
      />
      <div className="grid grid-4" style={{ marginBottom: 'var(--gap)' }}>
        <Stat icon={Wallet} label="Outstanding" value={money(outstanding)} note="Sent, not yet paid" to={paths.invoices('unpaid')} />
        <Stat icon={TriangleAlert} label="Overdue" value={money(overdue)} note="Past the due date" alert={overdue > 0} to={paths.invoices('overdue')} />
        <Stat icon={CircleCheck} label="Paid this month" value={money(paidMonth)} note="Including tax" to={paths.invoices('paid')} />
        <Stat icon={ReceiptText} label="Ready to bill" value={toBill} note={`${drafts} draft${drafts === 1 ? '' : 's'}`} />
      </div>
      <section className="card card-flush">
        <div className="card-head">
          <div className="chips" role="group" aria-label="Filter invoices">
            {FILTERS.map((f) => (
              <Link key={f.id} to={paths.invoices(f.id)} className={`chip ${f.id === filter.id ? 'chip-on' : ''}`} aria-current={f.id === filter.id ? 'page' : undefined}>
                {f.label}
                <span className="count">{list.filter((i) => f.test(invoiceState(i, now))).length}</span>
              </Link>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <Empty icon={ReceiptText} title={list.length ? 'No invoices in this view' : 'No invoices yet'} action={<button type="button" className="btn btn-ghost" onClick={() => setCreating(true)}>Create an invoice</button>}>
            {list.length ? 'Try another filter.' : 'Sign off a job, then bill it here in two taps. AI can write the line descriptions for you.'}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Number</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Issued</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">
                    Total
                  </th>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.id} {...rowOpen(() => navigate(paths.invoice(i.id)))}>
                    <td className="mono nowrap">
                      <Link to={paths.invoice(i.id)}>{i.number}</Link>
                    </td>
                    <td data-label="Customer">
                      {i.customer.name || '–'}
                      {i.demo && <span className="tiny faint"> · sample</span>}
                    </td>
                    <td className="muted nowrap" data-label="Issued">
                      {new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(i.issueDate)}
                    </td>
                    <td data-label="Status">
                      <InvoiceStatusChip invoice={i} now={now} />
                    </td>
                    <td className="num" data-label="Total">
                      {money(invoiceTotals(i).totalCents)}
                    </td>
                    <OpenCell to={paths.invoice(i.id)} label={`invoice ${i.number}`} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <NewInvoiceDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

/** Starts an invoice from a signed-off job (with or without AI) or from scratch. */
export function NewInvoiceDialog({ open, onClose, job }: { open: boolean; onClose: () => void; job?: Job }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-inv-h" wide>
      {open && <NewInvoiceBody onClose={onClose} only={job} />}
    </Dialog>
  );
}

function NewInvoiceBody({ onClose, only }: { onClose: () => void; only?: Job }) {
  const { jobs } = useStore();
  const settings = useSettings();
  const list = invoices.use().items;
  const customerList = customers.use().items;
  const money = useMoney();
  const [busy, setBusy] = useState<string | null>(null);
  const billable = only ? [only] : jobs.filter((j) => j.signedOff && !list.some((i) => i.jobId === j.id && i.status !== 'void'));

  const create = async (job: Job, withAi: boolean) => {
    setBusy(job.id);
    try {
      const inv = withAi ? await aiInvoiceFromJob(job, settings.business, list, customerList) : invoiceFromJob(job, settings.business, list, customerList);
      invoices.save(inv);
      onClose();
      navigate(paths.invoice(inv.id));
      const e = inv.ledger[0];
      toast(withAi ? `Invoice ${inv.number} drafted ${e?.where === 'on_device' ? 'on this device' : 'with cloud Gemini'}. Check the prices before sending.` : `Invoice ${inv.number} created`);
    } catch (e) {
      toast(`${errorText(e)} A draft was created from your rates instead.`, { kind: 'error' });
      const inv = invoiceFromJob(job, settings.business, list, customerList);
      invoices.save(inv);
      onClose();
      navigate(paths.invoice(inv.id));
    } finally {
      setBusy(null);
    }
  };

  const blank = () => {
    const now = nowMs();
    const inv: Invoice = {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      number: nextInvoiceNumber(
        list.map((i) => i.number),
        settings.business.invoicePrefix,
      ),
      issueDate: now,
      dueDate: now + settings.business.paymentTermsDays * DAY,
      customer: { name: '', address: '', email: '', phone: '' },
      lines: [{ kind: 'labour', description: 'Labour', qty: 1, unitCents: settings.business.labourRateCents }],
      taxRate: settings.business.taxRate,
      notes: settings.business.paymentDetails ? `Payment details: ${settings.business.paymentDetails}` : 'Thank you for your business.',
      status: 'draft',
      ledger: [],
    };
    invoices.save(inv);
    onClose();
    navigate(paths.invoice(inv.id));
  };

  return (
    <>
      <DialogHead id="new-inv-h" title={only ? `Invoice: ${jobTitle(only)}` : 'New invoice'} onClose={onClose} />
      <p className="muted small">
        Lines start from your call-out fee, labour rate ({money(settings.business.labourRateCents)}/h) and the parts in the report. With AI, Gemini writes customer-facing descriptions and estimates time on site; it never sets prices. Customer details are masked before the model sees the report.
      </p>
      {billable.length === 0 ? (
        <p className="small">No signed-off jobs are waiting to be billed.</p>
      ) : (
        <ul className="rows bordered">
          {billable.map((j) => {
            const c = customerForJob(j, customerList);
            return (
              <li key={j.id} className="row" style={{ padding: '10px 0', gap: 10, flexWrap: 'wrap' }}>
                <div className="grow" style={{ minWidth: 180 }}>
                  <strong>{jobTitle(j)}</strong>
                  <div className="tiny faint">
                    {c?.name ?? j.customer.name ?? 'No customer'} · {j.report?.parts.length ?? 0} part{j.report?.parts.length === 1 ? '' : 's'}
                    {j.labourHours ? ` · ${j.labourHours} h` : ''}
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void create(j, false)}>
                  From rates
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null || !j.report} onClick={() => void create(j, true)}>
                  <Sparkles aria-hidden="true" /> {busy === j.id ? 'Drafting…' : 'Draft with AI'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!only && (
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={blank}>
            Blank invoice
          </button>
        </div>
      )}
    </>
  );
}

const KIND_LABEL: Record<InvoiceLineKind, string> = { labour: 'Labour', part: 'Part', callout: 'Call-out', other: 'Other' };

export function LinesEditor<L extends { description: string; qty: number; unitCents: number; kind?: InvoiceLineKind }>({
  lines,
  onChange,
  withKind,
  blank,
  currency,
  showErrors,
}: {
  lines: L[];
  onChange: (lines: L[]) => void;
  withKind?: boolean;
  blank: L;
  currency: string;
  showErrors?: boolean;
}) {
  const money = useMoney();
  const set = (i: number, patch: Partial<L>) => onChange(lines.with(i, { ...lines[i], ...patch }));
  return (
    <div className="lines-editor">
      <div className="table-wrap">
        <table className="table table-edit">
          <thead>
            <tr>
              {withKind && <th scope="col">Type</th>}
              <th scope="col">Description</th>
              <th scope="col" className="num">
                Qty
              </th>
              <th scope="col" className="num">
                Unit price
              </th>
              <th scope="col" className="num">
                Amount
              </th>
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const descError = showErrors && !l.description.trim();
              return (
                <tr key={i}>
                  {withKind && (
                    <td>
                      <select className="select" aria-label={`Line ${i + 1} type`} value={l.kind} onChange={(e) => set(i, { kind: e.target.value as InvoiceLineKind } as Partial<L>)}>
                        {Object.entries(KIND_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td>
                    <input
                      className="input"
                      aria-label={`Line ${i + 1} description`}
                      aria-invalid={descError || undefined}
                      placeholder={descError ? 'Describe this line' : undefined}
                      value={l.description}
                      maxLength={200}
                      onChange={(e) => set(i, { description: e.target.value } as Partial<L>)}
                      onBlur={(e) => {
                        const tidy = normalize.name(e.target.value);
                        if (tidy !== l.description) set(i, { description: tidy } as Partial<L>);
                      }}
                    />
                  </td>
                  <td className="num">
                    <NumberField bare label={`Line ${i + 1} quantity`} value={l.qty} min={0.01} max={10000} showErrors={showErrors} suffix={l.kind === 'labour' ? 'h' : undefined} onChange={(qty) => set(i, { qty: qty ?? 0 } as Partial<L>)} />
                  </td>
                  <td className="num">
                    <MoneyField bare label={`Line ${i + 1} unit price`} currency={currency} cents={l.unitCents} allowZero maxCents={10_000_000} showErrors={showErrors} onChange={(unitCents) => set(i, { unitCents } as Partial<L>)} />
                  </td>
                  <td className="num nowrap">{money(lineTotal(l))}</td>
                  <td>
                    <button type="button" className="icon-btn" aria-label={`Remove line ${i + 1}`} onClick={() => onChange(lines.filter((_, j) => j !== i))} disabled={lines.length === 1}>
                      <Trash2 />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...lines, { ...blank }])} disabled={lines.length >= 60}>
        <Plus aria-hidden="true" /> Add line
      </button>
    </div>
  );
}

const METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'card', label: 'Card' },
  { id: 'cash', label: 'Cash' },
  { id: 'other', label: 'Other' },
];

export function InvoicePage({ id }: { id: string }) {
  const { items, ready } = invoices.use();
  const { jobs } = useStore();
  const settings = useSettings();
  const money = useMoney();
  const [now] = useState(() => nowMs());
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [paidOn, setPaidOn] = useState(() => isoDate(nowMs()));
  const [confirm, setConfirm] = useState<'void' | 'delete' | null>(null);
  const [printEl, print] = usePrintDocument();
  const { showErrors, submit } = useSubmit();
  const [wantEmail, setWantEmail] = useState(false);
  const editRoot = useRef<HTMLElement>(null);
  const inv = items.find((i) => i.id === id);
  if (!inv)
    return ready ? (
      <Empty as="h1" icon={ReceiptText} title="Invoice not found" action={<Link to={paths.invoices()} className="btn btn-ghost">All invoices</Link>} />
    ) : (
      <p className="muted">Loading…</p>
    );
  const job = jobs.find((j) => j.id === inv.jobId);
  const draft = inv.status === 'draft';
  const t = invoiceTotals(inv);
  const update = (patch: Partial<Invoice>) => invoices.save({ ...inv, ...patch, updatedAt: nowMs() });
  const ai = inv.ledger.find((e) => e.step === 'invoice_lines');
  const doc = <InvoiceDocument invoice={inv} settings={settings} job={job} />;
  const docTitle = `${inv.status === 'paid' ? 'Receipt' : 'Invoice'} ${inv.number}`;

  const dueRule = rule.date({ notBefore: inv.issueDate - DAY / 2, beforeLabel: 'The due date cannot be before the issue date.' });
  const unpriced = inv.lines.filter((l) => l.unitCents <= 0).length;
  // Everything an issued invoice must have; checked before it is sent or marked as sent.
  const issueErrors = (withEmail: boolean) => [
    CUSTOMER_RULES.name(inv.customer.name),
    withEmail ? rule.email(true)(inv.customer.email) : CUSTOMER_RULES.email(inv.customer.email),
    rule.date()(isoDate(inv.issueDate)),
    dueRule(isoDate(inv.dueDate)),
    ...inv.lines.map((l) => (l.description.trim() ? '' : 'Describe each line.')),
    ...inv.lines.map((l) => (l.qty > 0 ? '' : 'Quantities must be more than 0.')),
    unpriced ? 'Price every line.' : '',
    t.totalCents > 0 ? '' : 'The invoice total is zero.',
  ];
  const issue = (withEmail: boolean) => {
    setWantEmail(withEmail);
    submit(issueErrors(withEmail), editRoot.current, () => {
      if (withEmail) {
        const { subject, body } = invoiceEmailText({ ...inv, status: 'sent' }, settings, job);
        emailDocument(inv.customer.email, subject, body);
      }
      const before = inv;
      update({ status: 'sent', sentAt: nowMs() });
      toast(withEmail ? `${inv.number} opened in your email app and marked as sent` : `${inv.number} marked as sent`, {
        action: { label: 'Undo', run: () => invoices.save({ ...before, updatedAt: nowMs() }) },
      });
    });
  };
  const email = () => {
    if (draft) return issue(true);
    if (rule.email(true)(inv.customer.email)) {
      toast('This invoice has no valid customer email. Use Share or print it instead.', { kind: 'error' });
      return;
    }
    const { subject, body } = invoiceEmailText(inv, settings, job);
    emailDocument(inv.customer.email, subject, body);
  };
  const share = async () => {
    const { subject, body } = invoiceEmailText(inv, settings, job);
    if (!(await shareDocument(subject, body))) {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      toast('Invoice text copied');
    }
  };

  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to={paths.invoices()}>Invoices</Link>
            <span aria-hidden="true">/</span>
          </>
        }
        title={`${inv.status === 'paid' ? 'Receipt' : 'Invoice'} ${inv.number}`}
        sub={
          <span className="row-wrap" style={{ gap: 8 }}>
            <InvoiceStatusChip invoice={inv} now={now} />
            <span>
              {money(t.totalCents)} · {inv.customer.name || 'No customer yet'}
            </span>
            {inv.sentAt && <span className="faint">sent {relativeTime(inv.sentAt, now)}</span>}
          </span>
        }
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => print(doc, docTitle)}>
              <Printer aria-hidden="true" /> Print / PDF
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void share()}>
              {'share' in navigator ? <Share2 aria-hidden="true" /> : <Copy aria-hidden="true" />} Share
            </button>
            {draft && (
              <button type="button" className="btn btn-primary" onClick={email}>
                <Send aria-hidden="true" /> Email &amp; mark sent
              </button>
            )}
            {inv.status === 'sent' && (
              <>
                <button type="button" className="btn btn-ghost" onClick={email}>
                  <Mail aria-hidden="true" /> {invoiceState(inv, now) === 'overdue' ? 'Send reminder' : 'Email again'}
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setPaying(true)}>
                  <CircleCheck aria-hidden="true" /> Record payment
                </button>
              </>
            )}
            {inv.status === 'paid' && (
              <button type="button" className="btn btn-primary" onClick={email}>
                <Mail aria-hidden="true" /> Email receipt
              </button>
            )}
          </>
        }
      />

      {ai && (
        <p className="ai-note small no-print">
          <Sparkles aria-hidden="true" /> Line descriptions and labour time drafted by AI <WhereBadge where={ai.where} engine={ai.engine} /> from the masked report. Prices come from your rates and earlier invoices.
        </p>
      )}

      <div className="split">
        <div className="stack">
          {draft && (
            <section className="card" aria-labelledby="inv-edit-h" ref={editRoot}>
              <h2 id="inv-edit-h">Edit draft</h2>
              <div className="form-grid">
                <TextField label="Customer name" required value={inv.customer.name} maxLength={200} validate={CUSTOMER_RULES.name} normalize={normalize.name} showErrors={showErrors} onChange={(name) => update({ customer: { ...inv.customer, name } })} />
                <TextField label="Customer email" type="email" inputMode="email" value={inv.customer.email} maxLength={254} validate={wantEmail ? rule.email(true) : CUSTOMER_RULES.email} normalize={normalize.email} showErrors={showErrors} hint="Needed to email the invoice." onChange={(email) => update({ customer: { ...inv.customer, email } })} />
                <DateField
                  label="Issue date"
                  required
                  value={isoDate(inv.issueDate)}
                  validate={rule.date()}
                  showErrors={showErrors}
                  onChange={(v) => v && update({ issueDate: fromIso(v), dueDate: fromIso(v) + settings.business.paymentTermsDays * DAY })}
                />
                <DateField label="Due date" required value={isoDate(inv.dueDate)} min={isoDate(inv.issueDate)} validate={dueRule} showErrors={showErrors} onChange={(v) => v && update({ dueDate: fromIso(v) })} />
              </div>
              <TextField label="Customer address" rows={2} value={inv.customer.address} maxLength={400} normalize={normalize.multiline} showErrors={showErrors} onChange={(address) => update({ customer: { ...inv.customer, address } })} />
              <LinesEditor<InvoiceLine> lines={inv.lines} withKind currency={settings.business.currency} showErrors={showErrors} onChange={(lines) => update({ lines })} blank={{ kind: 'part', description: '', qty: 1, unitCents: 0 }} />
              {unpriced > 0 && (
                <p className={`small ${showErrors ? 'field-error' : 'warn-text'}`} role={showErrors ? 'alert' : undefined}>
                  <TriangleAlert aria-hidden="true" style={{ width: 14, height: 14, verticalAlign: -2 }} /> {unpriced} line{unpriced === 1 ? ' has' : 's have'} no price yet. Prices you enter are remembered for the next invoice.
                </p>
              )}
              {showErrors && t.totalCents <= 0 && (
                <p className="field-error" role="alert">
                  The invoice total is zero. Add a priced line.
                </p>
              )}
              <div className="field-narrow">
                <NumberField label={`${settings.business.taxLabel} rate`} suffix="%" value={inv.taxRate} min={0} max={50} required showErrors={showErrors} onChange={(v) => update({ taxRate: Math.min(50, Math.max(0, v ?? 0)) })} />
              </div>
              <TextField label="Notes on the invoice" rows={2} value={inv.notes} maxLength={2000} normalize={normalize.multiline} onChange={(notes) => update({ notes })} />
              <div className="row-wrap">
                <button type="button" className="btn btn-ghost" onClick={() => issue(false)}>
                  Mark as sent without email
                </button>
                <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirm('delete')}>
                  <Trash2 aria-hidden="true" /> Delete draft
                </button>
              </div>
            </section>
          )}
          <section className="card doc-preview" aria-label="Document preview">
            {doc}
          </section>
        </div>
        <aside>
          <section className="card">
            <h2>Summary</h2>
            <dl className="kv kv-rows">
              <div>
                <dt>Subtotal</dt>
                <dd>{money(t.netCents)}</dd>
              </div>
              <div>
                <dt>
                  {settings.business.taxLabel} {inv.taxRate}%
                </dt>
                <dd>{money(t.taxCents)}</dd>
              </div>
              <div>
                <dt>
                  <strong>Total</strong>
                </dt>
                <dd>
                  <strong>{money(t.totalCents)}</strong>
                </dd>
              </div>
              <div>
                <dt>Due</dt>
                <dd>{new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(inv.dueDate)}</dd>
              </div>
              {inv.paidAt && (
                <div>
                  <dt>Paid</dt>
                  <dd>
                    {new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(inv.paidAt)}
                    {inv.paymentMethod && ` · ${METHODS.find((m) => m.id === inv.paymentMethod)?.label}`}
                  </dd>
                </div>
              )}
            </dl>
            {job && (
              <p className="small">
                Job: <Link to={paths.job(job.id)}>{jobTitle(job)}</Link>
              </p>
            )}
            {inv.status === 'paid' && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => update({ status: 'sent', paidAt: undefined, paymentMethod: undefined })}>
                Undo payment
              </button>
            )}
            {(inv.status === 'sent' || inv.status === 'paid') && (
              <button type="button" className="btn btn-danger-quiet btn-sm" onClick={() => setConfirm('void')}>
                <Ban aria-hidden="true" /> Void invoice
              </button>
            )}
          </section>
        </aside>
      </div>

      <Dialog open={paying} onClose={() => setPaying(false)} labelledBy="pay-h">
        <DialogHead id="pay-h" title="Record payment" onClose={() => setPaying(false)} />
        <p className="small muted">
          {money(t.totalCents)} from {inv.customer.name || 'the customer'} for {inv.number}.
        </p>
        <DateField
          label="Payment received on"
          required
          value={paidOn}
          max={isoDate(now)}
          validate={rule.date({ notAfter: now + DAY, afterLabel: 'A payment cannot be in the future.', notBefore: (inv?.issueDate ?? 0) - DAY, beforeLabel: 'A payment cannot be before the invoice date.' })}
          showErrors
          onChange={setPaidOn}
        />
        <fieldset className="field">
          <legend>Paid by</legend>
          <div className="chips">
            {METHODS.map((m) => (
              <button key={m.id} type="button" className={`chip ${method === m.id ? 'chip-on' : ''}`} aria-pressed={method === m.id} onClick={() => setMethod(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setPaying(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (rule.date({ notAfter: now + DAY, notBefore: inv.issueDate - DAY })(paidOn)) return;
              const before = inv;
              update({ status: 'paid', paidAt: fromIso(paidOn), paymentMethod: method });
              setPaying(false);
              toast(`${inv.number} paid. It now prints as a receipt.`, { action: { label: 'Undo', run: () => invoices.save({ ...before, updatedAt: nowMs() }) } });
            }}
          >
            Mark as paid
          </button>
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'void' ? `Void ${inv.number}?` : `Delete draft ${inv.number}?`}
        body={
          confirm === 'void'
            ? 'This cannot be undone, so the books keep an honest trail. A void invoice stays on record with its number but no longer counts as revenue or money owed. To bill again, create a new invoice.'
            : 'The draft is deleted and its number can be reused. You can undo this for a few seconds afterwards.'
        }
        confirmLabel={confirm === 'void' ? 'Void invoice' : 'Delete draft'}
        onConfirm={() => {
          if (confirm === 'void') {
            update({ status: 'void' });
            toast(`${inv.number} voided`);
          } else {
            const saved = inv;
            invoices.remove(inv.id);
            navigate(paths.invoices(), { replace: true });
            toast(`Draft ${saved.number} deleted`, { action: { label: 'Undo', run: () => invoices.restore(saved) } });
          }
        }}
      />
      {printEl}
    </>
  );
}
