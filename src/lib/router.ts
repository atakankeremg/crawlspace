import { useSyncExternalStore, type MouseEvent } from 'react';

/**
 * A small history-API router. The app has a handful of flat routes, so a
 * pattern table is clearer than a routing dependency. Firebase Hosting and the
 * service worker both rewrite unknown paths to index.html.
 */
export type Route =
  | { name: 'today' }
  | { name: 'jobs'; status: string }
  | { name: 'job'; id: string }
  | { name: 'followups' }
  | { name: 'customers' }
  | { name: 'customer'; key: string }
  | { name: 'equipment' }
  | { name: 'privacy' }
  | { name: 'settings' }
  | { name: 'legal' }
  | { name: 'invoices'; status: string }
  | { name: 'invoice'; id: string }
  | { name: 'expenses' }
  | { name: 'suppliers' }
  | { name: 'reports' }
  | { name: 'not_found' };

export function parseRoute(pathname: string, search: string): Route {
  const params = new URLSearchParams(search);
  let parts: string[];
  try {
    parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return { name: 'not_found' };
  }
  const [head, id] = parts;
  if (parts.length === 0) return { name: 'today' };
  if (head === 'jobs' && !id) return { name: 'jobs', status: params.get('status') ?? 'all' };
  if (head === 'jobs' && id && parts.length === 2) return { name: 'job', id };
  if (head === 'follow-ups' && parts.length === 1) return { name: 'followups' };
  if (head === 'customers' && !id) return { name: 'customers' };
  if (head === 'customers' && id && parts.length === 2) return { name: 'customer', key: id };
  if (head === 'equipment' && parts.length === 1) return { name: 'equipment' };
  if (head === 'privacy' && parts.length === 1) return { name: 'privacy' };
  if (head === 'settings' && parts.length === 1) return { name: 'settings' };
  if (head === 'legal' && parts.length === 1) return { name: 'legal' };
  if (head === 'invoices' && !id) return { name: 'invoices', status: params.get('status') ?? 'all' };
  if (head === 'invoices' && id && parts.length === 2) return { name: 'invoice', id };
  if (head === 'expenses' && parts.length === 1) return { name: 'expenses' };
  if (head === 'suppliers' && parts.length === 1) return { name: 'suppliers' };
  if (head === 'reports' && parts.length === 1) return { name: 'reports' };
  return { name: 'not_found' };
}

const listeners = new Set<() => void>();
let snapshot = `${location.pathname}${location.search}`;

function sync() {
  const next = `${location.pathname}${location.search}`;
  if (next === snapshot) return;
  snapshot = next;
  for (const l of listeners) l();
}

window.addEventListener('popstate', sync);

/** Goes back one page inside the app, or to `fallback` when the page was opened directly. */
export function goBack(fallback: string): void {
  if (((history.state as { idx?: number } | null)?.idx ?? 0) > 0) history.back();
  else navigate(fallback);
}

export function navigate(to: string, { replace = false } = {}) {
  if (to === `${location.pathname}${location.search}`) return;
  // `idx` counts in-app steps, so a Back button knows whether there is an app page to go back to.
  const idx = (history.state as { idx?: number } | null)?.idx ?? 0;
  if (replace) history.replaceState({ idx }, '', to);
  else history.pushState({ idx: idx + 1 }, '', to);
  sync();
  if (replace) return;
  const hash = new URL(to, location.href).hash;
  if (hash) requestAnimationFrame(() => document.querySelector(hash)?.scrollIntoView());
  else window.scrollTo({ top: 0 });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useLocationKey(): string {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function useRoute(): Route {
  const key = useLocationKey();
  const url = new URL(key, location.origin);
  return parseRoute(url.pathname, url.search);
}

/** Click handler for in-app anchors: keeps normal browser behaviour for modified clicks. */
export function linkHandler(to: string, after?: () => void) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
    after?.();
  };
}

export const paths = {
  today: '/',
  jobs: (q?: { status?: string }) => {
    const p = new URLSearchParams();
    if (q?.status && q.status !== 'all') p.set('status', q.status);
    const s = p.toString();
    return s ? `/jobs?${s}` : '/jobs';
  },
  job: (id: string) => `/jobs/${encodeURIComponent(id)}`,
  followups: '/follow-ups',
  customers: '/customers',
  customer: (key: string) => `/customers/${encodeURIComponent(key)}`,
  equipment: '/equipment',
  privacy: '/privacy',
  settings: '/settings',
  legal: '/legal',
  invoices: (status?: string) => (status && status !== 'all' ? `/invoices?status=${status}` : '/invoices'),
  invoice: (id: string) => `/invoices/${encodeURIComponent(id)}`,
  expenses: '/expenses',
  suppliers: '/suppliers',
  reports: '/reports',
};
