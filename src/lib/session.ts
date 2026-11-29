import { useSyncExternalStore } from 'react';
import {
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signOut,
  deleteUser,
  type User,
} from 'firebase/auth';
import { deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { getSettings, receiveRemoteSettings, resetProfile, setRemoteWriter } from './settings';
import { getJobs, startSync, stopSync } from './store';
import { customers, expenses, invoices, startRecords, stopRecords, suppliers } from './records';

export interface Session {
  status: 'loading' | 'signed_out' | 'signed_in';
  user: User | null;
  isGuest: boolean;
}

let session: Session = { status: 'loading', user: null, isGuest: false };
const listeners = new Set<() => void>();
let stopSettings: (() => void) | null = null;

function emit(next: Session) {
  session = next;
  for (const l of listeners) l();
}

function attach(user: User) {
  startSync(user.uid);
  startRecords(user.uid);
  stopSettings?.();
  const ref = doc(db, 'users', user.uid, 'meta', 'settings');
  let seen = false;
  stopSettings = onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) receiveRemoteSettings(snap.data());
      else if (!seen) void setDoc(ref, getSettings()).catch(() => undefined);
      seen = true;
    },
    () => undefined,
  );
  // Debounced so typing a name does not write the settings document on every keystroke.
  let timer: number | undefined;
  setRemoteWriter((s) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void setDoc(ref, s).catch((e: unknown) => console.error('[crawlspace] settings save failed', e)), 800);
  });
}

function detach() {
  stopSettings?.();
  stopSettings = null;
  setRemoteWriter(null);
  stopSync();
  stopRecords();
  // A shared device must not carry one technician's name and company into the next account.
  resetProfile();
}

onAuthStateChanged(auth, (user) => {
  if (user) {
    attach(user);
    emit({ status: 'signed_in', user, isGuest: user.isAnonymous });
  } else {
    detach();
    emit({ status: 'signed_out', user: null, isGuest: false });
  }
});

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => session,
  );
}

export async function continueAsGuest(): Promise<void> {
  await signInAnonymously(auth);
}

/**
 * Signs in with Google. A guest account is upgraded in place, so jobs created
 * as a guest stay with the technician. If that Google account already has
 * Crawlspace data, the app switches to it instead.
 */
export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const current = auth.currentUser;
  if (current?.isAnonymous) {
    try {
      const res = await linkWithPopup(current, provider);
      // Linking does not fire onAuthStateChanged; refresh the session manually.
      emit({ status: 'signed_in', user: res.user, isGuest: false });
      return;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'auth/credential-already-in-use') throw e;
      const cred = GoogleAuthProvider.credentialFromError(e as never);
      if (!cred) throw e;
      // That Google account already uses Crawlspace: switch to it and bring the guest's jobs along.
      const guestJobs = getJobs();
      const res = await signInWithCredential(auth, cred);
      await Promise.all(guestJobs.map((j) => setDoc(doc(db, 'users', res.user.uid, 'jobs', j.id), j)));
      return;
    }
  }
  await signInWithPopup(auth, provider);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Deletes every job, the settings document and the account itself, clears
 * this browser's copies, and signs out. A Google account that signed in long
 * ago may need to sign in again before Firebase allows deleting it; the data
 * is deleted either way.
 */
export async function deleteEverything(): Promise<'account_deleted' | 'data_deleted'> {
  const user = auth.currentUser;
  if (!user) return 'data_deleted';
  await Promise.all(getJobs().map((j) => deleteDoc(doc(db, 'users', user.uid, 'jobs', j.id)).catch(() => undefined)));
  for (const [name, store] of [['customers', customers], ['suppliers', suppliers], ['expenses', expenses], ['invoices', invoices]] as const) {
    await Promise.all(store.get().map((r) => deleteDoc(doc(db, 'users', user.uid, name, r.id)).catch(() => undefined)));
  }
  await deleteDoc(doc(db, 'users', user.uid, 'meta', 'settings')).catch(() => undefined);
  for (const k of Object.keys(localStorage)) if (k.startsWith('crawlspace.')) localStorage.removeItem(k);
  let result: 'account_deleted' | 'data_deleted' = 'data_deleted';
  try {
    await deleteUser(user);
    result = 'account_deleted';
  } catch {
    await signOut(auth);
  }
  return result;
}

export function authErrorText(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
  if (code === 'auth/network-request-failed') return 'No connection. Signing in needs the internet once; after that Crawlspace works offline.';
  if (code === 'auth/popup-blocked') return 'The sign-in window was blocked. Allow pop-ups for this site and try again.';
  if (code === 'auth/operation-not-allowed') return 'This sign-in method is not enabled for this project.';
  return e instanceof Error ? e.message : String(e);
}
