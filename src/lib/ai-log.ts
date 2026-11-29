import { useSyncExternalStore } from 'react';
import type { LedgerEntry } from './types';

/**
 * AI steps that are not stored with a record (for example the business
 * summary on the Reports page) are still listed in Privacy & AI for this
 * session, so every model call stays auditable.
 */
let entries: LedgerEntry[] = [];
const listeners = new Set<() => void>();

export function logSessionStep(e: LedgerEntry): void {
  entries = [...entries, e].slice(-50);
  for (const l of listeners) l();
}

export function useSessionLog(): LedgerEntry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => entries,
  );
}
