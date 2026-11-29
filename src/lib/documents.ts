import { HAZARD_LABELS } from './safety.ts';
import { formatMoney, invoiceTotals, lineTotal } from './money.ts';
import { jobTitle } from './insights.ts';
import type { Settings } from './settings';
import type { HazardResolution, Invoice, Job } from './types';

export const RESOLUTION_TEXT: Record<HazardResolution, string> = {
  made_safe: 'Made safe on site',
  reported_to_utility: 'Reported to the utility / emergency service',
  customer_warned_isolated: 'Customer warned, appliance isolated',
  false_alarm: 'Checked: no hazard found',
};

export const dateText = (ts: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(ts);

/** Opens the email app with a ready message; the share sheet is offered where the browser supports it. */
export function emailDocument(to: string, subject: string, body: string): void {
  const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = href;
}

export async function shareDocument(title: string, text: string): Promise<boolean> {
  if (!navigator.share) return false;
  try {
    await navigator.share({ title, text });
    return true;
  } catch {
    return false;
  }
}

export function invoiceEmailText(invoice: Invoice, settings: Settings, job?: Job): { subject: string; body: string } {
  const b = settings.business;
  const money = (c: number) => formatMoney(c, b.currency);
  const t = invoiceTotals(invoice);
  const company = settings.profile.company || settings.profile.name || 'us';
  const paid = invoice.status === 'paid';
  const lines = invoice.lines.map((l) => `- ${l.description}: ${l.kind === 'labour' ? `${l.qty} h` : `${l.qty} ×`} ${money(l.unitCents)} = ${money(lineTotal(l))}`).join('\n');
  const subject = paid ? `Receipt ${invoice.number} from ${company}` : `Invoice ${invoice.number} from ${company}`;
  const greeting = invoice.customer.name ? `Dear ${invoice.customer.name},` : 'Hello,';
  const intro = paid
    ? `Thank you for your payment. This is your receipt for ${invoice.number}${job ? ` (${jobTitle(job)})` : ''}.`
    : `Please find invoice ${invoice.number}${job ? ` for ${jobTitle(job)}` : ''} below.`;
  const totals = `Subtotal: ${money(t.netCents)}\n${b.taxLabel} ${invoice.taxRate}%: ${money(t.taxCents)}\n${paid ? 'Total paid' : 'Total due'}: ${money(t.totalCents)}`;
  const due = paid ? '' : `\nDue date: ${dateText(invoice.dueDate)}`;
  const pay = !paid && b.paymentDetails ? `\n\nPayment details: ${b.paymentDetails}\nPlease quote ${invoice.number} as the reference.` : '';
  const sign = [settings.profile.name, settings.profile.company, b.phone, b.email].filter(Boolean).join('\n');
  return { subject, body: `${greeting}\n\n${intro}\n\n${lines}\n\n${totals}${due}${pay}\n\nKind regards,\n${sign}` };
}

export function serviceEmailText(job: Job, settings: Settings): { subject: string; body: string } {
  const r = job.report;
  const company = settings.profile.company || settings.profile.name || 'us';
  const subject = `Service report: ${jobTitle(job)}`;
  const parts = [
    job.customer.name ? `Dear ${job.customer.name},` : 'Hello,',
    `Here is the service report for our visit on ${dateText(job.createdAt)}.`,
    r?.equipment ? `Equipment: ${r.equipment}${r.location ? ` (${r.location})` : ''}` : '',
    r?.problem ? `Found: ${r.problem}` : '',
    r?.actions.length ? `Work carried out:\n${r.actions.map((a) => `- ${a}`).join('\n')}` : '',
    r?.parts.length ? `Parts fitted:\n${r.parts.map((p) => `- ${p.name} × ${p.qty}`).join('\n')}` : '',
    r?.readings.length ? `Readings:\n${r.readings.map((x) => `- ${x.label}: ${x.value} ${x.unit}`.trimEnd()).join('\n')}` : '',
    job.hazards.length ? `Safety:\n${job.hazards.map((h) => `- ${HAZARD_LABELS[h.category]}: ${h.resolution ? RESOLUTION_TEXT[h.resolution] : 'not yet resolved'}`).join('\n')}` : '',
    r?.follow_ups.length ? `Recommended next steps:\n${r.follow_ups.map((f) => `- ${f}`).join('\n')}` : '',
    `Kind regards,\n${[settings.profile.name, company].filter(Boolean).join('\n')}`,
  ];
  return { subject, body: parts.filter(Boolean).join('\n\n') };
}
