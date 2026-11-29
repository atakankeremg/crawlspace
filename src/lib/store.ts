import { useSyncExternalStore } from 'react';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { Job } from './types';
import { toast } from '../ui/toast';

/**
 * Jobs live in Firestore under users/{uid}/jobs. The persistent local cache
 * makes every write instant and offline-safe; `pendingIds` tracks writes that
 * have not reached the server yet so the UI can show "waiting to sync".
 */
interface State {
  jobs: Job[];
  pendingIds: ReadonlySet<string>;
  ready: boolean;
}

let state: State = { jobs: [], pendingIds: new Set(), ready: false };
let uid: string | null = null;
let unsubscribe: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit(next: State) {
  state = next;
  for (const l of listeners) l();
}

export function stopSync() {
  unsubscribe?.();
  unsubscribe = null;
  uid = null;
  emit({ jobs: [], pendingIds: new Set(), ready: false });
}

export function startSync(userId: string) {
  if (uid === userId && unsubscribe) return;
  unsubscribe?.();
  uid = userId;
  emit({ jobs: [], pendingIds: new Set(), ready: false });
  const q = query(collection(db, 'users', userId, 'jobs'), orderBy('createdAt', 'desc'));
  unsubscribe = onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      const jobs = snap.docs.map((d) => d.data() as Job);
      const pendingIds = new Set(snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id));
      emit({ jobs, pendingIds, ready: true });
    },
    (err) => {
      console.error('[crawlspace] job sync failed', err);
      emit({ ...state, ready: true });
    },
  );
}

function jobRef(id: string) {
  if (!uid) throw new Error('Not signed in yet');
  return doc(db, 'users', uid, 'jobs', id);
}

/** Jobs deleted in this session; late writes from AI steps still in flight must not bring them back. */
const deleted = new Set<string>();

/**
 * Writes are applied to the local cache immediately; Firestore syncs them when
 * it can. A caller's newer `updatedAt` is kept, so an editor can tell its own
 * saves apart from changes made elsewhere.
 */
export function saveJob(job: Job): void {
  if (deleted.has(job.id)) return;
  const prev = state.jobs.find((j) => j.id === job.id);
  const prevAt = prev?.updatedAt ?? 0;
  const next = {
    ...job,
    updatedAt: job.updatedAt > prevAt ? job.updatedAt : Math.max(Date.now(), prevAt + 1),
    // Keep documents well under Firestore's 1 MiB limit: the newest 120 ledger entries, payloads capped.
    ledger: job.ledger.slice(-MAX_LEDGER).map((e) => (e.sentPayload && e.sentPayload.length > MAX_PAYLOAD ? { ...e, sentPayload: `${e.sentPayload.slice(0, MAX_PAYLOAD)}\n[… truncated for storage]` } : e)),
  };
  // Optimistic local state so typing never waits on IndexedDB.
  emit({
    ...state,
    jobs: prev ? state.jobs.map((j) => (j.id === job.id ? next : j)) : [next, ...state.jobs],
  });
  setDoc(jobRef(job.id), next).catch((e: unknown) => {
    console.error('[crawlspace] save failed', e);
    // A rejected write is reverted by Firestore; never lose it silently.
    const code = (e as { code?: string }).code;
    if (code === 'permission-denied' || code === 'invalid-argument') {
      toast('This job could not be saved to your account. Copy anything important, then reload the page.', { kind: 'error' });
    }
  });
}

const MAX_LEDGER = 120;
const MAX_PAYLOAD = 12_000;

export function removeJob(id: string): void {
  deleted.add(id);
  emit({ ...state, jobs: state.jobs.filter((j) => j.id !== id) });
  deleteDoc(jobRef(id)).catch((e: unknown) => console.error('[crawlspace] delete failed', e));
}

/** Ticks a follow-up as done (or not) on its job. Follow-ups are identified by their text. */
export function setFollowUpDone(job: Job, text: string, done: boolean): void {
  const current = new Set(job.followUpsDone ?? []);
  if (done) current.add(text);
  else current.delete(text);
  saveJob({ ...job, followUpsDone: [...current], updatedAt: Date.now() });
}

/** Puts back a job deleted in this session (undo). */
export function restoreJob(job: Job): void {
  deleted.delete(job.id);
  saveJob({ ...job, updatedAt: Date.now() });
}

export function getJobs(): Job[] {
  return state.jobs;
}

export function newJob(language = 'English'): Job {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    title: '',
    customer: { name: '', address: '', email: '', phone: '' },
    language,
    rawNote: '',
    photos: [],
    hazards: [],
    ledger: [],
  };
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore(): State {
  return useSyncExternalStore(subscribe, () => state);
}

const autoReport = new Set<string>();

/** Marks a job so its page writes the report as soon as it opens (quick notes). */
export function requestAutoReport(id: string): void {
  autoReport.add(id);
}

export function takeAutoReport(id: string): boolean {
  return autoReport.delete(id);
}

const pendingNameplates = new Map<string, Blob>();

/** A nameplate photo to read right after the report is written (used by sample jobs). */
export function setPendingNameplate(id: string, photo: Blob): void {
  pendingNameplates.set(id, photo);
}

export function takePendingNameplate(id: string): Blob | undefined {
  const b = pendingNameplates.get(id);
  pendingNameplates.delete(id);
  return b;
}
