import type { MathNode } from 'mathjs';
import { parseExpr, toTex } from '../compile';
import { INNER, type IntervalEnd, OUTER, type Solution } from '../equation';
import { asCommand, asList, asPolar, asTuple, splitRelation } from '../parser';
import type { DefiniteIntegral } from '../quad';
import { fmt } from '../solve';
import type { Step } from '../steps';
import type { DisplayKey, Resolved, Value } from '../types';

/** Helpers shared by the Graphing commands (moved out of engine.ts unchanged). */

export const VARS = ['x', 'y', 'z', 't'];
export const NUM_LITERAL = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
/** A number, optionally in degrees (normalize turns ° into *(pi/180)). */
export const ANGLE_LITERAL = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*(\*\(pi\/180\))?\s*$/i;
export const DEG_SUFFIX = /^([\s\S]*)\*\(pi\/180\)\s*$/;

export interface Out {
  value: Value; display?: string; tex?: string;
  /** Translated form of display (the UI shows it instead; display stays the English text). */
  displayKey?: DisplayKey;
  /** exact form of display, built only when shown */
  exact?: () => string;
  steps?: () => Step[] | null; stepsOpen?: boolean;
  /** A definite integral cut off by the time limit: the key to compute it again for longer (src/math/preciseIntegral.ts) */
  retry?: string;
}

export type Fmt = (v: number) => string;

/** The value line of a definite integral that diverges or cannot be decided (never a number for it). */
export function improperNote(r: DefiniteIntegral, precise = false): Pick<Out, 'display' | 'displayKey'> | null {
  if (r.status === 'undefined') return { display: 'The function is not defined on the whole interval', displayKey: { key: 'integral.undefined' } };
  // the longer computation ("Compute more precisely") was cut off too
  if (r.status === 'unknown' && r.timedOut && precise) return { display: 'This integral needs too much computation, even with more time', displayKey: { key: 'integral.tooHardLong' } };
  if (r.status === 'unknown' && r.reason === 'work') return { display: 'This integral needs too much computation to evaluate here', displayKey: { key: 'integral.tooHard' } };
  if (r.status === 'unknown') return { display: 'Could not determine whether the integral converges', displayKey: { key: 'integral.unknown' } };
  if (r.status !== 'diverges') return null;
  if (r.value === Infinity) return { display: 'The integral diverges (to +∞)', displayKey: { key: 'integral.divergesPos' } };
  if (r.value === -Infinity) return { display: 'The integral diverges (to −∞)', displayKey: { key: 'integral.divergesNeg' } };
  return { display: 'The integral diverges', displayKey: { key: 'integral.diverges' } };
}

export const texEscape = (s: string) => s.replace(/([#$%&_{}])/g, '\\$1').replace(/\^/g, '\\hat{}');

export function tryTex(src: string): string {
  const rel = splitRelation(src);
  if (rel) return `${tryTex(rel.lhs)} ${({ '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge' })[rel.op]} ${tryTex(rel.rhs)}`;
  const tup = asTuple(src);
  if (tup) return `\\left(${tup.map(tryTex).join(', ')}\\right)`;
  const pol = asPolar(src);
  if (pol) return `\\left(${tryTex(pol[0])};\\ ${angleTex(pol[1])}\\right)`;
  const list = asList(src);
  if (list) return `\\left\\{${list.map(tryTex).join(', ')}\\right\\}`;
  const cmd = asCommand(src);
  if (cmd) return `\\mathrm{${cmd.name}}\\left(${cmd.args.map(tryTex).join(', ')}\\right)`;
  try {
    return toTex(parseExpr(src));
  } catch {
    return `\\text{${texEscape(src)}}`;
  }
}

export function angleTex(src: string): string {
  const m = DEG_SUFFIX.exec(src.trim());
  return m ? `${tryTex(m[1])}^\\circ` : tryTex(src);
}

/** R² rounded down, so a good fit never shows as a perfect 1. */
export function r2Text(r2: number, digits: number) {
  if (r2 >= 1 - 1e-12) return '1';
  const p = 10 ** digits;
  return fmt(Math.floor(r2 * p) / p, digits);
}

/** "6π", "2π", "π" for a θ bound. */
export function piText(v: number) {
  const k = v / Math.PI;
  if (Math.abs(k - Math.round(k)) < 1e-9) return Math.round(k) === 1 ? 'π' : `${Math.round(k)}π`;
  return fmt(v, 4);
}

/** English text of the solve messages; the UI translates them through `displayKey` (i18n keys solve.*). */
export const SOLVE_EN: Record<string, string> = {
  'solve.none': 'no real solution',
  'solve.noneFound': 'no real solution found with |{v}| ≤ {r}',
  'solve.undetermined': 'the solutions could not be determined: none found with |{v}| ≤ {r}, but the search could not be completed',
  'solve.partial': '{list} (not a complete list: there may be more solutions)',
  'solve.all': 'all real numbers ({v} ∈ ℝ)',
  'solve.allExcept': 'all real numbers with {cond}',
  'solve.allDefined': 'every {v} where both sides are defined',
  'solve.allExceptDefined': 'every {v} with {cond} where both sides are defined',
  'solve.intervals': 'infinitely many solutions, e.g. every {v} in {set}',
  'solve.unknown': 'the solutions could not be determined',
};

export const fillKey = (text: string, args: Record<string, string> = {}) => text.replace(/\{(\w+)\}/g, (m, k: string) => args[k] ?? m);

/** A partial list shows the roots nearest 0, no more than this many (sin x = 0.5 has infinitely many). */
export const PARTIAL_MAX = 10;

/** f, except that a non-zero root is never shown as 0: x² = 10⁻¹² gives x = ±0.000001, not x = 0. */
export const nonZero = (f: Fmt, digits: number): Fmt => (x) => { const s = f(x); return s === '0' && x !== 0 ? fmt(x, digits, true).replace(/-/g, '−') : s; };

/** 45123.7 → 40000: a round radius that the search did cover. */
export const roundDown = (x: number) => { const p = Math.pow(10, Math.floor(Math.log10(x))); return Math.floor(x / p) * p; };

/** One interval of solutions: [2, 3), with ≈ on an end that is only known to rounding. */
export const intervalText = ({ lo, hi }: { lo: IntervalEnd; hi: IntervalEnd }, f: Fmt) =>
  `${lo.open ? '(' : '['}${lo.approx ? '≈' : ''}${f(lo.x)}, ${hi.approx ? '≈' : ''}${f(hi.x)}${hi.open ? ')' : ']'}`;

/**
 * The value line of a Solve that is not a plain list of roots: no solution, an identity, intervals, or a list
 * from a numeric search that could not be completed (it says so instead of passing for every solution).
 */
export function solveMessage(sol: Solution, v: string, f: Fmt): Pick<Out, 'display' | 'displayKey'> {
  let key: string;
  const args: Record<string, string> = { v };
  switch (sol.kind) {
    case 'roots':
      if (sol.roots.length) {
        key = 'solve.partial';
        const near = sol.roots.slice().sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, PARTIAL_MAX).sort((a, b) => a - b);
        args.list = near.map((x) => `${v} = ${f(x)}`).join(', ');
      }
      else if (sol.certain) key = 'solve.none';
      else if (sol.complete) { key = 'solve.noneFound'; args.r = String(OUTER); }
      else if (sol.reach >= INNER) { key = 'solve.undetermined'; args.r = String(roundDown(sol.reach)); }
      else key = 'solve.unknown';
      break;
    case 'all':
      if (sol.conds.length) args.cond = sol.conds.map((c) => c.text).join(', ');
      key = sol.conds.length ? (sol.undefinedElsewhere ? 'solve.allExceptDefined' : 'solve.allExcept') : sol.undefinedElsewhere ? 'solve.allDefined' : 'solve.all';
      break;
    case 'intervals': key = 'solve.intervals'; args.set = sol.intervals.map((i) => intervalText(i, f)).join(' ∪ '); break;
    default: key = 'solve.unknown';
  }
  return { display: fillKey(SOLVE_EN[key], args), displayKey: { key, args } };
}


/** Adds `exact`, computed on first read and left undefined when it says the same as `display`. */
export function withExact(r: Resolved, make: () => string) {
  let cached: string | undefined | null = null;
  Object.defineProperty(r, 'exact', {
    enumerable: true,
    get: () => {
      if (cached === null) { const e = make(); cached = e === r.display ? undefined : e; }
      return cached;
    },
  });
}

/** Functions the CAS printer writes as the user reads them (it would write log10 for the user's log, f_d1 for f'). */
export const PRETTY_FNS = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'abs', 'exp', 'ln']);

/** Can the CAS printer write this tree (x² + 2x rather than x ^ 2 + 2 * x)? */
export function prettyPrintable(node: MathNode): boolean {
  let ok = true;
  node.traverse((n: any) => {
    if (n.isFunctionNode && !PRETTY_FNS.has(n.fn?.name)) ok = false;
    if (n.isConstantNode && typeof n.value === 'number' && !Number.isInteger(n.value)) ok = false;
    if (!(n.isFunctionNode || n.isOperatorNode || n.isConstantNode || n.isSymbolNode || n.isParenthesisNode)) ok = false;
  });
  return ok;
}

/** Steps are an extra: a bug in them must never break the row. */
export function safeSteps(make: () => Step[] | null): Step[] | null {
  try { return make(); } catch { return null; }
}
