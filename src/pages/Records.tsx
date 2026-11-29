import { Fragment, useState } from 'react';
import { ArrowRight, ListChecks, Wrench } from 'lucide-react';
import { NameplateView } from '../components/ReportView';
import { allFollowUps, equipmentFrom, formatDateTime, jobState, jobTitle, relativeTime } from '../lib/insights';
import { paths } from '../lib/router';
import { setFollowUpDone, useStore } from '../lib/store';
import { Empty, Link, PageHead, StateChip } from '../ui/primitives';

// ---------- Follow-ups ----------

export function FollowUps() {
  const { jobs } = useStore();
  const [show, setShow] = useState<'open' | 'done' | 'all'>('open');
  const items = allFollowUps(jobs);
  const open = items.filter((i) => !i.done);
  const visible = show === 'open' ? open : show === 'done' ? items.filter((i) => i.done) : items;
  const byJob = Map.groupBy(visible, (i) => i.job);

  return (
    <>
      <PageHead title="Follow-ups" sub="Next steps pulled from every report. Tick them off as you go; they stay with the job." />
      <div className="chips" role="group" aria-label="Show" style={{ marginBottom: 14 }}>
        {(
          [
            ['open', 'Open', open.length],
            ['done', 'Done', items.length - open.length],
            ['all', 'All', items.length],
          ] as const
        ).map(([id, label, n]) => (
          <button key={id} type="button" className="chip" aria-pressed={show === id} onClick={() => setShow(id)}>
            {label} <span className="count">{n}</span>
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <section className="card">
          <Empty icon={ListChecks} title={show === 'open' ? 'Nothing to follow up' : 'No follow-ups here'}>
            When a report lists next steps, such as ordering a part or booking a return visit, they show up here.
          </Empty>
        </section>
      ) : (
        <div className="stack">
          {[...byJob.entries()].map(([job, list]) => (
            <section key={job.id} className="card">
              <div className="card-head">
                <div className="grow">
                  <Link to={paths.job(job.id)} className="row" style={{ textDecoration: 'none', gap: 8 }}>
                    <h2>{jobTitle(job)}</h2>
                    <ArrowRight aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" />
                  </Link>
                  <p className="small muted">
                    {[job.customer.name, job.customer.address].filter(Boolean).join(', ') || 'No customer'} · {relativeTime(job.createdAt)}
                  </p>
                </div>
                <StateChip state={jobState(job)} />
              </div>
              <ul className="followup-list">
                {list.map((f) => (
                  <li key={f.id}>
                    <label className={`check ${f.done ? 'done' : ''}`}>
                      <input type="checkbox" checked={f.done} onChange={(e) => setFollowUpDone(f.job, f.text, e.target.checked)} />
                      <span>{f.text}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

// ---------- Equipment ----------

export function Equipment() {
  const { jobs } = useStore();
  const list = equipmentFrom(jobs);
  const [open, setOpen] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  return (
    <>
      <PageHead title="Equipment" sub="Every appliance you have worked on, with details read from nameplate photos." />
      <section className="card card-flush">
        {list.length === 0 ? (
          <Empty icon={Wrench} title="No equipment yet">
            Take a photo of a nameplate on a job. Gemini Nano reads the make, model and serial number without sending the photo anywhere.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Equipment</th>
                  <th scope="col">Serial</th>
                  <th scope="col">Year</th>
                  <th scope="col">Site</th>
                  <th scope="col" className="num">
                    Visits
                  </th>
                  <th scope="col">Last service</th>
                  <th scope="col">Next service</th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <Fragment key={e.key}>
                    <tr>
                      <td>
                        <button type="button" className="btn btn-quiet btn-sm" style={{ padding: 0, fontWeight: 650, color: 'var(--ink)' }} aria-expanded={open === e.key} onClick={() => setOpen(open === e.key ? null : e.key)}>
                          {e.label}
                        </button>
                      </td>
                      <td className="mono small" data-label="Serial">{e.nameplate?.serial_number || '–'}</td>
                      <td className="mono small" data-label="Year">{e.nameplate?.manufacture_year || '–'}</td>
                      <td data-label="Site">{e.customerKey ? <Link to={paths.customer(e.customerKey)}>{e.customerName || e.address || 'Customer'}</Link> : <span className="faint">–</span>}</td>
                      <td className="num" data-label="Visits">{e.jobs.length}</td>
                      <td className="muted nowrap" data-label="Last service">{relativeTime(e.lastService)}</td>
                      <td className={`nowrap ${e.nextServiceDue && e.nextServiceDue < now ? 'bad-text' : 'muted'}`} data-label="Next service">
                        {e.nextServiceDue ? new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(e.nextServiceDue) : 'After sign-off'}
                      </td>
                    </tr>
                    {open === e.key && (
                      <tr>
                        <td colSpan={7} style={{ background: 'var(--surface-2)' }}>
                          <div className="stack">
                            {e.nameplate ? <NameplateView nameplate={e.nameplate} /> : <p className="muted small">No nameplate photo yet.</p>}
                            <div className="row-wrap">
                              {e.jobs.map((j) => (
                                <Link key={j.id} to={paths.job(j.id)} className="chip">
                                  {formatDateTime(j.createdAt)}
                                </Link>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
