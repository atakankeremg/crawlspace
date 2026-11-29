import { useSyncExternalStore } from 'react';

export type ToastKind = 'ok' | 'error' | 'info';

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  action?: { label: string; run: () => void };
}

let toasts: Toast[] = [];
let nextId = 1;
const toastListeners = new Set<() => void>();
function emitToasts(next: Toast[]) {
  toasts = next;
  for (const l of toastListeners) l();
}

export function dismissToast(id: number) {
  emitToasts(toasts.filter((t) => t.id !== id));
}

/** Shows a short message. Errors and toasts with an action stay longer. */
export function toast(text: string, opts: { kind?: ToastKind; action?: Toast['action'] } = {}) {
  const id = nextId++;
  const kind = opts.kind ?? 'ok';
  // Only the latest action can be undone: an older "Undo" would restore a snapshot taken before
  // later changes (e.g. undoing "sent" after a payment was recorded), so it is withdrawn.
  const kept = opts.action ? toasts.filter((t) => !t.action) : toasts;
  emitToasts([...kept, { id, text, kind, action: opts.action }].slice(-3));
  window.setTimeout(() => dismissToast(id), kind === 'error' || opts.action ? 6000 : 2600);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts,
  );
}
