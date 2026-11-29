import { effectiveStatus } from './safety.ts';
import type { HazardFlag, Nameplate, ReportStatus, WorkReport } from './types';

export const STATUS_LABEL: Record<ReportStatus, string> = {
  resolved: 'Resolved',
  needs_follow_up: 'Needs follow-up',
  unsafe: 'Unsafe: hazard open',
};

export const LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Turkish', 'Polish', 'Arabic', 'Hindi', 'Chinese', 'Japanese'];

export function reportAsText(report: WorkReport, hazards: HazardFlag[], nameplate?: Nameplate): string {
  const { status } = effectiveStatus(report.status, hazards);
  const lines = [
    `${report.equipment}${report.location ? ` (${report.location})` : ''}`,
    `Status: ${STATUS_LABEL[status]}`,
    '',
    report.summary,
    '',
    `Fault: ${report.problem}`,
  ];
  if (report.actions.length) lines.push('', 'Work done:', ...report.actions.map((a) => `- ${a}`));
  if (report.parts.length) lines.push('', 'Parts:', ...report.parts.map((p) => `- ${p.qty} x ${p.name}`));
  if (report.readings.length) lines.push('', 'Readings:', ...report.readings.map((r) => `- ${r.label}: ${r.value} ${r.unit}`));
  if (nameplate) lines.push('', `Nameplate: ${[nameplate.manufacturer, nameplate.model_number, nameplate.serial_number, nameplate.manufacture_year].filter(Boolean).join(' / ')}`);
  if (hazards.length) lines.push('', 'Safety:', ...hazards.map((h) => `- ${h.evidence} -> ${h.resolution ? h.resolution.replaceAll('_', ' ') : 'OPEN'}`));
  if (report.follow_ups.length) lines.push('', 'Next steps:', ...report.follow_ups.map((f) => `- ${f}`));
  return lines.join('\n');
}

// ---------- Editing a report as plain lines ----------

export function linesToList(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean);
}

/** "2 x anti-vibration feet" -> { qty: 2, name: "anti-vibration feet" }; a bare line is quantity 1. */
export function parsePartLine(line: string): { name: string; qty: number } {
  const m = /^(\d+(?:\.\d+)?)\s*(?:x|×|\*)\s*(.+)$/i.exec(line.trim());
  return m ? { name: m[2].trim(), qty: Number(m[1]) } : { name: line.trim(), qty: 1 };
}

export function partLine(p: { name: string; qty: number }): string {
  return `${p.qty} x ${p.name}`;
}

/** "Suction pressure: 8.1 bar" -> { label, value: "8.1", unit: "bar" }. */
export function parseReadingLine(line: string): { label: string; value: string; unit: string } {
  const m = /^(.+?):\s*(-?[\d.,]+)\s*(.*)$/.exec(line.trim());
  if (m) return { label: m[1].trim(), value: m[2], unit: m[3].trim() };
  const [label, ...rest] = line.split(':');
  return { label: label.trim(), value: rest.join(':').trim(), unit: '' };
}

export function readingLine(r: { label: string; value: string; unit: string }): string {
  return `${r.label}: ${r.value}${r.unit ? ` ${r.unit}` : ''}`;
}

/** Shown on the job page, the printed report and the welcome screen. */
export const SAFETY_DISCLAIMER =
  'Crawlspace helps write reports. It does not detect or assess hazards and is not a substitute for your training, local regulations or emergency procedures. In an emergency, follow your gas or electrical emergency procedures.';
