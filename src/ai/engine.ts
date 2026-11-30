import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
  type LanguageModelExpected,
  type Part,
} from 'firebase/ai';
import { ai, cloudModelName } from '../lib/firebase';
import { getSettings, type AiMode } from '../lib/settings';
import { asRecord, asString, asStrings, reconcileReceiptLines, splitNotDone, uniqueLines } from './values';
import type { CustomerUpdate, ExpenseCategory, HazardFlag, LedgerEntry, Nameplate, StepWhere, WorkReport } from '../lib/types';
import { CUSTOMER_UPDATE_SCHEMA, INVOICE_LINES_SCHEMA, NAMEPLATE_SCHEMA, RECEIPT_SCHEMA, REPORT_SCHEMA, SUMMARY_SCHEMA } from './schemas';
import { businessSummaryPrompt, customerUpdatePrompt, invoiceLinesPrompt, NAMEPLATE_PROMPT, RECEIPT_PROMPT, structurePrompt, type KnownCustomer } from './prompts';

const TEXT_EN: LanguageModelExpected = { type: 'text', languages: ['en'] };
const IMAGE: LanguageModelExpected = { type: 'image' };

const STRUCTURE_CREATE = { expectedInputs: [TEXT_EN], expectedOutputs: [TEXT_EN] };
const NAMEPLATE_CREATE = { expectedInputs: [TEXT_EN, IMAGE], expectedOutputs: [TEXT_EN] };

const cache = new Map<string, GenerativeModel>();

/** The technician's AI mode (Settings) decides how the on-device-first steps run. */
const LOCAL_FIRST_MODE: Record<AiMode, InferenceMode> = {
  prefer_on_device: InferenceMode.PREFER_ON_DEVICE,
  only_on_device: InferenceMode.ONLY_ON_DEVICE,
  only_in_cloud: InferenceMode.ONLY_IN_CLOUD,
};

/** The customer message prefers the cloud, unless the technician has ruled the cloud out. */
const CLOUD_FIRST_MODE: Record<AiMode, InferenceMode> = {
  prefer_on_device: InferenceMode.PREFER_IN_CLOUD,
  only_on_device: InferenceMode.ONLY_ON_DEVICE,
  only_in_cloud: InferenceMode.ONLY_IN_CLOUD,
};

function cached(kind: string, mode: InferenceMode, make: () => GenerativeModel): GenerativeModel {
  const key = `${kind}:${mode}:${cloudModelName()}`;
  let model = cache.get(key);
  if (!model) {
    model = make();
    cache.set(key, model);
  }
  return model;
}

function cloudJson(schema: object, temperature: number) {
  return { responseMimeType: 'application/json', responseJsonSchema: schema as Record<string, unknown>, temperature };
}

/**
 * Report structuring and nameplate reading prefer Gemini Nano: they handle raw
 * site notes and photos, work in basements with no signal, and cost nothing per call.
 * Without a local model (other browsers, unsupported hardware) the same request
 * transparently runs on cloud Gemini, after on-device redaction.
 */
function structureModel(mode: InferenceMode): GenerativeModel {
  return cached('structure', mode, () =>
    getGenerativeModel(ai, {
      mode,
      onDeviceParams: { createOptions: { ...STRUCTURE_CREATE }, promptOptions: { responseConstraint: REPORT_SCHEMA } },
      inCloudParams: { model: cloudModelName(), generationConfig: cloudJson(REPORT_SCHEMA, 0.2) },
    }),
  );
}

function nameplateModel(mode: InferenceMode): GenerativeModel {
  return cached('nameplate', mode, () =>
    getGenerativeModel(ai, {
      mode,
      onDeviceParams: { createOptions: { ...NAMEPLATE_CREATE }, promptOptions: { responseConstraint: NAMEPLATE_SCHEMA } },
      inCloudParams: { model: cloudModelName(), generationConfig: cloudJson(NAMEPLATE_SCHEMA, 0) },
    }),
  );
}

/**
 * The customer-facing message prefers the cloud: it is written in the
 * customer's language (Gemini Nano's output languages are limited) and only
 * ever receives the redacted report. If the request fails on the network the
 * SDK falls back to Gemini Nano.
 */
function customerModel(): GenerativeModel {
  const mode = CLOUD_FIRST_MODE[getSettings().aiMode];
  return cached('customer', mode, () =>
    getGenerativeModel(ai, {
      mode,
      onDeviceParams: { createOptions: { ...STRUCTURE_CREATE }, promptOptions: { responseConstraint: CUSTOMER_UPDATE_SCHEMA } },
      inCloudParams: { model: cloudModelName(), generationConfig: cloudJson(CUSTOMER_UPDATE_SCHEMA, 0.4) },
    }),
  );
}

/** Voice transcription is cloud-only: it is the fallback when on-device speech is unavailable. */
function transcribeModel(): GenerativeModel {
  return cached('transcribe', InferenceMode.ONLY_IN_CLOUD, () =>
    getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: { model: cloudModelName(), generationConfig: { temperature: 0 } },
    }),
  );
}

/**
 * "On-device only" must never reach a cloud model. The SDK runs ONLY_ON_DEVICE
 * requests in the cloud when the browser has no Prompt API at all, so the app
 * checks first and refuses instead.
 */
export class OnDeviceOnlyError extends Error {
  constructor(what: string) {
    super(`On-device only is selected, and ${what}. Nothing was sent.`);
    this.name = 'OnDeviceOnlyError';
  }
}

function assertLocalAllowed() {
  if (getSettings().aiMode === 'only_on_device' && !('LanguageModel' in globalThis)) {
    throw new OnDeviceOnlyError('this browser has no on-device model');
  }
}

/** How long an on-device-first step waits for Chrome to say whether Gemini Nano is ready. */
const DEVICE_CHECK_MS = 8000;

/**
 * The inference mode for an on-device-first step. Right after a cold start,
 * Chrome can leave `LanguageModel.availability()` unanswered, and the SDK waits
 * for that answer with no time limit before it chooses device or cloud. In
 * "prefer on device", a step that gets no answer in time runs in the cloud,
 * where the ledger records it like any other cloud request. The other modes
 * are unchanged: "on-device only" still never reaches the cloud.
 */
async function localFirstMode(createOptions: object): Promise<InferenceMode> {
  const pref = getSettings().aiMode;
  if (pref !== 'prefer_on_device') return LOCAL_FIRST_MODE[pref];
  const lm = (globalThis as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
  if (!lm) return InferenceMode.PREFER_ON_DEVICE;
  const answered = await Promise.race([
    lm.availability(createOptions).then(
      () => true,
      () => true,
    ),
    new Promise<boolean>((resolve) => setTimeout(resolve, DEVICE_CHECK_MS, false)),
  ]);
  return answered ? InferenceMode.PREFER_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD;
}

// ---------- On-device model status ----------

export type DeviceAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported';

interface LanguageModelGlobal {
  availability(options?: object): Promise<Exclude<DeviceAvailability, 'unsupported'>>;
}

export async function deviceAvailability(): Promise<DeviceAvailability> {
  const lm = (globalThis as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
  if (!lm) return 'unsupported';
  try {
    return await lm.availability(STRUCTURE_CREATE);
  } catch {
    return 'unavailable';
  }
}

/** Starts (or joins) the Gemini Nano download, whatever the current AI mode. Must be called from a user gesture. */
export function prepareDeviceModel(onProgress: (fraction: number) => void): Promise<void> {
  const model = cached('download', InferenceMode.PREFER_ON_DEVICE, () =>
    getGenerativeModel(ai, {
      mode: InferenceMode.PREFER_ON_DEVICE,
      onDeviceParams: { createOptions: { ...STRUCTURE_CREATE } },
      inCloudParams: { model: cloudModelName() },
    }),
  );
  return model.initializeDeviceModel(onProgress);
}

// ---------- Execution ----------

interface RunResult<T> {
  data: T;
  where: StepWhere;
  ms: number;
}

function parseJson(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '');
  return JSON.parse(cleaned);
}

async function runJson(
  model: GenerativeModel,
  request: string | (string | Part)[],
  onText?: (text: string) => void,
): Promise<RunResult<unknown>> {
  const t0 = performance.now();
  const result = await model.generateContentStream(request);
  let text = '';
  for await (const chunk of result.stream) {
    text += chunk.text();
    onText?.(text);
  }
  const response = await result.response;
  const where: StepWhere = response.inferenceSource === InferenceSource.ON_DEVICE ? 'on_device' : 'in_cloud';
  return { data: parseJson(text || response.text()), where, ms: Math.round(performance.now() - t0) };
}


function normalizeReport(raw: unknown): WorkReport {
  const r = asRecord(raw);
  const status = asString(r.status);
  const { done, notDone } = splitNotDone(asStrings(r.actions));
  const sentence = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  return {
    equipment: sentence(asString(r.equipment)),
    location: asString(r.location),
    summary: asString(r.summary),
    problem: asString(r.problem),
    actions: done,
    parts: (Array.isArray(r.parts) ? r.parts : [])
      .map((p) => {
        const o = asRecord(p);
        const qty = Number(o.qty);
        return { name: asString(o.name), qty: Number.isFinite(qty) && qty > 0 ? qty : 1 };
      })
      .filter((p) => p.name),
    readings: (Array.isArray(r.readings) ? r.readings : [])
      .map((x) => {
        const o = asRecord(x);
        return { label: sentence(asString(o.label)), value: asString(o.value), unit: asString(o.unit) };
      })
      .filter((x) => x.label || x.value),
    status: status === 'resolved' || status === 'unsafe' ? status : 'needs_follow_up',
    follow_ups: uniqueLines([...asStrings(r.follow_ups), ...notDone]),
    hazards: asStrings(r.hazards),
  };
}

function normalizeNameplate(raw: unknown): Nameplate {
  const r = asRecord(raw);
  return {
    manufacturer: asString(r.manufacturer),
    model_number: asString(r.model_number),
    serial_number: asString(r.serial_number),
    manufacture_year: asString(r.manufacture_year),
    ratings: asStrings(r.ratings),
  };
}

function normalizeUpdate(raw: unknown): CustomerUpdate {
  const r = asRecord(raw);
  return { subject: asString(r.subject), message: asString(r.message), missing_info: asStrings(r.missing_info).slice(0, 3) };
}

function entry(step: LedgerEntry['step'], label: string, res: RunResult<unknown>, payload: string, extra: Partial<LedgerEntry> = {}): LedgerEntry {
  const sent = res.where === 'in_cloud';
  return {
    id: crypto.randomUUID(),
    step,
    label,
    where: res.where,
    engine: sent ? cloudModelName() : 'Gemini Nano',
    ms: res.ms,
    sentChars: sent ? payload.length : 0,
    sentPayload: sent ? payload : undefined,
    at: Date.now(),
    ...extra,
  };
}

export async function structureNote(redactedNote: string, onText?: (t: string) => void) {
  const prompt = structurePrompt(redactedNote);
  assertLocalAllowed();
  const res = await runJson(structureModel(await localFirstMode(STRUCTURE_CREATE)), prompt, onText);
  return { report: normalizeReport(res.data), entry: entry('structure', 'Structured work report', res, prompt) };
}

export async function readNameplate(jpegBase64: string) {
  assertLocalAllowed();
  const res = await runJson(nameplateModel(await localFirstMode(NAMEPLATE_CREATE)), [NAMEPLATE_PROMPT, { type: 'inlineData', inlineData: { data: jpegBase64, mimeType: 'image/jpeg' } }]);
  const kb = Math.round((jpegBase64.length * 3) / 4 / 1024);
  return {
    nameplate: normalizeNameplate(res.data),
    entry: entry('nameplate', 'Read equipment nameplate from photo', res, `${NAMEPLATE_PROMPT}\n[photo, ${kb} KB JPEG]`, {
      detail: `Photo ${kb} KB`,
    }),
  };
}

export async function draftCustomerUpdate(redactedReport: WorkReport, hazards: HazardFlag[], language: string, redactions: number, known: KnownCustomer) {
  const prompt = customerUpdatePrompt(redactedReport, hazards, language, known);
  assertLocalAllowed();
  const res = await runJson(customerModel(), prompt);
  return {
    update: normalizeUpdate(res.data),
    entry: entry('customer_update', `Customer update (${language})`, res, prompt, { redactions }),
  };
}

export async function transcribeAudio(wavBase64: string, seconds: number, languageLabel: string) {
  const prompt = `Transcribe this voice note from a field technician, word for word, in ${languageLabel}. Output only the transcript, with normal punctuation. If nothing is said, output nothing.`;
  const t0 = performance.now();
  if (getSettings().aiMode === 'only_on_device') throw new OnDeviceOnlyError('cloud transcription would send audio');
  const result = await transcribeModel().generateContent([prompt, { type: 'inlineData', inlineData: { data: wavBase64, mimeType: 'audio/wav' } }]);
  const text = result.response.text().trim();
  const kb = Math.round((wavBase64.length * 3) / 4 / 1024);
  const e: LedgerEntry = {
    id: crypto.randomUUID(),
    step: 'dictation',
    label: 'Voice note transcribed',
    where: 'in_cloud',
    engine: cloudModelName(),
    ms: Math.round(performance.now() - t0),
    sentChars: prompt.length,
    sentPayload: `${prompt}
[audio, ${kb} KB WAV, ${Math.round(seconds)} s]`,
    at: Date.now(),
    detail: `Audio ${kb} KB, ${Math.round(seconds)} s`,
  };
  return { text, entry: e };
}

// ---------- Business AI: receipts, invoice lines, period summary ----------

/** Generic on-device-first model for a schema; image input when `withImage`. */
function localFirstModel(mode: InferenceMode, kind: string, schema: object, temperature: number, withImage = false): GenerativeModel {
  return cached(kind, mode, () =>
    getGenerativeModel(ai, {
      mode,
      onDeviceParams: { createOptions: { ...(withImage ? NAMEPLATE_CREATE : STRUCTURE_CREATE) }, promptOptions: { responseConstraint: schema } },
      inCloudParams: { model: cloudModelName(), generationConfig: cloudJson(schema, temperature) },
    }),
  );
}

const CATEGORIES = new Set<ExpenseCategory>(['parts', 'materials', 'fuel', 'vehicle', 'tools', 'subcontract', 'office', 'other']);
const amount = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export interface ReceiptReading {
  supplier: string;
  /** Epoch ms, or 0 when the date was not legible. */
  date: number;
  reference: string;
  lines: { description: string; qty: number; unitCents: number }[];
  taxCents: number;
  totalCents: number;
  category: ExpenseCategory;
}

function normalizeReceipt(raw: unknown): ReceiptReading {
  const r = asRecord(raw);
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(asString(r.date));
  const date = d ? new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), 12).getTime() : 0;
  const lines = (Array.isArray(r.lines) ? r.lines : [])
    .map((x) => {
      const o = asRecord(x);
      const qty = amount(o.qty) || 1;
      return { description: asString(o.description), qty, unitCents: Math.round(amount(o.unit_price) * 100) };
    })
    .filter((l) => l.description || l.unitCents);
  const category = asString(r.category) as ExpenseCategory;
  return {
    supplier: asString(r.supplier),
    date,
    reference: asString(r.reference),
    lines: reconcileReceiptLines(lines, Math.round(amount(r.tax) * 100), Math.round(amount(r.total) * 100)),
    taxCents: Math.round(amount(r.tax) * 100),
    totalCents: Math.round(amount(r.total) * 100),
    category: CATEGORIES.has(category) ? category : 'other',
  };
}

/** Reads a receipt photo, on the device when Gemini Nano can read images. */
export async function readReceipt(jpegBase64: string) {
  assertLocalAllowed();
  const res = await runJson(localFirstModel(await localFirstMode(NAMEPLATE_CREATE), 'receipt', RECEIPT_SCHEMA, 0, true), [RECEIPT_PROMPT, { type: 'inlineData', inlineData: { data: jpegBase64, mimeType: 'image/jpeg' } }]);
  const kb = Math.round((jpegBase64.length * 3) / 4 / 1024);
  return {
    reading: normalizeReceipt(res.data),
    entry: entry('receipt', 'Read receipt from photo', res, `${RECEIPT_PROMPT}\n[photo, ${kb} KB JPEG]`, { detail: `Photo ${kb} KB` }),
  };
}

export interface DraftLine {
  kind: 'part' | 'labour' | 'other';
  description: string;
  qty: number;
}

/** Proposes invoice lines from report facts (already free of customer identity). */
export async function draftInvoiceLines(facts: Parameters<typeof invoiceLinesPrompt>[0], redactions: number) {
  assertLocalAllowed();
  const prompt = invoiceLinesPrompt(facts);
  const res = await runJson(localFirstModel(await localFirstMode(STRUCTURE_CREATE), 'invoice_lines', INVOICE_LINES_SCHEMA, 0.1), prompt);
  const r = asRecord(res.data);
  const lines: DraftLine[] = (Array.isArray(r.lines) ? r.lines : [])
    .map((x) => {
      const o = asRecord(x);
      const kind = asString(o.kind);
      return { kind: kind === 'part' || kind === 'labour' ? kind : 'other', description: asString(o.description), qty: Math.max(0, amount(o.qty)) } as DraftLine;
    })
    .filter((l) => l.description);
  const hours = Math.min(12, Math.max(0, amount(r.labour_hours)));
  return { lines, labourHours: hours, entry: entry('invoice_lines', 'Drafted invoice lines from the report', res, prompt, { redactions }) };
}

export interface BusinessSummary {
  headline: string;
  points: string[];
  watch: string;
}

/** Summarises a period from aggregate figures only (no names), on the device first. */
export async function summariseBusiness(facts: object) {
  assertLocalAllowed();
  const prompt = businessSummaryPrompt(facts);
  const res = await runJson(localFirstModel(await localFirstMode(STRUCTURE_CREATE), 'business_summary', SUMMARY_SCHEMA, 0.3), prompt);
  const r = asRecord(res.data);
  const summary: BusinessSummary = { headline: asString(r.headline), points: asStrings(r.points).slice(0, 3), watch: asString(r.watch) };
  return { summary, entry: entry('business_summary', 'Wrote the period summary from totals', res, prompt) };
}
