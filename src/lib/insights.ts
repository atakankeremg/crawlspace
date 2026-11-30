import { effectiveStatus } from './safety.ts';
import type { Job, LedgerEntry, Nameplate, ReportStatus } from './types';

/** Pure views over the job list. Customers, equipment and follow-ups are derived, never stored twice. */

export type JobState = ReportStatus | 'draft';

export function jobState(job: Job): JobState {
  return job.report ? effectiveStatus(job.report.status, job.hazards).status : 'draft';
}

export function jobTitle(job: Job): string {
  const t = job.title.trim() || job.report?.equipment || job.rawNote.trim().slice(0, 48);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Untitled job';
}

/** A job that was opened but never given any content. */
export function isEmptyDraft(job: Job): boolean {
  const c = job.customer;
  return !job.rawNote.trim() && !job.report && job.photos.length === 0 && job.ledger.length === 0 && !c.name && !c.address && !c.email && !c.phone;
}

export function openHazardCount(job: Job): number {
  return job.hazards.filter((h) => !h.resolution).length;
}

// ---------- Search & filter ----------

export type JobFilter = 'all' | 'draft' | 'unsafe' | 'needs_follow_up' | 'resolved' | 'signed_off' | 'open';

export const JOB_FILTERS: { id: JobFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Needs sign-off' },
  { id: 'unsafe', label: 'Unsafe' },
  { id: 'signed_off', label: 'Signed off' },
];

export function matchesFilter(job: Job, filter: string): boolean {
  switch (filter) {
    case 'signed_off':
      return Boolean(job.signedOff);
    case 'open':
      return !job.signedOff;
    case 'draft':
    case 'unsafe':
    case 'needs_follow_up':
    case 'resolved':
      return jobState(job) === filter;
    default:
      return true;
  }
}

export function matchesQuery(job: Job, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    jobTitle(job),
    job.rawNote,
    job.customer.name,
    job.customer.address,
    job.customer.email,
    job.report?.summary,
    job.report?.equipment,
    job.nameplate?.manufacturer,
    job.nameplate?.model_number,
    job.nameplate?.serial_number,
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  return needle.split(/\s+/).every((w) => hay.includes(w));
}

// ---------- Customers ----------

export interface CustomerSummary {
  key: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  jobs: Job[];
  lastVisit: number;
  openHazards: number;
  openFollowUps: number;
}

/**
 * Stable short id for a customer, used for grouping and in URLs. It is a hash,
 * so a customer's email or name never appears in the address bar, browser
 * history or hosting logs.
 */
export function customerKey(job: Job): string {
  const c = job.customer;
  const raw = (c.email.trim() || c.name.trim() || c.address.trim()).toLowerCase();
  if (!raw) return '';
  // Two FNV-1a hashes with different seeds, as 16 hex characters.
  let a = 0x811c9dc5;
  let b = 0x5bd1e995;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    a = Math.imul(a ^ ch, 0x01000193) >>> 0;
    b = Math.imul(b ^ ch, 0x01000193) >>> 0;
  }
  return `c${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

export function customersFrom(jobs: Job[]): CustomerSummary[] {
  const byKey = new Map<string, CustomerSummary>();
  for (const job of jobs) {
    const key = customerKey(job);
    if (!key) continue;
    let c = byKey.get(key);
    if (!c) {
      c = { key, name: '', email: '', phone: '', address: '', jobs: [], lastVisit: 0, openHazards: 0, openFollowUps: 0 };
      byKey.set(key, c);
    }
    c.jobs.push(job);
    // The most recent job wins for contact details.
    if (job.createdAt >= c.lastVisit) {
      c.lastVisit = job.createdAt;
      c.name = job.customer.name || c.name;
      c.email = job.customer.email || c.email;
      c.phone = job.customer.phone || c.phone;
      c.address = job.customer.address || c.address;
    }
    c.openHazards += openHazardCount(job);
    c.openFollowUps += openFollowUps(job).length;
  }
  return [...byKey.values()].toSorted((a, b) => b.lastVisit - a.lastVisit);
}

// ---------- Equipment ----------

export interface EquipmentSummary {
  key: string;
  label: string;
  nameplate?: Nameplate;
  customerName: string;
  customerKey: string;
  address: string;
  jobs: Job[];
  /** Most recent visit of any kind (for sorting and contact details). */
  lastService: number;
  /** Most recent signed-off visit; 0 if none. Only completed work counts as a service. */
  lastSignedOff: number;
  /** A year after the last signed-off visit; 0 if it has never been signed off. */
  nextServiceDue: number;
}

export const SERVICE_INTERVAL_MS = 365 * 24 * 3600 * 1000;

export function equipmentFrom(jobs: Job[]): EquipmentSummary[] {
  const byKey = new Map<string, EquipmentSummary>();
  for (const job of jobs) {
    const np = job.nameplate;
    const label = [np?.manufacturer && tidyCase(np.manufacturer), np?.model_number].filter(Boolean).join(' ') || job.report?.equipment || '';
    if (!label) continue;
    const key = (np?.serial_number || `${label}|${customerKey(job)}`).toLowerCase();
    let e = byKey.get(key);
    if (!e) {
      e = { key, label, customerName: '', customerKey: '', address: '', jobs: [], lastService: 0, lastSignedOff: 0, nextServiceDue: 0 };
      byKey.set(key, e);
    }
    e.jobs.push(job);
    if (job.signedOff && job.signedOff > e.lastSignedOff) e.lastSignedOff = job.signedOff;
    if (np && (!e.nameplate || job.createdAt >= e.lastService)) e.nameplate = np;
    if (job.createdAt >= e.lastService) {
      e.lastService = job.createdAt;
      e.label = label;
      e.customerName = job.customer.name;
      e.customerKey = customerKey(job);
      e.address = job.customer.address;
    }
  }
  for (const e of byKey.values()) e.nextServiceDue = e.lastSignedOff ? e.lastSignedOff + SERVICE_INTERVAL_MS : 0;
  return [...byKey.values()].toSorted((a, b) => b.lastService - a.lastService);
}

/** Equipment whose annual service falls due within `withinDays` (or is overdue), soonest first. */
export function serviceDue(jobs: Job[], now = Date.now(), withinDays = 60): EquipmentSummary[] {
  return equipmentFrom(jobs)
    .filter((e) => e.nextServiceDue > 0 && e.nextServiceDue - now <= withinDays * 24 * 3600 * 1000)
    .toSorted((a, b) => a.nextServiceDue - b.nextServiceDue);
}

// ---------- Follow-ups ----------

export interface FollowUpItem {
  id: string;
  job: Job;
  text: string;
  done: boolean;
}

export function followUpsOf(job: Job): FollowUpItem[] {
  const done = new Set(job.followUpsDone ?? []);
  return (job.report?.follow_ups ?? []).map((text, i) => ({ id: `${job.id}:${i}`, job, text, done: done.has(text) }));
}

export function openFollowUps(job: Job): FollowUpItem[] {
  return followUpsOf(job).filter((f) => !f.done);
}

export function allFollowUps(jobs: Job[]): FollowUpItem[] {
  return jobs.flatMap(followUpsOf);
}

// ---------- Hybrid AI ledger ----------

export interface LedgerStats {
  aiSteps: number;
  onDevice: number;
  inCloud: number;
  rules: number;
  sentChars: number;
  redactions: number;
  /** Share of model steps that never left the device, 0..1. */
  onDeviceShare: number;
  avgOnDeviceMs: number;
  avgCloudMs: number;
  cloudCalls: { source: LedgerSource; entry: LedgerEntry }[];
}

/** Anything that carries a data ledger: jobs, expenses (receipts), invoices, or session-only steps. */
export interface LedgerSource {
  kind: 'job' | 'expense' | 'invoice' | 'session';
  id: string;
  title: string;
  ledger: LedgerEntry[];
}

export function jobSources(jobs: Job[]): LedgerSource[] {
  return jobs.map((j) => ({ kind: 'job', id: j.id, title: jobTitle(j), ledger: j.ledger }));
}

export function ledgerStats(jobsOrSources: Job[] | LedgerSource[], extra: LedgerSource[] = []): LedgerStats {
  const jobs: LedgerSource[] = [...(jobsOrSources.length && 'kind' in jobsOrSources[0] ? (jobsOrSources as LedgerSource[]) : jobSources(jobsOrSources as Job[])), ...extra];
  let onDevice = 0;
  let inCloud = 0;
  let rules = 0;
  let sentChars = 0;
  let redactions = 0;
  let deviceMs = 0;
  let cloudMs = 0;
  const cloudCalls: LedgerStats['cloudCalls'] = [];
  for (const job of jobs) {
    for (const e of job.ledger) {
      if (e.where === 'rules') {
        rules++;
        if (e.step === 'redact') redactions += e.redactions ?? 0;
        continue;
      }
      if (e.where === 'on_device') {
        onDevice++;
        deviceMs += e.ms;
      } else {
        inCloud++;
        cloudMs += e.ms;
        sentChars += e.sentChars;
        // The customer update redacts the finished report separately from the note.
        if (e.step === 'customer_update') redactions += e.redactions ?? 0;
        cloudCalls.push({ source: job, entry: e });
      }
    }
  }
  const aiSteps = onDevice + inCloud;
  return {
    aiSteps,
    onDevice,
    inCloud,
    rules,
    sentChars,
    redactions,
    onDeviceShare: aiSteps ? onDevice / aiSteps : 0,
    avgOnDeviceMs: onDevice ? deviceMs / onDevice : 0,
    avgCloudMs: inCloud ? cloudMs / inCloud : 0,
    cloudCalls: cloudCalls.toSorted((a, b) => b.entry.at - a.entry.at),
  };
}

// ---------- Dashboard ----------

export interface Overview {
  openHazards: number;
  unsafeJobs: number;
  openFollowUps: number;
  awaitingSignOff: number;
  thisWeek: number;
  signedOffThisWeek: number;
}

export function overview(jobs: Job[], now = Date.now()): Overview {
  const weekAgo = now - 7 * 24 * 3600 * 1000;
  return {
    openHazards: jobs.reduce((n, j) => n + openHazardCount(j), 0),
    unsafeJobs: jobs.filter((j) => jobState(j) === 'unsafe').length,
    openFollowUps: jobs.reduce((n, j) => n + openFollowUps(j).length, 0),
    awaitingSignOff: jobs.filter((j) => j.report && !j.signedOff).length,
    thisWeek: jobs.filter((j) => j.createdAt >= weekAgo).length,
    signedOffThisWeek: jobs.filter((j) => (j.signedOff ?? 0) >= weekAgo).length,
  };
}

// ---------- Formatting ----------

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.round((ts - now) / 1000);
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 60) return 'just now';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 7 * 86400) return rtf.format(Math.round(diff / 86400), 'day');
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: abs > 300 * 86400 ? 'numeric' : undefined }).format(ts);
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ts);
}

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase();
}

// ---------- Latency by step ----------

export interface StepLatency {
  step: LedgerEntry['step'];
  where: 'on_device' | 'in_cloud';
  avgMs: number;
  runs: number;
}

/** Average time per AI step, split by where it ran: the hybrid trade-off in numbers. */
export function latencyByStep(jobs: Job[]): StepLatency[] {
  const acc = new Map<string, { step: LedgerEntry['step']; where: 'on_device' | 'in_cloud'; total: number; runs: number }>();
  for (const job of jobs) {
    for (const e of job.ledger) {
      if (e.where === 'rules') continue;
      const k = `${e.step}|${e.where}`;
      const a = acc.get(k) ?? { step: e.step, where: e.where, total: 0, runs: 0 };
      a.total += e.ms;
      a.runs++;
      acc.set(k, a);
    }
  }
  return [...acc.values()].map((a) => ({ step: a.step, where: a.where, avgMs: a.total / a.runs, runs: a.runs })).toSorted((x, y) => y.avgMs - x.avgMs);
}

/** "EXAMPLE THERMAL CO." -> "Example Thermal Co." for display; mixed-case text and codes are left alone. */
export function tidyCase(s: string): string {
  if (s !== s.toUpperCase() || !/[A-Z]{3}/.test(s)) return s;
  return s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}
