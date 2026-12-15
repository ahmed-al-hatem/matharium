import type { MathNode } from 'mathjs';
import { compileFn, H, math, type Scope } from './compile';
import { exactRoots, rat, trim, type Fraction, type Poly } from './exact';
import { condTexts, constValue, dependsOn, domainCheck, domainConds, type CondText } from './domain';
import { roots as gridRoots } from './solve';
import type { Fn1 } from './types';

/** What Solve found for one equation in one unknown. */
export type Solution =
  /** `certain`: the list is complete (exact or inverted). Otherwise it is what a numeric search found. */
  | { kind: 'roots'; roots: number[]; certain: boolean }
  /** An identity: every real number that meets `conds` (`undefinedElsewhere`: and where both sides are defined). */
  | { kind: 'all'; conds: CondText[]; undefinedElsewhere: boolean }
  /** The equation holds on whole intervals (e.g. |x| = x): a sample of them, inside the searched range. */
  | { kind: 'intervals'; intervals: [number, number][] }
  /** The search gave a result that cannot be trusted (thousands of zeros): nothing is claimed. */
  | { kind: 'unknown' };

/** Numeric search: a dense grid on [−INNER, INNER], then log-spaced samples out to ±OUTER and in towards 0. */
export const INNER = 100;
export const OUTER = 1e6;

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
    if (r.complete) return { kind: 'roots', roots: r.roots.map((e) => e.value).filter((x) => solves(x)), certain: true };
  }

  // 2. one side constant, the other a chain of invertible steps
  const inv = !dependsOn(rhs, v) ? invertAt(lhs, rhs, v, scope) : !dependsOn(lhs, v) ? invertAt(rhs, lhs, v, scope) : null;
  if (inv) return { kind: 'roots', roots: dedupe(inv.filter((x) => solves(x))), certain: true };

  // 3. numeric
  if (looksLikeIdentity(f, size)) return identity(diff, conds, v, scope, f);
  const runs = zeroRuns(f);
  if (runs.length) return { kind: 'intervals', intervals: runs };
  const found = [...gridRoots(f, -INNER, INNER), ...outerRoots(f)];
  if (found.length > 2000) return { kind: 'unknown' };
  // numeric roots next to an excluded point (a hole such as (x² − 1)/(x − 1) at 1) are that point
  return { kind: 'roots', roots: dedupe(found.filter((x) => solves(x, 1e-6) && inDomain(x, 1e-6))), certain: false };
}

/** Functions with holes of their own (tan at π/2) or unknown to the conditions (user functions). */
const PARTIAL = new Set(['tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'arcsin', 'arccos', 'acosh', 'atanh', 'gamma', 'factorial', 'mod']);

/**
 * Coefficients (ascending) of the numerator of `node` written as one fraction p(v)/q(v), or null when it is
 * not a rational function with rational coefficients. Names with numeric values in scope (sliders) are substituted.
 */
function numerator(node: MathNode, v: string, scope: Scope): Poly | null {
  // functions of v and powers with v in the exponent are never rational (and rationalize is slow on them)
  let rational = true;
  node.traverse((n: any) => {
    if (n.isFunctionNode && n.args.some((a: MathNode) => dependsOn(a, v))) rational = false;
    if (n.isOperatorNode && n.fn === 'pow' && dependsOn(n.args[1], v)) rational = false;
  });
  if (!rational) return null;
  const sub = node.transform((n: any, path: string) =>
    n.isSymbolNode && path !== 'fn' && n.name !== v && typeof scope[n.name] === 'number' ? new math.ConstantNode(scope[n.name] as number) as MathNode : n);
  try {
    const r = math.rationalize(sub, {}, true) as unknown as { variables: string[]; coefficients: number[] };
    if (!r.variables.every((x) => x === v)) return null;
    const nums = r.variables.length ? r.coefficients : [sub.evaluate() as number];
    const fr = nums.map(rat);
    return fr.every((f) => f) ? trim(fr as Fraction[]) : null;
  } catch { return null; }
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
 * Runs of the grid where the equation holds exactly (|x| = x on x ≥ 0), as [start, end]. A run that
 * fades in from tiny values is floating-point underflow (e^(−x²) = 0 for |x| > 27), not a solution.
 */
function zeroRuns(f: Fn1): [number, number][] {
  const n = 40000, h = (2 * INNER) / n;
  const out: [number, number][] = [];
  let start = -1, len = 0, before = NaN;
  const real = (y: number) => !ok(y) || Math.abs(y) > 1e-200;
  for (let i = 0; i <= n + 1; i++) {
    const x = -INNER + i * h;
    const y = i <= n ? f(x) : NaN;
    if (y === 0) { if (!len) { start = i; before = i ? f(x - h) : NaN; } len++; continue; }
    if (len >= 8 && real(before) && real(y)) out.push([clean(-INNER + start * h), clean(-INNER + (start + len - 1) * h)]);
    len = 0;
  }
  return out;
}

const clean = (x: number) => (Math.abs(x - Math.round(x)) < 1e-9 ? Math.round(x) : x);

/**
 * Sign changes beyond the dense grid: log-spaced out to ±OUTER (ln x = 6 at 403.4) and in towards 0
 * (ln x = −9 at 0.0001). A side that changes sign too often (sin x) is left out rather than undersampled.
 */
function outerRoots(f: Fn1): number[] {
  const out: number[] = [];
  for (const s of [1, -1]) {
    const g = (x: number) => f(s * x);
    const scan = (from: number, to: number, steps: number, maxChanges: number) => {
      const r = Math.pow(to / from, 1 / steps);
      const found: number[] = [];
      let x0 = from, f0 = g(x0), changes = 0;
      for (let i = 1; i <= steps; i++) {
        const x1 = i === steps ? to : from * Math.pow(r, i), f1 = g(x1);
        if (ok(f0) && ok(f1) && f1 !== 0 && (f0 === 0 || Math.sign(f0) !== Math.sign(f1))) {
          changes++;
          if (f0 === 0) found.push(x0);
          else {
            const x = bisect(g, x0, x1, f0);
            // a sign change through a pole is not a root
            if (ok(x) && Math.abs(g(x)) < 1e-6 * Math.max(1, Math.abs(f0), Math.abs(f1))) found.push(x);
          }
        }
        x0 = x1; f0 = f1;
      }
      if (changes <= maxChanges) out.push(...found.map((x) => s * x));
    };
    scan(INNER, OUTER, 1200, 8);
    scan(1e-12, 0.01, 600, 8);
  }
  return out;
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

function dedupe(xs: number[]): number[] {
  const out: number[] = [];
  for (const x of xs.slice().sort((p, q) => p - q)) {
    if (!out.length || Math.abs(x - out[out.length - 1]) > 1e-6 * Math.max(1, Math.abs(x))) out.push(x);
  }
  return out.map(clean);
}
