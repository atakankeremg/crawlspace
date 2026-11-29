import { useState } from 'react';
import { ChartColumn, CircleAlert, Download, Printer, ShieldCheck, Sparkles, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { summariseBusiness, type BusinessSummary } from '../ai/engine';
import { Columns, HBars } from '../components/Charts';
import { logSessionStep } from '../lib/ai-log';
import { errorText } from '../lib/errors';
import { jobProfitability, monthlySeries, periodOf, profitAndLoss, receivablesAging, summaryFacts, type Period } from '../lib/finance';
import { jobTitle } from '../lib/insights';
import { DIRECT_COST, invoiceTotals } from '../lib/money';
import { expenses, invoices } from '../lib/records';
import { navigate, paths } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useStore } from '../lib/store';
import type { LedgerEntry } from '../lib/types';
import { useMoney } from '../lib/use-money';
import { Empty, Link, OpenCell, PageHead, Stat, WhereBadge } from '../ui/primitives';
import { rowOpen } from '../lib/row';
import { toast } from '../ui/toast';
import { loadDemoCompany } from '../lib/demo';

type PeriodKind = Parameters<typeof periodOf>[0];
const PERIODS: { id: PeriodKind; label: string }[] = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'quarter', label: 'This quarter' },
  { id: 'year', label: 'This year' },
  { id: 'last_12', label: 'Last 12 months' },
];

/** The same length of time immediately before a period, for comparison. */
function previousOf(kind: PeriodKind, p: Period, now: Date): Period {
  if (kind === 'this_month') return periodOf('last_month', now);
  if (kind === 'last_month') return periodOf('last_month', new Date(now.getFullYear(), now.getMonth() - 1, 15));
  const span = p.to - p.from + 1;
  return { from: p.from - span, to: p.from - 1, label: 'previous period' };
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

export function Reports() {
  const { jobs } = useStore();
  const invoiceList = invoices.use().items;
  const expenseList = expenses.use().items;
  const settings = useSettings();
  const money = useMoney();
  const [now] = useState(() => new Date());
  const [kind, setKind] = useState<PeriodKind>('this_month');
  const [summary, setSummary] = useState<{ s: BusinessSummary; entry: LedgerEntry; kind: PeriodKind } | null>(null);
  const [busy, setBusy] = useState(false);

  const period = periodOf(kind, now);
  const prevPeriod = previousOf(kind, period, now);
  const pl = profitAndLoss(invoiceList, expenseList, period);
  const prev = profitAndLoss(invoiceList, expenseList, prevPeriod);
  const aging = receivablesAging(invoiceList, now.getTime());
  const series = monthlySeries(invoiceList, expenseList, kind === 'last_12' || kind === 'year' ? 12 : 6, now);
  const inPeriod = (t: number) => t >= period.from && t <= period.to;
  const profits = jobProfitability(
    jobs.filter((j) => inPeriod(j.signedOff ?? j.createdAt)),
    invoiceList,
    expenseList,
  ).slice(0, 10);
  const direct = pl.byCategory.filter((c) => DIRECT_COST.has(c.id));
  const overheads = pl.byCategory.filter((c) => !DIRECT_COST.has(c.id));
  const revenueChange = prev.revenueCents > 0 ? (pl.revenueCents - prev.revenueCents) / prev.revenueCents : null;
  const empty = invoiceList.length === 0 && expenseList.length === 0;

  const summarise = async () => {
    setBusy(true);
    try {
      const facts = summaryFacts(pl, prev, aging, period.label, settings.business.currency);
      const { summary: s, entry } = await summariseBusiness(facts);
      logSessionStep(entry);
      setSummary({ s, entry, kind });
    } catch (e) {
      toast(errorText(e), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const m = (c: number) => (c / 100).toFixed(2);
    const rows: (string | number)[][] = [
      ['Profit and loss', period.label, settings.business.currency],
      [],
      ['Revenue (net of tax)', m(pl.revenueCents)],
      ...direct.map((c) => [`Direct cost: ${c.label}`, m(-c.cents)]),
      ['Gross profit', m(pl.grossProfitCents)],
      ...overheads.map((c) => [`Overhead: ${c.label}`, m(-c.cents)]),
      ['Net profit', m(pl.netProfitCents)],
      ['Net margin %', Math.round(pl.marginShare * 100)],
      [],
      [`${settings.business.taxLabel} collected`, m(pl.taxCollectedCents)],
      [`${settings.business.taxLabel} paid on purchases`, m(pl.taxPaidCents)],
      [],
      ['Invoice', 'Date', 'Customer', 'Status', 'Net', 'Tax', 'Total'],
      ...invoiceList
        .filter((i) => inPeriod(i.issueDate) && i.status !== 'draft')
        .map((i) => {
          const t = invoiceTotals(i);
          return [i.number, new Date(i.issueDate).toISOString().slice(0, 10), i.customer.name, i.status, m(t.netCents), m(t.taxCents), m(t.totalCents)];
        }),
    ];
    const csv = rows.map((r) => r.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    a.download = `profit-and-loss-${period.label.toLowerCase().replaceAll(' ', '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (empty)
    return (
      <>
        <PageHead title="Reports" sub="Profit and loss, job profitability and money owed, from your invoices and expenses." />
        <section className="card">
          <Empty
            icon={ChartColumn}
            title="Nothing to report yet"
            action={
              <div className="row-wrap" style={{ justifyContent: 'center' }}>
                <Link to={paths.invoices()} className="btn btn-ghost">
                  Create an invoice
                </Link>
                <button type="button" className="btn btn-primary" onClick={() => toast(`Sample company loaded: ${loadDemoCompany()} records`)}>
                  Load sample company
                </button>
              </div>
            }
          >
            Reports fill in as you invoice jobs and record expenses. To see them populated now, load the fictional sample company; it can be removed in Settings.
          </Empty>
        </section>
      </>
    );

  return (
    <>
      <PageHead
        title="Reports"
        sub={`${period.label}. Accrual basis: revenue when invoiced, costs on the receipt date. Amounts before tax.`}
        actions={
          <>
            <button type="button" className="btn btn-ghost no-print" onClick={exportCsv}>
              <Download aria-hidden="true" /> Export CSV
            </button>
            <button type="button" className="btn btn-ghost no-print" onClick={() => window.print()}>
              <Printer aria-hidden="true" /> Print / PDF
            </button>
          </>
        }
      />
      <div className="chips no-print" role="group" aria-label="Report period" style={{ marginBottom: 'var(--gap)' }}>
        {PERIODS.map((p) => (
          <button key={p.id} type="button" className={`chip ${kind === p.id ? 'chip-on' : ''}`} aria-pressed={kind === p.id} onClick={() => setKind(p.id)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-4" style={{ marginBottom: 'var(--gap)' }}>
        <Stat
          icon={revenueChange !== null && revenueChange < 0 ? TrendingDown : TrendingUp}
          label="Revenue"
          value={money(pl.revenueCents)}
          note={revenueChange === null ? `${pl.invoiceCount} invoices` : `${revenueChange >= 0 ? '+' : ''}${Math.round(revenueChange * 100)}% vs ${prevPeriod.label}`}
        />
        <Stat icon={ChartColumn} label="Gross profit" value={money(pl.grossProfitCents)} note={pl.revenueCents ? `${pct(pl.grossProfitCents / pl.revenueCents)} after parts and materials` : '–'} />
        <Stat icon={Wallet} label="Net profit" value={money(pl.netProfitCents)} note={`${pct(pl.marginShare)} margin`} alert={pl.netProfitCents < 0} />
        <Stat icon={CircleAlert} label="Owed to you" value={money(aging.totalCents)} note={`${aging.overdue.length} overdue`} alert={aging.overdue.length > 0} to={paths.invoices('overdue')} />
      </div>

      <section className="card ai-summary no-print" aria-labelledby="ai-sum-h">
        <div className="card-head" style={{ padding: 0 }}>
          <div className="grow">
            <h2 id="ai-sum-h">
              <Sparkles aria-hidden="true" style={{ width: 18, height: 18, verticalAlign: -3 }} /> AI summary of {period.label}
            </h2>
            <p className="muted small">Gemini reads only the totals on this page. Customer and supplier names never leave the device for this step.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => void summarise()} disabled={busy}>
            {busy ? 'Writing…' : summary?.kind === kind ? 'Write again' : 'Summarise'}
          </button>
        </div>
        {summary && summary.kind === kind && (
          <div className="stack-sm" style={{ marginTop: 12 }}>
            <p>
              <strong>{summary.s.headline}</strong>
            </p>
            <ul>
              {summary.s.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            {summary.s.watch && (
              <p className="small">
                <strong>Next month:</strong> {summary.s.watch}
              </p>
            )}
            <p className="tiny faint row-wrap" style={{ gap: 6 }}>
              <WhereBadge where={summary.entry.where} engine={summary.entry.engine} />
              <ShieldCheck aria-hidden="true" style={{ width: 13, height: 13 }} /> Logged in <Link to={paths.privacy}>Privacy &amp; AI</Link>. Check figures against the statement below.
            </p>
          </div>
        )}
      </section>

      <div className="grid grid-2" style={{ marginBottom: 'var(--gap)' }}>
        <section className="card" aria-labelledby="pl-h">
          <h2 id="pl-h">Profit and loss</h2>
          <table className="statement">
            <tbody>
              <tr className="st-strong">
                <th scope="row">Revenue</th>
                <td className="num">{money(pl.revenueCents)}</td>
              </tr>
              {direct.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="st-indent">
                    {c.label}
                  </th>
                  <td className="num">−{money(c.cents)}</td>
                </tr>
              ))}
              <tr className="st-total">
                <th scope="row">Gross profit</th>
                <td className="num">{money(pl.grossProfitCents)}</td>
              </tr>
              {overheads.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="st-indent">
                    {c.label}
                  </th>
                  <td className="num">−{money(c.cents)}</td>
                </tr>
              ))}
              <tr className={`st-total st-grand ${pl.netProfitCents < 0 ? 'bad-text' : ''}`}>
                <th scope="row">Net profit</th>
                <td className="num">{money(pl.netProfitCents)}</td>
              </tr>
              <tr>
                <th scope="row" className="st-indent">
                  Net margin
                </th>
                <td className="num">{pct(pl.marginShare)}</td>
              </tr>
            </tbody>
          </table>
          <h3 className="small" style={{ marginTop: 16 }}>
            {settings.business.taxLabel}
          </h3>
          <table className="statement">
            <tbody>
              <tr>
                <th scope="row">Collected on invoices</th>
                <td className="num">{money(pl.taxCollectedCents)}</td>
              </tr>
              <tr>
                <th scope="row">Paid on purchases</th>
                <td className="num">−{money(pl.taxPaidCents)}</td>
              </tr>
              <tr className="st-total">
                <th scope="row">Estimated to pay</th>
                <td className="num">{money(pl.taxCollectedCents - pl.taxPaidCents)}</td>
              </tr>
            </tbody>
          </table>
          <p className="tiny faint">A management estimate from your own records, not a tax return. Cash received in the period: {money(pl.cashInCents)}.</p>
        </section>

        <section className="card" aria-labelledby="trend-h">
          <h2 id="trend-h">Revenue and costs by month</h2>
          <Columns
            label="Revenue and costs by month"
            format={(v) => money(v)}
            series={[
              { key: 'rev', label: 'Revenue', color: 'var(--accent)' },
              { key: 'cost', label: 'Costs', color: 'var(--cloud)' },
            ]}
            points={series.map((p) => ({ key: p.key, label: p.label, values: [p.revenueCents, p.costCents] }))}
          />
        </section>
      </div>

      <div className="grid grid-2">
        <section className="card card-flush" aria-labelledby="jp-h">
          <div className="card-head">
            <div className="grow">
              <h2 id="jp-h">Job profitability</h2>
              <p className="muted small">Invoiced, less parts and costs booked to the job. Labour is your time, not a cost here.</p>
            </div>
          </div>
          {profits.length === 0 ? (
            <p className="muted small" style={{ padding: '0 var(--pad) var(--pad)' }}>
              No invoiced jobs in this period.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col" className="num">
                      Invoiced
                    </th>
                    <th scope="col" className="num">
                      Costs
                    </th>
                    <th scope="col" className="num">
                      Profit
                    </th>
                    <th scope="col" className="num">
                      Margin
                    </th>
                    <th scope="col">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {profits.map((r) => (
                    <tr key={r.job.id} {...rowOpen(() => navigate(paths.job(r.job.id)))}>
                      <td>
                        <Link to={paths.job(r.job.id)}>{jobTitle(r.job)}</Link>
                      </td>
                      <td className="num" data-label="Invoiced">
                        {money(r.revenueCents)}
                      </td>
                      <td className="num" data-label="Costs">
                        {money(r.costCents)}
                      </td>
                      <td className={`num ${r.profitCents < 0 ? 'bad-text' : ''}`} data-label="Profit">
                        {money(r.profitCents)}
                      </td>
                      <td className="num" data-label="Margin">
                        {r.revenueCents ? pct(r.marginShare) : '–'}
                      </td>
                      <OpenCell to={paths.job(r.job.id)} label={jobTitle(r.job)} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="ag-h">
          <h2 id="ag-h">Money owed to you</h2>
          <p className="muted small">Sent invoices not yet paid, by days past the due date. Today, not limited to the period.</p>
          <HBars
            label="Receivables by age"
            bars={[
              { key: 'c', label: 'Not yet due', value: aging.currentCents, display: money(aging.currentCents), color: 'var(--ok)' },
              { key: '30', label: '1–30 days late', value: aging.d1to30Cents, display: money(aging.d1to30Cents), color: 'var(--warn)' },
              { key: '60', label: '31–60 days late', value: aging.d31to60Cents, display: money(aging.d31to60Cents), color: 'var(--bad)' },
              { key: '60+', label: 'Over 60 days', value: aging.d60plusCents, display: money(aging.d60plusCents), color: 'var(--bad)' },
            ]}
          />
          {aging.overdue.length > 0 && (
            <ul className="rows small" style={{ marginTop: 12 }}>
              {aging.overdue.map((i) => (
                <li key={i.id} className="row" style={{ padding: '6px 0' }}>
                  <Link to={paths.invoice(i.id)} className="mono">
                    {i.number}
                  </Link>
                  <span className="grow">{i.customer.name}</span>
                  <span className="bad-text nowrap">{Math.floor((now.getTime() - i.dueDate) / 86400000)} d late</span>
                  <span className="num">{money(invoiceTotals(i).totalCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
