import { DIRECT_COST, EXPENSE_CATEGORIES, expenseTotals, formatMoney, invoiceTotals } from './money.ts';
import type { Expense, ExpenseCategory, Invoice, Job } from './types.ts';

/**
 * Small-business reports, computed on the device from the user's own records.
 * Accrual basis: revenue counts when an invoice is issued (sent or paid),
 * costs when the receipt or bill is dated. Drafts and void invoices are ignored.
 */

export interface Period {
  from: number;
  to: number;
  label: string;
}

const DAY = 24 * 3600 * 1000;

export function periodOf(kind: 'this_month' | 'last_month' | 'quarter' | 'year' | 'last_12', now = new Date()): Period {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (kind) {
    case 'last_month':
      return { from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() - 1, label: new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1)) };
    case 'quarter': {
      const q = Math.floor(m / 3) * 3;
      return { from: new Date(y, q, 1).getTime(), to: new Date(y, q + 3, 1).getTime() - 1, label: `Q${q / 3 + 1} ${y}` };
    }
    case 'year':
      return { from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime() - 1, label: `${y}` };
    case 'last_12':
      return { from: new Date(y, m - 11, 1).getTime(), to: new Date(y, m + 1, 1).getTime() - 1, label: 'Last 12 months' };
    default:
      return { from: new Date(y, m, 1).getTime(), to: new Date(y, m + 1, 1).getTime() - 1, label: new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(now) };
  }
}

const inPeriod = (t: number, p: Period) => t >= p.from && t <= p.to;
const counts = (i: Invoice) => i.status === 'sent' || i.status === 'paid';

export interface ProfitAndLoss {
  revenueCents: number;
  directCostCents: number;
  grossProfitCents: number;
  overheadCents: number;
  netProfitCents: number;
  /** Net profit as a share of revenue, 0..1 (0 when there is no revenue). */
  marginShare: number;
  taxCollectedCents: number;
  taxPaidCents: number;
  cashInCents: number;
  invoiceCount: number;
  expenseCount: number;
  byCategory: { id: ExpenseCategory; label: string; cents: number }[];
}

export function profitAndLoss(invoices: Invoice[], expenses: Expense[], p: Period): ProfitAndLoss {
  let revenueCents = 0;
  let taxCollectedCents = 0;
  let cashInCents = 0;
  let invoiceCount = 0;
  for (const inv of invoices) {
    const t = invoiceTotals(inv);
    if (counts(inv) && inPeriod(inv.issueDate, p)) {
      revenueCents += t.netCents;
      taxCollectedCents += t.taxCents;
      invoiceCount++;
    }
    if (inv.status === 'paid' && inv.paidAt && inPeriod(inv.paidAt, p)) cashInCents += t.totalCents;
  }
  const cat = new Map<ExpenseCategory, number>();
  let directCostCents = 0;
  let overheadCents = 0;
  let taxPaidCents = 0;
  let expenseCount = 0;
  for (const e of expenses) {
    if (!inPeriod(e.date, p)) continue;
    const t = expenseTotals(e);
    expenseCount++;
    taxPaidCents += t.taxCents;
    cat.set(e.category, (cat.get(e.category) ?? 0) + t.netCents);
    if (DIRECT_COST.has(e.category)) directCostCents += t.netCents;
    else overheadCents += t.netCents;
  }
  const grossProfitCents = revenueCents - directCostCents;
  const netProfitCents = grossProfitCents - overheadCents;
  return {
    revenueCents,
    directCostCents,
    grossProfitCents,
    overheadCents,
    netProfitCents,
    marginShare: revenueCents > 0 ? netProfitCents / revenueCents : 0,
    taxCollectedCents,
    taxPaidCents,
    cashInCents,
    invoiceCount,
    expenseCount,
    byCategory: EXPENSE_CATEGORIES.map((c) => ({ ...c, cents: cat.get(c.id) ?? 0 }))
      .filter((c) => c.cents > 0)
      .toSorted((a, b) => b.cents - a.cents),
  };
}

export interface MonthPoint {
  key: string;
  label: string;
  revenueCents: number;
  costCents: number;
}

/** Revenue and costs per calendar month, oldest first. */
export function monthlySeries(invoices: Invoice[], expenses: Expense[], months = 6, now = new Date()): MonthPoint[] {
  const points: MonthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime() - 1;
    const p = { from: start.getTime(), to: end, label: '' };
    const pl = profitAndLoss(invoices, expenses, p);
    points.push({
      key: `${start.getFullYear()}-${start.getMonth() + 1}`,
      label: new Intl.DateTimeFormat('en', { month: 'short' }).format(start),
      revenueCents: pl.revenueCents,
      costCents: pl.directCostCents + pl.overheadCents,
    });
  }
  return points;
}

export interface JobProfit {
  job: Job;
  revenueCents: number;
  costCents: number;
  profitCents: number;
  marginShare: number;
}

/** Per job: invoiced (net) against costs booked to the job. Only jobs with either side. */
export function jobProfitability(jobs: Job[], invoices: Invoice[], expenses: Expense[]): JobProfit[] {
  return jobs
    .map((job) => {
      const revenueCents = invoices.filter((i) => i.jobId === job.id && counts(i)).reduce((n, i) => n + invoiceTotals(i).netCents, 0);
      const costCents = expenses.filter((e) => e.jobId === job.id).reduce((n, e) => n + expenseTotals(e).netCents, 0);
      const profitCents = revenueCents - costCents;
      return { job, revenueCents, costCents, profitCents, marginShare: revenueCents > 0 ? profitCents / revenueCents : 0 };
    })
    .filter((r) => r.revenueCents > 0 || r.costCents > 0)
    .toSorted((a, b) => b.profitCents - a.profitCents);
}

export interface Aging {
  currentCents: number;
  d1to30Cents: number;
  d31to60Cents: number;
  d60plusCents: number;
  totalCents: number;
  overdue: Invoice[];
}

/** Money owed by customers on sent, unpaid invoices, by days past due. */
export function receivablesAging(invoices: Invoice[], now = Date.now()): Aging {
  const a: Aging = { currentCents: 0, d1to30Cents: 0, d31to60Cents: 0, d60plusCents: 0, totalCents: 0, overdue: [] };
  for (const inv of invoices) {
    if (inv.status !== 'sent') continue;
    const total = invoiceTotals(inv).totalCents;
    const late = Math.floor((now - inv.dueDate) / DAY);
    a.totalCents += total;
    if (late <= 0) a.currentCents += total;
    else {
      a.overdue.push(inv);
      if (late <= 30) a.d1to30Cents += total;
      else if (late <= 60) a.d31to60Cents += total;
      else a.d60plusCents += total;
    }
  }
  a.overdue.sort((x, y) => x.dueDate - y.dueDate);
  return a;
}

/**
 * The figures an AI may see to write a business summary: totals and category
 * names only, never customer or supplier names.
 */
export function summaryFacts(pl: ProfitAndLoss, prev: ProfitAndLoss, aging: Aging, period: string, currency: string) {
  // Amounts are pre-formatted so the model quotes them exactly as the reports show them.
  const m = (c: number) => formatMoney(c, currency);
  return {
    period,
    revenue: m(pl.revenueCents),
    revenue_previous_period: m(prev.revenueCents),
    direct_costs: m(pl.directCostCents),
    overheads: m(pl.overheadCents),
    net_profit: m(pl.netProfitCents),
    net_margin_percent: Math.round(pl.marginShare * 100),
    invoices_issued: pl.invoiceCount,
    biggest_cost_categories: pl.byCategory.slice(0, 3).map((c) => ({ category: c.label, amount: m(c.cents) })),
    owed_by_customers: m(aging.totalCents),
    overdue_more_than_30_days: m(aging.d31to60Cents + aging.d60plusCents),
  };
}
