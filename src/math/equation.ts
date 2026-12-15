import type { MathNode } from 'mathjs';
import { compileFn, H, math, type Scope } from './compile';
import { exactRoots, rationalForm, type Exact, type Poly } from './exact';
import { condTexts, constValue, dependsOn, domainCheck, domainConds, type CondText } from './domain';
import { roots as gridRoots } from './solve';
import type { Fn1 } from './types';

/** One end of an interval of solutions: `open` when the end itself is not a solution, `approx` when x is rounded. */
export interface IntervalEnd { x: number; open: boolean; approx: boolean }

/** What Solve found for one equation in one unknown. */
export type Solution =
  /**
   * `certain`: the list is complete (exact or inverted), with `exact` forms for polynomial roots. Otherwise it is
   * what a numeric search found: `complete` when the search was dense enough everywhere in |x| ≤ OUTER, and
   * `reach` how far out it was (OUTER, or where an oscillation made the samples too coarse to trust).
   */
  | { kind: 'roots'; roots: number[]; certain: true; exact?: Exact[] }
  | { kind: 'roots'; roots: number[]; certain: false; complete: boolean; reach: number }
  /** An identity: every real number that meets `conds` (`undefinedElsewhere`: and where both sides are defined). */
  | { kind: 'all'; conds: CondText[]; undefinedElsewhere: boolean }
  /** The equation holds on whole intervals (e.g. |x| = x): a sample of them, inside the searched range. */
  | { kind: 'intervals'; intervals: { lo: IntervalEnd; hi: IntervalEnd }[] }
  /** The search gave a result that cannot be trusted (thousands of zeros): nothing is claimed. */
  | { kind: 'unknown' };

/** Numeric search: a dense grid on [−INNER, INNER], then log-spaced samples out to ±OUTER and in towards 0. */
export const INNER = 100;
export const OUTER = 1e6;
const GRID_N = 40000, GRID_STEP = (2 * INNER) / GRID_N;
/** Sign changes fewer than this many samples apart: the samples are too coarse to be sure no root was skipped. */
const MIN_GAP = 4;

type N = MathNode & Record<string, any>;
const unwrap = (n: N): N => (n.isParenthesisNode ? unwrap(n.content) : n);
const ok = Number.isFinite;

/**
 * Solve lhs = rhs for v. Order: polynomials exactly (with the domain of the original equation), then
 * equations that can be inverted step by step (ln(x) = 6, √x = 20), then a numeric search that never
 * claims more than it searched. Every root is checked against the original, uncancelled equation.
 */
export function solveEquation(lhs: MathNode, rhs: MathNode, v: string, scope: Scope): Solution {
  const diff = new math.OperatorNode('-', 'subtract', [lhs, new math.ParenthesisNode(rhs)]) as MathNode;
  const f = compileFn(diff, [v], scope) as Fn1;
  const L = compileFn(lhs, [v], scope) as Fn1, R = compileFn(rhs, [v], scope) as Fn1;
  const conds = domainConds(diff, v, scope);
  const inDomain = domainCheck(conds, v, scope);
  const scale = (x: number) => Math.max(1, Math.abs(L(x)), Math.abs(R(x)), Math.abs(x));
  /** Size of the two sides, for comparing them: no floor, so e^(−x²) = 0 is not "true to rounding". */
  const size = (x: number) => Math.max(Math.abs(L(x)), Math.abs(R(x)));
  /** x solves the original equation: both sides defined and equal (to rounding). */
  const solves = (x: number, tol = 1e-9) => ok(x) && ok(f(x)) && Math.abs(f(x)) <= tol * scale(x) && inDomain(x);

  // 1. polynomial and rational equations: exact roots of the numerator, checked against the original equation
  const c = numerator(diff, v, scope);
  if (c && c.length === 0) return identity(diff, conds, v, scope, f);
  if (c && c.length === 1) return { kind: 'roots', roots: [], certain: true };
  if (c) {
    const r = exactRoots(c);
    if (r.complete) {
      const kept = r.roots.filter((e) => solves(e.value));
      return { kind: 'roots', roots: kept.map((e) => e.value), certain: true, exact: kept };
    }
  }

  // 2. one side constant, the other a chain of invertible steps
  const inv = !dependsOn(rhs, v) ? invertAt(lhs, rhs, v, scope) : !dependsOn(lhs, v) ? invertAt(rhs, lhs, v, scope) : null;
  if (inv) return { kind: 'roots', roots: dedupe(inv.filter((x) => solves(x)), f), certain: true };

  // 3. numeric
  if (looksLikeIdentity(f, size)) return identity(diff, conds, v, scope, f);
  const runs = zeroRuns(f);
  if (runs.length) return { kind: 'intervals', intervals: runs };
  const grid = gridRoots(f, -INNER, INNER, GRID_N);
  const outer = outerRoots(f);
  const found = [...grid, ...outer.roots];
  if (found.length > 2000) return { kind: 'unknown' };
  // roots closer together than a few grid steps: the grid is too coarse there to have seen every root
  const gridOk = grid.every((x, i) => i === 0 || x - grid[i - 1] > MIN_GAP * GRID_STEP);
  // numeric roots next to an excluded point (a hole such as (x² − 1)/(x − 1) at 1) are that point
  return {
    kind: 'roots', roots: dedupe(found.filter((x) => solves(x, 1e-6) && inDomain(x, 1e-6)), f), certain: false,
    complete: gridOk && outer.complete && !hasStep(diff), reach: gridOk ? outer.reach : 0,
  };
}

/** Functions that jump: floor, ceil, round, sign, mod. */
const STEP = new Set(['floor', 'ceil', 'round', 'fix', 'sign', 'sgn', 'mod']);

/**
 * An equation with a step function can hold at points where it does not change sign (floor(x) = x is 0 at each
 * integer and negative in between), which a sign-change search finds only where a sample happens to land on one.
 * So a list it found is never complete: floor(x) = x has every integer as a solution, not the 201 in [−100, 100].
 */
function hasStep(node: MathNode): boolean {
  let found = false;
  node.traverse((n: any) => { if (n.isFunctionNode && STEP.has(n.fn?.name)) found = true; });
  return found;
}

/** Functions with holes of their own (tan at π/2) or unknown to the conditions (user functions). */
const PARTIAL = new Set(['tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'arcsin', 'arccos', 'acosh', 'atanh', 'gamma', 'factorial', 'mod']);

/**
 * Coefficients (ascending) of the numerator of `node` written as one fraction p(v)/q(v), or null when it is
 * not a rational function with rational coefficients (or too large to expand). Names with numeric values in
 * scope (sliders) are substituted. The zeros of q that this may add are removed by the domain check.
 */
function numerator(node: MathNode, v: string, scope: Scope): Poly | null {
  return rationalForm(node, v, scope)?.num ?? null;
}

function identity(diff: MathNode, conds: ReturnType<typeof domainConds>, v: string, scope: Scope, f: Fn1): Solution {
  const texts = condTexts(conds, v, scope);
  // the equation may be undefined at points that no condition describes
  let undefinedElsewhere = false;
  diff.traverse((n: any) => {
    if (n.isFunctionNode && (PARTIAL.has(n.fn.name) || typeof scope[n.fn.name] === 'function')) undefinedElsewhere = true;
    if (n.isOperatorNode && n.fn === 'pow' && dependsOn(n.args[1], v)) undefinedElsewhere = true;
  });
  const inDomain = domainCheck(conds, v, scope);
  for (const x of samples()) if (inDomain(x) && !ok(f(x))) { undefinedElsewhere = true; break; }
  return { kind: 'all', conds: texts, undefinedElsewhere };
}

// ---------- inverting f(u) = c step by step ----------

const LOGS = new Set(['ln', 'log', 'log10', 'lg', 'log2']);

function invertAt(side: MathNode, other: MathNode, v: string, scope: Scope): number[] | null {
  const c = constValue(other, scope);
  if (c === null) return null;
  try { return invert(side as N, c, v, scope); } catch { return null; }
}

/** Every real u with node(u) = c, or null when the form is not one handled here (then nothing is claimed). */
function invert(raw: N, c: number, v: string, scope: Scope): number[] | null {
  const n = unwrap(raw);
  if (!ok(c)) return null;
  if (n.isSymbolNode && n.name === v) return [c];
  const both = (a: number[] | null, b: number[] | null) => (a && b ? [...a, ...b] : null);
  if (n.isOperatorNode && n.args.length === 1) {
    if (n.fn === 'unaryMinus') return invert(n.args[0], -c, v, scope);
    if (n.fn === 'unaryPlus') return invert(n.args[0], c, v, scope);
    return null;
  }
  if (n.isOperatorNode && n.args.length === 2) {
    const [a, b] = n.args as N[];
    const da = dependsOn(a, v), db = dependsOn(b, v);
    if (da === db) return null;
    const u = da ? a : b;
    const k = constValue(da ? b : a, scope);
    if (k === null) return null;
    switch (n.fn) {
      case 'add': return invert(u, c - k, v, scope);
      case 'subtract': return da ? invert(u, c + k, v, scope) : invert(u, k - c, v, scope);
      case 'multiply': return k === 0 ? null : invert(u, c / k, v, scope);
      case 'divide':
        if (da) return k === 0 ? null : invert(u, c * k, v, scope);
        // k / u = c
        if (c === 0) return k === 0 ? null : [];
        return k === 0 ? [] : invert(u, k / c, v, scope);
      case 'pow':
        if (da) return invertPow(u, k, c, v, scope);
        // k^u = c
        if (!(k > 0) || k === 1) return null;
        return c > 0 ? invert(u, Math.log(c) / Math.log(k), v, scope) : [];
      default: return null;
    }
  }
  if (n.isFunctionNode) {
    const name = n.fn.name as string;
    const args = n.args as N[];
    const dep = args.map((a) => dependsOn(a, v));
    if (dep.filter(Boolean).length !== 1 || !dep[0]) return null;
    const u = args[0];
    if (args.length === 1) {
      switch (name) {
        case 'sqrt': return c < 0 ? [] : invert(u, c * c, v, scope);
        case 'cbrt': return invert(u, c * c * c, v, scope);
        case 'exp': return c > 0 ? invert(u, Math.log(c), v, scope) : [];
        case 'abs': return c < 0 ? [] : c === 0 ? invert(u, 0, v, scope) : both(invert(u, c, v, scope), invert(u, -c, v, scope));
      }
    }
    if (LOGS.has(name) && args.length <= 2) {
      // log_b(u) = c  ⇔  u = b^c; the base is read from the app's own function: log_b(e) = 1/ln b
      const atE = compileFn(new math.FunctionNode(n.fn, [new math.ConstantNode(Math.E), ...args.slice(1)]) as MathNode, [], scope)();
      if (!ok(atE) || atE === 0) return null;
      return invert(u, Math.exp(c / atE), v, scope);
    }
    if (name === 'nthRoot') {
      const k = args[1] ? constValue(args[1], scope) : 2;
      return k === null || k === 0 ? null : invertPow(u, 1 / k, c, v, scope);
    }
    return null;
  }
  return null;
}

/** u^k = c with the app's real power (x^(1/3) of a negative number is real). */
function invertPow(u: N, k: number, c: number, v: string, scope: Scope): number[] | null {
  if (k === 0) return null;
  if (k < 0) { if (c === 0) return []; c = 1 / c; k = -k; }
  const parity = H.pow(-1, k); // NaN: needs u ≥ 0; 1: even; −1: odd
  const r = Math.pow(Math.abs(c), 1 / k);
  if (parity === -1) return invert(u, Math.sign(c) * r, v, scope);
  if (c < 0) return [];
  if (c === 0) return invert(u, 0, v, scope);
  if (Number.isNaN(parity)) return invert(u, r, v, scope);
  if (parity !== 1) return null;
  const p = invert(u, r, v, scope), q = invert(u, -r, v, scope);
  return p && q ? [...p, ...q] : null;
}

// ---------- numeric ----------

/** Fixed pseudo-random points in [−INNER, INNER] (and a few small ones), so results do not change from run to run. */
function samples(): number[] {
  let s = 2463534242;
  const out: number[] = [0.5, -0.7, 1.3, -2.1, 3.4, -5.9, 7.9];
  for (let i = 0; i < 64; i++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    out.push(((s >>> 0) / 4294967296) * 2 * INNER - INNER);
  }
  return out;
}

/** Both sides agree (to rounding) at every sampled point where they are defined: x = x, sin²x + cos²x = 1. */
function looksLikeIdentity(f: Fn1, size: (x: number) => number): boolean {
  let defined = 0;
  for (const x of samples()) {
    const y = f(x);
    if (!ok(y)) continue;
    if (y !== 0 && Math.abs(y) > 1e-11 * size(x)) return false;
    defined++;
  }
  return defined >= 16;
}

/**
 * Runs of the grid where the equation holds exactly (|x| = x on x ≥ 0, floor(x) = 2 on [2, 3)). A run that
 * fades in from tiny values is floating-point underflow (e^(−x²) = 0 for |x| > 27), not a solution. Each end
 * inside the grid is refined by bisection, so floor(x) = 2 ends at 3 (open), not at the last sample 2.995.
 */
function zeroRuns(f: Fn1): { lo: IntervalEnd; hi: IntervalEnd }[] {
  const n = GRID_N, h = GRID_STEP;
  const at = (i: number) => -INNER + i * h;
  const out: { lo: IntervalEnd; hi: IntervalEnd }[] = [];
  let start = -1, len = 0, before = NaN;
  const real = (y: number) => !ok(y) || Math.abs(y) > 1e-200;
  for (let i = 0; i <= n + 1; i++) {
    const x = at(i);
    const y = i <= n ? f(x) : NaN;
    if (y === 0) { if (!len) { start = i; before = i ? f(x - h) : NaN; } len++; continue; }
    if (len >= 8 && real(before) && real(y)) {
      const end = start + len - 1;
      out.push({
        lo: start === 0 ? { x: -INNER, open: false, approx: false } : edge(f, at(start - 1), at(start)),
        hi: end === n ? { x: INNER, open: false, approx: false } : edge(f, at(end + 1), at(end)),
      });
    }
    len = 0;
  }
  return out;
}

/**
 * The boundary between a point outside the solution set (`out`) and one inside (`inn`), by bisection down to
 * neighbouring floats. A round number there is the true end: closed when it solves the equation, open when not;
 * otherwise the end is only known to rounding (≈√2 for floor(x²) = 2).
 */
function edge(f: Fn1, out: number, inn: number): IntervalEnd {
  for (let i = 0; i < 200; i++) {
    const m = (out + inn) / 2;
    if (m === out || m === inn) break;
    if (f(m) === 0) inn = m; else out = m;
  }
  // a round number (≤ 10 significant digits) within a few ulps of the boundary is the boundary
  const near = (c: number, x: number) => Math.abs(c - x) <= 8 * Number.EPSILON * Math.abs(c) + 1e-300;
  for (const x of [inn, out]) {
    const c = Number(x.toPrecision(10));
    if (near(c, inn) || near(c, out)) return { x: c, open: f(c) !== 0, approx: false };
  }
  return { x: inn, open: false, approx: true };
}

/**
 * Sign changes beyond the dense grid: log-spaced out to ±OUTER (ln x = 6 at 403.4) and in towards 0
 * (ln x = −9 at 0.0001). Where sign changes come closer than MIN_GAP samples (sin x past 100, sin(x/1000)
 * past ~45000) the samples are too coarse to see every root, so the scan stops there: the roots before that
 * point are kept, and the search is reported as not complete (`reach`: how far out it got) instead of
 * pretending that the rest was searched.
 */
function outerRoots(f: Fn1): { roots: number[]; complete: boolean; reach: number } {
  const out: number[] = [];
  let complete = true, reach = OUTER;
  for (const s of [1, -1]) {
    const g = (x: number) => f(s * x);
    /** Scans from → to; returns null when it got to `to`, or the point where the samples became too coarse. */
    const scan = (from: number, to: number, steps: number): number | null => {
      const r = Math.pow(to / from, 1 / steps);
      let x0 = from, f0 = g(x0), last = -Infinity;
      for (let i = 1; i <= steps; i++) {
        const x1 = i === steps ? to : from * Math.pow(r, i), f1 = g(x1);
        if (ok(f0) && ok(f1) && f1 !== 0 && (f0 === 0 || Math.sign(f0) !== Math.sign(f1))) {
          if (i - last < MIN_GAP) return x0;
          last = i;
          if (f0 === 0) out.push(s * x0);
          else {
            const x = x0 < x1 ? bisect(g, x0, x1, f0) : bisect(g, x1, x0, f1);
            // a sign change through a pole is not a root
            if (ok(x) && Math.abs(g(x)) < 1e-6 * Math.max(1, Math.abs(f0), Math.abs(f1))) out.push(s * x);
          }
        }
        x0 = x1; f0 = f1;
      }
      return null;
    };
    const stop = scan(INNER, OUTER, 1200);
    if (stop !== null) { complete = false; reach = Math.min(reach, stop); }
    // towards 0 the other way round, so that an oscillation like sin(1/x) stops the scan where it starts
    if (scan(0.01, 1e-12, 600) !== null) complete = false;
  }
  return { roots: out, complete, reach };
}

function bisect(f: Fn1, a: number, b: number, fa: number): number {
  for (let i = 0; i < 200 && b - a > 0; i++) {
    const m = (a + b) / 2;
    if (m === a || m === b) break;
    const fm = f(m);
    if (!ok(fm)) return NaN;
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
}

/**
 * Sorted, without repeats, and with rounding noise removed: 7.999999999999998 becomes 8 when 8 solves the
 * equation at least as well. Both tests are relative, so the tiny roots of x² = 10⁻²⁰ (±10⁻¹⁰) stay two
 * non-zero roots instead of collapsing into x = 0.
 */
function dedupe(xs: number[], f: Fn1): number[] {
  const snap = (x: number) => {
    const k = Math.round(x);
    return k !== x && Math.abs(x - k) < 1e-9 * Math.max(1, Math.abs(x)) && Math.abs(f(k)) <= Math.abs(f(x)) ? k : x;
  };
  const out: number[] = [];
  for (const x of xs.map(snap).sort((p, q) => p - q)) {
    const last = out[out.length - 1];
    if (!out.length || Math.abs(x - last) > 1e-9 * Math.max(Math.abs(x), Math.abs(last))) out.push(x);
  }
  return out;
}
