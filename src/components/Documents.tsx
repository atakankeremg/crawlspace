import type { ReactNode } from 'react';
import { BrandMark } from './AppShell';
import { HAZARD_LABELS } from '../lib/safety';
import { SAFETY_DISCLAIMER } from '../lib/report-text';
import { formatMoney, invoiceTotals, lineTotal } from '../lib/money';
import { jobTitle } from '../lib/insights';
import { dateText, RESOLUTION_TEXT } from '../lib/documents';
import type { Settings } from '../lib/settings';
import type { Invoice, Job } from '../lib/types';

/*
 * Printable business documents. Each renders an A4 sheet that is shown on
 * screen as a preview and printed (or saved as PDF) on its own, without the
 * app around it. Layout and wording follow common international practice:
 * issuer and recipient blocks, document number and dates, line table,
 * tax breakdown and payment terms.
 */

function Issuer({ settings }: { settings: Settings }) {
  const b = settings.business;
  const company = settings.profile.company || settings.profile.name || 'Your company';
  return (
    <div className="doc-issuer">
      <div className="doc-brand">
        <BrandMark />
        <strong>{company}</strong>
      </div>
      <div className="doc-lines">
        {b.address && <span className="pre">{b.address}</span>}
        {b.phone && <span>{b.phone}</span>}
        {b.email && <span>{b.email}</span>}
        {b.taxId && (
          <span>
            {b.taxLabel} no. {b.taxId}
          </span>
        )}
      </div>
    </div>
  );
}

function Party({ title, name, lines }: { title: string; name: string; lines: (string | undefined)[] }) {
  return (
    <div className="doc-party">
      <span className="doc-label">{title}</span>
      <strong>{name || '–'}</strong>
      {lines.filter(Boolean).map((l) => (
        <span key={l} className="pre">
          {l}
        </span>
      ))}
    </div>
  );
}

function Meta({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="doc-meta">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function InvoiceDocument({ invoice, settings, job }: { invoice: Invoice; settings: Settings; job?: Job }) {
  const b = settings.business;
  const money = (c: number) => formatMoney(c, b.currency);
  const t = invoiceTotals(invoice);
  const paid = invoice.status === 'paid';
  const title = paid ? 'Receipt' : invoice.status === 'draft' ? 'Draft invoice' : 'Invoice';
  return (
    <article className={`doc ${invoice.status === 'void' ? 'doc-void' : ''}`} aria-label={`${title} ${invoice.number}`}>
      <header className="doc-head">
        <Issuer settings={settings} />
        <div className="doc-title">
          <h2>{title}</h2>
          <span className="mono">{invoice.number}</span>
          {paid && <span className="doc-stamp">Paid</span>}
          {invoice.status === 'void' && <span className="doc-stamp bad">Void</span>}
        </div>
      </header>
      <div className="doc-parties">
        <Party title="Bill to" name={invoice.customer.name} lines={[invoice.customer.address, invoice.customer.email, invoice.customer.phone]} />
        <Meta
          rows={[
            ['Issue date', dateText(invoice.issueDate)],
            ...(paid && invoice.paidAt ? ([['Paid on', dateText(invoice.paidAt)]] as [string, ReactNode][]) : ([['Due date', dateText(invoice.dueDate)]] as [string, ReactNode][])),
            ...(job ? ([['Job', jobTitle(job)]] as [string, ReactNode][]) : []),
            ...(job?.signedOff ? ([['Work completed', dateText(job.signedOff)]] as [string, ReactNode][]) : []),
          ]}
        />
      </div>
      <table className="doc-table">
        <thead>
          <tr>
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
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.description || '–'}</td>
              <td className="num">{l.kind === 'labour' ? `${l.qty} h` : l.qty}</td>
              <td className="num">{money(l.unitCents)}</td>
              <td className="num">{money(lineTotal(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="doc-totals">
        <dl>
          <div>
            <dt>Subtotal</dt>
            <dd>{money(t.netCents)}</dd>
          </div>
          <div>
            <dt>
              {b.taxLabel} {invoice.taxRate}%
            </dt>
            <dd>{money(t.taxCents)}</dd>
          </div>
          <div className="doc-grand">
            <dt>{paid ? 'Total paid' : 'Total due'}</dt>
            <dd>{money(t.totalCents)}</dd>
          </div>
        </dl>
      </div>
      <footer className="doc-foot">
        {invoice.notes && <p className="pre">{invoice.notes}</p>}
        {!paid && b.paymentTermsDays > 0 && <p>Payment terms: {b.paymentTermsDays} days from the issue date. Please quote {invoice.number} with your payment.</p>}
        {paid && invoice.paymentMethod && <p>Received by {invoice.paymentMethod.replace('_', ' ')}. Thank you.</p>}
        <p className="doc-small">All amounts in {b.currency}.</p>
      </footer>
    </article>
  );
}

export function ServiceFormDocument({ job, settings }: { job: Job; settings: Settings }) {
  const r = job.report;
  const np = job.nameplate;
  return (
    <article className="doc" aria-label={`Service report ${jobTitle(job)}`}>
      <header className="doc-head">
        <Issuer settings={settings} />
        <div className="doc-title">
          <h2>Service report</h2>
          <span className="mono">Ref. {job.id.replaceAll('-', '').slice(-8).toUpperCase()}</span>
          {job.signedOff && <span className="doc-stamp">Signed off</span>}
        </div>
      </header>
      <div className="doc-parties">
        <Party title="Customer / site" name={job.customer.name} lines={[job.customer.address, job.customer.phone, job.customer.email]} />
        <Meta
          rows={[
            ['Visit date', dateText(job.createdAt)],
            ['Technician', settings.profile.name || '–'],
            ...(job.signedOff ? ([['Signed off', dateText(job.signedOff)]] as [string, ReactNode][]) : []),
            ...(job.labourHours ? ([['Time on site', `${job.labourHours} h`]] as [string, ReactNode][]) : []),
          ]}
        />
      </div>

      <section className="doc-section">
        <h3>Equipment</h3>
        <p>
          <strong>{r?.equipment || np?.manufacturer || '–'}</strong>
          {r?.location && ` · ${r.location}`}
        </p>
        {np && (np.manufacturer || np.model_number || np.serial_number) && (
          <p className="doc-small">
            {[np.manufacturer, np.model_number && `Model ${np.model_number}`, np.serial_number && `S/N ${np.serial_number}`, np.manufacture_year && `Year ${np.manufacture_year}`].filter(Boolean).join(' · ')}
          </p>
        )}
      </section>

      {r && (
        <>
          <section className="doc-section">
            <h3>Work carried out</h3>
            {r.problem && (
              <p>
                <strong>Found:</strong> {r.problem}
              </p>
            )}
            {r.actions.length > 0 && (
              <ul>
                {r.actions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            <p>
              <strong>Outcome:</strong> {r.status === 'resolved' ? 'Resolved' : r.status === 'unsafe' ? 'Unsafe: see safety section' : 'Further work needed'}
            </p>
          </section>
          <div className="doc-cols">
            {r.parts.length > 0 && (
              <section className="doc-section">
                <h3>Parts fitted</h3>
                <table className="doc-table compact">
                  <tbody>
                    {r.parts.map((p) => (
                      <tr key={p.name}>
                        <td>{p.name}</td>
                        <td className="num">× {p.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            {r.readings.length > 0 && (
              <section className="doc-section">
                <h3>Readings</h3>
                <table className="doc-table compact">
                  <tbody>
                    {r.readings.map((x) => (
                      <tr key={x.label}>
                        <td>{x.label}</td>
                        <td className="num">
                          {x.value} {x.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>
          {job.hazards.length > 0 && (
            <section className="doc-section doc-safety">
              <h3>Safety</h3>
              <ul>
                {job.hazards.map((h) => (
                  <li key={h.id}>
                    <strong>{HAZARD_LABELS[h.category]}</strong>: {h.resolution ? RESOLUTION_TEXT[h.resolution] : 'Not yet resolved'}
                    {h.note && ` (${h.note})`}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {r.follow_ups.length > 0 && (
            <section className="doc-section">
              <h3>Recommended next steps</h3>
              <ul>
                {r.follow_ups.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <div className="doc-signs">
        <div>
          {job.signatures?.technician ? <img src={job.signatures.technician} alt="Technician signature" /> : <span className="doc-sign-line" />}
          <span className="doc-label">Technician{settings.profile.name ? `: ${settings.profile.name}` : ''}</span>
        </div>
        <div>
          {job.signatures?.customer ? <img src={job.signatures.customer} alt="Customer signature" /> : <span className="doc-sign-line" />}
          <span className="doc-label">Customer{job.signatures?.customerName ? `: ${job.signatures.customerName}` : ''}</span>
        </div>
      </div>
      <footer className="doc-foot">
        <p className="doc-small">{SAFETY_DISCLAIMER}</p>
      </footer>
    </article>
  );
}
