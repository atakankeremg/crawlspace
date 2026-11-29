import { useState } from 'react';
import { ArrowRight, Building2, CalendarClock, ClipboardList, Cloud, Cpu, FileText, ListChecks, LoaderCircle, Mic, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { GettingStarted } from '../components/GettingStarted';
import { JobRow } from '../components/JobRow';
import { allFollowUps, equipmentFrom, formatSeconds, jobTitle, ledgerStats, overview, relativeTime, serviceDue } from '../lib/insights';
import { navigate, paths } from '../lib/router';
import { createSampleJob, openQuickNote } from '../lib/sample-jobs';
import { SAMPLE_JOBS } from '../lib/samples';
import { useSession } from '../lib/session';
import { useSettings } from '../lib/settings';
import { getJobs, setFollowUpDone, useStore } from '../lib/store';
import { useNanoStatus } from '../lib/hooks';
import { toast } from '../ui/toast';
import { Link, Stat } from '../ui/primitives';
import { Columns } from '../components/Charts';
import { monthlySeries, periodOf, profitAndLoss, receivablesAging } from '../lib/finance';
import { expenses, invoices } from '../lib/records';
import { useMoney } from '../lib/use-money';
import { loadDemoCompany } from '../lib/demo';

function greeting(d = new Date()): string {
  const h = d.getHours();
  return h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function SamplePicker({ compact = false }: { compact?: boolean }) {
  const [busy, setBusy] = useState('');
  const start = async (key: string) => {
    setBusy(key);
    const id = await createSampleJob(key);
    setBusy('');
    if (id) navigate(paths.job(id));
  };
  return (
    <div className={compact ? 'chips' : 'grid grid-3'}>
      {SAMPLE_JOBS.map((s) =>
        compact ? (
          <button key={s.key} type="button" className="chip" onClick={() => void start(s.key)} disabled={busy !== ''}>
            {busy === s.key ? <LoaderCircle className="spin" aria-hidden="true" style={{ width: 14, height: 14 }} /> : <Sparkles aria-hidden="true" style={{ width: 14, height: 14 }} />}
            {s.label}
          </button>
        ) : (
          <button key={s.key} type="button" className="radio-card" onClick={() => void start(s.key)} disabled={busy !== ''} style={{ textAlign: 'left' }}>
            <strong>
              {busy === s.key ? <LoaderCircle className="spin" aria-hidden="true" style={{ width: 16, height: 16 }} /> : <FileText aria-hidden="true" style={{ width: 16, height: 16 }} />}
              {s.label}
            </strong>
            <span className="small">{s.note.slice(0, 110)}…</span>
          </button>
        ),
      )}
    </div>
  );
}

export function Today() {
  const { jobs, pendingIds, ready } = useStore();
  const [now] = useState(() => new Date());
  const nano = useNanoStatus();
  const { user } = useSession();
  const settings = useSettings();
  const o = overview(jobs, now.getTime());
  const stats = ledgerStats(jobs);
  const followUps = allFollowUps(jobs).filter((f) => !f.done);
  const name = (settings.profile.name || user?.displayName || '').split(' ')[0];
  const today = new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const pct = Math.round(stats.onDeviceShare * 100);
  const due = serviceDue(jobs, now.getTime());
  const nextDue = equipmentFrom(jobs).filter((e) => e.nextServiceDue > 0).toSorted((a, b) => a.nextServiceDue - b.nextServiceDue)[0];
  const startGasSample = async () => {
    const id = await createSampleJob('boiler-gas');
    if (id) navigate(paths.job(id));
  };

  return (
    <>
      <section className="hello">
        <div>
          <div className="eyebrow">
            {today}
          </div>
          <h1 tabIndex={-1}>
            {greeting(now)}
            {name ? `, ${name}` : ''}.
          </h1>
          <p>
            {o.openHazards > 0
              ? `${o.openHazards} hazard${o.openHazards > 1 ? 's need' : ' needs'} a recorded action before sign-off.`
              : o.awaitingSignOff > 0
                ? `${o.awaitingSignOff} report${o.awaitingSignOff > 1 ? 's are' : ' is'} ready to review and sign off.`
                : 'Nothing waiting on you. Start a job when you get to site.'}
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary btn-lg" onClick={openQuickNote}>
            <Mic aria-hidden="true" /> Quick note
          </button>
          <Link to={paths.jobs()} className="btn btn-ghost btn-lg">
            All jobs
          </Link>
        </div>
      </section>

      {(nano === 'unavailable' || nano === 'unsupported') && (
        <p className="notice cloud" style={{ marginBottom: 'var(--gap)' }}>
          <Cloud aria-hidden="true" />
          <span className="small">
            <strong>You are seeing the cloud fallback.</strong> This browser has no Gemini Nano, so reports and nameplates run on cloud Gemini after redaction. In Chrome with Gemini Nano they run on this device, with no signal needed.
          </span>
        </p>
      )}
      {ready && jobs.length > 0 && <GettingStarted jobs={jobs} onSample={() => void startGasSample()} />}

      <div className="grid grid-4" style={{ marginBottom: 'var(--gap)' }}>
        <Stat icon={TriangleAlert} label="Open hazards" value={o.openHazards} note={o.unsafeJobs ? `${o.unsafeJobs} unsafe job${o.unsafeJobs > 1 ? 's' : ''}` : 'All clear'} alert={o.openHazards > 0} to={paths.jobs({ status: 'unsafe' })} />
        <Stat icon={ListChecks} label="Open follow-ups" value={o.openFollowUps} note="From AI-written reports" to={paths.followups} />
        <Stat icon={ClipboardList} label="Awaiting sign-off" value={o.awaitingSignOff} note={`${o.signedOffThisWeek} signed off this week`} to={paths.jobs({ status: 'open' })} />
        <Stat icon={Cpu} label="AI on this device" value={stats.aiSteps ? `${pct}%` : '–'} note={stats.aiSteps ? `${stats.onDevice} of ${stats.aiSteps} AI steps` : 'No AI steps yet'} to={paths.privacy} />
      </div>

      {ready && jobs.length === 0 ? (
        <section className="card">
          <div className="story-row" style={{ marginBottom: 'var(--gap)' }}>
            <figure className="story">
              <img
                src="/illustrations/a-second-pair-of-eyes-720.webp"
                srcSet="/illustrations/a-second-pair-of-eyes-720.webp 720w, /illustrations/a-second-pair-of-eyes-1200.webp 1200w"
                sizes="(min-width: 900px) 420px, 100vw"
                width={1200}
                height={800}
                alt="A heating engineer dictates a reading into her phone beside a boiler, watched by the customer's cat."
              />
            </figure>
            <div className="stack-sm">
              <div className="eyebrow">A second pair of eyes</div>
              <h2>Your first report takes about a minute</h2>
              <p className="muted">Pick a sample note below, or press Quick note and say what you did. Crawlspace checks it for hazards, removes the customer's details and writes the report, on this device when it can.</p>
            </div>
          </div>
          <div className="card-head">
            <div className="grow">
              <h2>Start with a sample job</h2>
              <p className="muted">Each sample is a realistic, fictional site note. Crawlspace writes the report with Gemini Nano on this device when your browser has it, otherwise with cloud Gemini after redaction.</p>
            </div>
          </div>
          <SamplePicker />
          <div className="sample-company">
            <div className="grow">
              <strong>Or explore a whole sample business</strong>
              <p className="muted small">Six months of fictional jobs, customers, suppliers, invoices and expenses, so the reports have something to show. Remove it in Settings at any time.</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                toast(`Sample company loaded: ${loadDemoCompany()} records`);
              }}
            >
              <Building2 aria-hidden="true" /> Load sample company
            </button>
          </div>
        </section>
      ) : (
        <div className="split">
          <section className="card card-flush" aria-labelledby="recent-h">
            <div className="card-head">
              <h2 id="recent-h">Recent jobs</h2>
              <Link to={paths.jobs()} className="btn btn-quiet btn-sm">
                View all <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <ul className="rows">
              {jobs.slice(0, 7).map((j) => (
                <li key={j.id}>
                  <JobRow job={j} pending={pendingIds.has(j.id)} />
                </li>
              ))}
            </ul>
          </section>

          <aside>
            <BusinessCard now={now} />
            <section className="card" aria-labelledby="hy-h">
              <div className="card-head">
                <div className="grow">
                  <h2 id="hy-h">Hybrid AI</h2>
                  <p className="muted small">Where the AI work happened, across all jobs.</p>
                </div>
                <span className="card-icon">
                  <ShieldCheck aria-hidden="true" />
                </span>
              </div>
              <div className="meter" role="img" aria-label={`${stats.onDevice} on-device steps, ${stats.inCloud} cloud steps`}>
                <span className="m-device" style={{ width: `${stats.aiSteps ? (stats.onDevice / stats.aiSteps) * 100 : 0}%` }} />
                <span className="m-cloud" style={{ width: `${stats.aiSteps ? (stats.inCloud / stats.aiSteps) * 100 : 0}%` }} />
              </div>
              <div className="legend">
                <span>
                  <i style={{ background: 'var(--ok)' }} />
                  On device {stats.onDevice}
                </span>
                <span>
                  <i style={{ background: 'var(--cloud)' }} />
                  Cloud {stats.inCloud}
                </span>
              </div>
              <div className="ledger-summary">
                <div>
                  <strong>{stats.redactions}</strong>
                  <span>identity items masked</span>
                </div>
                <div>
                  <strong>{stats.sentChars.toLocaleString('en')}</strong>
                  <span>characters of redacted text sent</span>
                </div>
                <div>
                  <strong>{stats.onDevice ? formatSeconds(stats.avgOnDeviceMs) : '–'}</strong>
                  <span>avg on-device step</span>
                </div>
              </div>
              <Link to={paths.privacy} className="btn btn-ghost btn-sm">
                Audit every cloud call <ArrowRight aria-hidden="true" />
              </Link>
            </section>

            <section className="card" aria-labelledby="sd-h">
              <div className="card-head">
                <div className="grow">
                  <h2 id="sd-h">Service due</h2>
                  <p className="muted small">Annual services from your equipment history.</p>
                </div>
                <span className="card-icon">
                  <CalendarClock aria-hidden="true" />
                </span>
              </div>
              {due.length === 0 ? (
                <p className="muted small">
                  Nothing due in the next 60 days.
                  {nextDue ? ` Next: ${nextDue.label}${nextDue.customerName ? ` for ${nextDue.customerName}` : ''}, ${relativeTime(nextDue.nextServiceDue, now.getTime())}.` : ''}
                </p>
              ) : (
                <ul className="rows small">
                  {due.slice(0, 5).map((e) => (
                    <li key={e.key} className="row between" style={{ padding: '8px 0' }}>
                      <span>
                        <strong>{e.label}</strong>
                        <span className="muted" style={{ display: 'block' }}>
                          {e.customerName || e.address || 'Customer'}
                        </span>
                      </span>
                      <span className={e.nextServiceDue < now.getTime() ? 'bad-text nowrap' : 'nowrap'}>{relativeTime(e.nextServiceDue, now.getTime())}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card" aria-labelledby="fu-h">
              <div className="card-head">
                <h2 id="fu-h">Follow-ups</h2>
                <Link to={paths.followups} className="btn btn-quiet btn-sm">
                  All <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              {followUps.length === 0 ? (
                <p className="muted small">No open follow-ups. Next steps from reports appear here.</p>
              ) : (
                <ul className="followup-list">
                  {followUps.slice(0, 5).map((f) => (
                    <li key={f.id}>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={false}
                          onChange={() => {
                            setFollowUpDone(f.job, f.text, true);
                            toast('Follow-up done', {
                              action: {
                                label: 'Undo',
                                run: () => {
                                  const cur = getJobs().find((j) => j.id === f.job.id);
                                  if (cur) setFollowUpDone(cur, f.text, false);
                                },
                              },
                            });
                          }}
                        />
                        <span>
                          {f.text}
                          <span className="tiny faint" style={{ display: 'block' }}>
                            {jobTitle(f.job)}
                            {f.job.customer.name ? ` · ${f.job.customer.name}` : ''}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}
    </>
  );
}

/** This month's money at a glance, with the last six months for context. */
function BusinessCard({ now }: { now: Date }) {
  const invoiceList = invoices.use().items;
  const expenseList = expenses.use().items;
  const money = useMoney();
  if (invoiceList.length === 0 && expenseList.length === 0) return null;
  const pl = profitAndLoss(invoiceList, expenseList, periodOf('this_month', now));
  const aging = receivablesAging(invoiceList, now.getTime());
  const series = monthlySeries(invoiceList, expenseList, 6, now);
  return (
    <section className="card" aria-labelledby="biz-h">
      <div className="card-head" style={{ padding: 0 }}>
        <div className="grow">
          <h2 id="biz-h">Business this month</h2>
          <p className="muted small">From your invoices and expenses, before tax.</p>
        </div>
        <Link to={paths.reports} className="btn btn-quiet btn-sm">
          Reports <ArrowRight aria-hidden="true" />
        </Link>
      </div>
      <dl className="kv kv-rows">
        <div>
          <dt>Revenue</dt>
          <dd>{money(pl.revenueCents)}</dd>
        </div>
        <div>
          <dt>Costs</dt>
          <dd>{money(pl.directCostCents + pl.overheadCents)}</dd>
        </div>
        <div>
          <dt>
            <strong>Net profit</strong>
          </dt>
          <dd className={pl.netProfitCents < 0 ? 'bad-text' : ''}>{money(pl.netProfitCents)}</dd>
        </div>
        <div>
          <dt>Owed to you</dt>
          <dd>
            <Link to={paths.invoices(aging.overdue.length ? 'overdue' : 'unpaid')} className={aging.overdue.length ? 'bad-text' : ''}>
              {money(aging.totalCents)}
              {aging.overdue.length > 0 && ` · ${aging.overdue.length} overdue`}
            </Link>
          </dd>
        </div>
      </dl>
      <Columns
        label="Revenue and costs, last six months"
        format={(v) => money(v)}
        series={[
          { key: 'rev', label: 'Revenue', color: 'var(--accent)' },
          { key: 'cost', label: 'Costs', color: 'var(--cloud)' },
        ]}
        points={series.map((x) => ({ key: x.key, label: x.label, values: [x.revenueCents, x.costCents] }))}
      />
    </section>
  );
}

