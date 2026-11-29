import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Camera,
  CircleCheck,
  Clock,
  CloudOff,
  Copy,
  EllipsisVertical,
  LoaderCircle,
  Lock,
  Mail,
  Printer,
  ReceiptText,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  UserRound,
  Circle,
  Info,
} from 'lucide-react';
import { Hazards } from '../components/Hazards';
import { Ledger } from '../components/Ledger';
import { ReportView } from '../components/ReportView';
import { VoiceControl } from '../components/Voice';
import { useDebounced, useElapsed, useOnline } from '../lib/hooks';
import { errorText } from '../lib/errors';
import { preparePhoto } from '../lib/image';
import { customerKey, formatDateTime, jobState, jobTitle, openHazardCount } from '../lib/insights';
import { addNameplate, buildCustomerUpdate, buildReport, type ReportStage } from '../lib/pipeline';
import { LANGUAGES, reportAsText, SAFETY_DISCLAIMER } from '../lib/report-text';
import { navigate, paths } from '../lib/router';
import { SAMPLE_JOBS } from '../lib/samples';
import { createSampleJob } from '../lib/sample-jobs';
import { useSettings } from '../lib/settings';
import { removeJob, restoreJob, saveJob, takeAutoReport, takePendingNameplate, useStore } from '../lib/store';
import { jobUsage } from '../lib/integrity';
import type { Customer, HazardResolution, Job, LedgerEntry, Signatures } from '../lib/types';
import { SignaturePad } from '../components/SignaturePad';
import { ServiceFormDocument } from '../components/Documents';
import { emailDocument, serviceEmailText } from '../lib/documents';
import { usePrintDocument } from '../lib/print';
import { customerForJob } from '../lib/billing';
import { invoiceTotals } from '../lib/money';
import { customers, expenses, invoices } from '../lib/records';
import { useMoney } from '../lib/use-money';
import { InvoiceStatusChip, NewInvoiceDialog } from './Invoices';
import { NumberField, TextField } from '../ui/fields';
import { mask, normalize, rule } from '../lib/validate';
import { CUSTOMER_RULES } from '../lib/form-rules';
import { ConfirmDialog, Dialog, DialogHead, Empty, Link, SignedChip, StateChip } from '../ui/primitives';
import { toast } from '../ui/toast';

type Busy = 'report' | 'nameplate' | 'update' | null;

const STAGES: { id: ReportStage; label: string }[] = [
  { id: 'safety', label: 'Safety guard scans the note' },
  { id: 'redact', label: 'Customer identity replaced with placeholders' },
  { id: 'model', label: 'Gemini writes the structured report' },
  { id: 'nameplate', label: 'Reading the nameplate photo' },
];

function Progress({ stage, chars, elapsed, withNameplate }: { stage: ReportStage; chars: number; elapsed: number; withNameplate: boolean }) {
  const order = STAGES.map((s) => s.id);
  const idx = order.indexOf(stage);
  return (
    <ol className="steps" aria-live="polite">
      {STAGES.filter((s) => withNameplate || s.id !== 'nameplate').map((s, i) => {
        const state = i < idx ? 'done' : i === idx ? 'active' : '';
        return (
          <li key={s.id} className={state}>
            {state === 'done' ? <CircleCheck aria-hidden="true" /> : state === 'active' ? <LoaderCircle className="spin" aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span>{s.label}</span>
            <span className="tokens">{state === 'active' ? (s.id === 'model' && chars ? `${chars.toLocaleString('en')} characters · ${elapsed}s` : `${elapsed}s`) : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function JobPage({ id }: { id: string }) {
  const { jobs, ready, pendingIds } = useStore();
  const job = jobs.find((j) => j.id === id);
  if (!job) {
    return ready ? (
      <Empty icon={TriangleAlert} title="Job not found" action={<Link to={paths.jobs()} className="btn btn-ghost">Back to jobs</Link>}>
        It may have been deleted, or it belongs to another account.
      </Empty>
    ) : (
      <p className="muted">Loading job…</p>
    );
  }
  return <JobEditor key={job.id} job={job} pending={pendingIds.has(job.id)} />;
}

function JobEditor({ job, pending }: { job: Job; pending: boolean }) {
  const online = useOnline();
  const settings = useSettings();
  const [draft, setDraft] = useState(job);
  const [busy, setBusy] = useState<Busy>(null);
  const [stage, setStage] = useState<ReportStage>('safety');
  const [chars, setChars] = useState(0);
  const [error, setError] = useState('');
  const [reportRun, setReportRun] = useState(false);
  const [withNameplate, setWithNameplate] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [printEl, print] = usePrintDocument();
  const customerList = customers.use().items;
  const elapsed = useElapsed(busy !== null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const saveLater = useDebounced<Job>(saveJob, 600);
  const nameplateQueued = useRef<Blob | undefined>(undefined);

  // The latest version of this job, updated synchronously by every commit so
  // that back-to-back commits and AI results that land later always compose.
  const latestDraft = useRef(draft);
  useLayoutEffect(() => {
    latestDraft.current = draft;
  });

  // Adopt newer versions saved elsewhere (a queued customer update, another tab, a follow-up ticked on Today).
  const [seen, setSeen] = useState(job);
  if (job !== seen) {
    setSeen(job);
    if (busy === null && job.updatedAt > draft.updatedAt) setDraft(job);
  }

  const commit = (next: Job | ((cur: Job) => Job), debounce = false) => {
    const value = typeof next === 'function' ? next(latestDraft.current) : next;
    const stamped = { ...value, updatedAt: Date.now() };
    latestDraft.current = stamped;
    setDraft(stamped);
    if (debounce) saveLater(stamped);
    else {
      // This save already contains anything a pending debounced save would write.
      saveLater.cancel();
      saveJob(stamped);
    }
    return stamped;
  };

  const setCustomer = (patch: Partial<Customer>) => commit((d) => ({ ...d, customer: { ...d.customer, ...patch } }), true);
  const addLedger = (e: LedgerEntry) => commit((d) => ({ ...d, ledger: [...d.ledger, e] }));

  /** New ledger entries an AI step added on top of the job it started from. */
  const addedSince = (before: Job, after: Job) => after.ledger.slice(before.ledger.length);

  const readNameplateInto = async (before: Job, photo: Blob) => {
    const { inferenceJpeg } = await preparePhoto(photo);
    const res = await addNameplate(before, inferenceJpeg);
    commit((cur) => ({ ...cur, nameplate: res.nameplate, ledger: [...cur.ledger, ...addedSince(before, res)] }));
  };

  const runReport = async (base: Job = latestDraft.current) => {
    if (!base.rawNote.trim()) return;
    setError('');
    setBusy('report');
    setReportRun(true);
    setChars(0);
    nameplateQueued.current ??= takePendingNameplate(base.id);
    setWithNameplate(Boolean(nameplateQueued.current));
    try {
      const built = await buildReport(base, (t) => setChars(t.length), setStage);
      // Merge into the latest draft: anything typed while the model worked is kept.
      const next = commit((cur) => ({
        ...cur,
        title: built.title,
        report: built.report,
        reportEditedAt: undefined,
        hazards: built.hazards,
        signedOff: undefined,
        ledger: [...cur.ledger, ...addedSince(base, built)],
      }));
      toast(next.hazards.some((h) => !h.resolution) ? 'Report written. A hazard needs your attention.' : 'Report written');
      if (nameplateQueued.current) {
        setStage('nameplate');
        setBusy('nameplate');
        const photo = nameplateQueued.current;
        nameplateQueued.current = undefined;
        await readNameplateInto(next, photo);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      setReportRun(false);
    }
  };

  // Quick notes and sample jobs ask for the report to be written as soon as the job opens.
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    // Deferred to a microtask so the page paints before the pipeline starts.
    if (takeAutoReport(job.id)) void Promise.resolve().then(() => runReport());
    // runReport reads the latest draft through a ref; this only runs once on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy('nameplate');
    setStage('nameplate');
    try {
      const { thumb } = await preparePhoto(file);
      if (latestDraft.current.photos.length >= 4) toast('A job keeps up to 4 photos. The oldest one was replaced.', { kind: 'info' });
      const withPhoto = commit((cur) => ({ ...cur, photos: [...cur.photos, { id: crypto.randomUUID(), thumb }].slice(-4) }));
      await readNameplateInto(withPhoto, file);
      toast('Nameplate read');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const runUpdate = async () => {
    setError('');
    if (!online) {
      commit((cur) => ({ ...cur, customerUpdateQueued: true, customerUpdateError: undefined }));
      toast('Queued. It will be drafted when you are back online.', { kind: 'info' });
      return;
    }
    setBusy('update');
    try {
      const base = latestDraft.current;
      const res = await buildCustomerUpdate(base);
      commit((cur) => ({ ...cur, customerUpdate: res.customerUpdate, customerUpdateQueued: false, customerUpdateError: undefined, ledger: [...cur.ledger, ...addedSince(base, res)] }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const resolveHazard = (hid: string, resolution: HazardResolution | undefined) =>
    commit((cur) => ({
      ...cur,
      hazards: cur.hazards.map((h) => (h.id === hid ? { ...h, resolution, resolvedAt: resolution ? Date.now() : undefined } : h)),
      signedOff: undefined,
    }));
  const noteHazard = (hid: string, note: string) =>
    commit((cur) => ({ ...cur, hazards: cur.hazards.map((h) => (h.id === hid ? { ...h, note: note.slice(0, 300) } : h)) }), true);

  const copy = async (what: 'report' | 'message') => {
    if (!draft.report) return;
    const text = what === 'report' ? reportAsText(draft.report, draft.hazards, draft.nameplate) : `${draft.customerUpdate?.subject ?? ''}\n\n${draft.customerUpdate?.message ?? ''}`;
    await navigator.clipboard.writeText(text);
    toast(what === 'report' ? 'Report copied' : 'Message copied');
  };

  const loadSample = async (key: string) => {
    const id = await createSampleJob(key);
    if (id) {
      removeJob(draft.id);
      navigate(paths.job(id), { replace: true });
    }
  };

  const state = jobState(draft);
  // A signed-off job is a record: it stays read-only until the technician reopens it.
  const locked = Boolean(draft.signedOff);
  const openHazards = openHazardCount(draft);
  const mailto =
    draft.customerUpdate && draft.customer.email
      ? `mailto:${encodeURIComponent(draft.customer.email)}?subject=${encodeURIComponent(draft.customerUpdate.subject)}&body=${encodeURIComponent(draft.customerUpdate.message)}`
      : '';
  const reporting = reportRun;
  const ckey = customerForJob(draft, customerList)?.id ?? customerKey(draft);
  const printService = () => print(<ServiceFormDocument job={draft} settings={settings} />, `Service report ${jobTitle(draft)}`);

  return (
    <>
      <div className="print-only print-head">
        <div>
          <strong>{settings.profile.company || 'Work report'}</strong>
          <div className="small">{[settings.profile.name, settings.profile.trade].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="small" style={{ textAlign: 'right' }}>
          {formatDateTime(draft.createdAt)}
          <br />
          {[draft.customer.name, draft.customer.address, draft.customer.phone].filter(Boolean).join(' · ')}
        </div>
      </div>

      <nav className="crumbs no-print" aria-label="Breadcrumb">
        <Link to={paths.jobs()}>Jobs</Link>
        <span aria-hidden="true">/</span>
        <span className="faint">{jobTitle(draft)}</span>
      </nav>
      <header className="job-head">
        <div className="grow">
          <h1 tabIndex={-1}>{jobTitle(draft)}</h1>
          <div className="job-meta">
            <StateChip state={state} />
            {draft.signedOff && <SignedChip at={draft.signedOff} />}
            {draft.customer.name && <span className="dotsep">{draft.customer.name}</span>}
            <span className="dotsep row" style={{ gap: 4, display: 'inline-flex' }}>
              <Clock aria-hidden="true" style={{ width: 14, height: 14 }} /> {formatDateTime(draft.createdAt)}
            </span>
            {pending && (
              <span className="sync dotsep">
                <CloudOff aria-hidden="true" /> Saved on this device, not synced yet
              </span>
            )}
          </div>
        </div>
        <div className="row-wrap no-print">
          <button type="button" className="btn btn-ghost" onClick={() => void copy('report')} disabled={!draft.report}>
            <Copy aria-hidden="true" /> Copy report
          </button>
          <button type="button" className="btn btn-ghost" onClick={printService} disabled={!draft.report}>
            <Printer aria-hidden="true" /> Service report
          </button>
          <button type="button" className="icon-btn" popoverTarget="job-menu" aria-label="More actions">
            <EllipsisVertical />
          </button>
          <div ref={menuRef} id="job-menu" popover="auto" className="menu">
            {ckey && (
              <Link to={paths.customer(ckey)} className="menu-item" onNavigate={() => menuRef.current?.hidePopover()}>
                <UserRound aria-hidden="true" /> Customer history
              </Link>
            )}
            <button
              type="button"
              className="menu-item"
              disabled={!draft.rawNote.trim() || busy !== null || locked}
              onClick={() => {
                menuRef.current?.hidePopover();
                void runReport();
              }}
            >
              <RotateCcw aria-hidden="true" /> Rewrite report
            </button>
            <button
              type="button"
              className="menu-item"
              disabled={!draft.report}
              onClick={() => {
                menuRef.current?.hidePopover();
                const { subject, body } = serviceEmailText(draft, settings);
                emailDocument(draft.customer.email, subject, body);
              }}
            >
              <Mail aria-hidden="true" /> Email service report
            </button>
            <div className="menu-sep" />
            <button
              type="button"
              className="menu-item danger"
              disabled={busy !== null}
              onClick={() => {
                menuRef.current?.hidePopover();
                const { blocker } = jobUsage(draft, invoices.get(), expenses.get());
                if (blocker) toast(blocker, { kind: 'info' });
                else setConfirmDelete(true);
              }}
            >
              <Trash2 aria-hidden="true" /> Delete job
            </button>
          </div>
        </div>
      </header>

      <div className="split">
        <div className="stack">
          <section className="card no-print" aria-labelledby="note-h">
            <div className="card-head">
              <div className="grow">
                <h2 id="note-h">Site note</h2>
                <p className="muted small">Write or dictate it the way you would text a colleague. Readings, parts, anything odd.</p>
              </div>
            </div>
            {locked && (
              <p className="notice">
                <Lock aria-hidden="true" /> Signed off and locked. Reopen the job to change the note, the customer or the safety record.
              </p>
            )}
            <VoiceControl value={draft.rawNote} onChange={(t) => commit((d) => ({ ...d, rawNote: t }), true)} onLedger={addLedger} disabled={busy !== null || locked} onLiveChange={setDictating} />
            <textarea
              className="textarea note"
              maxLength={20000}
              value={draft.rawNote}
              onChange={(e) => commit((d) => ({ ...d, rawNote: e.target.value }), true)}
              readOnly={locked}
              placeholder="boiler in basement, no heat since sat. pressure 0.4 bar, replaced PRV…"
              rows={7}
              aria-label="Site note"
            />
            {!draft.rawNote && !draft.report && (
              <div className="stack-sm">
                <span className="small muted">No note yet? Load a realistic sample:</span>
                <div className="chips">
                  {SAMPLE_JOBS.map((s) => (
                    <button key={s.key} type="button" className="chip" onClick={() => void loadSample(s.key)}>
                      <Sparkles aria-hidden="true" style={{ width: 14, height: 14 }} />
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="photo-row">
              {draft.photos.map((p, i) => (
                <img key={p.id} src={p.thumb} alt={`Job photo ${i + 1}`} className="thumb" />
              ))}
              <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={busy !== null || locked}>
                <Camera aria-hidden="true" /> Nameplate photo
              </button>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onPhoto(e.target.files?.[0])} />
              <button type="button" className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={() => void runReport()} disabled={busy !== null || locked || dictating || !draft.rawNote.trim()}>
                {busy === 'report' ? <LoaderCircle className="spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
                {busy === 'report' ? `Writing… ${elapsed}s` : draft.report ? 'Rewrite report' : 'Write report'}
              </button>
            </div>
            {reporting && <Progress stage={stage} chars={chars} elapsed={elapsed} withNameplate={withNameplate || stage === 'nameplate'} />}
            {busy === 'nameplate' && !reporting && (
              <p className="notice">
                <ScanLine aria-hidden="true" /> Reading the nameplate… {elapsed}s
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                <TriangleAlert aria-hidden="true" />
                {error}
              </p>
            )}
          </section>

          {draft.report ? (
            <>
              <Hazards hazards={draft.hazards} onResolve={resolveHazard} onNote={noteHazard} locked={locked} />
              <ReportView
                report={draft.report}
                hazards={draft.hazards}
                nameplate={draft.nameplate}
                done={draft.followUpsDone ?? []}
                editedAt={draft.reportEditedAt}
                onEdit={locked ? undefined : (report) => commit((cur) => ({ ...cur, report, title: report.equipment ? report.equipment.charAt(0).toUpperCase() + report.equipment.slice(1) : cur.title, reportEditedAt: Date.now() }))}
                onToggleFollowUp={(text, done) =>
                  commit({ ...draft, followUpsDone: done ? [...new Set([...(draft.followUpsDone ?? []), text])] : (draft.followUpsDone ?? []).filter((t) => t !== text) })
                }
              />
              <CustomerUpdateCard draft={draft} busy={busy} elapsed={elapsed} online={online} onRun={runUpdate} commit={commit} onCopy={() => void copy('message')} mailto={mailto} />
              <section className="card print-only">
                <h2>Sign-off</h2>
                <p>
                  {draft.signedOff
                    ? `Signed off ${formatDateTime(draft.signedOff)}${settings.profile.name ? ` by ${settings.profile.name}` : ''}${settings.profile.company ? `, ${settings.profile.company}` : ''}.`
                    : 'Not signed off yet.'}
                </p>
                <div className="sign-lines">
                  <div>
                    {draft.signatures?.technician && <img src={draft.signatures.technician} alt="" />}
                    Technician{settings.profile.name ? `: ${settings.profile.name}` : ''}
                  </div>
                  <div>
                    {draft.signatures?.customer && <img src={draft.signatures.customer} alt="" />}
                    Customer{draft.signatures?.customerName ? `: ${draft.signatures.customerName}` : ''}
                  </div>
                </div>
              </section>
            </>
          ) : (
            busy === null && (
              <section className="card no-print">
                <Empty icon={Sparkles} title="No report yet">
                  Add the site note, then press “Write report”. The safety guard and redaction run first, on this device.
                </Empty>
              </section>
            )
          )}
        </div>

        <aside>
          <SignOffCard
            draft={draft}
            openHazards={openHazards}
            technician={settings.profile.name}
            onSignOff={(signatures) => {
              commit((cur) => ({ ...cur, signedOff: Date.now(), signatures }));
              toast('Job signed off');
            }}
            onReopen={() => {
              commit((cur) => ({ ...cur, signedOff: undefined, signatures: undefined, reopenedAt: Date.now() }));
              toast('Job reopened. Signatures were cleared.', { kind: 'info' });
            }}
          />

          <BillingCard draft={draft} onHours={(labourHours) => commit((cur) => ({ ...cur, labourHours }), true)} />

          <section className="card no-print" aria-labelledby="cust-h">
            <div className="card-head">
              <div className="grow">
                <h2 id="cust-h">Customer</h2>
                <p className="small ok-text row" style={{ gap: 6 }}>
                  <Lock aria-hidden="true" style={{ width: 14, height: 14 }} /> Never sent to AI. Replaced with placeholders on this device.
                </p>
              </div>
            </div>
            <TextField
              label="Name"
              list="job-customer-names"
              value={draft.customer.name}
              maxLength={200}
              readOnly={locked}
              validate={rule.name('the customer name', false)}
              normalize={normalize.name}
              hint={!locked && customerList.length > 0 && !draft.customerId ? 'Start typing to pick a saved customer.' : undefined}
              onChange={(name) => {
                const rec = customerList.find((c) => c.name === name);
                if (rec) commit((d) => ({ ...d, customerId: rec.id, customer: { name: rec.name, address: rec.address, email: rec.email, phone: rec.phone } }), true);
                else setCustomer({ name });
              }}
            />
            <datalist id="job-customer-names">
              {customerList.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.company || c.address}
                </option>
              ))}
            </datalist>
            <TextField label="Address" rows={2} value={draft.customer.address} maxLength={400} readOnly={locked} normalize={normalize.multiline} onChange={(address) => setCustomer({ address })} />
            <TextField label="Email" type="email" inputMode="email" value={draft.customer.email} maxLength={254} readOnly={locked} validate={CUSTOMER_RULES.email} normalize={normalize.email} onChange={(email) => setCustomer({ email })} />
            <TextField label="Phone" type="tel" inputMode="tel" value={draft.customer.phone} maxLength={24} readOnly={locked} validate={CUSTOMER_RULES.phone} mask={mask.phone} normalize={normalize.phone} onChange={(phone) => setCustomer({ phone })} />
          </section>

          <div className="no-print">
            <Ledger entries={draft.ledger} />
          </div>
        </aside>
      </div>

      <p className="disclaimer">
        <Info aria-hidden="true" />
        <span>
          {SAFETY_DISCLAIMER}
          <span className="print-only">
            {' '}
            Job reference {draft.id.replaceAll('-', '').slice(-8).toUpperCase()} · printed from Crawlspace.
          </span>
        </span>
      </p>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this job?"
        body="The note, report, photos and data history are deleted from this device and from your account. You can undo this for a few seconds afterwards."
        confirmLabel="Delete job"
        onConfirm={() => {
          const saved = latestDraft.current;
          removeJob(draft.id);
          navigate(paths.jobs(), { replace: true });
          toast('Job deleted', { action: { label: 'Undo', run: () => restoreJob(saved) } });
        }}
      />
      {printEl}
    </>
  );
}

function SignOffCard({
  draft,
  openHazards,
  technician,
  onSignOff,
  onReopen,
}: {
  draft: Job;
  openHazards: number;
  technician: string;
  onSignOff: (signatures: Signatures) => void;
  onReopen: () => void;
}) {
  const [signing, setSigning] = useState(false);
  const [reopening, setReopening] = useState(false);
  if (!draft.report) return null;
  if (draft.signedOff)
    return (
      <section className="card no-print">
        <p className="notice ok">
          <ShieldCheck aria-hidden="true" />
          <span>
            <strong>Signed off</strong> {formatDateTime(draft.signedOff)}
            {technician ? ` by ${technician}` : ''}
          </span>
        </p>
        {(draft.signatures?.technician || draft.signatures?.customer) && (
          <div className="sig-thumbs">
            {draft.signatures.technician && (
              <figure>
                <img src={draft.signatures.technician} alt="Technician signature" />
                <figcaption>Technician</figcaption>
              </figure>
            )}
            {draft.signatures.customer && (
              <figure>
                <img src={draft.signatures.customer} alt={`Customer signature${draft.signatures.customerName ? ` (${draft.signatures.customerName})` : ''}`} />
                <figcaption>{draft.signatures.customerName || 'Customer'}</figcaption>
              </figure>
            )}
          </div>
        )}
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setReopening(true)}>
          <RotateCcw aria-hidden="true" /> Reopen job
        </button>
        <ConfirmDialog
          open={reopening}
          onClose={() => setReopening(false)}
          title="Reopen this job?"
          body="The job becomes editable again and the signatures are cleared. The reopen time is kept with the job."
          confirmLabel="Reopen job"
          onConfirm={onReopen}
        />
      </section>
    );
  return (
    <section className="card no-print">
      <div className="card-head">
        <div className="grow">
          <h2>Sign-off</h2>
          <p className="muted small">
            {openHazards > 0 ? 'Locked until every hazard has a recorded action.' : 'Review the report, then sign the job off with the customer.'}
            {draft.reopenedAt ? ` Reopened ${formatDateTime(draft.reopenedAt)}.` : ''}
          </p>
        </div>
      </div>
      <button type="button" className="btn btn-primary btn-lg wide" disabled={openHazards > 0} onClick={() => setSigning(true)}>
        {openHazards > 0 ? <Lock aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
        {openHazards > 0 ? `${openHazards} hazard${openHazards > 1 ? 's' : ''} open` : 'Sign off job'}
      </button>
      <SignOffDialog
        open={signing}
        customerName={draft.customer.name}
        technician={technician}
        onClose={() => setSigning(false)}
        onConfirm={(s) => {
          setSigning(false);
          onSignOff(s);
        }}
      />
    </section>
  );
}

function SignOffDialog({
  open,
  customerName,
  technician,
  onClose,
  onConfirm,
}: {
  open: boolean;
  customerName: string;
  technician: string;
  onClose: () => void;
  onConfirm: (s: Signatures) => void;
}) {
  const [tech, setTech] = useState<string | null>(null);
  const [cust, setCust] = useState<string | null>(null);
  const [signer, setSigner] = useState(customerName);
  const [absent, setAbsent] = useState(false);
  const reset = () => {
    setTech(null);
    setCust(null);
    setAbsent(false);
    setSigner(customerName);
  };
  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      labelledBy="so-h"
      wide
    >
      <DialogHead id="so-h" title="Sign off job" onClose={onClose}>
        <p className="muted small">Signatures are stored with the job and printed on the report.</p>
      </DialogHead>
      <SignaturePad label={technician ? `Technician: ${technician}` : 'Technician signature'} onChange={setTech} />
      <label className="check" style={{ margin: 0 }}>
        <input type="checkbox" checked={absent} onChange={(e) => setAbsent(e.target.checked)} />
        <span>Customer not present to sign</span>
      </label>
      {!absent && (
        <>
          <label className="field">
            Signed for the customer by
            <input className="input" value={signer} maxLength={200} onChange={(e) => setSigner(e.target.value)} autoComplete="off" />
          </label>
          <SignaturePad label="Customer signature" onChange={setCust} />
        </>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!tech || (!absent && !cust)}
          onClick={() => {
            const s: Signatures = { technician: tech ?? undefined };
            if (!absent && cust) {
              s.customer = cust;
              if (signer.trim()) s.customerName = signer.trim();
            }
            reset();
            onConfirm(s);
          }}
        >
          <ShieldCheck aria-hidden="true" /> Sign off
        </button>
      </div>
    </Dialog>
  );
}

function CustomerUpdateCard({
  draft,
  busy,
  elapsed,
  online,
  onRun,
  commit,
  onCopy,
  mailto,
}: {
  draft: Job;
  busy: Busy;
  elapsed: number;
  online: boolean;
  onRun: () => void;
  commit: (j: Job, debounce?: boolean) => Job;
  onCopy: () => void;
  mailto: string;
}) {
  const cu = draft.customerUpdate;
  return (
    <section className="card no-print" aria-labelledby="cu-h">
      <div className="card-head">
        <div className="grow">
          <h2 id="cu-h">Customer update</h2>
          <p className="muted small">Drafted by cloud Gemini from the redacted report, in the customer’s language. Names and contact details are filled back in on this device.</p>
        </div>
        <label className="row small muted no-print">
          Language
          <select className="select" style={{ width: 'auto', minHeight: 36 }} value={draft.language} onChange={(e) => commit({ ...draft, language: e.target.value })}>
            {LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      {draft.customerUpdateQueued && !cu && draft.customerUpdateError ? (
        <div className="error no-print" role="alert">
          <TriangleAlert aria-hidden="true" />
          <span className="grow">The queued update could not be drafted: {draft.customerUpdateError}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRun} disabled={busy !== null || !online}>
            Retry
          </button>
        </div>
      ) : draft.customerUpdateQueued && !cu ? (
        <p className="queued">
          <Clock aria-hidden="true" /> Queued. It will be drafted automatically when you are back online.
        </p>
      ) : (
        <div className="no-print">
          <button type="button" className="btn btn-secondary" onClick={onRun} disabled={busy !== null}>
            {busy === 'update' ? <LoaderCircle className="spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
            {busy === 'update' ? `Drafting… ${elapsed}s` : cu ? 'Redraft' : online ? 'Draft customer update' : 'Queue customer update'}
          </button>
        </div>
      )}
      {cu && draft.hazards.length > 0 && (
        <p className="notice warn">
          <TriangleAlert aria-hidden="true" />
          <span className="small">This message includes safety advice written by AI. Check it against your own procedures before you send it.</span>
        </p>
      )}
      {cu && (
        <div className="stack-sm">
          <input className="input cu-subject no-print" value={cu.subject} aria-label="Subject" onChange={(e) => commit({ ...draft, customerUpdate: { ...cu, subject: e.target.value } }, true)} />
          <div className="print-only print-message">
            <strong style={{ display: 'block', marginBottom: 8 }}>{cu.subject}</strong>
            {cu.message}
          </div>
          <textarea className="textarea no-print" rows={8} value={cu.message} aria-label="Message" onChange={(e) => commit({ ...draft, customerUpdate: { ...cu, message: e.target.value } }, true)} />
          {cu.missing_info.length > 0 && (
            <div className="missing no-print">
              <h4>Before you send, consider</h4>
              <ul>
                {cu.missing_info.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="row-wrap no-print">
            <button type="button" className="btn btn-ghost" onClick={onCopy}>
              <Copy aria-hidden="true" /> Copy message
            </button>
            {mailto && (
              <a className="btn btn-ghost" href={mailto}>
                <Mail aria-hidden="true" /> Open in email app
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Time on site and billing for the job: create the invoice, or see where it stands. */
function BillingCard({ draft, onHours }: { draft: Job; onHours: (hours: number | undefined) => void }) {
  const invoiceList = invoices.use().items;
  const money = useMoney();
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => Date.now());
  if (!draft.report) return null;
  const billed = invoiceList.filter((i) => i.jobId === draft.id && i.status !== 'void');
  return (
    <section className="card no-print" aria-labelledby="bill-h">
      <div className="card-head" style={{ padding: 0 }}>
        <div className="grow">
          <h2 id="bill-h">Billing</h2>
          <p className="muted small">{billed.length ? 'This job has been invoiced.' : draft.signedOff ? 'Signed off and ready to invoice.' : 'Invoice the job once it is signed off.'}</p>
        </div>
      </div>
      <div style={{ maxWidth: 220 }}>
        <NumberField label="Time on site" suffix="h" value={draft.labourHours} min={0.25} max={200} placeholder="e.g. 1.5" disabled={billed.some((i) => i.status !== 'draft')} onChange={(v) => onHours(v === undefined ? undefined : Math.min(200, Math.max(0, v)))} />
      </div>
      {billed.length > 0 ? (
        <ul className="rows">
          {billed.map((i) => (
            <li key={i.id}>
              <Link to={paths.invoice(i.id)} className="row-link">
                <span className="row-title mono">{i.number}</span>
                <span className="row-sub">
                  <InvoiceStatusChip invoice={i} now={now} />
                </span>
                <span className="row-side num">{money(invoiceTotals(i).totalCents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" className="btn btn-primary wide" disabled={!draft.signedOff} onClick={() => setCreating(true)}>
          <ReceiptText aria-hidden="true" /> Create invoice
        </button>
      )}
      <NewInvoiceDialog open={creating} onClose={() => setCreating(false)} job={draft} />
    </section>
  );
}

