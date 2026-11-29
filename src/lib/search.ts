import { useSyncExternalStore } from 'react';

/** The jobs search query, held in memory only (never in the URL). */
let query = '';
const listeners = new Set<() => void>();

export function setSearchQuery(q: string): void {
  query = q;
  for (const l of listeners) l();
}

export function useSearchQuery(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => query,
  );
}
