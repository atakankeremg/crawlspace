import { useSyncExternalStore } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { CustomerRecord, Expense, Invoice, Supplier } from './types';
import { toast } from '../ui/toast';

/**
 * A synced, offline-first collection under users/{uid}/{name}. Same model as
 * the jobs store: Firestore's persistent cache makes writes instant and
 * queues them while offline; `pendingIds` marks what has not synced yet.
 */
interface RecordBase {
  id: string;
  updatedAt: number;
}

export interface RecordsState<T> {
  items: T[];
  pendingIds: ReadonlySet<string>;
  ready: boolean;
}

export interface Records<T extends RecordBase> {
  start(uid: string): void;
  stop(): void;
  save(item: T): void;
  remove(id: string): void;
  /** Puts back a record removed in this session (undo). */
  restore(item: T): void;
  get(): T[];
  use(): RecordsState<T>;
}

function createRecords<T extends RecordBase>(name: string, sort: (a: T, b: T) => number): Records<T> {
  let state: RecordsState<T> = { items: [], pendingIds: new Set(), ready: false };
  let uid: string | null = null;
  let unsubscribe: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const deleted = new Set<string>();
  const emit = (next: RecordsState<T>) => {
    state = next;
    for (const l of listeners) l();
  };
  const ref = (id: string) => {
    if (!uid) throw new Error('Not signed in yet');
    return doc(db, 'users', uid, name, id);
  };

  return {
    start(userId) {
      if (uid === userId && unsubscribe) return;
      unsubscribe?.();
      uid = userId;
      emit({ items: [], pendingIds: new Set(), ready: false });
      unsubscribe = onSnapshot(
        collection(db, 'users', userId, name),
        { includeMetadataChanges: true },
        (snap) => {
          const items = snap.docs.map((d) => d.data() as T).toSorted(sort);
          emit({ items, pendingIds: new Set(snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id)), ready: true });
        },
        (err) => {
          console.error(`[crawlspace] ${name} sync failed`, err);
          emit({ ...state, ready: true });
        },
      );
    },
    stop() {
      unsubscribe?.();
      unsubscribe = null;
      uid = null;
      emit({ items: [], pendingIds: new Set(), ready: false });
    },
    save(item) {
      if (deleted.has(item.id)) return;
      const prev = state.items.find((x) => x.id === item.id);
      const prevAt = prev?.updatedAt ?? 0;
      const next = { ...item, updatedAt: item.updatedAt > prevAt ? item.updatedAt : Math.max(Date.now(), prevAt + 1) };
      const items = prev ? state.items.map((x) => (x.id === item.id ? next : x)) : [...state.items, next];
      emit({ ...state, items: items.toSorted(sort) });
      setDoc(ref(item.id), next).catch((e: unknown) => {
        console.error(`[crawlspace] ${name} save failed`, e);
        const code = (e as { code?: string }).code;
        if (code === 'permission-denied' || code === 'invalid-argument') toast('This record could not be saved to your account. Check the values and try again.', { kind: 'error' });
      });
    },
    remove(id) {
      deleted.add(id);
      emit({ ...state, items: state.items.filter((x) => x.id !== id) });
      deleteDoc(ref(id)).catch((e: unknown) => console.error(`[crawlspace] ${name} delete failed`, e));
    },
    restore(item) {
      deleted.delete(item.id);
      this.save({ ...item, updatedAt: Date.now() });
    },
    get: () => state.items,
    use() {
      return useSyncExternalStore(
        (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
        () => state,
      );
    },
  };
}

export const customers = createRecords<CustomerRecord>('customers', (a, b) => a.name.localeCompare(b.name));
export const suppliers = createRecords<Supplier>('suppliers', (a, b) => a.name.localeCompare(b.name));
export const expenses = createRecords<Expense>('expenses', (a, b) => b.date - a.date);
export const invoices = createRecords<Invoice>('invoices', (a, b) => b.issueDate - a.issueDate || b.number.localeCompare(a.number));

const ALL = [customers, suppliers, expenses, invoices];

export function startRecords(uid: string): void {
  for (const r of ALL) r.start(uid);
}

export function stopRecords(): void {
  for (const r of ALL) r.stop();
}

export function newId(): string {
  return crypto.randomUUID();
}

export function newCustomer(): CustomerRecord {
  const now = Date.now();
  return { id: newId(), createdAt: now, updatedAt: now, name: '', company: '', email: '', phone: '', address: '', taxId: '', notes: '' };
}

export function newSupplier(): Supplier {
  const now = Date.now();
  return { id: newId(), createdAt: now, updatedAt: now, name: '', contact: '', email: '', phone: '', address: '', taxId: '', category: 'parts', notes: '' };
}

export function newExpense(): Expense {
  const now = Date.now();
  return { id: newId(), createdAt: now, updatedAt: now, date: now, supplierName: '', category: 'parts', reference: '', lines: [{ description: '', qty: 1, unitCents: 0 }], taxCents: 0, paid: true, notes: '', ledger: [] };
}
