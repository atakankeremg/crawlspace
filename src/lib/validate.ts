/**
 * Input rules shared by every form: keystroke masks (what may be typed),
 * normalisers (tidy-up when the field is left) and validators (the message
 * shown when a value cannot be accepted). Pure functions, so the same rules
 * are tested in isolation and applied identically everywhere.
 */

/** A validator returns an error message, or '' when the value is acceptable. */
export type Validator = (value: string) => string;

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

// ---------- Masks: applied on every keystroke ----------

export const mask = {
  /** Digits, spaces, brackets, dots and hyphens; "+" only as the first character. */
  phone: (v: string) => v.replace(/[^\d+()\-. ]/g, '').replace(/(?!^)\+/g, '').slice(0, 24),
  /** Letters, digits, spaces, dots, hyphens and slashes, as tax and VAT numbers are printed. */
  taxId: (v: string) => v.replace(/[^A-Za-z0-9 .\-/]/g, '').slice(0, 24),
  /** Upper-case letters, digits and separators for invoice numbering. */
  prefix: (v: string) => v.toUpperCase().replace(/[^A-Z0-9\-/_.]/g, '').slice(0, 12),
  /** A decimal amount with at most two decimals; "," or "." can be the decimal separator. */
  money: (v: string) => {
    const s = v.replace(/[^\d.,]/g, '');
    // The last separator is the decimal point; any earlier ones were thousands separators.
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    if (last < 0) return s.slice(0, 9);
    return `${s.slice(0, last).replace(/[.,]/g, '').slice(0, 9)}.${s.slice(last + 1).slice(0, 2)}`;
  },
  /** A non-negative decimal quantity with up to two decimals. */
  decimal: (v: string) => mask.money(v),
  /** Whole numbers only. */
  integer: (v: string) => v.replace(/\D/g, '').slice(0, 6),
  /** Bank and payment references: printable text without control characters. */
  text: (v: string) => v.replace(/\p{Cc}/gu, ''),
};

// ---------- Normalisers: applied when the field is left ----------

export const normalize = {
  name: (v: string) => collapse(v),
  email: (v: string) => v.trim().toLowerCase(),
  phone: (v: string) => collapse(v).replace(/\s*([()])\s*/g, (_, b: string) => (b === '(' ? ' (' : ') ')).trim(),
  taxId: (v: string) => collapse(v).toUpperCase(),
  text: (v: string) => v.trim(),
  multiline: (v: string) =>
    v
      .split('\n')
      .map((l) => collapse(l))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
};

// ---------- Validators ----------

const EMAIL = /^[^\s@"(),:;<>[\]\\]+@[^\s@"(),:;<>[\]\\]+\.[^\s@"(),:;<>[\]\\.]{2,}$/u;

export const rule = {
  required:
    (what: string): Validator =>
    (v) =>
      v.trim() ? '' : `Enter ${what}.`,
  name:
    (what: string, required = true): Validator =>
    (v) => {
      const s = v.trim();
      if (!s) return required ? `Enter ${what}.` : '';
      if (s.length < 2) return `${cap(what)} is too short.`;
      if (!/\p{L}/u.test(s)) return `${cap(what)} must contain letters.`;
      return '';
    },
  email:
    (required = false): Validator =>
    (v) => {
      const s = v.trim();
      if (!s) return required ? 'Enter an email address.' : '';
      if (s.length > 254 || !EMAIL.test(s) || /\.\.|^\.|\.@|@\./.test(s)) return 'Enter an email address like name@example.com.';
      return '';
    },
  phone:
    (required = false): Validator =>
    (v) => {
      const s = v.trim();
      if (!s) return required ? 'Enter a phone number.' : '';
      const digits = s.replace(/\D/g, '').length;
      if (digits < 7) return 'This phone number is too short.';
      if (digits > 15) return 'Phone numbers have at most 15 digits.';
      return '';
    },
  taxId: (): Validator => (v) => {
    const s = v.replace(/[\s.\-/]/g, '');
    if (!s) return '';
    if (s.length < 5) return 'Tax numbers have at least 5 letters or digits.';
    if (s.length > 20) return 'Tax numbers have at most 20 letters or digits.';
    if (!/\d/.test(s)) return 'A tax number contains digits.';
    return '';
  },
  number:
    (opts: { min?: number; max?: number; integer?: boolean; required?: boolean; what?: string }): Validator =>
    (v) => {
      const what = opts.what ?? 'a number';
      if (!v.trim()) return opts.required ? `Enter ${what}.` : '';
      const n = Number(v.replace(',', '.'));
      if (!Number.isFinite(n)) return `Enter ${what}.`;
      if (opts.integer && !Number.isInteger(n)) return 'Enter a whole number.';
      if (opts.min !== undefined && n < opts.min) return `Must be at least ${opts.min}.`;
      if (opts.max !== undefined && n > opts.max) return `Must be at most ${opts.max.toLocaleString('en')}.`;
      return '';
    },
  date:
    (opts: { notAfter?: number; notBefore?: number; afterLabel?: string; beforeLabel?: string } = {}): Validator =>
    (v) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Enter a date.';
      const [y, m, d] = v.split('-').map(Number);
      const t = new Date(y, m - 1, d, 12).getTime();
      if (y < 2000 || y > 2100) return 'Enter a date between 2000 and 2100.';
      if (opts.notAfter !== undefined && t > opts.notAfter) return opts.afterLabel ?? 'This date is in the future.';
      if (opts.notBefore !== undefined && t < opts.notBefore) return opts.beforeLabel ?? 'This date is too early.';
      return '';
    },
  maxLength:
    (max: number): Validator =>
    (v) =>
      v.length > max ? `Keep this under ${max.toLocaleString('en')} characters.` : '',
};

/** Runs validators in order and returns the first message. */
export function check(value: string, ...validators: (Validator | undefined)[]): string {
  for (const v of validators) {
    const msg = v?.(value);
    if (msg) return msg;
  }
  return '';
}

/** Money text ("1,234.50", "12,5") to minor units; '' gives 0. */
export function parseMoney(v: string): number {
  const s = mask.money(v);
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Minor units to the plain text shown in a money field: "1234.50". */
export function moneyText(cents: number): string {
  return (cents / 100).toFixed(2);
}

function cap(s: string): string {
  return s.replace(/^(a |an |the )/, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}
