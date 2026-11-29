/** Current time; a function so event handlers read it at the moment they run. */
export const nowMs = (): number => Date.now();

/** Local calendar date as YYYY-MM-DD, for date inputs. */
export const isoDate = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A date input value at local noon, so time zones never move it to another day. */
export const fromIso = (s: string): number => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};
