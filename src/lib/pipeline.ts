import { draftCustomerUpdate, readNameplate, structureNote } from '../ai/engine';
import { hazardRules } from './firebase';
import { redact, restorePlaceholders } from './redact';
import { mergeHazards, scanHazards } from './safety';
import type { Job, LedgerEntry, WorkReport } from './types';

function rulesEntry(step: LedgerEntry['step'], label: string, ms: number, detail: string, redactions?: number): LedgerEntry {
  return { id: crypto.randomUUID(), step, label, where: 'rules', engine: 'Rules', ms, sentChars: 0, at: Date.now(), detail, redactions };
}

function restoreReport(report: WorkReport, job: Job, restore: Map<string, string>): WorkReport {
  const r = (s: string) => restorePlaceholders(s, restore, job.customer);
  return {
    ...report,
    equipment: r(report.equipment),
    location: r(report.location),
    summary: r(report.summary),
    problem: r(report.problem),
    actions: report.actions.map(r),
    parts: report.parts.map((x) => ({ ...x, name: r(x.name) })),
    readings: report.readings.map((x) => ({ label: r(x.label), value: r(x.value), unit: r(x.unit) })),
    follow_ups: report.follow_ups.map(r),
    hazards: report.hazards.map(r),
  };
}

/**
 * Raw note -> safety scan (rules) -> redaction (rules) -> structured report
 * (Gemini Nano, cloud fallback) -> hazards merged so the model can add but
 * never remove a safety flag.
 */
export type ReportStage = 'safety' | 'redact' | 'model' | 'nameplate';

export async function buildReport(job: Job, onText: (t: string) => void, onStage?: (s: ReportStage) => void): Promise<Job> {
  const ledger: LedgerEntry[] = [];
  onStage?.('safety');

  const t0 = performance.now();
  const ruleFlags = scanHazards(job.rawNote, hazardRules());
  ledger.push(
    rulesEntry(
      'safety',
      'Safety guard scanned note',
      Math.round(performance.now() - t0),
      ruleFlags.length ? `Flagged: ${ruleFlags.map((f) => f.category.replaceAll('_', ' ')).join(', ')}` : 'No hazards matched',
    ),
  );

  onStage?.('redact');
  const t1 = performance.now();
  const red = redact(job.rawNote, job.customer);
  ledger.push(rulesEntry('redact', 'Customer identity removed before AI', Math.round(performance.now() - t1), `${red.count} item(s) replaced with placeholders`, red.count));

  onStage?.('model');
  const { report, entry } = await structureNote(red.text, onText);
  ledger.push({ ...entry, redactions: red.count });

  const restored = restoreReport(report, job, red.restore);
  const hazards = mergeHazards(ruleFlags, restored.hazards, job.hazards);

  return {
    ...job,
    // Keep a title the technician or a sample already gave the job; otherwise name it after the equipment.
    title: job.title.trim() || (restored.equipment ? restored.equipment.charAt(0).toUpperCase() + restored.equipment.slice(1) : ''),
    report: restored,
    // The identity this report was written for, so it can still be masked if the customer record changes later.
    reportCustomer: { ...job.customer },
    hazards,
    signedOff: undefined,
    ledger: [...job.ledger, ...ledger],
  };
}

export async function addNameplate(job: Job, jpegBase64: string): Promise<Job> {
  const { nameplate, entry } = await readNameplate(jpegBase64);
  return { ...job, nameplate, ledger: [...job.ledger, entry] };
}

/**
 * Redacts the finished report and the hazard evidence in one pass (so
 * placeholders are consistent), drafts the customer message, and restores
 * identity locally. Identity from before a customer edit is masked too.
 */
export async function buildCustomerUpdate(job: Job): Promise<Job> {
  if (!job.report) throw new Error('Write the report first');
  const payload = JSON.stringify({ report: job.report, evidence: job.hazards.map((h) => h.evidence) });
  const red = redact(payload, job.customer, job.reportCustomer ? [job.reportCustomer] : []);
  let parsed: { report: WorkReport; evidence: string[] };
  try {
    parsed = JSON.parse(red.text) as { report: WorkReport; evidence: string[] };
  } catch {
    // Never fall back to the unredacted report: nothing identifying may reach the cloud.
    throw new Error('The report could not be prepared for the cloud safely. Edit the note and rewrite the report.');
  }
  const hazards = job.hazards.map((h, i) => ({ ...h, evidence: parsed.evidence[i] ?? '' }));
  const { update, entry } = await draftCustomerUpdate(parsed.report, hazards, job.language, red.count, {
    name: job.customer.name.trim() !== '',
    address: job.customer.address.trim() !== '',
  });
  return {
    ...job,
    customerUpdate: {
      subject: restorePlaceholders(update.subject, red.restore, job.customer),
      message: restorePlaceholders(update.message, red.restore, job.customer),
      missing_info: update.missing_info.map((m) => restorePlaceholders(m, red.restore, job.customer)),
    },
    customerUpdateQueued: false,
    ledger: [...job.ledger, entry],
  };
}
