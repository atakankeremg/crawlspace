import { useSyncExternalStore } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
export type Accent = 'amber' | 'blue' | 'green' | 'orange' | 'violet';
export type Density = 'comfortable' | 'compact';
/** Maps onto Firebase AI Logic inference modes for the on-device-first steps. */
export type AiMode = 'prefer_on_device' | 'only_on_device' | 'only_in_cloud';

export interface Settings {
  profile: { name: string; company: string; trade: string };
  theme: ThemePref;
  accent: Accent;
  density: Density;
  aiMode: AiMode;
  /** Allow voice notes to be transcribed by cloud Gemini when on-device speech is not available. */
  cloudVoice: boolean;
  /** BCP 47 tag used for voice dictation. */
  dictationLang: string;
  /** Default language for new jobs' customer updates. */
  defaultLanguage: string;
  /** Run the report as soon as a quick note is saved. */
  autoReport: boolean;
  /** Company details and billing defaults, printed on invoices and service reports. */
  business: Business;
}

export interface Business {
  address: string;
  email: string;
  phone: string;
  taxId: string;
  /** ISO 4217 code, e.g. GBP. */
  currency: string;
  /** What tax is called on documents: VAT, Sales tax, GST, KDV… */
  taxLabel: string;
  /** Default tax rate in percent. */
  taxRate: number;
  /** Hourly labour rate, minor units. */
  labourRateCents: number;
  /** Call-out / visit fee, minor units (0 for none). */
  calloutCents: number;
  paymentTermsDays: number;
  invoicePrefix: string;
  /** Bank or payment instructions printed on invoices. */
  paymentDetails: string;
}

export const DEFAULT_BUSINESS: Business = {
  address: '',
  email: '',
  phone: '',
  taxId: '',
  currency: 'GBP',
  taxLabel: 'VAT',
  taxRate: 20,
  labourRateCents: 6500,
  calloutCents: 4500,
  paymentTermsDays: 14,
  invoicePrefix: 'INV-',
  paymentDetails: '',
};

export const DEFAULT_SETTINGS: Settings = {
  profile: { name: '', company: '', trade: 'Heating & plumbing' },
  theme: 'system',
  accent: 'amber',
  density: 'comfortable',
  aiMode: 'prefer_on_device',
  cloudVoice: false,
  dictationLang: 'en-US',
  defaultLanguage: 'English',
  autoReport: true,
  business: DEFAULT_BUSINESS,
};

export const ACCENTS: { id: Accent; label: string; swatch: string }[] = [
  { id: 'amber', label: 'Amber', swatch: '#f2a900' },
  { id: 'orange', label: 'Safety orange', swatch: '#ff6b1a' },
  { id: 'blue', label: 'Blue', swatch: '#2563eb' },
  { id: 'green', label: 'Green', swatch: '#15803d' },
  { id: 'violet', label: 'Violet', swatch: '#7c3aed' },
];

export const DICTATION_LANGS: { tag: string; label: string }[] = [
  { tag: 'en-US', label: 'English (US)' },
  { tag: 'en-GB', label: 'English (UK)' },
  { tag: 'es-ES', label: 'Spanish' },
  { tag: 'fr-FR', label: 'French' },
  { tag: 'de-DE', label: 'German' },
  { tag: 'it-IT', label: 'Italian' },
  { tag: 'pt-BR', label: 'Portuguese (Brazil)' },
  { tag: 'tr-TR', label: 'Turkish' },
  { tag: 'ja-JP', label: 'Japanese' },
];

const STORAGE_KEY = 'crawlspace.settings.v1';

const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const str = (v: unknown, fallback: string, max = 120) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/**
 * Reads stored or synced settings, keeping only known keys with valid values:
 * a bad value from storage or the cloud must never change how AI requests are routed.
 */
export function mergeSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const r = raw as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const profile = (r.profile && typeof r.profile === 'object' ? r.profile : {}) as Record<string, unknown>;
  return {
    profile: { name: str(profile.name, d.profile.name), company: str(profile.company, d.profile.company), trade: str(profile.trade, d.profile.trade) },
    theme: pick(r.theme, ['system', 'light', 'dark'] as const, d.theme),
    accent: pick(r.accent, ['amber', 'blue', 'green', 'orange', 'violet'] as const, d.accent),
    density: pick(r.density, ['comfortable', 'compact'] as const, d.density),
    aiMode: pick(r.aiMode, ['prefer_on_device', 'only_on_device', 'only_in_cloud'] as const, d.aiMode),
    cloudVoice: bool(r.cloudVoice, d.cloudVoice),
    dictationLang: str(r.dictationLang, d.dictationLang, 20),
    defaultLanguage: str(r.defaultLanguage, d.defaultLanguage, 40),
    autoReport: bool(r.autoReport, d.autoReport),
    business: mergeBusiness(r.business),
  };
}

function load(): Settings {
  try {
    return mergeSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: Settings = load();
const listeners = new Set<() => void>();
let remoteWriter: ((s: Settings) => void) | null = null;

function apply(next: Settings, { fromRemote = false } = {}) {
  current = next;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  applyAppearance(next);
  for (const l of listeners) l();
  if (!fromRemote) remoteWriter?.(next);
}

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Omit<Settings, 'business'>> & { business?: Partial<Business> }) {
  apply({ ...current, ...patch, profile: { ...current.profile, ...(patch.profile ?? {}) }, business: { ...current.business, ...(patch.business ?? {}) } });
}

/** Called by the sync layer when the signed-in user's settings arrive from Firestore. */
export function receiveRemoteSettings(raw: unknown) {
  const next = mergeSettings(raw);
  if (JSON.stringify(next) !== JSON.stringify(current)) apply(next, { fromRemote: true });
}

export function resetProfile() {
  apply({ ...current, profile: DEFAULT_SETTINGS.profile }, { fromRemote: true });
}

export function setRemoteWriter(fn: ((s: Settings) => void) | null) {
  remoteWriter = fn;
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

const ACCENT_TOKENS: Record<Accent, { accent: string; hover: string; ink: string }> = {
  amber: { accent: '#f2a900', hover: '#ffb914', ink: '#1d1600' },
  orange: { accent: '#ff6b1a', hover: '#ff8240', ink: '#1f0c00' },
  blue: { accent: '#2563eb', hover: '#1d4ed8', ink: '#ffffff' },
  green: { accent: '#15803d', hover: '#166534', ink: '#ffffff' },
  violet: { accent: '#7c3aed', hover: '#6d28d9', ink: '#ffffff' },
};

export function applyAppearance(s: Settings) {
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.density = s.density;
  const t = ACCENT_TOKENS[s.accent] ?? ACCENT_TOKENS.amber;
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--accent-hover', t.hover);
  root.style.setProperty('--accent-ink', t.ink);
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute('content', dark ? '#0f1115' : '#f6f5f1');
}

applyAppearance(current);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyAppearance(current));

const num = (v: unknown, fallback: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);

function mergeBusiness(raw: unknown): Business {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_BUSINESS;
  return {
    address: str(b.address, d.address, 300),
    email: str(b.email, d.email, 200),
    phone: str(b.phone, d.phone, 40),
    taxId: str(b.taxId, d.taxId, 60),
    currency: typeof b.currency === 'string' && /^[A-Z]{3}$/.test(b.currency) ? b.currency : d.currency,
    taxLabel: str(b.taxLabel, d.taxLabel, 20),
    taxRate: num(b.taxRate, d.taxRate, 0, 50),
    labourRateCents: Math.round(num(b.labourRateCents, d.labourRateCents, 0, 10_000_000)),
    calloutCents: Math.round(num(b.calloutCents, d.calloutCents, 0, 10_000_000)),
    paymentTermsDays: Math.round(num(b.paymentTermsDays, d.paymentTermsDays, 0, 120)),
    invoicePrefix: str(b.invoicePrefix, d.invoicePrefix, 12),
    paymentDetails: str(b.paymentDetails, d.paymentDetails, 400),
  };
}
