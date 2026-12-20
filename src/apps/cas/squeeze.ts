import type { MathNode } from 'mathjs';
import { compileFn, math, setAngleUnit } from '../../math/compile';

/**
 * Limits the engine (nerdamer) gives up on because of a factor that oscillates near the point, such as sin(1/x)
 * at 0:
 *
 * - squeeze: f = g·h with g → 0 and h bounded (|h| ≤ B) gives |f| ≤ B·|g| → 0, so x·sin(1/x) → 0 at 0;
 * - no limit: f = g·sin(u) or g·cos(u) with u → ±∞ on a side and g → L ≠ 0 there (L may be ±∞) has none: u takes
 *   every large value, so sin(u) is 1, −1 and 0 arbitrarily close to the point, and f keeps swinging between
 *   about L and −L (or ±∞ and 0). So sin(1/x) and (1/x)·sin(1/x) have no limit at 0.
 *
 * Every answer is confirmed numerically on each side, at points closer and closer to the point, before it is
 * given; when anything does not agree (a value that is not a real number, a bound that does not hold) the answer
 * is null: "could not be determined", never a guess.
 */

export type LimitSide = 'left' | 'right' | 'both';

export interface LimitPoint {
  /** The point as typed for the engine: a number, a constant such as pi, or ±Infinity. */
  at: string;
  /** Its value. */
  value: number;
}

/** The engine's one-sided limit of an expression at the point (for ±Infinity, side 'both'), as engine text, or null when it does not know. */
export type EngineLimit = (node: MathNode, side: LimitSide) => string | null;

export type BoundsLimit = { kind: 'zero' } | { kind: 'oscillates' };

/** The names of functions that never leave [−bound, bound] for a real argument. */
const BOUNDED: Record<string, number> = { sin: 1, cos: 1, tanh: 1, atan: Math.PI / 2, arctan: Math.PI / 2 };
const OSCILLATING = new Set(['sin', 'cos']);

const unwrap = (n: any): any => (n.isParenthesisNode ? unwrap(n.content) : n);

function hasVar(node: MathNode, v: string): boolean {
  let found = false;
  node.traverse((n: any) => { if (n.isSymbolNode && n.name === v) found = true; });
  return found;
}

/** The factors of a product: a·b/c → a, b, 1/c; −a → −1, a. */
function factorsOf(raw: MathNode): MathNode[] {
  const n = unwrap(raw);
  if (n.isOperatorNode && n.fn === 'multiply' && n.args.length === 2) return [...factorsOf(n.args[0]), ...factorsOf(n.args[1])];
  if (n.isOperatorNode && n.fn === 'divide') {
    return [...factorsOf(n.args[0]), new math.OperatorNode('/', 'divide', [new math.ConstantNode(1), n.args[1]]) as MathNode];
  }
  if (n.isOperatorNode && n.fn === 'unaryMinus') return [new math.ConstantNode(-1) as MathNode, ...factorsOf(n.args[0])];
  return [n];
}

/** B with |node| ≤ B wherever node is a real number, or null when it may be unbounded near the point. */
function boundOf(raw: MathNode, v: string): number | null {
  const n = unwrap(raw);
  if (!hasVar(n, v)) {
    try {
      const c = n.evaluate();
      return typeof c === 'number' && Number.isFinite(c) ? Math.abs(c) : null;
    } catch { return null; }
  }
  if (n.isFunctionNode && n.args.length === 1 && BOUNDED[n.fn.name] !== undefined) return BOUNDED[n.fn.name];
  if (n.isOperatorNode) {
    const b = (n.args as MathNode[]).map((a) => boundOf(a, v));
    if (n.fn === 'unaryMinus' || n.fn === 'unaryPlus') return b[0];
    if (b.some((x) => x === null)) {
      if (n.fn !== 'pow') return null;
    }
    switch (n.fn) {
      case 'add': case 'subtract': return b[0]! + b[1]!;
      case 'multiply': return b[0]! * b[1]!;
      case 'pow': {
        let k: unknown;
        try { k = n.args[1].evaluate(); } catch { return null; }
        return b[0] !== null && typeof k === 'number' && Number.isInteger(k) && k >= 0 ? b[0] ** k : null;
      }
    }
  }
  return null;
}

/** A value of the engine's limit text: a number, ±Infinity, or null. */
function limitValue(s: string | null): number | null {
  if (s === null) return null;
  try {
    const r = math.evaluate(s.replace(/\bInf\b/g, 'Infinity'));
    return typeof r === 'number' && !Number.isNaN(r) ? r : null;
  } catch { return null; }
}

const product = (fs: MathNode[]): MathNode => (fs.length ? fs.reduce((a, b) => new math.OperatorNode('*', 'multiply', [a, b]) as MathNode) : new math.ConstantNode(1) as MathNode);

/** Points approaching the point from one side, farthest first: 10^-3 … 10^-9 away (10^3 … 10^9 for ±∞). */
function approach(p: LimitPoint, side: LimitSide, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = 3 + (6 * i) / (count - 1); // from 3 to 9
    const step = 10 ** t * (1 + 0.37 * ((i * 7) % 5) / 5);
    if (p.value === Infinity) out.push(step);
    else if (p.value === -Infinity) out.push(-step);
    else out.push(p.value + (side === 'left' ? -1 : 1) / step);
  }
  return out;
}

const compile = (n: MathNode, v: string) => {
  setAngleUnit('rad');
  return compileFn(n, [v], {}) as (x: number) => number;
};

/**
 * The limit of `node` in `v` at the point when an oscillating bounded factor decides it: zero by the squeeze
 * theorem, or none because the function oscillates. Null in every other case (the caller keeps "could not be
 * determined").
 */
export function limitByBounds(node: MathNode, v: string, p: LimitPoint, engineLimit: EngineLimit): BoundsLimit | null {
  if (Number.isNaN(p.value)) return null;
  const sides: LimitSide[] = Number.isFinite(p.value) ? ['left', 'right'] : ['both'];
  let f: (x: number) => number;
  try { f = compile(node, v); } catch { return null; }
  const factors = factorsOf(node);
  let zeroSides = 0;
  for (const side of sides) {
    // a factor whose limit the engine knows on this side is tame; the others must be bounded
    const tame: MathNode[] = [], wild: MathNode[] = [];
    for (const fa of factors) (!hasVar(fa, v) || limitValue(engineLimit(fa, side)) !== null ? tame : wild).push(fa);
    if (!wild.length) return null;
    const bounds = wild.map((w) => boundOf(w, v));
    if (bounds.some((b) => b === null)) return null;
    const g = product(tame);
    const L = hasVar(g, v) ? limitValue(engineLimit(g, side)) : limitValue(g.toString());
    if (L === null) return null;
    let gf: (x: number) => number;
    try { gf = compile(g, v); } catch { return null; }
    if (L === 0) {
      if (!squeezeHolds(f, gf, bounds.reduce((a, b) => a! * b!, 1)!, approach(p, side, 21))) return null;
      zeroSides++;
      continue;
    }
    // g → L ≠ 0 times sin(u) or cos(u) with u → ±∞: no limit, if the values do swing
    const osc = unwrap(wild[0]);
    if (wild.length !== 1 || !(osc.isFunctionNode && OSCILLATING.has(osc.fn.name) && osc.args.length === 1)) return null;
    const u = osc.args[0] as MathNode;
    const U = limitValue(engineLimit(u, side));
    if (U === null || Number.isFinite(U)) return null;
    const swing = Number.isFinite(L) ? Math.min(Math.abs(L), 1) / 2 : 1;
    if (swings(f, approach(p, side, 3000), swing)) return { kind: 'oscillates' };
    return null;
  }
  return zeroSides === sides.length ? { kind: 'zero' } : null;
}

/** |f| ≤ B·|g| at every point, all values real, and g small at the closest points: what the squeeze needs. */
function squeezeHolds(f: (x: number) => number, g: (x: number) => number, B: number, xs: number[]): boolean {
  for (const x of xs) {
    const fx = f(x), gx = g(x);
    if (!Number.isFinite(fx) || !Number.isFinite(gx)) return false;
    if (Math.abs(fx) > B * Math.abs(gx) * (1 + 1e-9) + 1e-300) return false;
  }
  return xs.slice(-3).every((x) => Math.abs(g(x)) < 1e-3);
}

/** f takes values above `swing` and below −`swing` at the points, all real: it oscillates. */
function swings(f: (x: number) => number, xs: number[], swing: number): boolean {
  let hi = -Infinity, lo = Infinity;
  for (const x of xs) {
    const fx = f(x);
    if (Number.isNaN(fx)) return false;
    hi = Math.max(hi, fx); lo = Math.min(lo, fx);
  }
  // both signs again among the closest points: it keeps oscillating, it does not settle down
  const near = xs.slice(-xs.length / 3).map(f);
  return hi > swing && lo < -swing && Math.max(...near) > swing && Math.min(...near) < -swing;
}
