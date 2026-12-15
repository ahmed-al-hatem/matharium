/**
 * Digit style of displayed numbers: Western 0-9 (the default) or Arabic-Indic ٠-٩ with the Arabic decimal separator ٫
 * and the Arabic comma ، between list items. Display only: every value inside the app, every file, export and share
 * link stays in Western digits. Kept free of heavy imports so any view (and the canvas renderer) can use it.
 *
 * Input in either style is read by src/math/arabic.ts (and parseNum for number fields).
 */

export const NUMERALS = ['latin', 'arabic'] as const;
export type Numerals = (typeof NUMERALS)[number];

/** The digits ٠-٩ (U+0660-U+0669). */
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** Arabic decimal separator ٫ (U+066B), thousands separator ٬ (U+066C), comma ، (U+060C), percent ٪ (U+066A). */
export const AR_DECIMAL = '٫', AR_GROUP = '٬', AR_COMMA = '،', AR_PERCENT = '٪';
/** The exponent sign of scientific notation in Arabic (CLDR / ICU, as in Intl.NumberFormat('ar-u-nu-arab')): 1.2e-5 → ١٫٢أس-٥. */
export const AR_EXP = 'أس';
/**
 * Left-to-right mark, written after each number. Arabic-Indic digits are right-to-left numbers for the Unicode bidi
 * algorithm, so in a left-to-right line "(١، ٢)" or "١ + ٢" would be shown in reverse order; the mark keeps the order
 * as written in both left-to-right and right-to-left lines. It is invisible and removed again by latinNumerals.
 */
export const LRM = '‎';

/**
 * The digit style in effect: Arabic-Indic digits are an option of the Arabic interface, so they show only while the
 * interface is in Arabic (switching to English shows 0-9 again, and the choice comes back with Arabic).
 */
export const numeralsOf = (s: { lang: 'en' | 'ar'; numerals?: Numerals }): Numerals => (s.lang === 'ar' && s.numerals === 'arabic' ? 'arabic' : 'latin');

const digits = (s: string) => s.replace(/[0-9]/g, (d) => AR_DIGITS[+d]);

/** One number token: 12, 1.5, .5, 1.2e-5, 1e+18 (with − U+2212 too). */
const NUMBER = '\\d+(?:\\.\\d+)?(?:[eE][-+−]?\\d+)?|\\.\\d+(?:[eE][-+−]?\\d+)?';
/**
 * What is read from a text: a name (letters, then letters and digits: x2, P1, atan2 keep their digits, they are names),
 * a number, or a comma / percent sign.
 */
const TOKEN = new RegExp(`[A-Za-z_][A-Za-z0-9_]*|${NUMBER}|[,%]`, 'g');

function arabicNumber(n: string): string {
  const m = /^([^eE]*)(?:[eE]([-+−]?)(\d+))?$/.exec(n)!;
  const mantissa = digits(m[1].replace('.', AR_DECIMAL));
  // ICU writes no plus sign after the exponent sign (1e+18 → ١أس١٨)
  const exp = m[3] === undefined ? '' : `${AR_EXP}${m[2] === '+' ? '' : m[2]}${digits(m[3])}`;
  return mantissa + exp + LRM;
}

/**
 * A text as the app formats it (a result line, a table cell, an axis label: "= 1.5", "(0, 1)", "x = 2, x = −3",
 * "1.2e−5") in the given digit style. With 'latin' the text is returned unchanged. With 'arabic': digits ٠-٩,
 * decimal point → ٫, comma → ، , % → ٪, the exponent e → أس; signs (- and −), letters, names and brackets are kept.
 * Matharium never groups thousands, so no ٬ is written (latinNumerals and number fields still read one).
 */
export function localizeNumerals(s: string, numerals: Numerals): string {
  if (numerals !== 'arabic' || !s) return s;
  return s.replace(TOKEN, (tok) => {
    if (tok === ',') return AR_COMMA;
    if (tok === '%') return AR_PERCENT;
    if (/^[A-Za-z_]/.test(tok)) return tok;
    return arabicNumber(tok);
  });
}

/**
 * KaTeX output (HTML from katex.renderToString) in the given digit style: only the visible text (.katex-html) changes,
 * never tags, attributes (sizes like 1.2em), entities or the MathML part. So \frac, roots and exponents lay out as
 * before, and screen readers and copy-paste (which use the MathML and its TeX annotation) keep 0-9.
 */
export function localizeHtml(html: string, numerals: Numerals): string {
  if (numerals !== 'arabic' || !html) return html;
  return html.replace(/(<math[\s\S]*?<\/math>)|(<[^>]*>)|([^<]+)/g, (m, math: string | undefined, tag: string | undefined) => {
    if (math || tag) return m;
    // entities (&amp; &#x27;) are kept as they are
    return m.split(/(&[#\w]+;)/).map((part, i) => (i % 2 ? part : localizeNumerals(part, numerals))).join('');
  });
}

/**
 * The opposite, for text leaving the app (a copied selection): ٠-٩ and ۰-۹ → 0-9, ٫ → . , ٬ dropped, أس → e,
 * the marks added by localizeNumerals removed, and ، after a number or a bracket → ",".
 */
export function latinNumerals(s: string): string {
  return s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/‎/g, '')
    .replace(/(\d)٫(?=\d)/g, '$1.')
    .replace(/(\d)٬(?=\d)/g, '$1')
    .replace(/(\d)أس(?=[-−]?\d)/g, '$1e')
    .replace(/(\d)٪/g, '$1%')
    .replace(/([\d)\]}])،/g, '$1,');
}
