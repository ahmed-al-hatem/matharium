import { roundedSide, roundingNames } from './roundingLimit';
import nerdamer from 'nerdamer';
import { all, create, type MathNode } from 'mathjs';
import { compileFn, exactDigits, math, parseExpr, setAngleUnit, texName, toText, withoutNoise } from '../../math/compile';
import { condTexts, domainCheck, domainConds } from '../../math/domain';
import { expansionTooBig } from '../../math/expand';
import { definiteIntegral, PRECISE_MS, setIntegralTimeLimit, type DefiniteIntegral } from '../../math/quad';
import { asList, normalize, splitArgs, splitRelation } from '../../math/parser';
import { fmt } from '../../math/solve';
import { hasRoot, mainVar, parseResult, pretty, prettyNode, splitFraction, toModel, type Pretty } from './format';
import { limitByBounds } from './squeeze';
import { CAS_COMMAND_SPECS, type CasCommandSpec } from '../../math/commands/cas';

/**
 * The CAS evaluator. Rows run top to bottom: `$n` is the result of row n, `$` the result of the row above,
 * and `name := …` / `f(x) := …` define names for the rows below. Plain names stay symbolic.
 * Symbolic work is done by nerdamer; input is parsed with mathjs (implicit products, √, π) and output is
 * printed by format.ts. This module runs in the CAS worker (and in unit tests); it never touches the DOM.
 */

/** Error codes the UI translates (`cas.err.<code>`); `arg` fills the {0} placeholder. */
export type CasErr = 'syntax' | 'ref' | 'noRef' | 'args' | 'unknownCmd' | 'cantIntegrate' | 'diverges' | 'integralUnknown' | 'integralTimeLimit' | 'integralTooHard' | 'noLimit' | 'limitUnknown' | 'cantSum' | 'notInt' | 'tooBig' | 'timeout' | 'engine'
  | 'expandTooBig' | 'limitOscillates';

/** Steps the phase-1 code can show for this row (inputs in mathjs syntax). */
export type StepsRef =
  | { kind: 'solve'; lhs: string; rhs: string; v: string }
  | { kind: 'system'; eqs: [string, string][] }
  | { kind: 'factor'; expr: string; v: string }
  | { kind: 'derivative'; expr: string; v: string };

export interface CasResult {
  kind: 'empty' | 'value' | 'solutions' | 'bool' | 'define' | 'error';
  /** Exact result. For 'define': `f(x) := …`. */
  text?: string;
  tex?: string;
  /** Numeric (≈) result, when it differs from the exact one. */
  approxText?: string;
  approxTex?: string;
  /** The result in engine syntax, for `$` references (absent: the row cannot be referenced). */
  ref?: string;
  /** Input for a graph object (mathjs syntax) when the result can be drawn. */
  graph?: string;
  bool?: boolean;
  /** Real solutions in engine syntax (Solve of one equation), or one map per solution (systems). */
  roots?: string[];
  systemRoots?: Record<string, string>[];
  steps?: StepsRef;
  errCode?: CasErr;
  arg?: string;
  error?: string;
}

/**
 * Rounding of numeric (≈) values: `digits` decimal places, or significant figures when `sig` is set (as in Settings).
 * `precise`: the row's definite integrals get the longer time limit PRECISE_MS ("Compute more precisely").
 */
export interface CasOpts { digits?: number; sig?: boolean; precise?: boolean }

/** Set per row from CasOpts (the worker evaluates one row at a time). */
let SIG = false, PRECISE = false;

/** The error of a numeric integral that stopped at a limit: the time limit can be raised for the row, once. */
const unknownIntegral = (r: DefiniteIntegral): CasErr => (r.timedOut ? (PRECISE ? 'integralTooHard' : 'integralTimeLimit') : 'integralUnknown');

class CasError extends Error {
  constructor(public code: CasErr, public arg?: string) { super(code); }
}

const N = nerdamer as unknown as {
  (expr: string): { toString(): string; toTeX(): string; evaluate(): { text(mode: string, d?: number): string } };
  solve(eq: string, v: string): { toString(): string };
  solveEquations(eqs: string[], vars?: string[]): { toString(): string };
};

const nstr = (expr: string) => N(expr).toString();

// ---------- input ----------

/** Letters that are split in products (ax → a·x): the usual CAS variables. */
const VARS = ['x', 'y', 'z', 't', 'a', 'b', 'c', 'k', 'n', 'm'];

interface Def { params: string[]; body: MathNode }
type Defs = Map<string, Def>;

function parse(src: string): MathNode {
  try {
    return parseExpr(normalize(src), {}, VARS);
  } catch {
    throw new CasError('syntax');
  }
}

/** Replace defined names and calls of defined functions with their bodies. */
function expandDefs(node: MathNode, defs: Defs, depth = 0): MathNode {
  if (!defs.size || depth > 20) return node;
  let changed = false;
  const out = node.transform((n: any, path: string) => {
    if (n.isSymbolNode && path !== 'fn') {
      const d = defs.get(n.name);
      if (d && !d.params.length) { changed = true; return new math.ParenthesisNode(d.body) as MathNode; }
    }
    if (n.isFunctionNode && defs.get(n.fn.name)?.params.length) {
      const d = defs.get(n.fn.name)!;
      if (n.args.length !== d.params.length) throw new CasError('args', n.fn.name);
      changed = true;
      const body = d.body.transform((m: any, p: string) => {
        const i = m.isSymbolNode && p !== 'fn' ? d.params.indexOf(m.name) : -1;
        return i >= 0 ? new math.ParenthesisNode(n.args[i]) as MathNode : m;
      });
      return new math.ParenthesisNode(body) as MathNode;
    }
    return n;
  });
  return changed ? expandDefs(out, defs, depth + 1) : out;
}

/** mathjs tree → engine syntax. */
function toEngine(node: MathNode): string {
  const fixed = node.transform((n: any) => {
    if (n.isSymbolNode && (n.name === 'E')) return new math.SymbolNode('e');
    if (n.isSymbolNode && (n.name === 'PI')) return new math.SymbolNode('pi');
    if (n.isSymbolNode && (n.name === 'infinity')) return new math.SymbolNode('Infinity');
    if (n.isFunctionNode) {
      const name = n.fn.name as string;
      if (name === 'ln') return new math.FunctionNode('log', n.args);
      if (name === 'exp' && n.args.length === 1) return new math.OperatorNode('^', 'pow', [new math.SymbolNode('e'), new math.ParenthesisNode(n.args[0])]);
      if (name === 'log' && n.args.length === 2) {
        return new math.OperatorNode('/', 'divide', [new math.FunctionNode('log', [n.args[0]]), new math.FunctionNode('log', [n.args[1]])]);
      }
      if ((name === 'lg' || name === 'log10' || name === 'log2') && n.args.length === 1) {
        const base = new math.ConstantNode(name === 'log2' ? 2 : 10);
        return new math.OperatorNode('/', 'divide', [new math.FunctionNode('log', [n.args[0]]), new math.FunctionNode('log', [base])]);
      }
      if (name === 'nthRoot' && n.args.length === 2) {
        return new math.OperatorNode('^', 'pow', [new math.ParenthesisNode(n.args[0]),
          new math.ParenthesisNode(new math.OperatorNode('/', 'divide', [new math.ConstantNode(1), n.args[1]]))]);
      }
    }
    return n;
  });
  return fixed.toString({ implicit: 'show', parenthesis: 'keep' }).replace(/\s+/g, '');
}

/** A typed argument: an expression, an equation (lhs = rhs) or a list {…}. */
interface Arg { src: string; node?: MathNode; eq?: [MathNode, MathNode]; list?: Arg[] }

function readArg(src: string, defs: Defs): Arg {
  const s = normalize(src);
  const items = asList(s);
  if (items) return { src: s, list: items.map((x) => readArg(x, defs)) };
  const rel = splitRelation(s);
  if (rel && rel.op === '=') return { src: s, eq: [expandDefs(parse(rel.lhs), defs), expandDefs(parse(rel.rhs), defs)] };
  if (rel) throw new CasError('syntax');
  return { src: s, node: expandDefs(parse(s), defs) };
}

const exprOf = (a: Arg): MathNode => {
  if (a.node) return a.node;
  if (a.eq) return new math.OperatorNode('-', 'subtract', [a.eq[0], new math.ParenthesisNode(a.eq[1])]) as MathNode;
  throw new CasError('syntax');
};
const eqOf = (a: Arg): string => (a.eq ? `${toEngine(a.eq[0])}=${toEngine(a.eq[1])}` : `${toEngine(exprOf(a))}=0`);

function symbolsOf(node: MathNode): Set<string> {
  const out = new Set<string>();
  node.traverse((n: any, path: string) => {
    if (n.isSymbolNode && path !== 'fn' && !['e', 'E', 'pi', 'PI', 'i', 'Infinity', 'infinity'].includes(n.name)) out.add(n.name);
  });
  return out;
}
const argSymbols = (a: Arg): Set<string> => {
  if (a.list) return new Set(a.list.flatMap((x) => [...argSymbols(x)]));
  return a.eq ? new Set([...symbolsOf(a.eq[0]), ...symbolsOf(a.eq[1])]) : symbolsOf(exprOf(a));
};
function pickVar(syms: Set<string>): string {
  if (syms.has('x')) return 'x';
  return [...syms].sort()[0] ?? 'x';
}
function varArg(a: Arg | undefined, fallback: Set<string>): string {
  if (!a) return pickVar(fallback);
  const n = a.node as any;
  if (!n?.isSymbolNode) throw new CasError('syntax');
  return n.name;
}

// ---------- results ----------

const MATH = create(all, { number: 'BigNumber', precision: 64 });

/** Decimal value of a constant expression (null when it has letters or is not real), floating-point noise around 0 made 0. */
function numeric(src: string): number | null {
  try {
    const node = math.parse(src.replace(/\bInfinity\b/g, 'Infinity'));
    const run = (n: MathNode) => { const r = n.evaluate(); return typeof r === 'number' ? r : NaN; };
    const v = run(node);
    return Number.isFinite(v) ? withoutNoise(node, v, run) : null;
  } catch { return null; }
}

/** Round like fmt() (decimal places or significant figures), as a plain number; a value that is not 0 does not round to 0 (6.626e-34 stays). */
const round = (v: number, digits: number) => {
  const r = SIG ? Number(v.toPrecision(Math.max(1, Math.min(15, digits)))) : Number(v.toFixed(Math.min(15, digits)));
  return r === 0 && v !== 0 ? Number(v.toPrecision(Math.max(1, Math.min(15, digits)))) : r;
};

/** The numeric (≈) form: every constant part of the expression replaced by its decimal value (e^… stays). */
function approxOf(src: string, digits: number): Pretty | null {
  let node: MathNode;
  try { node = parseResult(src); } catch { return null; }
  if (symbolsOf(node).size === 0) {
    const v = numeric(node.toString());
    if (v === null) return null;
    const s = fmt(v, digits, SIG, 0); // numeric() removed the noise, so a value that is not 0 shows
    return { text: s.replace(/^-/, '−'), tex: s.replace(/−/g, '-') };
  }
  const fold = (n: any): MathNode => {
    if (n.isConstantNode || (n.isSymbolNode && n.name === 'e')) return n;
    // −50031545098999707 is exact already: as a float it would lose its last digits
    if (n.isOperatorNode && n.fn === 'unaryMinus' && exactDigits(n.args[0]) !== undefined) return n;
    if (symbolsOf(n).size === 0) {
      const v = numeric(n.toString());
      if (v !== null) {
        const r = round(v, digits);
        return (r < 0 ? new math.OperatorNode('-', 'unaryMinus', [new math.ConstantNode(-r)]) : new math.ConstantNode(r)) as MathNode;
      }
      return n;
    }
    if (n.isParenthesisNode) return new math.ParenthesisNode(fold(n.content)) as MathNode;
    // exponents stay exact, so √ and x^(3/2) keep their form
    if (n.isOperatorNode) return new math.OperatorNode(n.op, n.fn, n.args.map((a: MathNode, i: number) => (n.op === '^' && i === 1 ? a : fold(a)))) as MathNode;
    if (n.isFunctionNode) return new math.FunctionNode(n.fn, n.args.map(fold)) as MathNode;
    return n;
  };
  return prettyNode(fold(node));
}

/** Can a result be drawn? A function of x (y = …) or an equation in x and y, in the user's syntax (ln for the natural log). */
function graphOf(src: string, eq?: string): string | undefined {
  try {
    if (eq) {
      const [l, r] = eq.split('=');
      const syms = new Set([...symbolsOf(parseResult(l)), ...symbolsOf(parseResult(r))]);
      if ([...syms].every((s) => s === 'x' || s === 'y') && syms.size) return `${toText(parseResult(l))} = ${toText(parseResult(r))}`;
      return undefined;
    }
    const node = parseResult(src);
    const syms = symbolsOf(node);
    if (syms.size === 1 && syms.has('x') && !/\bi\b/.test(src)) return `y = ${toText(node)}`;
  } catch { /* not drawable */ }
  return undefined;
}

function value(src: string, digits: number, eq?: string): CasResult {
  if (/\b(integrate|limit|sum|defint|diff)\(/.test(src)) throw new CasError('engine');
  const p = eq ? eqPretty(eq) : pretty(src);
  const ap = eq ? null : approxOf(src, digits);
  return {
    kind: 'value', text: p.text, tex: p.tex,
    ...(ap && ap.text !== p.text ? { approxText: ap.text, approxTex: ap.tex } : {}),
    ref: eq ? undefined : src,
    graph: graphOf(src, eq),
  };
}

function eqPretty(eq: string): Pretty {
  const [l, r] = eq.split('=');
  const a = pretty(l), b = pretty(r);
  return { text: `${a.text} = ${b.text}`, tex: `${a.tex} = ${b.tex}` };
}

// ---------- solve ----------

/** Split "{a, b}" / "[a, b]" output into its items. */
function items(out: string): string[] {
  const s = out.trim().replace(/^[[{]/, '').replace(/[\]}]$/, '').trim();
  return s ? splitArgs(s) : [];
}

const isReal = (r: string) => {
  try { return !symbolsOfWithI(parseResult(r)); } catch { return false; }
};
function symbolsOfWithI(node: MathNode): boolean {
  let found = false;
  node.traverse((n: any, path: string) => { if (n.isSymbolNode && path !== 'fn' && n.name === 'i') found = true; });
  return found;
}

function solutionsResult(v: string, roots: string[], digits: number): CasResult {
  const real = roots.filter(isReal);
  if (!real.length) return { kind: 'solutions', text: '{ }', tex: '\\left\\{\\right\\}', roots: [] };
  const vv = v;
  if (real.length === 2) {
    const pm = plusMinus(vv, real[0], real[1]);
    if (pm) {
      const ap = real.map((r) => approxOf(r, digits)?.text ?? pretty(r).text);
      return { kind: 'solutions', ...pm, roots: real, approxText: `{${ap.map((a) => `${vv} = ${a}`).join(', ')}}`, approxTex: `\\left\\{${ap.map((a) => `${vv} = ${a.replace(/−/g, '-')}`).join(', ')}\\right\\}` };
    }
  }
  const sorted = sortRoots(real);
  const ps = sorted.map((r) => pretty(r));
  const ap = sorted.map((r) => approxOf(r, digits));
  const text = ps.length === 1 ? `${vv} = ${ps[0].text}` : `{${ps.map((p) => `${vv} = ${p.text}`).join(', ')}}`;
  const tex = ps.length === 1 ? `${vv} = ${ps[0].tex}` : `\\left\\{${ps.map((p) => `${vv} = ${p.tex}`).join(', ')}\\right\\}`;
  const out: CasResult = { kind: 'solutions', text, tex, roots: sorted, ref: sorted.length === 1 ? sorted[0] : undefined };
  if (ap.some(Boolean)) {
    const at = sorted.map((r, i) => ap[i] ?? pretty(r));
    const t = at.length === 1 ? `${vv} = ${at[0].text}` : `{${at.map((p) => `${vv} = ${p.text}`).join(', ')}}`;
    if (t !== text) {
      out.approxText = t;
      out.approxTex = at.length === 1 ? `${vv} = ${at[0].tex}` : `\\left\\{${at.map((p) => `${vv} = ${p.tex}`).join(', ')}\\right\\}`;
    }
  }
  return out;
}

/**
 * Drop the roots that fall outside the equation's domain: x²/x = 0 gives x = 0 once x is cancelled, but
 * x²/x is undefined there. A root with letters in it (or an equation with parameters) is kept unchecked.
 */
function inDomain(diff: MathNode, v: string, roots: string[]): string[] {
  let f: (x: number) => number;
  try { f = compileFn(diff, [v], {}) as typeof f; } catch { return roots; }
  const check = domainCheck(domainConds(diff, v), v);
  return roots.filter((r) => {
    if (!isReal(r)) return true;
    const x = numeric(r);
    return x === null || (Number.isFinite(f(x)) && check(x));
  });
}

/** An identity (the engine answers "all"): every real number, minus the points where the equation is undefined. */
function allReal(diff: MathNode, v: string): CasResult {
  const conds = condTexts(domainConds(diff, v), v);
  const vt = texName(v);
  return {
    kind: 'solutions',
    text: [`${v} ∈ ℝ`, ...conds.map((c) => c.text)].join(', '),
    tex: [`${vt} \\in \\mathbb{R}`, ...conds.map((c) => c.tex)].join(',\\quad '),
  };
}

/** Numeric roots in increasing order; symbolic ones keep the engine's order. */
function sortRoots(rs: string[]): string[] {
  const vals = rs.map(numeric);
  if (vals.every((x) => x !== null)) return rs.map((r, i) => ({ r, v: vals[i]! })).sort((a, b) => a.v - b.v).map((x) => x.r);
  return rs;
}

/** Two roots A ± B with a √ in B: "x = ±√2", "x = (−b ± √(b² − 4ac))/(2a)". */
function plusMinus(v: string, r1: string, r2: string): Pretty | null {
  try {
    const A = nstr(`simplify(((${r1})+(${r2}))/2)`);
    let B = nstr(`simplify(((${r1})-(${r2}))/2)`);
    if (!hasRoot(B)) return null;
    const bm = toModel(parseResult(B));
    if (bm.length === 1 && bm[0].c.n < 0) B = nstr(`-(${B})`);
    const pv = mainVar(toModel(parseResult(`(${A})+(${B})`)));
    if (A === '0') { const b = pretty(B, pv); return { text: `${v} = ±${wrapPm(b.text)}`, tex: `${v} = \\pm ${b.tex}` }; }
    const fa = splitFraction(A, pv), fb = splitFraction(B, pv);
    if (fa && fb && fa.den && fb.den && fa.den.text === fb.den.text) {
      const sa = fa.negative ? '−' : '', sx = fa.negative ? '-' : '';
      const dt = /^[\d]+$|^[A-Za-z]$/.test(fa.den.text) ? fa.den.text : `(${fa.den.text})`;
      return { text: `${v} = (${sa}${fa.num.text} ± ${fb.num.text})/${dt}`, tex: `${v} = \\frac{${sx}${fa.num.tex} \\pm ${fb.num.tex}}{${fa.den.tex}}` };
    }
    const a = pretty(A, pv), b = pretty(B, pv);
    return { text: `${v} = ${a.text} ± ${wrapPm(b.text)}`, tex: `${v} = ${a.tex} \\pm ${b.tex}` };
  } catch {
    return null;
  }
}
const wrapPm = (s: string) => (/[+−] /.test(s) ? `(${s})` : s);

/** "[{x => 4, y => 3}, {x => -3, y => -4}]" → [[['x','4'],['y','3']], …] */
function parseSystem(out: string): [string, string][][] {
  const sols: [string, string][][] = [];
  for (const m of out.matchAll(/\{([^{}]*)\}/g)) {
    const pairs = splitArgs(m[1]).map((p) => p.split('=>').map((s) => s.trim()) as [string, string]);
    if (pairs.length && pairs.every((p) => p.length === 2)) sols.push(pairs);
  }
  return sols;
}

function systemResult(sols: [string, string][][], digits: number): CasResult {
  const real = sols.filter((s) => s.every(([, v]) => isReal(v)));
  const systemRoots = real.map((s) => Object.fromEntries(s));
  if (!real.length) return { kind: 'solutions', text: '{ }', tex: '\\left\\{\\right\\}', systemRoots };
  const one = (s: [string, string][], f: (v: string) => Pretty) => {
    const ps = s.map(([k, v]) => ({ k, p: f(v) }));
    return { text: `{${ps.map(({ k, p }) => `${k} = ${p.text}`).join(', ')}}`, tex: `\\left\\{${ps.map(({ k, p }) => `${k} = ${p.tex}`).join(', ')}\\right\\}` };
  };
  const ex = real.map((s) => one(s, (v) => pretty(v)));
  const ap = real.map((s) => one(s, (v) => approxOf(v, digits) ?? pretty(v)));
  const join = (xs: Pretty[]): Pretty => (xs.length === 1 ? xs[0] : { text: `{${xs.map((x) => x.text).join(', ')}}`, tex: `\\left\\{${xs.map((x) => x.tex).join(', ')}\\right\\}` });
  const e = join(ex), a = join(ap);
  return { kind: 'solutions', ...e, systemRoots, ...(a.text !== e.text ? { approxText: a.text, approxTex: a.tex } : {}) };
}

// ---------- number theory ----------

function bigInt(a: Arg): bigint {
  const n = a.node ? a.node : null;
  const v = n ? numeric(toEngine(n)) : null;
  const s = n ? toEngine(n) : '';
  if (/^-?\d+$/.test(s)) return BigInt(s);
  if (v === null || !Number.isInteger(v)) throw new CasError('notInt');
  return BigInt(v);
}

function modPow(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; }
  return r;
}

/** Deterministic Miller–Rabin (exact for n < 3.3·10²⁴). */
export function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  const small = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
  for (const p of small) { if (n === p) return true; if (n % p === 0n) return false; }
  if (n >= 3317044064679887385961981n) throw new CasError('tooBig');
  let d = n - 1n, s = 0;
  while (!(d & 1n)) { d >>= 1n; s++; }
  outer: for (const a of small) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < s; i++) { x = (x * x) % n; if (x === n - 1n) continue outer; }
    return false;
  }
  return true;
}

export function divisors(n: bigint): bigint[] {
  if (n < 0n) n = -n;
  if (n === 0n) throw new CasError('notInt');
  if (n > 10n ** 14n) throw new CasError('tooBig');
  const lo: bigint[] = [], hi: bigint[] = [];
  for (let i = 1n; i * i <= n; i++) {
    if (n % i === 0n) { lo.push(i); if (i * i !== n) hi.unshift(n / i); }
  }
  return [...lo, ...hi];
}

/** 360 → 2³·3²·5 */
function primeFactors(n: bigint): CasResult {
  if (n === 0n || n === 1n || n === -1n) return { kind: 'value', text: String(n).replace('-', '−'), tex: String(n), ref: String(n) };
  let m = n < 0n ? -n : n;
  if (m > 10n ** 18n) throw new CasError('tooBig');
  const parts: [bigint, number][] = [];
  for (let p = 2n; p * p <= m; p += p === 2n ? 1n : 2n) {
    let e = 0;
    while (m % p === 0n) { m /= p; e++; }
    if (e) parts.push([p, e]);
  }
  if (m > 1n) parts.push([m, 1]);
  const sign = n < 0n ? '−' : '';
  const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const text = sign + parts.map(([p, e]) => (e > 1 ? `${p}${String(e).split('').map((d) => SUPS[+d]).join('')}` : `${p}`)).join('·');
  const tex = (n < 0n ? '-' : '') + parts.map(([p, e]) => (e > 1 ? `${p}^{${e}}` : `${p}`)).join(' \\cdot ');
  return { kind: 'value', text, tex, ref: String(n) };
}

// ---------- commands ----------

type Handler = (args: Arg[], ctx: { digits: number }) => CasResult;

const argCount = (name: string, args: Arg[], min: number, max = min) => {
  if (args.length < min || args.length > max) throw new CasError('args', name);
};

function plain(src: string, digits: number): CasResult {
  let out = nstr(src);
  try {
    const s = nstr(`simplify(${src})`);
    if (s.length < out.length) out = s;
  } catch { /* keep the evaluated form */ }
  return value(out, digits);
}

/** Is the expression a ratio of polynomials in v (partial fractions help the integrator there)? */
function isRational(node: MathNode, v: string): boolean {
  let ok = true, hasDiv = false;
  node.traverse((n: any) => {
    if (n.isFunctionNode) ok = false;
    if (n.isOperatorNode && n.op === '/') hasDiv = true;
    if (n.isOperatorNode && n.op === '^') {
      const e = n.args[1];
      if (!(e.isConstantNode && Number.isInteger(Number(e.value)))) ok = false;
    }
  });
  return ok && hasDiv && symbolsOf(node).has(v);
}

function antiderivative(node: MathNode, v: string): string {
  const src = toEngine(node);
  let out: string | null = null;
  if (isRational(node, v)) {
    try { out = nstr(`integrate(partfrac(${src},${v}),${v})`); } catch { out = null; }
    if (out && (/integrate\(/.test(out) || /\bi\b/.test(out))) out = null;
  }
  if (!out) out = nstr(`integrate(${src},${v})`);
  if (/integrate\(/.test(out)) throw new CasError('cantIntegrate');
  return isRational(node, v) ? absLogs(out, v) : out;
}

/** ∫1/u = ln|u|: ln of an argument that can be negative gets |…| (only for integrals of rational functions). */
function absLogs(src: string, v: string): string {
  const node = parseResult(src).transform((n: any) => {
    if (!n.isFunctionNode || n.fn.name !== 'log' || n.args.length !== 1) return n;
    const arg = n.args[0];
    const f = (t: number) => { try { return arg.evaluate({ [v]: t }); } catch { return NaN; } };
    let positive = true;
    for (let t = -10; t <= 10; t += 0.37) { const y = f(t); if (typeof y !== 'number' || !(y > 0)) { positive = false; break; } }
    return positive ? n : new math.FunctionNode('log', [new math.FunctionNode('abs', [arg])]);
  });
  return toEngine(node);
}

/** A bound as a number, ±Infinity included (null: letters or not a real number). */
function bound(src: string): number | null {
  try {
    const x = math.evaluate(src);
    return typeof x === 'number' && !Number.isNaN(x) ? x : null;
  } catch { return null; }
}

/** nerdamer prints ±∞ as Inf: such a result, or one it could not finish, is not a number. */
const NOT_A_NUMBER = /\b(limit|integrate)\(|\bInf\b|Infinity|NaN|undefined/;

/**
 * ∫ₐᵇ: with numeric bounds and no other letters the integral is first checked numerically (poles, jumps and
 * end singularities inside [a, b]), so a divergent integral is reported as such instead of F(b) − F(a).
 * The exact value F(b) − F(a), or the one-sided limits of F at the ends, is shown only when it agrees with
 * the numeric value; otherwise the numeric value is shown (≈).
 * When the numeric check finds trouble only at the ends (x^(−0.99) at 0, which converges, cannot be told from
 * 1/x by growth alone), the improper integral is taken by its definition: the one-sided limits of F there.
 */
function definite(node: MathNode, v: string, a: string, b: string, digits: number): CasResult {
  const sub = (F: string, at: string) => F.replace(new RegExp(`\\b${v}\\b`, 'g'), `(${at})`);
  const [an, bn] = [bound(a), bound(b)];
  let f: ((x: number) => number) | null = null;
  if (an !== null && bn !== null && [...symbolsOf(node)].every((s) => s === v)) {
    try {
      setAngleUnit('rad');
      f = compileFn(node, [v], {}) as (x: number) => number;
    } catch { f = null; }
  }
  if (f && an !== null && bn !== null && (!Number.isFinite(an) || !Number.isFinite(bn))) return toInfinity(node, f, v, a, b, an, bn, digits);
  let check: DefiniteIntegral | null = null;
  if (f && an !== null && bn !== null) {
    try { check = definiteIntegral(f, an, bn); } catch { check = null; }
  }
  // complex values or letters: no numeric check
  if (!check || check.status === 'undefined') {
    const F = antiderivative(node, v);
    return value(nstr(`simplify((${sub(nstr(`(${F})`), b)})-(${sub(F, a)}))`), digits);
  }
  let F: string | null;
  try { F = antiderivative(node, v); } catch { F = null; }
  if (check.status !== 'ok') {
    const at = check.at ?? [];
    if (F !== null && f && at.length && at.every((c) => c === an || c === bn)) {
      const out = improperAtEnds(f, F, v, a, b, an!, bn!, at);
      if (out !== null) return value(out, digits);
    }
    throw new CasError(check.status === 'diverges' ? 'diverges' : unknownIntegral(check));
  }
  const want = check.value;
  const agrees = (src: string) => {
    const x = numeric(src);
    return x !== null && Math.abs(x - want) <= 1e-7 * Math.max(1, Math.abs(want));
  };
  if (F !== null) {
    const Fs = F;
    const tries = [
      () => nstr(`simplify((${sub(nstr(`(${Fs})`), b)})-(${sub(Fs, a)}))`),
      // an integrable singularity at an end (1/√x at 0, ln x at 0): F is taken as a one-sided limit there
      () => nstr(`simplify((${nstr(`limit(${Fs},${v},${b},left)`)})-(${nstr(`limit(${Fs},${v},${a},right)`)}))`),
    ];
    for (const t of tries) {
      try {
        const out = t();
        if (!NOT_A_NUMBER.test(out) && agrees(out)) return value(out, digits);
      } catch { /* try the next form */ }
    }
  }
  // the numeric value is good to about 10 significant digits: keep 12, drop the noise after them
  const near = Number(want.toPrecision(12));
  const s = fmt(near, digits, SIG);
  return { kind: 'value', text: `≈ ${s}`, tex: `\\approx ${s.replace(/^−/, '-')}`, ref: String(near) };
}

/**
 * The improper integral as lim F(b⁻) − lim F(a⁺), when the only trouble is at the ends `at`. F is trusted only
 * if it agrees with the numeric integral a little inside those ends (an antiderivative that jumps inside the
 * interval would give a wrong limit). Returns null when a limit is infinite, does not exist or is unknown.
 */
function improperAtEnds(f: (x: number) => number, F: string, v: string, a: string, b: string, an: number, bn: number, at: number[]): string | null {
  const sub = (src: string, x: string) => src.replace(new RegExp(`\\b${v}\\b`, 'g'), `(${x})`);
  // a number as nerdamer reads it (it would take 1e-8 as e − 8)
  const lit = (x: number) => { const [m, e] = x.toExponential().split('e'); return `${m}*10^(${Number(e)})`; };
  const d = (bn - an) * 1e-3;
  const a2 = at.includes(an) ? an + d : an, b2 = at.includes(bn) ? bn - d : bn;
  const inner = definiteIntegral(f, a2, b2);
  if (inner.status !== 'ok') return null;
  try {
    const diff = numeric(nstr(`(${sub(F, lit(b2))})-(${sub(F, lit(a2))})`));
    if (diff === null || Math.abs(diff - inner.value) > 1e-7 * Math.max(1, Math.abs(inner.value))) return null;
    // the one-sided limit from inside the interval (bounds may be given in either order)
    const end = (x: string, n: number, other: number) => (at.includes(n) ? nstr(`limit(${F},${v},${x},${n < other ? 'right' : 'left'})`) : sub(F, x));
    const out = nstr(`simplify((${end(b, bn, an)})-(${end(a, an, bn)}))`);
    return NOT_A_NUMBER.test(out) || numeric(out) === null ? null : out;
  } catch { return null; }
}

/**
 * ∫ with an infinite bound: lim F at ±∞ (by substitution, as nerdamer evaluates e^(−∞) = 0 and atan(∞) = π/2).
 * A finite stretch next to the finite bound is checked numerically first, so a pole there is not missed
 * (∫ from −1 to ∞ of 1/x² was −1). An infinite result means the integral diverges.
 */
function toInfinity(node: MathNode, f: (x: number) => number, v: string, a: string, b: string, an: number, bn: number, digits: number): CasResult {
  const sub = (F: string, at: string) => F.replace(new RegExp(`\\b${v}\\b`, 'g'), `(${at})`);
  const [lo, hi] = an <= bn ? [an, bn] : [bn, an];
  const wlo = Number.isFinite(lo) ? lo : Math.min(Number.isFinite(hi) ? hi : 0, 0) - 100;
  const whi = Number.isFinite(hi) ? hi : Math.max(Number.isFinite(lo) ? lo : 0, 0) + 100;
  const window = definiteIntegral(f, wlo, whi);
  const ends = window.at ?? [];
  const atEnd = (c: number) => c === lo || c === hi;
  // a pole inside: the integral diverges whatever happens at infinity
  if (window.status === 'diverges' && !ends.every(atEnd)) throw new CasError('diverges');
  if (window.status === 'unknown' && !(ends.length && ends.every(atEnd))) throw new CasError(unknownIntegral(window));
  const F = antiderivative(node, v);
  // at a finite bound where the integrand blows up, F is taken as a one-sided limit
  const term = (x: string, n: number) => (Number.isFinite(n) && ends.includes(n) ? nstr(`limit(${F},${v},${x},${n === lo ? 'right' : 'left'})`) : sub(F, x));
  let out: string;
  try {
    out = nstr(`simplify((${term(b, bn)})-(${term(a, an)}))`);
  } catch {
    // e.g. cos(∞): the limit at infinity does not exist, or nerdamer cannot tell
    throw new CasError(window.status === 'diverges' ? 'diverges' : 'integralUnknown');
  }
  if (/^-?Inf$/.test(out.replace(/\s/g, ''))) throw new CasError('diverges');
  if (NOT_A_NUMBER.test(out) || numeric(out) === null) throw new CasError(window.status === 'diverges' ? 'diverges' : 'integralUnknown');
  return value(out, digits);
}

/** "(1/2)*x^2 + 3" style list of a nerdamer vector, as pretty items. */
function listResult(vals: string[]): CasResult {
  const ps = vals.map((v) => pretty(v));
  return { kind: 'value', text: `{${ps.map((p) => p.text).join(', ')}}`, tex: `\\left\\{${ps.map((p) => p.tex).join(', ')}\\right\\}` };
}

/** The handlers of the CAS commands, by lower-case name; their names and syntaxes are in CAS_COMMAND_SPECS. */
const HANDLERS: Record<string, Handler> = {
  simplify(args, { digits }) {
    argCount('Simplify', args, 1);
    return value(nstr(`simplify(${toEngine(exprOf(args[0]))})`), digits);
  },
  expand(args, { digits }) {
    argCount('Expand', args, 1);
    // (x + 1)^5000 would keep the engine busy until the row times out: say why at once instead
    if ((args[0].eq ?? [exprOf(args[0])]).some(expansionTooBig)) throw new CasError('expandTooBig');
    if (args[0].eq) return value('', digits, `${nstr(`expand(${toEngine(args[0].eq[0])})`)}=${nstr(`expand(${toEngine(args[0].eq[1])})`)}`);
    return value(nstr(`expand(${toEngine(exprOf(args[0]))})`), digits);
  },
  factor(args, { digits }) {
    argCount('Factor', args, 1);
    const node = exprOf(args[0]);
    const src = toEngine(node);
    if (/^-?\d+$/.test(nstr(src))) return primeFactors(BigInt(nstr(src)));
    const res = value(nstr(`factor(${src})`), digits);
    const syms = symbolsOf(node);
    if (syms.size === 1) res.steps = { kind: 'factor', expr: node.toString(), v: [...syms][0] };
    return res;
  },
  solve(args, { digits }) {
    // Solve(x + y = 3, x - y = 1[, x, y]) as in Graphing: the equations without braces are Solve({…}[, {…}])
    if (args.length >= 2 && args[1].eq) {
      const firstVar = args.findIndex((a) => !a.eq);
      if (firstVar !== -1 && args.slice(firstVar).some((a) => a.eq)) throw new CasError('args', 'Solve');
      const eqArgs = args.filter((a) => a.eq), vArgs = args.filter((a) => !a.eq);
      args = [{ src: '', list: eqArgs }, ...(vArgs.length ? [vArgs.length === 1 ? vArgs[0] : { src: '', list: vArgs }] : [])];
    }
    argCount('Solve', args, 1, 2);
    const [eqs, vars] = args;
    if (eqs.list) {
      const list = eqs.list;
      const vs = vars?.list ? vars.list.map((a) => varArg(a, new Set())) : vars ? [varArg(vars, new Set())] : [...argSymbols(eqs)].sort();
      const out = N.solveEquations(list.map(eqOf), vs).toString();
      const res = systemResult(parseSystem(out), digits);
      if (list.length === 2 && list.every((a) => a.eq)) res.steps = { kind: 'system', eqs: list.map((a) => [a.eq![0].toString(), a.eq![1].toString()]) };
      return res;
    }
    const v = varArg(vars, argSymbols(eqs));
    const [lhs, rhs] = eqs.eq ?? [exprOf(eqs), new math.ConstantNode(0) as MathNode];
    const roots = items(N.solve(eqOf(eqs), v).toString());
    const diff = new math.OperatorNode('-', 'subtract', [lhs, new math.ParenthesisNode(rhs)]) as MathNode;
    const res = roots.length === 1 && roots[0] === 'all' ? allReal(diff, v) : solutionsResult(v, inDomain(diff, v, roots), digits);
    res.steps = { kind: 'solve', lhs: lhs.toString(), rhs: rhs.toString(), v };
    return res;
  },
  substitute(args, { digits }) {
    if (args.length < 2) throw new CasError('args', 'Substitute');
    let node = exprOf(args[0]);
    const subs: [string, MathNode][] = [];
    if (args.length === 3 && args[1].node && args[2].node) subs.push([varArg(args[1], new Set()), args[2].node]);
    else {
      for (const a of args.slice(1).flatMap((x) => x.list ?? [x])) {
        const lhs = a.eq?.[0] as any;
        if (!lhs?.isSymbolNode) throw new CasError('args', 'Substitute');
        subs.push([lhs.name, a.eq![1]]);
      }
    }
    // all at once, so Substitute(x + y, x = y, y = 2) gives y + 2
    node = node.transform((n: any, path: string) => {
      const hit = n.isSymbolNode && path !== 'fn' ? subs.find(([k]) => k === n.name) : undefined;
      return hit ? new math.ParenthesisNode(hit[1]) as MathNode : n;
    });
    return plain(toEngine(node), digits);
  },
  derivative(args, { digits }) {
    argCount('Derivative', args, 1, 3);
    const node = exprOf(args[0]);
    // Derivative(f, 2) as in Graphing: a number in second place is the order
    const orderOnly = args.length === 2 && !!(args[1].node as any)?.isConstantNode;
    const v = varArg(orderOnly ? undefined : args[1], symbolsOf(node));
    const order = orderOnly ? args[1] : args[2];
    const n = order ? Number(toEngine(exprOf(order))) : 1;
    if (!Number.isInteger(n) || n < 1 || n > 20) throw new CasError('notInt');
    const out = nstr(`diff(${toEngine(node)},${v},${n})`);
    const res = value(nstr(`simplify(${out})`).length < out.length ? nstr(`simplify(${out})`) : out, digits);
    if (n === 1) res.steps = { kind: 'derivative', expr: node.toString(), v };
    return res;
  },
  integral(args, { digits }) {
    argCount('Integral', args, 1, 4);
    const node = exprOf(args[0]);
    // Integral(f, a, b) as in Graphing: the bounds without the variable, which is the expression's own
    if (args.length === 3) return definite(node, varArg(undefined, symbolsOf(node)), toEngine(exprOf(args[1])), toEngine(exprOf(args[2])), digits);
    const v = varArg(args[1], symbolsOf(node));
    if (args.length === 4) return definite(node, v, toEngine(exprOf(args[2])), toEngine(exprOf(args[3])), digits);
    return value(antiderivative(node, v), digits);
  },
  limit(args, { digits }) {
    argCount('Limit', args, 2, 3);
    const node = exprOf(args[0]);
    const v = args.length === 3 ? varArg(args[1], new Set()) : pickVar(symbolsOf(node));
    const point = exprOf(args[args.length - 1]);
    const at = toEngine(point);
    const symbolic = [...symbolsOf(node)].some(name => name !== v) || symbolsOf(point).size > 0;
    const side = (direction: 'both' | 'left' | 'right') => {
      // A rounding call is constant sufficiently close to the point on each side
      // if we can prove which interval its argument occupies. Process nested calls first.
      const resolve = (n: MathNode): MathNode => {
        const mapped = n.map(child => resolve(child));
        if (!math.isFunctionNode(mapped) || !roundingNames.has(mapped.fn.name)) return mapped;
        // At infinity retain the engine's original limit path. A rounding call
        // independent of the limit variable is constant on both sides.
        if (direction === 'both' || !symbolsOf(mapped).has(v)) return mapped;
        if (mapped.args.length !== 1) throw new CasError('limitUnknown');
        const arg = mapped.args[0];
        let result = roundedSide(mapped.fn.name, arg, v, point, direction === 'left');
        if (result === undefined) {
          // If the inner limit is strictly inside a rounding interval, continuity
          // of the rounding function there suffices. At its boundary we need the
          // direction of approach, which the inner limit alone cannot establish.
          const inner = nstr(`limit(${toEngine(arg)},${v},${at},${direction})`);
          // pi and e lie inside (3, 3.5) and (2.5, 3), respectively.
          const center = inner === 'pi' ? '13/4' : inner === 'e' ? '11/4' : inner;
          if (!/^-?\d+(?:\.\d+|\/\d+)?$/.test(center)) throw new CasError('limitUnknown');
          const endpoint = math.parse(center);
          const identity = new math.SymbolNode(v);
          const below = roundedSide(mapped.fn.name, identity, v, endpoint, true);
          const above = roundedSide(mapped.fn.name, identity, v, endpoint, false);
          if (below === undefined || below !== above) throw new CasError('limitUnknown');
          result = below;
        }
        return new math.ParenthesisNode(math.parse(String(result)));
      };
      const expr = toEngine(resolve(node));
      let result: string;
      try { result = nstr(`limit(${expr},${v},${at},${direction})`); }
      catch { throw new CasError('limitUnknown'); }
      if (/limit\(|\b(NaN|undefined)\b/.test(result)) throw new CasError('limitUnknown');
      return result === 'Inf' || result === '-Inf' ? result.replace('Inf', 'Infinity') : result;
    };
    let left: string, right: string;
    try {
      if (/^[+-]?Infinity$/.test(at)) return value(side('both'), digits);
      left = side('left');
      right = side('right');
    } catch (e) {
      // sin(1/x) near 0 stops the engine: x·sin(1/x) → 0 (squeeze), sin(1/x) has no limit (it oscillates)
      if (!(e instanceof CasError && e.code === 'limitUnknown') || symbolic) throw e;
      const bounds = limitByBounds(node, v, { at, value: numeric(at) ?? (/^-Infinity$/.test(at) ? -Infinity : /^\+?Infinity$/.test(at) ? Infinity : NaN) }, (n, dir) => {
        try {
          const r = nstr(`limit(${toEngine(n)},${v},${at},${dir})`);
          return /limit\(|\b(NaN|undefined)\b/.test(r) ? null : r;
        } catch { return null; }
      });
      if (bounds?.kind === 'zero') return value('0', digits);
      if (bounds?.kind === 'oscillates') throw new CasError('limitOscillates');
      throw e;
    }
    // An unspecified parameter can change the sign or cancel a pole entirely.
    if (symbolic && (left !== right || /Infinity/.test(left))) throw new CasError('limitUnknown');
    if (left !== right) throw new CasError('noLimit');
    return value(left, digits);
  },
  sum(args, { digits }) {
    argCount('Sum', args, 4);
    const k = varArg(args[1], new Set());
    const [e, a, b] = [args[0], args[2], args[3]].map((x) => toEngine(exprOf(x)));
    const out = nstr(`sum(${e},${k},${a},${b})`);
    if (/sum\(/.test(out)) throw new CasError('cantSum');
    return value(out.length > 6 ? nstr(`factor(${out})`).length <= out.length + 2 ? nstr(`factor(${out})`) : out : out, digits);
  },
  numeric(args) {
    argCount('Numeric', args, 1, 2);
    const src = toEngine(exprOf(args[0]));
    const d = args[1] ? Number(toEngine(exprOf(args[1]))) : 15;
    if (!Number.isInteger(d) || d < 1 || d > 50) throw new CasError('notInt');
    let ev = nstr(src);
    try { ev = nstr(`simplify(${src})`); } catch { /* as evaluated */ }
    let text: string;
    try {
      const v = MATH.evaluate(ev);
      if (!MATH.isBigNumber(v)) throw new Error();
      text = MATH.format(v, { precision: d });
    } catch {
      const ap = approxOf(ev, d);
      if (!ap) return value(ev, d);
      return { kind: 'value', text: ap.text, tex: ap.tex };
    }
    return { kind: 'value', text: text.replace(/^-/, '−'), tex: text, ref: text };
  },
  numerator(args, { digits }) { argCount('Numerator', args, 1); return value(numDen(args[0])[0], digits); },
  denominator(args, { digits }) { argCount('Denominator', args, 1); return value(numDen(args[0])[1], digits); },
  partialfractions(args, { digits }) {
    argCount('PartialFractions', args, 1, 2);
    const node = exprOf(args[0]);
    const v = varArg(args[1], symbolsOf(node));
    return value(nstr(`partfrac(${toEngine(node)},${v})`), digits);
  },
  gcd(args, { digits }) { return gcdLcm('gcd', args, digits); },
  lcm(args, { digits }) { return gcdLcm('lcm', args, digits); },
  divisors(args) {
    argCount('Divisors', args, 1);
    return listResult(divisors(bigInt(args[0])).map(String));
  },
  isprime(args) {
    argCount('IsPrime', args, 1);
    const p = isPrime(bigInt(args[0]));
    return { kind: 'bool', bool: p, text: String(p), tex: `\\text{${p}}` };
  },
};

/** A CAS command: its name and syntaxes (src/math/commands/cas.ts) with its handler. */
export interface CasCommand extends CasCommandSpec { run: Handler }

/** The CAS commands, each with its handler; a spec without a handler or a handler without a spec fails here. */
export const CAS_REGISTRY: CasCommand[] = CAS_COMMAND_SPECS.map((c) => {
  const run = HANDLERS[c.name.toLowerCase()];
  if (!run) throw new Error(`CAS command ${c.name} has no handler`);
  return { ...c, run };
});
for (const k of Object.keys(HANDLERS)) if (!CAS_COMMAND_SPECS.some((c) => c.name.toLowerCase() === k)) throw new Error(`CAS handler ${k} has no spec`);

/** The commands, by lower-case name (the CAS reads command names in any case). */
const COMMANDS = new Map(CAS_REGISTRY.map((c) => [c.name.toLowerCase(), c.run]));

function gcdLcm(fn: 'gcd' | 'lcm', args: Arg[], digits: number): CasResult {
  const xs = args.flatMap((a) => a.list ?? [a]).map((a) => toEngine(exprOf(a)));
  if (xs.length < 2) throw new CasError('args', fn.toUpperCase());
  let acc = xs[0];
  for (const x of xs.slice(1)) acc = nstr(`${fn}(${acc},${x})`);
  if (fn === 'lcm' && xs.some((x) => /[a-z]/i.test(x))) acc = nstr(`factor(${acc})`);
  return value(acc, digits);
}

function numDen(a: Arg): [string, string] {
  const src = toEngine(exprOf(a));
  try {
    const r = math.rationalize(src, {}, true) as unknown as { numerator: MathNode; denominator: MathNode | null };
    const den = r.denominator ? toEngine(r.denominator) : '1';
    return [nstr(`expand(${toEngine(r.numerator)})`), nstr(`expand(${den})`)];
  } catch {
    const m = toModel(parseResult(nstr(`simplify(${src})`)));
    if (m.length === 1) {
      const f = splitFraction(nstr(`simplify(${src})`), null);
      if (f) {
        const num = toEngine(math.parse(f.num.text.replace(/−/g, '-').replace(/√/g, 'sqrt').replace(/π/g, 'pi')));
        return [`${f.negative ? '-' : ''}(${num})`, f.den ? toEngine(math.parse(f.den.text.replace(/√/g, 'sqrt').replace(/π/g, 'pi'))) : '1'];
      }
    }
    return [src, '1'];
  }
}

// ---------- rows ----------

const DEF = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*(?:\(\s*([A-Za-z](?:\s*,\s*[A-Za-z])*)\s*\))?\s*:=\s*([\s\S]+)$/;
const CMD = /^\s*([A-Za-z]+)\s*\(([\s\S]*)\)\s*$/;

/** Engine syntax → the user's: the engine's one-argument log is natural, which the user writes ln (log is base 10). */
const engineToUser = (src: string) => src.replace(/\blog\(/g, 'ln(');

/** Replace $n / $ with the referenced row's result. */
export function expandRefs(input: string, index: number, refs: (string | undefined)[], errors: boolean[]): string {
  return input.replace(/\$(\d*)/g, (_m, d: string) => {
    const k = d ? Number(d) - 1 : index - 1;
    if (k < 0 || k >= index) throw new CasError('ref', d ? `$${d}` : '$');
    if (errors[k]) throw new CasError('ref', d ? `$${d}` : '$');
    const r = refs[k];
    if (r === undefined) throw new CasError('noRef', `$${k + 1}`);
    return `(${engineToUser(r)})`;
  });
}

/** Does a capitalised call name a command? (lower-case calls such as sin(x) are functions.) */
function commandOf(src: string): { name: string; args: string[] } | null {
  const m = CMD.exec(src);
  if (!m) return null;
  const inner = m[2];
  // the closing bracket must belong to this call: "Solve(x) + f(y)" is not a call
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '(') depth++;
    else if (inner[i] === ')' && --depth < 0) return null;
  }
  return { name: m[1], args: splitArgs(inner) };
}

const KNOWN_FN = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'asinh', 'acosh', 'atanh', 'sqrt', 'cbrt', 'exp', 'ln', 'log', 'lg', 'log10', 'abs', 'nthRoot', 'factorial']);

export interface Session {
  defs: Defs;
  refs: (string | undefined)[];
  errors: boolean[];
}

export const newSession = (): Session => ({ defs: new Map(), refs: [], errors: [] });

/** Evaluate one row (the rows above it are already in `s`), and record it in the session. */
export function evaluateRow(s: Session, input: string, opts: CasOpts = {}): CasResult {
  const index = s.refs.length;
  let res: CasResult;
  SIG = !!opts.sig;
  PRECISE = !!opts.precise;
  const limit = PRECISE ? setIntegralTimeLimit(PRECISE_MS) : null;
  try {
    res = run(s, index, input, opts.digits ?? 6);
  } catch (e) {
    res = e instanceof CasError
      ? { kind: 'error', errCode: e.code, arg: e.arg }
      : { kind: 'error', errCode: 'engine', error: (e as Error)?.message };
  } finally {
    if (limit !== null) setIntegralTimeLimit(limit);
    PRECISE = false;
  }
  s.refs.push(res.ref);
  s.errors.push(res.kind === 'error');
  return res;
}

/** Record a row that was not evaluated (it took too long). */
export function skipRow(s: Session): CasResult {
  s.refs.push(undefined);
  s.errors.push(true);
  return { kind: 'error', errCode: 'timeout' };
}

function run(s: Session, index: number, raw: string, digits: number): CasResult {
  if (!raw.trim()) return { kind: 'empty' };
  const input = expandRefs(normalize(raw), index, s.refs, s.errors);

  const def = DEF.exec(input);
  if (def) {
    const [, name, params, body] = def;
    const ps = params ? params.split(',').map((p) => p.trim()) : [];
    if (KNOWN_FN.has(name) || ['e', 'pi', 'i', 'x', 'y'].includes(name) && !ps.length) throw new CasError('syntax');
    const inner = evaluateExpr(s, body, digits);
    if (inner.kind !== 'value' || inner.ref === undefined) return inner;
    s.defs.set(name, { params: ps, body: parse(engineToUser(inner.ref)) });
    const head = ps.length ? `${name}(${ps.join(', ')})` : name;
    const graph = ps.length === 1 && ps[0] === 'x' ? inner.graph?.replace(/^y =/, `${name}(x) =`) : undefined;
    return { ...inner, kind: 'define', text: `${head} := ${inner.text}`, tex: `${head} := ${inner.tex}`,
      approxText: inner.approxText && `${head} := ${inner.approxText}`, approxTex: inner.approxTex && `${head} := ${inner.approxTex}`, graph };
  }
  return evaluateExpr(s, input, digits);
}

function evaluateExpr(s: Session, input: string, digits: number): CasResult {
  const cmd = commandOf(input);
  if (cmd && /^[A-Z]/.test(cmd.name)) {
    const h = COMMANDS.get(cmd.name.toLowerCase());
    if (!h) throw new CasError('unknownCmd', cmd.name);
    return h(cmd.args.map((a) => readArg(a, s.defs)), { digits });
  }
  if (cmd && COMMANDS.has(cmd.name.toLowerCase()) && !KNOWN_FN.has(cmd.name) && !s.defs.has(cmd.name)) {
    return COMMANDS.get(cmd.name.toLowerCase())!(cmd.args.map((a) => readArg(a, s.defs)), { digits });
  }
  const a = readArg(input, s.defs);
  if (a.list) {
    const vals = a.list.map((x) => nstr(toEngine(exprOf(x))));
    return { ...listResult(vals) };
  }
  if (a.eq) {
    const eq = `${nstr(toEngine(a.eq[0]))}=${nstr(toEngine(a.eq[1]))}`;
    return value('', digits, eq);
  }
  return plain(toEngine(a.node!), digits);
}

/** Evaluate rows top to bottom (used by tests; the worker evaluates row by row to report progress). */
export function evaluateRows(inputs: string[], opts: CasOpts = {}): CasResult[] {
  const s = newSession();
  return inputs.map((x) => evaluateRow(s, x, opts));
}
