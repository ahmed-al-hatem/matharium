import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

/** Arabic-Indic digits and the Arabic decimal comma are accepted too. */
export function parseNum(text: string): number {
  const s = text.trim()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.').replace(/−/g, '-');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

/** A number with at most `digits` decimals, without trailing zeros (bounds, parameters). */
export function fmtNum(x: number, digits = 6): string {
  if (!Number.isFinite(x)) return x > 0 ? '∞' : x < 0 ? '−∞' : '—';
  if (x !== 0 && (Math.abs(x) >= 1e9 || Math.abs(x) < 10 ** -digits)) return x.toExponential(Math.min(digits, 6) - 1).replace(/\.?0+e/, 'e');
  const s = x.toFixed(digits);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** A probability with exactly `digits` decimals (scientific notation when it would round to zero). */
export function fmtProb(p: number, digits: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p !== 0 && Math.abs(p) < 0.5 * 10 ** -digits) return p.toExponential(Math.max(1, digits - 1));
  return p.toFixed(digits);
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number;
  /** called with every parseable value while typing */
  onValue(v: number): void;
  /** how the value is shown when it changes from outside */
  format?(v: number): string;
  /** extra check: false marks the field invalid */
  valid?(v: number): boolean;
};

/**
 * A number field that keeps what the user types (so "0." or "-" can be typed) and reports each valid value.
 * It shows outside changes (dragging, inverse) unless the text already means that value.
 */
export function NumField({ value, onValue, format = (v) => fmtNum(v), valid, className = 'field', ...rest }: Props) {
  const [text, setText] = useState(() => format(value));
  const focused = useRef(false);
  const shown = format(value);
  // while the user types, their text stays (an inverse result may differ slightly); otherwise follow the value
  useEffect(() => {
    if (!focused.current) setText((t) => (parseNum(t) === value ? t : shown));
  }, [value, shown]);
  const v = parseNum(text);
  const bad = !Number.isFinite(v) || (valid ? !valid(v) : false);
  return (
    <input
      {...rest}
      className={className}
      inputMode="decimal"
      dir="ltr"
      value={text}
      aria-invalid={bad || undefined}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseNum(e.target.value);
        if (Number.isFinite(n) && (!valid || valid(n))) onValue(n);
      }}
      onFocus={(e) => { focused.current = true; rest.onFocus?.(e); }}
      onBlur={(e) => { focused.current = false; setText(shown); rest.onBlur?.(e); }}
    />
  );
}
