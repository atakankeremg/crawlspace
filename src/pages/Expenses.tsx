import { useRef, useState } from 'react';
import { Camera, CircleAlert, Plus, Receipt, Sparkles, Trash2, Truck, Wallet } from 'lucide-react';
import { HBars } from '../components/Charts';
import { expenseFromReceipt, matchSupplier } from '../lib/billing';
import { errorText } from '../lib/errors';
import { periodOf, profitAndLoss } from '../lib/finance';
import { jobTitle } from '../lib/insights';
import { EXPENSE_CATEGORIES, expenseTotals } from '../lib/money';
import { expenses, newExpense, newSupplier, suppliers } from '../lib/records';
import { useStore } from '../lib/store';
import type { Expense, ExpenseCategory, ExpenseLine, Supplier } from '../lib/types';
import { useMoney } from '../lib/use-money';
import { ConfirmDialog, Dialog, DialogHead, Empty, OpenCell, PageHead, Stat, WhereBadge } from '../ui/primitives';
import { rowOpen } from '../lib/row';
import { supplierUsage } from '../lib/integrity';
import { toast } from '../ui/toast';
import { DateField, MoneyField, TextField } from '../ui/fields';
import { useSubmit } from '../lib/use-submit';
import { mask, normalize, rule } from '../lib/validate';
import { SUPPLIER_RULES } from '../lib/form-rules';
import { useSettings } from '../lib/settings';
import { LinesEditor } from './Invoices';
import { fromIso, isoDate, nowMs } from '../lib/dates';

const DAY = 24 * 3600 * 1000;
const CATEGORY_LABEL = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.id, c.label])) as Record<ExpenseCategory, string>;
const dateShort = (ts: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(ts);

export function Expenses() {
  const list = expenses.use().items;
  const supplierList = suppliers.use().items;
  const money = useMoney();
  const [now] = useState(() => new Date());
  const [editing, setEditing] = useState<Expense | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cat, setCat] = useState<ExpenseCategory | 'all'>('all');
  const fileRef = useRef<HTMLInputElement>(null);
  const month = profitAndLoss([], list, periodOf('this_month', now));
  const last = profitAndLoss([], list, periodOf('last_month', now));
  const unpaid = list.filter((e) => !e.paid);
  const unpaidCents = unpaid.reduce((n, e) => n + expenseTotals(e).totalCents, 0);
  const shown = cat === 'all' ? list : list.filter((e) => e.category === cat);

  const scan = async (file: File) => {
    setScanning(true);
    try {
      const draft = await expenseFromReceipt(file, supplierList);
      setEditing(draft);
      const e = draft.ledger[0];
      toast(`Receipt read ${e?.where === 'on_device' ? 'on this device' : 'with cloud Gemini'}. Check the figures, then save.`);
    } catch (e) {
      toast(`${errorText(e)} You can enter the receipt by hand.`, { kind: 'error' });
      setEditing(newExpense());
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <PageHead
        title="Expenses"
        sub="Parts, materials, fuel, the van and everything else the business pays for. Costs booked to a job show up in its profit."
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={scanning}>
              <Camera aria-hidden="true" /> {scanning ? 'Reading receipt…' : 'Scan receipt'}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing(newExpense())}>
              <Plus aria-hidden="true" /> Add expense
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void scan(f);
              }}
            />
          </>
        }
      />
      <div className="grid grid-4" style={{ marginBottom: 'var(--gap)' }}>
        <Stat icon={Wallet} label="Spent this month" value={money(month.directCostCents + month.overheadCents)} note={`${month.expenseCount} expense${month.expenseCount === 1 ? '' : 's'}, before tax`} />
        <Stat icon={Wallet} label="Last month" value={money(last.directCostCents + last.overheadCents)} note="Before tax" />
        <Stat icon={CircleAlert} label="Bills to pay" value={money(unpaidCents)} note={`${unpaid.length} unpaid`} alert={unpaid.length > 0} />
        <Stat icon={Receipt} label="Tax on purchases" value={money(month.taxPaidCents)} note="This month, reclaimable if registered" />
      </div>
      <div className="split">
        <section className="card card-flush">
          <div className="card-head">
            <div className="chips" role="group" aria-label="Filter by category">
              <button type="button" className={`chip ${cat === 'all' ? 'chip-on' : ''}`} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>
                All <span className="count">{list.length}</span>
              </button>
              {EXPENSE_CATEGORIES.filter((c) => list.some((e) => e.category === c.id)).map((c) => (
                <button key={c.id} type="button" className={`chip ${cat === c.id ? 'chip-on' : ''}`} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                  {c.label} <span className="count">{list.filter((e) => e.category === c.id).length}</span>
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            list.length === 0 ? (
              <div className="story-row" style={{ padding: 'var(--pad)' }}>
                <figure className="story">
                  <img
                    src="/illustrations/hold-still-720.webp"
                    srcSet="/illustrations/hold-still-720.webp 720w, /illustrations/hold-still-1200.webp 1200w"
                    sizes="(min-width: 900px) 380px, 100vw"
                    width={1200}
                    height={800}
                    alt="At the back of his van, an engineer pins a curling receipt down with his travel mug and one finger while photographing it."
                  />
                </figure>
                <div className="stack-sm">
                  <div className="eyebrow">Hold still</div>
                  <h2>No expenses yet</h2>
                  <p className="muted">Photograph a receipt and Crawlspace picks out the supplier, lines and VAT, on the device when it can. Check the figures, book it to a job, and finish your tea.</p>
                  <div className="row-wrap">
                    <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>
                      <Camera aria-hidden="true" /> Scan a receipt
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <Empty icon={Receipt} title="No expenses in this category" />
            )
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Supplier</th>
                    <th scope="col">Category</th>
                    <th scope="col">Job</th>
                    <th scope="col" className="num">
                      Total
                    </th>
                    <th scope="col">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e) => (
                    <ExpenseRow key={e.id} e={e} onOpen={() => setEditing(e)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside>
          <section className="card">
            <h2>This month by category</h2>
            {month.byCategory.length ? (
              <HBars label="Spending by category this month" bars={month.byCategory.map((c) => ({ key: c.id, label: c.label, value: c.cents, display: money(c.cents) }))} />
            ) : (
              <p className="muted small">Nothing booked this month yet.</p>
            )}
          </section>
        </aside>
      </div>
      <ExpenseDialog expense={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function ExpenseRow({ e, onOpen }: { e: Expense; onOpen: () => void }) {
  const { jobs } = useStore();
  const money = useMoney();
  const job = jobs.find((j) => j.id === e.jobId);
  return (
    <tr {...rowOpen(onOpen)}>
      <td className="nowrap muted">{dateShort(e.date)}</td>
      <td data-label="Supplier">
        <button type="button" className="link-btn" onClick={onOpen}>
          {e.supplierName || 'Expense'}
        </button>
        <div className="tiny faint">
          {e.reference && <span className="mono">{e.reference}</span>}
          {!e.paid && <span className="bad-text"> · unpaid</span>}
          {e.ledger.some((l) => l.step === 'receipt') && ' · read by AI'}
          {e.demo && ' · sample'}
        </div>
      </td>
      <td data-label="Category">{CATEGORY_LABEL[e.category]}</td>
      <td className="muted" data-label="Job">
        {job ? jobTitle(job) : '–'}
      </td>
      <td className="num" data-label="Total">
        {money(expenseTotals(e).totalCents)}
      </td>
      <OpenCell onOpen={onOpen} label={`expense from ${e.supplierName || 'supplier'}`} />
    </tr>
  );
}

export function ExpenseDialog({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  return (
    <Dialog open={expense !== null} onClose={onClose} labelledBy="exp-h" wide>
      {expense && <ExpenseForm key={expense.id} initial={expense} onClose={onClose} />}
    </Dialog>
  );
}

function ExpenseForm({ initial, onClose }: { initial: Expense; onClose: () => void }) {
  const { jobs } = useStore();
  const supplierList = suppliers.use().items;
  const existing = expenses.use().items.some((x) => x.id === initial.id);
  const currency = useSettings().business.currency;
  const money = useMoney();
  const [e, setE] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [today] = useState(() => nowMs());
  const { showErrors, submit } = useSubmit();
  const root = useRef<HTMLDivElement>(null);
  const t = expenseTotals(e);
  const ai = e.ledger.find((l) => l.step === 'receipt');
  const recentJobs = jobs.filter((j) => j.report || j.signedOff).slice(0, 40);
  const dateRule = rule.date({ notAfter: today + DAY, afterLabel: 'A receipt cannot be dated in the future.' });
  const taxError = t.netCents > 0 && e.taxCents > t.netCents ? 'Tax cannot be more than the net amount.' : '';
  const errors = [
    rule.name('the supplier name')(e.supplierName),
    dateRule(isoDate(e.date)),
    ...e.lines.map((l) => (l.description.trim() ? '' : 'Describe each line.')),
    ...e.lines.map((l) => (l.qty > 0 ? '' : 'Quantities must be more than 0.')),
    t.netCents > 0 ? '' : 'Enter at least one amount.',
    taxError,
  ];

  const save = () => {
    let supplierId = e.supplierId;
    const name = normalize.name(e.supplierName);
    // Typed a new supplier name: keep the supplier list in step so totals per supplier work.
    if (!supplierList.some((s) => s.id === supplierId)) {
      const known = matchSupplier(name, supplierList);
      if (known) supplierId = known.id;
      else {
        const s: Supplier = { ...newSupplier(), name, category: e.category };
        suppliers.save(s);
        supplierId = s.id;
      }
    }
    expenses.save({ ...e, supplierName: name, supplierId, reference: e.reference.trim(), notes: e.notes.trim(), updatedAt: nowMs() });
    toast(existing ? 'Expense updated' : 'Expense saved');
    onClose();
  };

  return (
    <div ref={root}>
      <DialogHead id="exp-h" title={existing ? 'Expense' : 'New expense'} onClose={onClose} />
      {ai && (
        <p className="ai-note small">
          <Sparkles aria-hidden="true" /> Read from the receipt photo <WhereBadge where={ai.where} engine={ai.engine} />. Check each figure before saving.
        </p>
      )}
      <div className="expense-form">
        <div className="stack">
          <div className="form-grid">
            <TextField
              label="Supplier"
              required
              list="supplier-names"
              value={e.supplierName}
              maxLength={200}
              validate={rule.name('the supplier name')}
              normalize={normalize.name}
              showErrors={showErrors}
              hint={e.supplierName && !supplierList.some((s) => s.name === e.supplierName) ? 'New supplier: it is added to your supplier list when you save.' : undefined}
              onChange={(v) => {
                const s = supplierList.find((x) => x.name === v);
                setE((cur) => ({ ...cur, supplierName: v, supplierId: s?.id, category: s?.category ?? cur.category }));
              }}
            />
            <datalist id="supplier-names">
              {supplierList.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
            <DateField label="Receipt date" required value={isoDate(e.date)} max={isoDate(today)} validate={dateRule} showErrors={showErrors} onChange={(v) => v && setE((cur) => ({ ...cur, date: fromIso(v) }))} />
            <label className="field">
              Category
              <select className="select" value={e.category} onChange={(ev) => setE((cur) => ({ ...cur, category: ev.target.value as ExpenseCategory }))}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <TextField label="Receipt / bill number" value={e.reference} maxLength={120} mask={mask.text} normalize={normalize.text} onChange={(reference) => setE((cur) => ({ ...cur, reference }))} />
          </div>
          <LinesEditor<ExpenseLine> lines={e.lines} currency={currency} showErrors={showErrors} onChange={(lines) => setE((cur) => ({ ...cur, lines }))} blank={{ description: '', qty: 1, unitCents: 0 }} />
          <div className="form-grid">
            <div className="stack-sm">
              <MoneyField label="Tax on this receipt" currency={currency} cents={e.taxCents} allowZero showErrors={showErrors} hint={t.netCents > 0 ? `${Math.round((e.taxCents / t.netCents) * 1000) / 10}% of the net amount` : undefined} onChange={(taxCents) => setE((cur) => ({ ...cur, taxCents }))} />
              {taxError && showErrors && (
                <span className="field-error" role="alert">
                  {taxError}
                </span>
              )}
            </div>
            <label className="field">
              Booked to job
              <select className="select" value={e.jobId ?? ''} onChange={(ev) => setE((cur) => ({ ...cur, jobId: ev.target.value || undefined }))}>
                <option value="">Not linked to a job (overhead)</option>
                {recentJobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {jobTitle(j)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={e.paid} onChange={(ev) => setE((cur) => ({ ...cur, paid: ev.target.checked }))} /> <span>Paid</span>
          </label>
          <TextField label="Notes" rows={2} value={e.notes} maxLength={2000} normalize={normalize.multiline} onChange={(notes) => setE((cur) => ({ ...cur, notes }))} />
        </div>
        {e.receipt && (
          <figure className="receipt-thumb">
            <img src={e.receipt} alt="Receipt photo" />
            <figcaption className="tiny faint">Receipt photo (small copy kept)</figcaption>
          </figure>
        )}
      </div>
      <p className="small totals-line">
        Net {money(t.netCents)} + tax {money(t.taxCents)} = <strong>{money(t.totalCents)}</strong>
      </p>
      {showErrors && t.netCents <= 0 && (
        <p className="field-error totals-line" role="alert">
          Enter the amount of at least one line.
        </p>
      )}
      <div className="dialog-actions">
        {existing && (
          <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirm(true)}>
            <Trash2 aria-hidden="true" /> Delete
          </button>
        )}
        <span className="grow" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={() => submit(errors, root.current, save)}>
          Save expense
        </button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this expense?"
        body="It is removed from your reports and job costs. You can undo this for a few seconds afterwards."
        confirmLabel="Delete expense"
        onConfirm={() => {
          const saved = expenses.get().find((x) => x.id === e.id);
          expenses.remove(e.id);
          onClose();
          toast('Expense deleted', saved ? { action: { label: 'Undo', run: () => expenses.restore(saved) } } : {});
        }}
      />
    </div>
  );
}

// ---------- Suppliers ----------

export function Suppliers() {
  const list = suppliers.use().items;
  const expenseList = expenses.use().items;
  const money = useMoney();
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [year] = useState(() => periodOf('last_12'));
  const spend = (s: Supplier) => {
    const mine = expenseList.filter((e) => e.supplierId === s.id && e.date >= year.from);
    return { total: mine.reduce((n, e) => n + expenseTotals(e).netCents, 0), count: mine.length, unpaid: mine.filter((e) => !e.paid).reduce((n, e) => n + expenseTotals(e).totalCents, 0), last: Math.max(0, ...mine.map((e) => e.date)) };
  };
  const rows = list.map((s) => ({ s, ...spend(s) })).toSorted((a, b) => b.total - a.total);
  const top = rows.slice(0, 6).filter((r) => r.total > 0);

  return (
    <>
      <PageHead
        title="Suppliers"
        sub="Merchants, wholesalers and services you buy from. Spend is the last 12 months, before tax."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing(newSupplier())}>
            <Plus aria-hidden="true" /> New supplier
          </button>
        }
      />
      <div className="split">
        <section className="card card-flush">
          {rows.length === 0 ? (
            <Empty icon={Truck} title="No suppliers yet" action={<button type="button" className="btn btn-ghost" onClick={() => setEditing(newSupplier())}>Add a supplier</button>}>
              Suppliers are also added automatically when you save an expense.
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Supplier</th>
                    <th scope="col">Category</th>
                    <th scope="col" className="num">
                      Bills
                    </th>
                    <th scope="col" className="num">
                      Spend
                    </th>
                    <th scope="col" className="num">
                      Unpaid
                    </th>
                    <th scope="col">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ s, total, count, unpaid, last }) => (
                    <tr key={s.id} {...rowOpen(() => setEditing(s))}>
                      <td>
                        <button type="button" className="link-btn" onClick={() => setEditing(s)}>
                          {s.name}
                        </button>
                        <div className="tiny faint">
                          {[s.contact, s.phone || s.email].filter(Boolean).join(' · ') || '–'}
                          {last > 0 && ` · last bill ${dateShort(last)}`}
                        </div>
                      </td>
                      <td data-label="Category">{CATEGORY_LABEL[s.category]}</td>
                      <td className="num" data-label="Bills">
                        {count}
                      </td>
                      <td className="num" data-label="Spend">
                        {money(total)}
                      </td>
                      <td className={`num ${unpaid ? 'bad-text' : ''}`} data-label="Unpaid">
                        {unpaid ? money(unpaid) : '–'}
                      </td>
                      <OpenCell onOpen={() => setEditing(s)} label={s.name} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside>
          <section className="card">
            <h2>Top suppliers</h2>
            {top.length ? <HBars label="Spend by supplier" bars={top.map((r) => ({ key: r.s.id, label: r.s.name, value: r.total, display: money(r.total) }))} /> : <p className="muted small">No spend recorded yet.</p>}
          </section>
        </aside>
      </div>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} labelledBy="sup-h" wide>
        {editing && <SupplierForm key={editing.id} initial={editing} onClose={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function SupplierForm({ initial, onClose }: { initial: Supplier; onClose: () => void }) {
  const list = suppliers.use().items;
  const existing = list.some((x) => x.id === initial.id);
  const [s, setS] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const { showErrors, submit } = useSubmit();
  const root = useRef<HTMLDivElement>(null);
  const set = (patch: Partial<Supplier>) => setS((cur) => ({ ...cur, ...patch }));
  const duplicate = list.find((x) => x.id !== s.id && x.name.trim().toLowerCase() === s.name.trim().toLowerCase());
  const blocker = supplierUsage(s, expenses.use().items).blocker;
  const errors = [SUPPLIER_RULES.name(s.name), SUPPLIER_RULES.contact(s.contact), SUPPLIER_RULES.email(s.email), SUPPLIER_RULES.phone(s.phone), SUPPLIER_RULES.taxId(s.taxId), duplicate ? 'duplicate' : ''];
  return (
    <div ref={root}>
      <DialogHead id="sup-h" title={existing ? 'Edit supplier' : 'New supplier'} onClose={onClose} />
      <div className="form-grid">
        <TextField
          label="Name"
          required
          value={s.name}
          maxLength={200}
          validate={(v) => SUPPLIER_RULES.name(v) || (duplicate ? 'A supplier with this name already exists.' : '')}
          normalize={normalize.name}
          showErrors={showErrors}
          onChange={(name) => set({ name })}
        />
        <TextField label="Contact person" value={s.contact} maxLength={200} validate={SUPPLIER_RULES.contact} normalize={normalize.name} showErrors={showErrors} onChange={(contact) => set({ contact })} />
        <TextField label="Email" type="email" inputMode="email" value={s.email} maxLength={254} placeholder="accounts@example.com" validate={SUPPLIER_RULES.email} normalize={normalize.email} showErrors={showErrors} onChange={(email) => set({ email })} />
        <TextField label="Phone" type="tel" inputMode="tel" value={s.phone} maxLength={24} placeholder="+44 20 7946 0000" validate={SUPPLIER_RULES.phone} mask={mask.phone} normalize={normalize.phone} showErrors={showErrors} onChange={(phone) => set({ phone })} />
        <TextField label="Tax / VAT number" value={s.taxId} maxLength={24} validate={SUPPLIER_RULES.taxId} mask={mask.taxId} normalize={normalize.taxId} showErrors={showErrors} onChange={(taxId) => set({ taxId })} />
        <label className="field">
          Usual category
          <select className="select" value={s.category} onChange={(ev) => set({ category: ev.target.value as ExpenseCategory })}>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <TextField label="Address" rows={2} value={s.address} maxLength={400} normalize={normalize.multiline} onChange={(address) => set({ address })} />
      <TextField label="Notes" rows={2} value={s.notes} maxLength={2000} normalize={normalize.multiline} placeholder="Account number, trade discount, branch…" onChange={(notes) => set({ notes })} />
      <div className="dialog-actions">
        {existing &&
          (blocker ? (
            <span className="tiny faint delete-blocked">{blocker}</span>
          ) : (
            <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirm(true)}>
              <Trash2 aria-hidden="true" /> Delete
            </button>
          ))}
        <span className="grow" />
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            submit(errors, root.current, () => {
              suppliers.save({ ...s, name: normalize.name(s.name), email: normalize.email(s.email), phone: normalize.phone(s.phone), taxId: normalize.taxId(s.taxId), updatedAt: nowMs() });
              toast(existing ? 'Supplier updated' : 'Supplier added');
              onClose();
            })
          }
        >
          Save supplier
        </button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Delete ${s.name}?`}
        body="The supplier has no expenses. You can undo this for a few seconds afterwards."
        confirmLabel="Delete supplier"
        onConfirm={() => {
          const saved = list.find((x) => x.id === s.id);
          suppliers.remove(s.id);
          onClose();
          toast(`${s.name} deleted`, saved ? { action: { label: 'Undo', run: () => suppliers.restore(saved) } } : {});
        }}
      />
    </div>
  );
}
