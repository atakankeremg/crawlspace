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
