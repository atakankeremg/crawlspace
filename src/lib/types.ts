/** Where a processing step ran. `rules` = deterministic code on this device, no model involved. */
export type StepWhere = 'on_device' | 'in_cloud' | 'rules';

export interface LedgerEntry {
  id: string;
  step: 'structure' | 'nameplate' | 'safety' | 'redact' | 'customer_update' | 'dictation' | 'receipt' | 'invoice_lines' | 'business_summary';
  label: string;
  where: StepWhere;
  /** What did the work: "Gemini Nano", a cloud model name, "Chrome speech" or "Rules". */
  engine?: string;
  ms: number;
  /** Characters of payload that left the device for this step (0 when on-device). */
  sentChars: number;
  /** Exact text payload sent to the cloud, kept so the technician can audit it. */
  sentPayload?: string;
  redactions?: number;
  at: number;
  detail?: string;
}

export type ReportStatus = 'resolved' | 'needs_follow_up' | 'unsafe';

export interface WorkReport {
  equipment: string;
  location: string;
  summary: string;
  problem: string;
  actions: string[];
  parts: { name: string; qty: number }[];
  readings: { label: string; value: string; unit: string }[];
  status: ReportStatus;
  follow_ups: string[];
  hazards: string[];
}

export interface Nameplate {
  manufacturer: string;
  model_number: string;
  serial_number: string;
  manufacture_year: string;
  ratings: string[];
}

export interface CustomerUpdate {
  subject: string;
  message: string;
  missing_info: string[];
}

export type HazardCategory =
  | 'gas'
  | 'carbon_monoxide'
  | 'electrical'
  | 'fire'
  | 'water_electrical'
  | 'asbestos'
  | 'structural'
  | 'refrigerant'
  | 'flue'
  | 'other';

export interface HazardFlag {
  id: string;
  category: HazardCategory;
  /** The phrase in the technician's note that triggered the flag. */
  evidence: string;
  source: 'rules' | 'model';
  /** How the technician resolved it, set when acknowledged. */
  resolution?: HazardResolution;
  /** When the action was recorded. */
  resolvedAt?: number;
  /** Optional detail, e.g. "Gas emergency line ref 44812, meter capped by utility". */
  note?: string;
}

export type HazardResolution = 'made_safe' | 'reported_to_utility' | 'customer_warned_isolated' | 'false_alarm';

export interface Signatures {
  technician?: string;
  customer?: string;
  /** Who signed for the customer (may differ from the customer of record). */
  customerName?: string;
}

export interface Customer {
  name: string;
  address: string;
  email: string;
  phone: string;
}

export interface JobPhoto {
  id: string;
  /** Small JPEG data URL, max ~320px, for display only. */
  thumb: string;
}

export interface Job {
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  customer: Customer;
  language: string;
  rawNote: string;
  photos: JobPhoto[];
  report?: WorkReport;
  nameplate?: Nameplate;
  hazards: HazardFlag[];
  customerUpdate?: CustomerUpdate;
  /** Customer update requested while offline; drafted automatically when back online. */
  customerUpdateQueued?: boolean;
  /** Why the last background (queued) customer update failed, shown on the job. */
  customerUpdateError?: string;
  ledger: LedgerEntry[];
  signedOff?: number;
  /** Signatures captured at sign-off, as small PNG data URLs. */
  signatures?: Signatures;
  /** When the job was last reopened after a sign-off (kept for the record). */
  reopenedAt?: number;
  /** Customer identity at the time the report was written (masked again if the record changes). */
  reportCustomer?: Customer;
  /** When the technician last corrected the AI-written report by hand. */
  reportEditedAt?: number;
  /** Follow-up texts the technician has ticked off. */
  followUpsDone?: string[];
  /** The customer record this job belongs to, when it was started from one. */
  customerId?: string;
  /** Labour time on site, in hours, used for the invoice. */
  labourHours?: number;
  /** Part of the sample company loaded for evaluation. */
  demo?: boolean;
}

// ---------- Business records ----------
// Money is stored as integer minor units (cents/pence) to avoid floating-point drift.

export interface CustomerRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  notes: string;
  /** Part of the sample company loaded for evaluation. */
  demo?: boolean;
}

export type ExpenseCategory = 'parts' | 'materials' | 'fuel' | 'tools' | 'subcontract' | 'vehicle' | 'office' | 'other';

export interface Supplier {
  id: string;
  createdAt: number;
  updatedAt: number;
  name: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  category: ExpenseCategory;
  notes: string;
  demo?: boolean;
}

export interface ExpenseLine {
  description: string;
  qty: number;
  unitCents: number;
}

export interface Expense {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Date on the receipt or bill. */
  date: number;
  supplierId?: string;
  supplierName: string;
  category: ExpenseCategory;
  reference: string;
  lines: ExpenseLine[];
  /** Tax charged on the receipt, in minor units. */
  taxCents: number;
  /** Job this cost belongs to, for job profitability. */
  jobId?: string;
  paid: boolean;
  /** Small receipt photo thumbnail (JPEG data URL). */
  receipt?: string;
  notes: string;
  /** AI steps run for this record (receipt reading), for the data ledger. */
  ledger: LedgerEntry[];
  demo?: boolean;
}

export type InvoiceLineKind = 'labour' | 'part' | 'callout' | 'other';

export interface InvoiceLine {
  kind: InvoiceLineKind;
  description: string;
  qty: number;
  unitCents: number;
}

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'void';
export type PaymentMethod = 'bank_transfer' | 'card' | 'cash' | 'other';

export interface Invoice {
  id: string;
  createdAt: number;
  updatedAt: number;
  number: string;
  issueDate: number;
  dueDate: number;
  customerId?: string;
  /** Snapshot of the customer at issue time, so the invoice never changes later. */
  customer: Customer;
  jobId?: string;
  lines: InvoiceLine[];
  /** Tax rate in percent, e.g. 20 for 20 % VAT. */
  taxRate: number;
  notes: string;
  status: InvoiceStatus;
  sentAt?: number;
  paidAt?: number;
  paymentMethod?: PaymentMethod;
  ledger: LedgerEntry[];
  demo?: boolean;
}
