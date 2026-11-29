import { Fragment, useState } from 'react';
import { ArrowRight, ListChecks, MapPin, Mail, Phone, Plus, Users, Wrench } from 'lucide-react';
import { JobRow } from '../components/JobRow';
import { NameplateView } from '../components/ReportView';
import { allFollowUps, customersFrom, equipmentFrom, formatDateTime, jobState, jobTitle, relativeTime } from '../lib/insights';
import { paths } from '../lib/router';
import { setFollowUpDone, useStore } from '../lib/store';
import { createBlankJob } from '../lib/sample-jobs';
import { useSettings } from '../lib/settings';
import { Empty, Link, PageHead, StateChip } from '../ui/primitives';
import { Avatar } from '../components/Account';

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

// ---------- Customers ----------

export function Customers() {
  const { jobs } = useStore();
  const list = customersFrom(jobs);
  return (
    <>
      <PageHead title="Customers" sub="Built from your jobs. Customer details are stored in your account and never sent to an AI model." />
      <section className="card card-flush">
        {list.length === 0 ? (
          <Empty icon={Users} title="No customers yet">
            Add a customer’s name or email on a job and they appear here with their visit history.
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
                  <th scope="col">Open items</th>
                  <th scope="col">Last visit</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.key}>
                    <td>
                      <div className="row">
                        <Avatar name={c.name || c.email} />
                        <div style={{ minWidth: 0 }}>
                          <Link to={paths.customer(c.key)}>{c.name || c.email || 'Unnamed customer'}</Link>
                          {c.email && <div className="tiny faint">{c.email}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="muted" data-label="Address">{c.address || '–'}</td>
                    <td className="num" data-label="Jobs">{c.jobs.length}</td>
                    <td data-label="Open items">
                      <div className="row-wrap">
                        {c.openHazards > 0 && <span className="status status-unsafe">{c.openHazards} hazard{c.openHazards > 1 ? 's' : ''}</span>}
                        {c.openFollowUps > 0 && <span className="status status-needs_follow_up">{c.openFollowUps} follow-up{c.openFollowUps > 1 ? 's' : ''}</span>}
                        {c.openHazards === 0 && c.openFollowUps === 0 && <span className="faint small">None</span>}
                      </div>
                    </td>
                    <td className="muted nowrap" data-label="Last visit">{relativeTime(c.lastVisit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export function CustomerPage({ ckey }: { ckey: string }) {
  const { jobs, pendingIds, ready } = useStore();
  const settings = useSettings();
  const c = customersFrom(jobs).find((x) => x.key === ckey);
  if (!c)
    return ready ? (
      <Empty icon={Users} title="Customer not found" action={<Link to={paths.customers} className="btn btn-ghost">All customers</Link>} />
    ) : (
      <p className="muted">Loading…</p>
    );
  const equipment = equipmentFrom(c.jobs);
  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to={paths.customers}>Customers</Link>
            <span aria-hidden="true">/</span>
          </>
        }
        title={c.name || c.email || 'Customer'}
        sub={`${c.jobs.length} visit${c.jobs.length > 1 ? 's' : ''}, last ${relativeTime(c.lastVisit)}`}
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => createBlankJob(settings.defaultLanguage, { name: c.name, address: c.address, email: c.email, phone: c.phone })}
          >
            <Plus aria-hidden="true" /> New job for this customer
          </button>
        }
      />
      <div className="split">
        <section className="card card-flush" aria-labelledby="ch-h">
          <div className="card-head">
            <h2 id="ch-h">Visit history</h2>
          </div>
          <ul className="rows">
            {c.jobs.map((j) => (
              <li key={j.id}>
                <JobRow job={j} pending={pendingIds.has(j.id)} showCustomer={false} />
              </li>
            ))}
          </ul>
        </section>
        <aside>
          <section className="card">
            <h2>Contact</h2>
            <ul className="rows small">
              {c.address && (
                <li className="row" style={{ padding: '8px 0' }}>
                  <MapPin aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" /> {c.address}
                </li>
              )}
              {c.email && (
                <li className="row" style={{ padding: '8px 0' }}>
                  <Mail aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" />
                  <a href={`mailto:${c.email}`}>{c.email}</a>
                </li>
              )}
              {c.phone && (
                <li className="row" style={{ padding: '8px 0' }}>
                  <Phone aria-hidden="true" style={{ width: 16, height: 16 }} className="faint" />
                  <a href={`tel:${c.phone.replaceAll(' ', '')}`}>{c.phone}</a>
                </li>
              )}
            </ul>
          </section>
          {equipment.length > 0 && (
            <section className="card">
              <h2>Equipment on site</h2>
              {equipment.map((e) => (
                <div key={e.key} className="stack-sm">
                  <strong>{e.label}</strong>
                  {e.nameplate?.serial_number && <span className="mono small muted">S/N {e.nameplate.serial_number}</span>}
                  <span className="tiny faint">Last serviced {formatDateTime(e.lastService)}</span>
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>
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
