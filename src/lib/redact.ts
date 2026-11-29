import type { Customer } from './types';

/**
 * On-device redaction applied to anything that is about to reach a model.
 * Customer identity is replaced by placeholders before inference and restored
 * locally afterwards, so no model, local or cloud, sees who or where the
 * customer is.
 *
 * Matching is accent-, case- and apostrophe-insensitive with Unicode word
 * boundaries ("Ömer", "María", "O'Neil"), covers parts of the address
 * ("14 Elm St" for "14 Elm Street, Springfield"), and also catches identity
 * that was never typed into the customer fields: other emails and phone
 * numbers, UK postcodes, street addresses, and names introduced by a title or
 * a verb ("Mrs Lopez", "told Maria", "Tom asked").
 *
 * Limits: regular expressions cannot recognise nicknames, spelled-out numbers
 * or names written with no context. The Privacy page says so.
 */
export interface Redaction {
  text: string;
  count: number;
  /** placeholder -> original value, kept only in memory on this device */
  restore: Map<string, string>;
}

const EMAIL = /[\p{L}\p{M}\p{N}._%+-]+@[\p{L}\p{M}\p{N}.-]+\.\p{L}{2,}/gu;
// Phone numbers with at least 7 digits; dates such as 2019-04-11 or 11/04/2019 are left alone.
const PHONE = /\+?\(?\d[\d\s()./-]{5,}\d/g;
const DATE = /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/;
const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g;
// Five-digit postcodes next to a place name ("34710 Kadıköy", "IL 62704") and door numbers ("No:12 D:4").
const POSTCODE_5 = /(?<![\p{L}\p{N}])(?:\d{5}(?=\s+\p{Lu}\p{L})|(?<=\b\p{Lu}{2}\s+)\d{5})(?![\p{N}])/gu;
const DOOR_NO = /(?<![\p{L}])(?:No|D|Daire|Kat|Apt|Flat|Unit)\s*[:.]\s*\d+[A-Z]?/gu;
const STREET =
  /(?<![\p{L}\p{N}])\d{1,5}[a-z]?,?\s+(?:\p{Lu}[\p{L}'’-]*\s+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Court|Ct|Close|Way|Place|Pl|Boulevard|Blvd|Terrace|Crescent|Sokak|Sk|Caddesi|Cad|Mahallesi|Mah)(?![\p{L}])\.?/gu;
// A capitalised word introduced by a title or a verb, or followed by a reporting verb.
const TITLE_NAME = /(?<![\p{L}])(?:Mr|Mrs|Ms|Miss|Mx|Dr|told|asked|called|phoned|rang|texted|emailed|met)\.?\s+(\p{Lu}[\p{L}\p{M}'’-]+)/gu;
const NAME_VERB = /(?<![\p{L}])(\p{Lu}[\p{L}\p{M}'’-]+)\s+(?:asked|said|says|wants|wanted|called|mentioned|requested|reported|let me in|is away|was home)\b/gu;
const NOT_NAMES = new Set([
  'customer', 'client', 'tenant', 'owner', 'landlord', 'homeowner', 'office', 'he', 'she', 'they', 'we', 'i', 'it',
  'son', 'daughter', 'wife', 'husband', 'neighbour', 'neighbor', 'boss', 'agent', 'manager', 'engineer', 'tech', 'technician',
]);
// Names that are also everyday words: matched only when capitalised, so "will return" stays "will return".
const COMMON_WORD_NAMES = new Set([
  'will', 'bill', 'may', 'mark', 'grant', 'rose', 'june', 'april', 'hope', 'faith', 'joy', 'ray', 'dawn', 'chase', 'hunter',
  'summer', 'frank', 'jack', 'art', 'max', 'sue', 'pat', 'guy', 'rob', 'gene', 'drew', 'lane', 'cliff', 'rich', 'sky', 'reed',
]);

const FOLD: Record<string, string> = { ı: 'i', ł: 'l', ø: 'o', ß: 'ss', đ: 'd', æ: 'ae', œ: 'oe' };
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ıłøßđæœ]/g, (c) => FOLD[c]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Accent-, case- and apostrophe-insensitive pattern with Unicode-aware word boundaries. */
function loose(value: string, caseSensitive = false): RegExp {
  const body = [...(caseSensitive ? value.normalize('NFD').replace(/\p{M}/gu, '') : fold(value))]
    .map((c) => {
      if (c === 'i' && !caseSensitive) return '[iıI]\\p{M}*';
      if (/\s/.test(c)) return '[\\s-]+';
      if (/['’]/.test(c)) return "['’]?";
      return `${esc(c)}\\p{M}*`;
    })
    .join('');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, caseSensitive ? 'gu' : 'giu');
}

/**
 * `previous` lists identities this text may still contain from before the
 * customer record was edited (a stored report written for the old name).
 * They are masked too and restore to the current customer's details.
 */
export function redact(input: string, customer: Customer, previous: Customer[] = []): Redaction {
  // NFD so that "Ş" is "S" + combining cedilla and the loose patterns can skip the marks.
  let text = input.normalize('NFD');
  let count = 0;
  const restore = new Map<string, string>();
  const sub = (re: RegExp, key: string | ((m: string) => string), original?: string) => {
    text = text.replace(re, (m) => {
      count++;
      const k = typeof key === 'string' ? key : key(m);
      if (!restore.has(k)) restore.set(k, original ?? m.normalize('NFC'));
      return k;
    });
  };

  const name = customer.name.trim();
  const addr = customer.address.trim();
  const email = customer.email.trim();

  // Customer fields, longest first so "Maria Lopez" goes before "Maria".
  const values: { v: string; key: string; original: string; caseSensitive?: boolean }[] = [];
  const addAddress = (a: string, original: string) => {
    if (!a) return;
    values.push({ v: a, key: '{{customer_address}}', original });
    for (const seg of a.split(/[,;\n]/).map((s) => s.trim()).filter((s) => s.length >= 4)) {
      values.push({ v: seg, key: '{{customer_address}}', original });
      // The street name before any number ("Bahariye Cad." from "Bahariye Cad. No:12 D:4").
      const street = seg.split(/\s+(?=\S*\d)/)[0].trim();
      if (street !== seg && street.replace(/\P{L}/gu, '').length >= 6) values.push({ v: street, key: '{{customer_address}}', original });
    }
    const m = /^\s*(\d{1,5}[a-z]?)\s+([\p{L}'’-]{2,})/iu.exec(a); // "14 Elm" from "14 Elm Street"
    if (m) values.push({ v: `${m[1]} ${m[2]}`, key: '{{customer_address}}', original });
    for (const tok of a.split(/[\s,]+/)) if (tok.replace(/\D/g, '').length >= 4) values.push({ v: tok, key: '{{customer_address}}', original });
  };
  addAddress(addr, addr);
  if (email) values.push({ v: email, key: '{{customer_email}}', original: email });
  if (name) {
    values.push({ v: name, key: '{{customer_name}}', original: name });
    const parts = name.split(/[\s]+/).filter((p) => p.replace(/\P{L}/gu, '').length >= 2);
    if (parts.length > 1 || parts[0] !== name) {
      parts.forEach((p, i) => {
        const common = COMMON_WORD_NAMES.has(fold(p));
        values.push({ v: common ? p.charAt(0).toUpperCase() + p.slice(1) : p, key: `{{customer_name_${i + 1}}}`, original: p, caseSensitive: common });
      });
    }
  }
  for (const old of previous) {
    const oldName = old.name.trim();
    addAddress(old.address.trim(), addr || old.address.trim());
    if (old.email.trim()) values.push({ v: old.email.trim(), key: '{{customer_email}}', original: email || old.email.trim() });
    if (!oldName || fold(oldName) === fold(name)) continue;
    values.push({ v: oldName, key: '{{customer_name}}', original: name || oldName });
    for (const p of oldName.split(/\s+/).filter((x) => x.replace(/\P{L}/gu, '').length >= 2 && !COMMON_WORD_NAMES.has(fold(x)))) {
      values.push({ v: p, key: '{{customer_name}}', original: name || oldName });
    }
  }
  values.sort((a, b) => b.v.length - a.v.length);
  for (const { v, key, original, caseSensitive } of values) {
    if (v.replace(/\s/g, '').length < 2) continue;
    sub(loose(v, caseSensitive), key, original);
  }

  let e = 0;
  sub(EMAIL, () => `{{email_${++e}}}`);

  const custDigits = customer.phone.replace(/\D/g, '');
  let p = 0;
  text = text.replace(PHONE, (m) => {
    const d = m.replace(/\D/g, '');
    if (d.length < 7 || DATE.test(m.trim())) return m;
    count++;
    const same = custDigits.length >= 7 && d.slice(-7) === custDigits.slice(-7);
    const key = same ? '{{customer_phone}}' : `{{phone_${++p}}}`;
    if (!restore.has(key)) restore.set(key, same ? customer.phone.trim() : m.trim());
    return key;
  });

  let z = 0;
  sub(UK_POSTCODE, () => `{{postcode_${++z}}}`);
  sub(POSTCODE_5, () => `{{postcode_${++z}}}`);
  let dn = 0;
  sub(DOOR_NO, () => `{{door_${++dn}}}`);
  let s = 0;
  sub(STREET, () => `{{street_${++s}}}`);

  // People named in the note who are not in the customer fields (or when the fields are empty).
  let n = 0;
  const people = new Map<string, string>();
  const person = (word: string) => {
    const k = fold(word);
    if (NOT_NAMES.has(k) || word.startsWith('{{')) return null;
    let key = people.get(k);
    if (!key) {
      key = `{{person_${++n}}}`;
      people.set(k, key);
      restore.set(key, word.normalize('NFC'));
    }
    return key;
  };
  for (const re of [TITLE_NAME, NAME_VERB]) {
    text = text.replace(re, (whole: string, word: string) => {
      const key = person(word);
      if (!key) return whole;
      count++;
      return whole.replace(word, key);
    });
  }
  // Later mentions of the same people without the title or verb.
  for (const [k, key] of people) sub(loose(k), key);

  return { text: text.normalize('NFC'), count, restore };
}

const FALLBACK_NAME = /\{\{customer_name(?:_\d+)?\}\}/g;

export function restorePlaceholders(text: string, restore: Map<string, string>, customer: Customer): string {
  let out = text;
  for (const [key, value] of restore) out = out.split(key).join(value);
  // The model may use placeholders we told it about even if the note never contained them.
  out = out.replace(FALLBACK_NAME, customer.name.trim() || 'there');
  const fallbacks: Record<string, string> = {
    '{{customer_address}}': customer.address.trim() || 'your property',
    '{{customer_email}}': customer.email.trim(),
    '{{customer_phone}}': customer.phone.trim(),
  };
  for (const [key, value] of Object.entries(fallbacks)) out = out.split(key).join(value);
  return out;
}
