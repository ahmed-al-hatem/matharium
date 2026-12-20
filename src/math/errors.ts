import { COMMAND_BY_NAME, COMMAND_TABLE } from './commands';
import { normalizeTracked } from './parser';
import { origin } from './tracked';

/**
 * Error codes of the graphing / algebra engine. The UI shows `graph.err.<code>` (and `graph.hint.<hint>`)
 * from src/i18n/i18n.ts, filled with `args`; `Error.message` stays the English text for logs and tests.
 */
export const ENGINE_ERR_CODES = [
  'notNumber', 'expectPoints', 'expectPoint', 'notFunction', 'noNumbers', 'notNumberList', 'expectList', 'listPointsOnly',
  'needArgs', 'expectLine', 'unknownVars', 'cantIntersect', 'riemannN', 'riemannRule', 'taylorDegree', 'cantDiff', 'notDiffAt',
  'sigmaPositive', 'pointHost', 'pointOutside', 'locusMover', 'locusIndep', 'locusPoint', 'factorPoly', 'stepsCmd', 'collinear',
  'expectSegment', 'areaNeeds', 'lengthNeeds', 'textString', 'strokePoints', 'unknownCmd', 'empty', 'maxTwoVars', 'ineq3d',
  'useEquationZ', 'circular', 'undefinedVar', 'unknownFn', 'invalid', 'invalidCondition',
  // Expand of something like (x + 1)^5000
  'expandTooBig',
  // regression and statistics helpers
  'fitFewPoints', 'fitDegenerate', 'fitNoConverge', 'fitMinPoints', 'fitDegree', 'fitPositiveX', 'fitSpanX',
  'emptyList', 'binWidth', 'tooManyBins', 'binomialN', 'binomialP',
  // the expression parser; the …Here codes are used when the place in the input cannot be found reliably
  'syntax', 'syntaxEnd', 'syntaxParen', 'syntaxValue', 'syntaxOp', 'syntaxPart', 'syntaxQuote', 'pointCoords',
  'syntaxHere', 'syntaxValueHere', 'syntaxOpHere', 'syntaxPartHere',
  // anything else: the raw message is shown inside a translated sentence
  'other',
] as const;
export type EngineErrCode = (typeof ENGINE_ERR_CODES)[number];

/** How to fix the input: shown under the error. */
export const ENGINE_HINT_CODES = ['fnBrackets', 'implicitMul', 'capital', 'didYouMean', 'defineFn', 'signature', 'giveValue', 'decimalPoint', 'arabicVars'] as const;
export type EngineHintCode = (typeof ENGINE_HINT_CODES)[number];

export interface EngineErr {
  code: EngineErrCode;
  args: string[];
  hint?: { code: EngineHintCode; args: string[] };
}

/** An error the engine raises on purpose; `message` is its English text. */
export class MathError extends Error {
  constructor(public code: EngineErrCode, public args: (string | number)[] = [], message: string = code) {
    super(message);
  }
}

/** Function names a user may type without brackets (sqrtx, sin x): longest first so sinh wins over sin. */
const FN_NAMES = ['sqrt', 'cbrt', 'asinh', 'acosh', 'atanh', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'log10', 'log2', 'log', 'ln', 'lg', 'exp', 'abs', 'floor', 'ceil', 'round', 'sign']
  .sort((a, b) => b.length - a.length);

/** Edit distance, for "did you mean" on misspelt commands. */
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** The command a misspelt or lower-case name most likely means. */
function closeCommand(name: string): string | undefined {
  const lower = name.toLowerCase();
  const same = COMMAND_TABLE.find((c) => c.name.toLowerCase() === lower);
  if (same) return same.name;
  let best: string | undefined, bestD = 3;
  for (const c of COMMAND_TABLE) {
    const dd = distance(lower, c.name.toLowerCase());
    if (dd < bestD) { best = c.name; bestD = dd; }
  }
  return name.length >= 4 && bestD <= (name.length >= 7 ? 2 : 1) ? best : undefined;
}

/** "sqrtx" → sqrt(x); "sinx" → sin(x); "sqrt" alone → sqrt(x) with what follows it in the input. (√x itself is read as √(x).) */
function fnHint(sym: string, input: string): EngineErr['hint'] {
  const fn = FN_NAMES.find((f) => sym.startsWith(f));
  if (!fn) return undefined;
  let rest = sym.slice(fn.length);
  if (!rest) {
    // "sqrt x": the function name stands alone, followed by its argument
    const m = new RegExp(`${fn}\\s+([A-Za-z0-9.]+)`).exec(input);
    rest = m?.[1] ?? 'x';
  }
  if (!/^[A-Za-z0-9.]+$/.test(rest)) return undefined;
  return { code: 'fnBrackets', args: [`${fn}(${rest})`] };
}

const ARABIC = /[؀-ۿݐ-ݿ]/;

/**
 * Where the parser stopped, as a 1-based place in what the user typed, or undefined when it cannot be
 * found for sure. `source` is the text mathjs parsed and `char` the 1-based place in it; `source` is part of
 * normalize(input), whose characters remember where they came from (π → pi, ٢ → 2, √x → sqrt(x) …).
 */
function position(source: string | undefined, char: number, input: string): number | undefined {
  if (source === undefined || !(char >= 1) || !input) return undefined;
  const t = normalizeTracked(input);
  const at = t.text.indexOf(source);
  // not found, or there twice ("x +* 2 = x +* 2"): which one the parser read is unknown, so give no number
  if (at < 0 || t.text.indexOf(source, at + 1) >= 0) return undefined;
  return origin(t, at + char - 1) + 1;
}

/** "(1, 2, 3, 4)": the comma the parser stopped at is inside brackets holding 4 or more comma-separated parts. */
function tooManyCoords(source: string, char: number): boolean {
  if (source[char - 1] !== ',') return false;
  let depth = 0, open = -1;
  for (let i = char - 2; i >= 0; i--) {
    if (')]}'.includes(source[i])) depth++;
    else if ('([{'.includes(source[i])) { if (depth === 0) { open = i; break; } depth--; }
  }
  if (open < 0 || source[open] !== '(') return false;
  let parts = 1;
  depth = 0;
  for (let i = open + 1; i < source.length; i++) {
    const ch = source[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) { if (depth === 0) break; depth--; }
    else if (ch === ',' && depth === 0) parts++;
  }
  return parts >= 4;
}

/**
 * "1,5": a comma between digits, probably meant as a decimal point. Linear: a run of digits is tried only from
 * its start, not from every digit. Same as /(?<!\d)(\d+),(\d+)/, without lookbehind, which Safari < 16.4 cannot parse.
 */
function decimalHint(input: string): EngineErr['hint'] {
  const dec = /(?:^|\D)(\d+),(\d+)/.exec(input);
  return dec ? { code: 'decimalPoint', args: [`${dec[1]}.${dec[2]}`] } : undefined;
}

function syntaxErr(e: Error & { char?: number; source?: string }, input: string): EngineErr {
  const msg = e.message.replace(/\s*\(char \d+\)$/, '');
  const char = typeof e.char === 'number' ? e.char : Number(/\(char (\d+)\)$/.exec(e.message)?.[1] ?? 0);
  const p = position(e.source, char, input);
  const pos = p === undefined ? undefined : String(p);
  let m: RegExpExecArray | null;
  if (/^Unexpected end of expression/.test(msg)) return { code: 'syntaxEnd', args: [] };
  if (/^Parenthesis \) expected/.test(msg) && e.source !== undefined && e.source[char - 1] === ',') {
    // mathjs stops at the comma of (1, 2, 3, 4): nothing is missing, there are too many coordinates
    if (tooManyCoords(e.source, char)) return { code: 'pointCoords', args: [], hint: decimalHint(input) };
    return pos ? { code: 'syntaxOp', args: [',', pos], hint: decimalHint(input) } : { code: 'syntaxOpHere', args: [','], hint: decimalHint(input) };
  }
  if ((m = /^Parenthesis ([)\]]) expected/.exec(msg)) || (m = /^End of matrix (\]) expected/.exec(msg))) return { code: 'syntaxParen', args: [m[1]] };
  if (/^End of string/.test(msg)) return { code: 'syntaxQuote', args: [] };
  if (/^Value expected/.test(msg)) return pos ? { code: 'syntaxValue', args: [pos] } : { code: 'syntaxValueHere', args: [] };
  if ((m = /^Unexpected operator (.+)$/.exec(msg))) {
    const op = m[1];
    const hint = op === ',' ? decimalHint(input) : undefined;
    return pos ? { code: 'syntaxOp', args: [op, pos], hint } : { code: 'syntaxOpHere', args: [op], hint };
  }
  if ((m = /^(?:Syntax error in part|Unexpected part) "([\s\S]*)"$/.exec(msg))) {
    const part = m[1].length > 24 ? `${m[1].slice(0, 23)}…` : m[1];
    const hint: EngineErr['hint'] = ARABIC.test(m[1]) ? { code: 'arabicVars', args: [] } : undefined;
    return pos ? { code: 'syntaxPart', args: [part, pos], hint } : { code: 'syntaxPartHere', args: [part], hint };
  }
  return pos ? { code: 'syntax', args: [pos] } : { code: 'syntaxHere', args: [] };
}

/** True for a mathjs parse error ("… (char 5)"). */
function isParseError(e: unknown): e is SyntaxError {
  return e instanceof SyntaxError && /\(char \d+\)$/.test(e.message);
}

/**
 * The code, arguments and hint for anything evaluating `input` may throw.
 * Duck-typed for UndefinedSymbolError (compile.ts) to keep this module free of mathjs.
 */
export function describeError(e: unknown, input = ''): EngineErr {
  if (e instanceof MathError) {
    const args = e.args.map(String);
    const out: EngineErr = { code: e.code, args };
    if (e.code === 'needArgs' && COMMAND_BY_NAME.has(args[0])) out.hint = { code: 'signature', args: [args[0], args[1]] };
    if (e.code === 'unknownCmd') { const c = closeCommand(args[0]); if (c) out.hint = { code: 'didYouMean', args: [`${c}(…)`] }; }
    if (e.code === 'unknownVars' && args[0]) { const s = args[0].split(',')[0].trim(); out.hint = { code: 'giveValue', args: [s, `${s} = 1`] }; }
    return out;
  }
  const u = e as { symbol?: unknown; isFunction?: boolean };
  if (e instanceof Error && typeof u.symbol === 'string') {
    const sym = u.symbol;
    if (u.isFunction) {
      const c = closeCommand(sym);
      if (c && c !== sym) return { code: 'unknownFn', args: [sym], hint: { code: c.toLowerCase() === sym.toLowerCase() ? 'capital' : 'didYouMean', args: [`${c}(…)`] } };
      if (/^[A-Za-z]$/.test(sym)) return { code: 'unknownFn', args: [sym], hint: { code: 'defineFn', args: [`${sym}(x) = x^2`] } };
      return { code: 'unknownFn', args: [sym] };
    }
    const fh = fnHint(sym, input);
    if (fh) return { code: 'undefinedVar', args: [sym], hint: fh };
    // "ax", "mx": letters written together are one name, not a product
    if (/^[A-Za-z]{2,3}$/.test(sym)) {
      const letters = [...sym];
      return { code: 'undefinedVar', args: [sym], hint: { code: 'implicitMul', args: [letters.join('*'), letters.join(' ')] } };
    }
    return { code: 'undefinedVar', args: [sym] };
  }
  if (isParseError(e)) return syntaxErr(e as SyntaxError & { char?: number; source?: string }, input);
  const msg = e instanceof Error ? e.message : '';
  return msg ? { code: 'other', args: [msg] } : { code: 'invalid', args: [] };
}
