import { useEffect } from 'react';
import { Cloud, Cpu, ShieldCheck } from 'lucide-react';
import { LedgerItem } from '../components/Ledger';
import { formatDateTime, formatSeconds, jobSources, latencyByStep, ledgerStats, type LedgerSource } from '../lib/insights';
import { expenses, invoices } from '../lib/records';
import { useSessionLog } from '../lib/ai-log';
import { Donut, HBars } from '../components/Charts';
import { paths } from '../lib/router';
import { cloudModelName } from '../lib/firebase';
import { useSettings } from '../lib/settings';
import { useStore } from '../lib/store';
import type { Job, LedgerEntry, StepWhere } from '../lib/types';
import { Empty, Link, PageHead, Stat, WhereBadge } from '../ui/primitives';

/** `engine: ''` means the cloud model, whose name comes from Remote Config at render time. */
const ROUTING: { step: string; where: StepWhere; engine: string; why: string }[] = [
  { step: 'Safety guard', where: 'rules', engine: 'Rules', why: 'Deterministic checks for gas, CO, electrical and other hazards. A small model can miss these; a rule cannot be talked out of them.' },
  { step: 'Identity redaction', where: 'rules', engine: 'Rules', why: 'Names, addresses, emails and phone numbers become placeholders before any model, local or cloud, sees the note.' },
  { step: 'Voice dictation', where: 'on_device', engine: 'Chrome speech', why: 'Works with no signal and keeps the recording on the device. Cloud transcription is opt-in.' },
  { step: 'Structured report', where: 'on_device', engine: 'Gemini Nano', why: 'Runs where the work happens, often with no signal. No per-call cost. Falls back to cloud Gemini if the device has no model.' },
  { step: 'Nameplate photo', where: 'on_device', engine: 'Gemini Nano', why: 'Photos stay on the device when Gemini Nano can read images. Otherwise the photo goes to cloud Gemini and is listed below; photos cannot be redacted.' },
  { step: 'Customer update', where: 'in_cloud', engine: '', why: 'Written in the customer’s language with a larger model. Only the redacted report is sent; names are filled back in locally. Queued while offline.' },
  { step: 'Invoice lines', where: 'on_device', engine: 'Gemini Nano', why: 'Drafts line descriptions and labour time from the redacted report. Prices always come from your own rates and earlier invoices, never from a model.' },
  { step: 'Receipt photo', where: 'on_device', engine: 'Gemini Nano', why: 'Reads supplier, lines and tax from a receipt. The photo stays on the device when Gemini Nano can read images; otherwise it goes to cloud Gemini and is listed below.' },
  { step: 'Period summary', where: 'on_device', engine: 'Gemini Nano', why: 'Written from totals and category names only. No customer or supplier name reaches the model.' },
];

const STEP_LABEL: Record<LedgerEntry['step'], string> = {
  structure: 'Report',
  nameplate: 'Nameplate',
  customer_update: 'Customer update',
  dictation: 'Voice note',
  safety: 'Safety guard',
  redact: 'Redaction',
  receipt: 'Receipt',
  invoice_lines: 'Invoice lines',
  business_summary: 'Business summary',
};

export function Privacy() {
  useEffect(() => localStorage.setItem('crawlspace.seen.privacy', '1'), []);
  const { jobs } = useStore();
  const settings = useSettings();
  const expenseList = expenses.use().items;
  const invoiceList = invoices.use().items;
  const session = useSessionLog();
  // Every record that can carry AI steps: jobs, receipts read into expenses, drafted invoices, and this session's summaries.
  const sources: LedgerSource[] = [
    ...jobSources(jobs),
    ...expenseList.filter((e) => e.ledger.length).map((e) => ({ kind: 'expense' as const, id: e.id, title: `Receipt: ${e.supplierName || 'expense'}`, ledger: e.ledger })),
    ...invoiceList.filter((i) => i.ledger.length).map((i) => ({ kind: 'invoice' as const, id: i.id, title: `Invoice ${i.number}`, ledger: i.ledger })),
    ...(session.length ? [{ kind: 'session' as const, id: 'session', title: 'Reports (this session)', ledger: session }] : []),
  ];
  const s = ledgerStats(sources);
  const pct = Math.round(s.onDeviceShare * 100);
  const latency = latencyByStep(sources.map((x) => ({ ledger: x.ledger }) as Job));

  return (
    <>
      <PageHead title="Privacy & AI" sub="Crawlspace is a hybrid AI app. Here is where every step runs, why, and exactly what has left this device." />

      <div className="grid grid-4" style={{ marginBottom: 'var(--gap)' }}>
        <Stat icon={Cpu} label="AI steps on device" value={s.aiSteps ? `${pct}%` : '–'} note={`${s.onDevice} of ${s.aiSteps} model calls`} />
        <Stat icon={Cloud} label="Cloud calls" value={s.inCloud} note={s.inCloud ? `avg ${formatSeconds(s.avgCloudMs)}` : 'None so far'} />
        <Stat icon={ShieldCheck} label="Identity items masked" value={s.redactions} note="Before any model saw them" />
        <Stat icon={Cloud} label="Characters sent" value={s.sentChars.toLocaleString('en')} note="Redacted text; every call listed below" />
      </div>

      <div className="grid grid-2" style={{ marginBottom: 'var(--gap)' }}>
        <section className="card" aria-labelledby="mix-h">
          <div className="grow">
            <h2 id="mix-h">Where each step ran</h2>
            <p className="muted small">All steps across all jobs, including the rule-based ones that never use a model.</p>
          </div>
          <Donut
            label="steps"
            slices={[
              { key: 'rules', label: 'Rules on device', value: s.rules, color: 'var(--rules)' },
              { key: 'device', label: 'Gemini Nano / on-device', value: s.onDevice, color: 'var(--ok)' },
              { key: 'cloud', label: 'Cloud Gemini', value: s.inCloud, color: 'var(--cloud)' },
            ]}
          />
        </section>
        <section className="card" aria-labelledby="lat-h">
          <div className="grow">
            <h2 id="lat-h">Time per AI step</h2>
            <p className="muted small">On-device is slower but works with no signal and costs nothing per call. The cloud is quicker when there is a connection.</p>
          </div>
          {latency.length === 0 ? (
            <p className="muted small">No AI steps yet.</p>
          ) : (
            <HBars
              label="Average time per AI step"
              bars={latency.map((l) => ({
                key: `${l.step}-${l.where}`,
                label: `${STEP_LABEL[l.step]} · ${l.where === 'on_device' ? 'device' : 'cloud'}`,
                value: l.avgMs,
                display: `${formatSeconds(l.avgMs)} ×${l.runs}`,
                color: l.where === 'on_device' ? 'var(--ok)' : 'var(--cloud)',
              }))}
            />
          )}
        </section>
      </div>

      <div className="split">
        <div className="stack">
          <section className="card card-flush" aria-labelledby="calls-h">
            <div className="card-head">
              <div className="grow">
                <h2 id="calls-h">Every cloud call</h2>
                <p className="muted small">Open any call to read the exact text that was sent.</p>
              </div>
            </div>
            {s.cloudCalls.length === 0 ? (
              <Empty icon={ShieldCheck} title="Nothing has left this device">
                Reports, nameplates and dictation have all run locally so far.
              </Empty>
            ) : (
              <ul className="rows">
                {s.cloudCalls.map(({ source, entry }) => (
                  <li key={entry.id} style={{ padding: '4px var(--pad) 8px' }}>
                    <div className="small muted" style={{ paddingTop: 10 }}>
                      {source.kind === 'session' ? source.title : <Link to={source.kind === 'job' ? paths.job(source.id) : source.kind === 'invoice' ? paths.invoice(source.id) : paths.expenses}>{source.title}</Link>} · {formatDateTime(entry.at)}
                    </div>
                    <ol className="ledger-list">
                      <LedgerItem e={entry} />
                    </ol>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside>
          <section className="card" aria-labelledby="route-h">
            <div className="card-head">
              <div className="grow">
                <h2 id="route-h">How each step is routed</h2>
                <p className="muted small">
                  Current mode:{' '}
                  <Link to={`${paths.settings}#ai`}>
                    {settings.aiMode === 'prefer_on_device' ? 'Hybrid, on-device first' : settings.aiMode === 'only_on_device' ? 'On-device only' : 'Cloud only'}
                  </Link>
                </p>
              </div>
            </div>
            <ul className="rows">
              {ROUTING.map((r) => (
                <li key={r.step} className="stack-sm" style={{ padding: '10px 0' }}>
                  <div className="row between">
                    <strong>{r.step}</strong>
                    <WhereBadge where={r.where} engine={r.where === 'rules' ? undefined : r.engine || cloudModelName()} />
                  </div>
                  <span className="small muted">{r.why}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card" aria-labelledby="limits-h">
            <h2 id="limits-h">Limits, stated plainly</h2>
            <ul className="small muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
              <li>Redaction uses patterns, not understanding. It catches the customer fields in many spellings, other emails, phone numbers, postcodes, street addresses and names after a title or verb. It cannot recognise nicknames or a name written with no context. Fill in the customer fields for the best protection.</li>
              <li>Photos and voice recordings cannot be redacted. They only leave the device when the on-device model cannot handle them, and every time it happens it is listed here.</li>
              <li>This demo runs on Firebase’s no-cost plan, so cloud requests use the Gemini Developer API unpaid tier, whose terms allow Google to use prompts to improve its products. A production deployment should use a paid plan.</li>
              <li>On-device only mode never sends anything to a cloud model. On a device without Gemini Nano it refuses instead.</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
