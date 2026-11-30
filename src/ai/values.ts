/** Small models sometimes fill an empty field with a stand-in such as "[]" or "N/A". */
const EMPTY_STAND_IN = /^(?:\[\s*\]|\{\s*\}|null|undefined|n\/?a|none|-+)$/i;

/** ...or wrap a whole value in brackets or quotes, as in "[Order a new valve]". */
const WRAPPED = /^(?:\[(.*)\]|"(.*)"|'(.*)')$/s;

export const asString = (v: unknown): string => {
  let s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
  const m = WRAPPED.exec(s);
  if (m) s = (m[1] ?? m[2] ?? m[3] ?? '').trim();
  return EMPTY_STAND_IN.test(s) ? '' : s;
};

export const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.map(asString).filter(Boolean) : []);

/** Drops repeats that differ only in case, spacing or a trailing full stop, keeping the first wording. */
export function uniqueLines(lines: string[]): string[] {
  const seen = new Set<string>();
  return lines.filter((l) => {
    const key = l.toLowerCase().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

const NOT_DONE = /^(?:(?:the )?technician )?(?:did ?n[o']t|didnt|did not|has not|hasn't|was not|wasn't|not|no |could not|couldn't|unable to)\b/i;

/**
 * Small models sometimes list things that were NOT done as work done
 * ("Did not cap anything"). Those move to follow-ups, where an open item belongs.
 */
export function splitNotDone(actions: string[]): { done: string[]; notDone: string[] } {
  const done: string[] = [];
  const notDone: string[] = [];
  for (const a of actions) (NOT_DONE.test(a.trim()) ? notDone : done).push(a);
  return { done, notDone };
}

/**
 * Receipts print a line total next to "2 x item", which a model can read as the unit price.
 * When unit price x quantity does not add up to the printed net (total minus tax) but the
 * amounts taken as line totals do, the amounts are line totals: divide by the quantity.
 * Without a printed total, or when neither reading adds up, the lines are left as read.
 */
export function reconcileReceiptLines<L extends { qty: number; unitCents: number }>(lines: L[], taxCents: number, totalCents: number): L[] {
  if (totalCents <= 0 || !lines.length) return lines;
  const net = totalCents - taxCents;
  const asUnits = lines.reduce((n, l) => n + Math.round(l.qty * l.unitCents), 0);
  const asTotals = lines.reduce((n, l) => n + l.unitCents, 0);
  const close = (a: number) => Math.abs(a - net) <= 2;
  if (close(asUnits) || !close(asTotals)) return lines;
  return lines.map((l) => (l.qty > 1 ? { ...l, unitCents: Math.round(l.unitCents / l.qty) } : l));
}
