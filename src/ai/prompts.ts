import type { HazardFlag, WorkReport } from '../lib/types.ts';
import { HAZARD_LABELS } from '../lib/safety.ts';

/**
 * Instructions live in the prompt itself (not systemInstruction) because the
 * on-device path only forwards request contents to the Prompt API.
 */
export function structurePrompt(redactedNote: string): string {
  return `You are a field-service report writer. Convert the technician's raw site note into a structured work report.
Rules:
- Use only facts stated in the note. Never invent parts, readings or actions. Use "" or [] when something is not stated.
- Keep placeholders such as {{customer_name}} exactly as written.
- equipment: the main appliance or system worked on. location: where on site.
- summary: one plain sentence a supervisor can read in five seconds.
- problem: the fault as found, in one sentence.
- actions: each thing the technician did, as short past-tense sentences. Anything the note says was NOT done, not tested or not found is never an action; keep its negative meaning.
- parts: every part fitted or replaced, with quantity (default 1).
- readings: every measurement, with value and unit separated (e.g. label "System pressure", value "1.5", unit "bar"). If the same quantity was measured more than once, make each label say which one it is, in the order the note gives them.
- hazards: every possible danger to people mentioned in the note (gas smell, carbon monoxide, exposed wiring, water near electrics, asbestos, structural damage), even if uncertain.
- status: "unsafe" if any hazard to people may remain; "resolved" only if the fault is fixed and nothing unsafe remains; otherwise "needs_follow_up".
- follow_ups: only the tasks that the note itself says are still open after this visit, including requests the customer made. Rewrite each one as a short to-do that starts with a verb. Anything the note says was already done is not a follow-up. If the note names no open task, return [].

Technician note:
"""
${redactedNote}
"""`;
}

export const NAMEPLATE_PROMPT = `This photo shows an equipment rating plate (nameplate) from a boiler, furnace, heat pump, water heater, electrical panel or similar.
Transcribe exactly what is printed. Do not guess: use "" for anything not clearly legible.
- manufacturer, model_number, serial_number, manufacture_year (four digits if printed, else "").
- ratings: printed ratings such as voltage, current, power, pressure, gas type, refrigerant.`;

/** Which customer details are on record. A placeholder for a missing detail would come back unfilled, so the model is not offered one. */
export interface KnownCustomer {
  name: boolean;
  address: boolean;
}

export function customerUpdatePrompt(report: WorkReport, hazards: HazardFlag[], language: string, known: KnownCustomer): string {
  const safety =
    hazards.length === 0
      ? 'No safety issues were recorded.'
      : hazards
          .map((h) => `- ${HAZARD_LABELS[h.category]}: "${h.evidence}" -> ${h.resolution ? `technician action: ${h.resolution.replaceAll('_', ' ')}` : 'NOT YET RESOLVED'}`)
          .join('\n');
  const who = [
    known.name ? 'Address the customer as {{customer_name}}.' : "The customer's name is not on record: greet them politely without a name.",
    known.address ? 'If you mention the property, write {{customer_address}}.' : 'The address is not on record: do not mention the address.',
    known.name || known.address ? "Keep these placeholders exactly; they are filled in on the technician's device." : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `You write short visit summaries that field-service companies send to their customers.
Write in ${language}. Plain, warm, professional. No jargon, no part numbers unless useful. Under 140 words.
${who}
Only state facts from the report. Never promise prices, dates or warranties that are not in the report.
If any safety issue is listed, the message must state it clearly in the first two sentences and say exactly what the customer should do.
missing_info: up to 3 short questions the technician should answer before sending (for example a missing reading or an unclear part). Write missing_info in English. Return [] if nothing important is missing.

Work report (JSON):
${JSON.stringify(report, null, 1)}

Safety issues:
${safety}`;
}

export const RECEIPT_PROMPT = `This photo shows a receipt, bill or supplier invoice from a trade business purchase.
Transcribe it. Do not guess: use "" or 0 for anything not clearly printed.
- supplier: the business that issued it. date: as YYYY-MM-DD. reference: receipt or invoice number.
- lines: each item with description, qty and unit_price (before tax, in the receipt's currency, as a number).
- tax: the total tax amount shown (0 if none). total: the grand total shown.
- category: the best fit for the whole receipt.`;

/** Builds the invoice-lines prompt from report facts only (no customer identity). */
export function invoiceLinesPrompt(facts: { equipment: string; problem: string; actions: string[]; parts: { name: string; qty: number }[]; labourHours?: number }): string {
  return `You prepare invoice lines for a field-service visit from the work report below.
Rules:
- One "part" line per part fitted, with a clear customer-facing description and the quantity from the report. Never add parts that are not in the report.
- One "labour" line describing the work in a few plain words; its qty is the labour hours.
- labour_hours: use the hours given if present, otherwise estimate realistic time on site for the actions listed (0.5 to 8).
- Do not include prices.

Work report (JSON):
${JSON.stringify(facts, null, 1)}`;
}

/** Builds the business-summary prompt from aggregate figures only. */
export function businessSummaryPrompt(facts: object): string {
  return `You are the bookkeeper for a small field-service business. Write a short summary of the period from these figures.
- headline: one sentence on how the period went, with the net profit and margin.
- points: three short observations, each using a figure from the data (revenue change, biggest cost, money owed).
- watch: one practical action for next month.
Use only the figures given and copy amounts exactly as written (with the currency symbol); do not invent or recalculate numbers. Plain English, no jargon.

Figures (JSON):
${JSON.stringify(facts, null, 1)}`;
}
