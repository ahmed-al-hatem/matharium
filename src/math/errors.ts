import { COMMAND_BY_NAME, COMMAND_TABLE } from './commands';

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
  // regression and statistics helpers
  'fitFewPoints', 'fitDegenerate', 'fitNoConverge', 'fitMinPoints', 'fitDegree', 'fitPositiveX', 'fitSpanX',
  'emptyList', 'binWidth', 'tooManyBins', 'binomialN', 'binomialP',
  // the expression parser
  'syntax', 'syntaxEnd', 'syntaxParen', 'syntaxValue', 'syntaxOp', 'syntaxPart', 'syntaxQuote',
  // anything else: the raw message is shown inside a translated sentence
  'other',
] as const;
export type EngineErrCode = (typeof ENGINE_ERR_CODES)[number];

/** How to fix the input: shown under the error. */
export const ENGINE_HINT_CODES = ['fnBrackets', 'implicitMul', 'capital', 'didYouMean', 'defineFn', 'signature', 'giveValue', 'decimalPoint', 'latinInput'] as const;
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

/** "sqrtx" → √(x); "sinx" → sin(x); "sqrt" alone → √(x) with what follows it in the input. */
function fnHint(sym: string, input: string): EngineErr['hint'] {
  const fn = FN_NAMES.find((f) => sym.startsWith(f));
  if (!fn) return undefined;
  let rest = sym.slice(fn.length);
  if (!rest) {
    // "sqrt x": the function name stands alone, followed by its argument
    const m = new RegExp(`(?:${fn}|${fn === 'sqrt' ? '√' : fn})\\s+([A-Za-z0-9.]+)`).exec(input);
    rest = m?.[1] ?? 'x';
  }
  if (!/^[A-Za-z0-9.]+$/.test(rest)) return undefined;
  const shown = fn === 'sqrt' && input.includes('√') ? '√' : fn;
  return { code: 'fnBrackets', args: [`${shown}(${rest})`] };
}

const ARABIC = /[؀-ۿݐ-ݿ]/;

/** Where `char` (1-based, in the text mathjs parsed) falls in what the user typed. */
function position(source: string | undefined, char: number, input: string) {
  if (source === undefined) return char;
  const at = input.indexOf(source);
  return at >= 0 ? at + char : char;
}

function syntaxErr(e: Error & { char?: number; source?: string }, input: string): EngineErr {
  const msg = e.message.replace(/\s*\(char \d+\)$/, '');
  const char = typeof e.char === 'number' ? e.char : Number(/\(char (\d+)\)$/.exec(e.message)?.[1] ?? 0);
  const pos = String(position(e.source, char, input));
  let m: RegExpExecArray | null;
  if (/^Unexpected end of expression/.test(msg)) return { code: 'syntaxEnd', args: [] };
  if ((m = /^Parenthesis ([)\]]) expected/.exec(msg)) || (m = /^End of matrix (\]) expected/.exec(msg))) return { code: 'syntaxParen', args: [m[1]] };
  if (/^End of string/.test(msg)) return { code: 'syntaxQuote', args: [] };
  if (/^Value expected/.test(msg)) return { code: 'syntaxValue', args: [pos] };
  if ((m = /^Unexpected operator (.+)$/.exec(msg))) {
    const op = m[1];
    const dec = op === ',' ? /(\d+),(\d+)/.exec(input) : null;
    return { code: 'syntaxOp', args: [op, pos], hint: dec ? { code: 'decimalPoint', args: [`${dec[1]}.${dec[2]}`] } : undefined };
  }
  if ((m = /^(?:Syntax error in part|Unexpected part) "([\s\S]*)"$/.exec(msg))) {
    const part = m[1].length > 24 ? `${m[1].slice(0, 23)}…` : m[1];
    return { code: 'syntaxPart', args: [part, pos], hint: ARABIC.test(m[1]) ? { code: 'latinInput', args: [] } : undefined };
  }
  return { code: 'syntax', args: [pos] };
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
    // √x is read as the name "sqrtx": show it as typed
    const typed = sym.length > 4 && sym.startsWith('sqrt') && input.includes(`√${sym.slice(4)}`) ? `√${sym.slice(4)}` : sym;
    if (fh) return { code: 'undefinedVar', args: [typed], hint: fh };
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
