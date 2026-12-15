/**
 * Arabic input as it is written in school notebooks, turned into what the parser reads.
 * Kept free of heavy imports so number fields (the Probability app) can use it too.
 */
import { replace, track, type Tracked } from './tracked';

/** Arabic-Indic ٠-٩ and Eastern Arabic-Indic ۰-۹ digits → 0-9. */
export function latinDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

/** Arabic letters (without the digits and punctuation of the Arabic block). */
export const AR_LETTER = '\\u0620-\\u064A\\u066E-\\u06D3\\u06FA-\\u06FF';

/** س, ص, ع are the usual names of x, y, z in Arabic school books. */
const AR_VARS: Record<string, string> = { 'س': 'x', 'ص': 'y', 'ع': 'z' };
/** A standalone س / ص / ع: not part of an Arabic word (the character before is kept in group 1). */
const AR_VAR_RE = new RegExp(`(^|[^${AR_LETTER}])([سصع])(?![${AR_LETTER}])`, 'g');

/**
 * Digits, the decimal separator ٫ (→ .), the comma ، (→ ,), the semicolon ؛ (→ ;), and the variable
 * letters س ص ع (→ x y z). Short vowels and tatweel are dropped. A Latin comma is left alone,
 * so 1,5 still separates two arguments and is not read as a decimal.
 * Apply it to math only: quoted text must be left as typed.
 */
export function arabicMath(s: string): string {
  return arabicMathTracked(track(s)).text;
}

/** arabicMath, remembering where each character came from (for error positions). */
export function arabicMathTracked(t: Tracked): Tracked {
  t = replace(t, /[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  t = replace(t, /[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
  t = replace(t, /[ً-ْـ]/g, '');
  t = replace(t, /٫/g, '.');
  t = replace(t, /،/g, ',');
  t = replace(t, /؛/g, ';');
  return replace(t, AR_VAR_RE, (_m, pre: string, v: string) => pre + AR_VARS[v]);
}
