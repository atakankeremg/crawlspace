import type { Expense, ExpenseCategory, Invoice, InvoiceLine } from './types.ts';

/**
 * Money is kept in integer minor units (cents, pence, kuruş). These helpers
 * are pure so they can be tested and reused by reports, documents and AI steps.
 */

export const CURRENCIES = [
  { code: 'GBP', label: 'British pound (£)' },
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'USD', label: 'US dollar ($)' },
  { code: 'TRY', label: 'Turkish lira (₺)' },
  { code: 'CAD', label: 'Canadian dollar (CA$)' },
  { code: 'AUD', label: 'Australian dollar (A$)' },
] as const;

export const TAX_LABELS = ['VAT', 'Sales tax', 'GST', 'KDV', 'Tax'] as const;

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; label: string }[] = [
  { id: 'parts', label: 'Parts' },
  { id: 'materials', label: 'Materials' },
  { id: 'fuel', label: 'Fuel' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'tools', label: 'Tools & equipment' },
  { id: 'subcontract', label: 'Subcontractors' },
  { id: 'office', label: 'Office & software' },
  { id: 'other', label: 'Other' },
];

/** Costs that are directly part of doing jobs (gross margin), as opposed to overheads. */
export const DIRECT_COST: ReadonlySet<ExpenseCategory> = new Set(['parts', 'materials', 'subcontract']);

export function formatMoney(cents: number, currency: string, opts: { compact?: boolean } = {}): string {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    notation: opts.compact && Math.abs(cents) >= 1_000_000 ? 'compact' : 'standard',
    maximumFractionDigits: opts.compact ? 0 : 2,
  }).format(cents / 100);
}

/** Parses user input such as "1,234.50" or "85" into minor units; empty or invalid gives 0. */
export function toCents(input: string | number): number {
  const n = typeof input === 'number' ? input : Number(String(input).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function lineTotal(l: { qty: number; unitCents: number }): number {
  return Math.round(l.qty * l.unitCents);
}

export interface Totals {
  netCents: number;
  taxCents: number;
  totalCents: number;
}

export function invoiceTotals(inv: Pick<Invoice, 'lines' | 'taxRate'>): Totals {
  const netCents = inv.lines.reduce((n, l) => n + lineTotal(l), 0);
  const taxCents = Math.round((netCents * inv.taxRate) / 100);
  return { netCents, taxCents, totalCents: netCents + taxCents };
}

export function expenseTotals(e: Pick<Expense, 'lines' | 'taxCents'>): Totals {
  const netCents = e.lines.reduce((n, l) => n + lineTotal(l), 0);
  return { netCents, taxCents: e.taxCents, totalCents: netCents + e.taxCents };
}

/** Next number in the series, e.g. INV-0007 after INV-0006 (gaps and other prefixes are ignored). */
export function nextInvoiceNumber(existing: string[], prefix: string): string {
  const max = existing.reduce((m, n) => {
    if (!n.startsWith(prefix)) return m;
    const v = Number(n.slice(prefix.length).replace(/\D/g, ''));
    return Number.isFinite(v) ? Math.max(m, v) : m;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export type InvoiceState = 'draft' | 'due' | 'overdue' | 'paid' | 'void';

export function invoiceState(inv: Pick<Invoice, 'status' | 'dueDate'>, now = Date.now()): InvoiceState {
  if (inv.status === 'paid' || inv.status === 'void' || inv.status === 'draft') return inv.status;
  return inv.dueDate < now ? 'overdue' : 'due';
}

/** A price book learned from past invoices: the latest unit price used for each description. */
export function priceBook(invoices: Pick<Invoice, 'lines' | 'issueDate'>[]): Map<string, number> {
  const book = new Map<string, { at: number; cents: number }>();
  for (const inv of invoices) {
    for (const l of inv.lines) {
      const key = l.description.trim().toLowerCase();
      if (!key || l.unitCents <= 0) continue;
      const prev = book.get(key);
      if (!prev || inv.issueDate >= prev.at) book.set(key, { at: inv.issueDate, cents: l.unitCents });
    }
  }
  return new Map([...book].map(([k, v]) => [k, v.cents]));
}

export function sumLines(lines: InvoiceLine[], kind?: InvoiceLine['kind']): number {
  return lines.filter((l) => !kind || l.kind === kind).reduce((n, l) => n + lineTotal(l), 0);
}

const symbolCache = new Map<string, string>();

/** The currency's symbol as printed in English, e.g. "£" or "CA$". */
export function currencySymbol(currency: string): string {
  let s = symbolCache.get(currency);
  if (!s) {
    s = new Intl.NumberFormat('en', { style: 'currency', currency }).formatToParts(0).find((x) => x.type === 'currency')?.value ?? currency;
    symbolCache.set(currency, s);
  }
  return s;
}
