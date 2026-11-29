import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { fetchAndActivate, getRemoteConfig, getString } from 'firebase/remote-config';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { DEFAULT_HAZARD_RULES, type HazardRule } from './safety';

// Read each variable as import.meta.env.X so Vite inlines only that value. Aliasing
// import.meta.env would embed every VITE_ variable, including dev-only ones, in the bundle.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app = initializeApp(firebaseConfig);

// App Check is required by Firebase AI Logic. In local development a debug
// token can be used instead of reCAPTCHA (see README). "true" makes the SDK print a
// new token; any other value is used as a token already registered in the console.
if (import.meta.env.DEV && import.meta.env.VITE_APPCHECK_DEBUG) {
  const token = import.meta.env.VITE_APPCHECK_DEBUG;
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string }).FIREBASE_APPCHECK_DEBUG_TOKEN = token === 'true' ? true : token;
}
const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY ?? '';
if (siteKey) {
  initializeAppCheck(app, {
    provider: import.meta.env.VITE_APPCHECK_PROVIDER === 'v3' ? new ReCaptchaV3Provider(siteKey) : new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

export const auth = getAuth(app);

/** Firestore with an IndexedDB cache: jobs written offline sync when the connection returns. */
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
});

export const ai = getAI(app, { backend: new GoogleAIBackend() });

export const remoteConfig = getRemoteConfig(app);
remoteConfig.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 60_000 : 3_600_000;
remoteConfig.defaultConfig = {
  cloud_model: 'gemini-3.5-flash-lite',
  hazard_lexicon: '[]',
};

let remoteReady: Promise<void> | null = null;
/** Fetches Remote Config once; failures (offline) fall back to bundled defaults. */
export function loadRemoteConfig(): Promise<void> {
  remoteReady ??= fetchAndActivate(remoteConfig)
    .then(() => undefined)
    .catch(() => undefined);
  return remoteReady;
}

export function cloudModelName(): string {
  return getString(remoteConfig, 'cloud_model') || 'gemini-3.5-flash-lite';
}

/** Bundled hazard rules plus any extra rules published through Remote Config. */
export function hazardRules(): HazardRule[] {
  const raw = getString(remoteConfig, 'hazard_lexicon');
  if (!raw) return DEFAULT_HAZARD_RULES;
  try {
    const extra = JSON.parse(raw) as HazardRule[];
    if (!Array.isArray(extra)) return DEFAULT_HAZARD_RULES;
    return [...DEFAULT_HAZARD_RULES, ...extra.filter((r) => r && typeof r.category === 'string' && Array.isArray(r.patterns))];
  } catch {
    return DEFAULT_HAZARD_RULES;
  }
}
