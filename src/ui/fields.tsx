import { useId, useState, type HTMLAttributes, type ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { currencySymbol } from '../lib/money';
import { mask as masks, moneyText, parseMoney, type Validator } from '../lib/validate';

/*
 * Form fields with masks and validation. Errors appear once a field has been
 * left (or the form was submitted), are announced to screen readers through
 * aria-invalid and aria-describedby, and never block typing.
 */

interface Base {
  label: ReactNode;
  hint?: ReactNode;
  /** Shows every error now, e.g. after a save was attempted. */
  showErrors?: boolean;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  className?: string;
}

function Shell({ id, label, hint, error, required, className, children }: Base & { id: string; error: string; children: ReactNode }) {
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="req" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <span id={`${id}-msg`} className="field-error" role="alert">
          <CircleAlert aria-hidden="true" /> {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-msg`} className="hint">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

export interface TextFieldProps extends Base {
  value: string;
  onChange: (value: string) => void;
  validate?: Validator;
  mask?: (v: string) => string;
  normalize?: (v: string) => string;
  type?: 'text' | 'email' | 'tel' | 'url';
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  autoComplete?: string;
  maxLength?: number;
  placeholder?: string;
  rows?: number;
  list?: string;
  /** Called with the tidied value when the field is left. */
  onCommit?: (value: string) => void;
}

export function TextField(p: TextFieldProps) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const error = (touched || p.showErrors) && !p.readOnly && !p.disabled ? (p.validate?.(p.value) ?? '') : '';
  const common = {
    id,
    className: p.rows ? 'textarea' : 'input',
    value: p.value,
    maxLength: p.maxLength,
    placeholder: p.placeholder,
    readOnly: p.readOnly,
    disabled: p.disabled,
    required: p.required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || p.hint ? `${id}-msg` : undefined,
    onBlur: () => {
      setTouched(true);
      const tidy = p.normalize ? p.normalize(p.value) : p.value;
      if (tidy !== p.value) p.onChange(tidy);
      p.onCommit?.(tidy);
    },
  };
  return (
    <Shell {...p} id={id} error={error}>
      {p.rows ? (
        <textarea {...common} rows={p.rows} onChange={(e) => p.onChange(p.mask ? p.mask(e.target.value) : e.target.value)} />
      ) : (
        <input
          {...common}
          type={p.type ?? 'text'}
          inputMode={p.inputMode}
          autoComplete={p.autoComplete ?? 'off'}
          list={p.list}
          spellCheck={p.type === 'email' || p.type === 'tel' ? false : undefined}
          onChange={(e) => p.onChange(p.mask ? p.mask(e.target.value) : e.target.value)}
        />
      )}
    </Shell>
  );
}

export interface MoneyFieldProps extends Base {
  cents: number;
  onChange: (cents: number) => void;
  currency: string;
  /** Largest accepted amount in minor units (default 1,000,000.00). */
  maxCents?: number;
  allowZero?: boolean;
  /** Hides the visible label (the label is still read by screen readers). */
  bare?: boolean;
}

/** An amount with the currency symbol, typed freely and shown with two decimals when left. */
export function MoneyField(p: MoneyFieldProps) {
  const id = useId();
  const [text, setText] = useState(() => moneyText(p.cents));
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  // Follow changes made elsewhere (AI drafts, another device) while the field is not being edited.
  const [seen, setSeen] = useState(p.cents);
  if (p.cents !== seen) {
    setSeen(p.cents);
    if (!focused) setText(moneyText(p.cents));
  }
  const max = p.maxCents ?? 100_000_000;
  const error =
    (touched || p.showErrors) && !p.readOnly && !p.disabled
      ? p.cents > max
        ? `Must be at most ${(max / 100).toLocaleString('en')}.`
        : p.required && !p.allowZero && p.cents <= 0
          ? 'Enter an amount.'
          : ''
      : '';
  const input = (
    <span className={`affix ${p.bare ? 'affix-bare' : ''}`}>
      <span className="affix-text" aria-hidden="true">
        {currencySymbol(p.currency)}
      </span>
      <input
        id={id}
        className="input num-input"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        readOnly={p.readOnly}
        disabled={p.disabled}
        aria-label={p.bare && typeof p.label === 'string' ? p.label : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || p.hint ? `${id}-msg` : undefined}
        onFocus={(e) => {
          setFocused(true);
          e.target.select();
        }}
        onChange={(e) => {
          const t = masks.money(e.target.value);
          setText(t);
          p.onChange(parseMoney(t));
        }}
        onBlur={() => {
          setFocused(false);
          setTouched(true);
          setText(moneyText(p.cents));
        }}
      />
    </span>
  );
  if (p.bare)
    return (
      <>
        {input}
        {error && (
          <span id={`${id}-msg`} className="field-error" role="alert">
            <CircleAlert aria-hidden="true" /> {error}
          </span>
        )}
      </>
    );
  return (
    <Shell {...p} id={id} error={error}>
      {input}
    </Shell>
  );
}

export interface NumberFieldProps extends Base {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  suffix?: string;
  placeholder?: string;
  bare?: boolean;
}

/** A number typed as text (no spinner surprises), limited to a range and shown cleanly when left. */
export function NumberField(p: NumberFieldProps) {
  const id = useId();
  const show = (v: number | undefined) => (v === undefined ? '' : String(Math.round(v * 100) / 100));
  const [text, setText] = useState(() => show(p.value));
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const [seen, setSeen] = useState(p.value);
  if (p.value !== seen) {
    setSeen(p.value);
    if (!focused) setText(show(p.value));
  }
  let error = '';
  if ((touched || p.showErrors) && !p.readOnly && !p.disabled) {
    if (p.value === undefined) error = p.required ? 'Enter a number.' : '';
    else if (p.min !== undefined && p.value < p.min) error = `Must be at least ${p.min}.`;
    else if (p.max !== undefined && p.value > p.max) error = `Must be at most ${p.max.toLocaleString('en')}.`;
  }
  const input = (
    <span className={`affix affix-end ${p.bare ? 'affix-bare' : ''}`}>
      <input
        id={id}
        className="input num-input"
        inputMode={p.integer ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={text}
        placeholder={p.placeholder}
        readOnly={p.readOnly}
        disabled={p.disabled}
        aria-label={p.bare && typeof p.label === 'string' ? p.label : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || p.hint ? `${id}-msg` : undefined}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          const t = p.integer ? masks.integer(e.target.value) : masks.decimal(e.target.value);
          setText(t);
          p.onChange(t === '' ? undefined : Number(t));
        }}
        onBlur={() => {
          setFocused(false);
          setTouched(true);
          setText(show(p.value));
        }}
      />
      {p.suffix && (
        <span className="affix-text" aria-hidden="true">
          {p.suffix}
        </span>
      )}
    </span>
  );
  if (p.bare)
    return (
      <>
        {input}
        {error && (
          <span id={`${id}-msg`} className="field-error" role="alert">
            <CircleAlert aria-hidden="true" /> {error}
          </span>
        )}
      </>
    );
  return (
    <Shell {...p} id={id} error={error}>
      {input}
    </Shell>
  );
}

export interface DateFieldProps extends Base {
  value: string;
  onChange: (iso: string) => void;
  validate?: Validator;
  min?: string;
  max?: string;
}

export function DateField(p: DateFieldProps) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const error = (touched || p.showErrors) && !p.readOnly ? (p.validate?.(p.value) ?? '') : '';
  return (
    <Shell {...p} id={id} error={error}>
      <input
        id={id}
        className="input"
        type="date"
        value={p.value}
        min={p.min}
        max={p.max}
        readOnly={p.readOnly}
        disabled={p.disabled}
        required={p.required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || p.hint ? `${id}-msg` : undefined}
        onChange={(e) => p.onChange(e.target.value)}
        onBlur={() => setTouched(true)}
      />
    </Shell>
  );
}
