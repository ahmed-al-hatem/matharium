import type { Fn1 } from './types';

/**
 * Definite integrals that are safe with improper cases.
 *
 * The interval is split at the endpoints and at every point where the integrand has a pole, a jump or an
 * undefined value (found by sampling and then narrowed down). Each split point is classified from both
 * sides by how fast |f| grows towards it: |f| ~ C·d^(−p) is integrable for p < 1 and diverges for p ≥ 1.
 * Pieces are integrated with tanh-sinh (double exponential) quadrature, which never evaluates f at the
 * ends of a piece and copes with integrable end singularities such as 1/√x and ln x.
 *
 * A growth exponent proves divergence only for an integrand of one sign that grows at least like 1/d: so the
 * status is 'unknown' rather than a guess when the exponent is just below 1 (x^(−0.99) converges), when f
 * changes sign near the point (sin(1/x)/x converges), when the quadrature does not settle, or when the work
 * limit is reached (the graph re-evaluates on every edit and slider step, so this must stay fast).
 */
export type IntegralStatus = 'ok' | 'diverges' | 'unknown' | 'undefined';

export interface DefiniteIntegral {
  /** The value when status is 'ok'; ±Infinity for a divergence of one sign; otherwise NaN. */
  value: number;
  status: IntegralStatus;
  /** For 'diverges' and 'unknown': the points (ends or split points) where it diverges or could not be decided. */
  at?: number[];
  /** 'work': 'unknown' because the work limit was reached (e.g. |sin 500x| over [0, 100]), not because of growth. */
  reason?: 'work';
  /**
   * Set with reason 'work' when it was the time limit that stopped the integral (not the evaluation limit): a longer
   * limit may give the value (see PRECISE_MS).
   */
  timedOut?: true;
}

const finite = Number.isFinite;

/** Points per sampling pass when looking for poles and jumps. */
const SAMPLES = 2000;
/** At most this many split points (poles, jumps, sharp peaks). */
const MAX_BREAKS = 400;
/** Growth exponent at or below which an end singularity is integrable. */
const CONVERGE = 0.9;
/**
 * A growth exponent this close to 1 (or above 1) means divergence. The fitted exponent of a true pole such as
 * tan x at π/2 is 1 to within about 1e-6 (the pole is located only to the nearest number); at 0, where the
 * distances go down to 1e-280, it is exact. Anything between CONVERGE and this is 'unknown'.
 */
const ONE_TOL = (c: number) => (c === 0 ? 1e-9 : 1e-5);
/** Work limit for one integral: function evaluations, milliseconds and quadrature pieces. */
export const MAX_EVALS = 1_000_000;
const MAX_MS = 150;
const MAX_LEAVES = 4000;
let maxMs = MAX_MS;
/**
 * The time limit of "Compute more precisely": an integral cut off by the default limit is computed again with this
 * one, only when the user asks (the graph re-evaluates on every edit, so the default must stay short).
 */
export const PRECISE_MS = 2000;

/**
 * Sets the default time limit of an integral in milliseconds (150 unless changed) and returns the previous one. The
 * evaluation and piece limits stay as they are. Tests that check a value use a long limit, because the time an
 * integral takes depends on the machine (a CI runner with coverage is several times slower).
 */
export function setIntegralTimeLimit(ms: number): number {
  const old = maxMs;
  maxMs = ms;
  return old;
}

/** Thrown inside the integral when the work limit is reached; turned into status 'unknown'. */
class OutOfBudget extends Error {
  constructor(public time: boolean) { super(time ? 'time limit' : 'evaluation limit'); }
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

type Side = { kind: 'ok'; p: number } | { kind: 'diverges'; sign: number } | { kind: 'unknown' } | { kind: 'undefined' };

/**
 * A point found by narrowing [lo, hi] that is extremely close to 0 is taken as 0 when f is no smaller (or not a
 * number) there: halving cannot reach 0 through the tiny numbers next to it (a pole of 1/x² at 0 was found at
 * −8e−38, and 1/x² is bounded there).
 */
function snap(f: Fn1, x: number, lo: number, hi: number): number {
  if (!(lo < 0 && hi > 0) || Math.abs(x) > 1e-12 * (hi - lo)) return x;
  const f0 = f(0);
  return !finite(f0) || Math.abs(f0) >= Math.abs(f(x)) ? 0 : x;
}

/** The point in [lo, hi] where |f| is largest (ternary search; finds a pole inside a bracket). */
function peak(f: Fn1, lo: number, hi: number): number {
  const g = (x: number) => { const y = Math.abs(f(x)); return Number.isNaN(y) ? -1 : y; };
  const [lo0, hi0] = [lo, hi];
  for (let i = 0; i < 200; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (!(m1 > lo) || !(m2 < hi) || !(m1 < m2)) break;
    const g1 = g(m1), g2 = g(m2);
    if (g1 === Infinity) return m1;
    if (g2 === Infinity) return m2;
    if (g1 < g2) lo = m1; else hi = m2;
  }
  return snap(f, (lo + hi) / 2, lo0, hi0);
}

/** The point in [lo, hi] where f changes the most (bisection; finds a jump inside a bracket). */
function jump(f: Fn1, lo: number, hi: number): number {
  const [lo0, hi0] = [lo, hi];
  let flo = f(lo), fhi = f(hi);
  for (let i = 0; i < 200; i++) {
    const m = lo + (hi - lo) / 2;
    if (!(m > lo && m < hi)) break;
    const fm = f(m);
    if (!finite(fm)) return m;
    if (Math.abs(fm - flo) >= Math.abs(fhi - fm)) { hi = m; fhi = fm; } else { lo = m; flo = fm; }
  }
  return snap(f, hi, lo0, hi0);
}

/** The point in [lo, hi] where the slope of f changes (keeps the half that is least like a straight line). */
function kink(f: Fn1, lo: number, hi: number): number {
  const bend = (l: number, r: number) => Math.abs(f((l + r) / 2) - (f(l) + f(r)) / 2);
  const [lo0, hi0] = [lo, hi];
  for (let i = 0; i < 200; i++) {
    const m = lo + (hi - lo) / 2;
    if (!(m > lo && m < hi)) break;
    if (bend(lo, m) >= bend(m, hi)) hi = m; else lo = m;
  }
  return snap(f, hi, lo0, hi0);
}

/**
 * Candidate split points strictly inside (a, b), from one sampling pass, and the mean of |f| over the samples
 * (the scale that the accuracy of each piece is measured against).
 */
function breakpoints(f: Fn1, a: number, b: number): { pts: number[]; mean: number } | 'undefined' | 'overflow' {
  const n = SAMPLES, xs: number[] = [], ys: number[] = [];
  for (let i = 0; i <= n; i++) { const x = i === n ? b : a + ((b - a) * i) / n; xs.push(x); ys.push(f(x)); }
  // candidates with their weight; only the strongest MAX_BREAKS are narrowed down (that costs evaluations)
  const out: { w: number; at: () => number }[] = [];
  for (let i = 1; i < n; i++) {
    if (!finite(ys[i])) {
      // undefined on a whole stretch (e.g. √x for x < 0), not just at one point; or too big for the number format
      if (!finite(ys[i - 1]) && i > 1) return Number.isNaN(ys[i]) && Number.isNaN(ys[i - 1]) ? 'undefined' : 'overflow';
      const x = xs[i];
      out.push({ w: Infinity, at: () => x });
    }
  }
  const d = (i: number) => (finite(ys[i]) && finite(ys[i + 1]) ? Math.abs(ys[i + 1] - ys[i]) : NaN);
  for (let i = 1; i < n; i++) {
    const [l, c, r] = [Math.abs(ys[i - 1]), Math.abs(ys[i]), Math.abs(ys[i + 1])];
    // a local maximum of |f|: a pole, an integrable spike or just a smooth peak (splitting there is harmless)
    if (finite(l) && finite(c) && finite(r) && c > l && c >= r && c > 0) {
      out.push({ w: c / Math.max(Math.min(l, r), 1e-300), at: () => peak(f, xs[i - 1], xs[i + 1]) });
    }
  }
  for (let i = 1; i < n - 1; i++) {
    // a kink (such as |x| at 0): the second difference spikes
    const s = (k: number) => (finite(ys[k - 1]) && finite(ys[k]) && finite(ys[k + 1]) ? Math.abs(ys[k + 1] - 2 * ys[k] + ys[k - 1]) : NaN);
    // a kink between two samples shows in two neighbouring second differences: compare with those two steps away
    const si = s(i), sl = i > 2 ? s(i - 2) : 0, sr = i < n - 3 ? s(i + 2) : 0;
    if (si > 3 * Math.max(finite(sl) ? sl : 0, finite(sr) ? sr : 0) && si > 1e-12 * (1 + Math.abs(ys[i]))) {
      out.push({ w: si / Math.max(sl || 0, sr || 0, 1e-300), at: () => kink(f, xs[i - 1], xs[i + 1]) });
    }
  }
  for (let i = 0; i < n; i++) {
    const di = d(i);
    if (!(di > 0)) continue;
    const dl = i > 0 ? d(i - 1) : 0, dr = i < n - 1 ? d(i + 1) : 0;
    // a jump: one step changes far more than its neighbours
    if (di > 3 * Math.max(finite(dl) ? dl : 0, finite(dr) ? dr : 0) && di > 1e-12 * (1 + Math.abs(ys[i]))) {
      out.push({ w: di / Math.max(dl || 0, dr || 0, 1e-300), at: () => jump(f, xs[i], xs[i + 1]) });
    }
  }
  let sum = 0, count = 0;
  for (const y of ys) if (finite(y)) { sum += Math.abs(y); count++; }
  const pts = out.sort((p, q) => q.w - p.w).slice(0, MAX_BREAKS).map((p) => p.at()).filter((x) => x > a && x < b);
  return { pts, mean: count ? sum / count : 0 };
}

type Decade = { ld: number; lm: number; y: number; pos: boolean; neg: boolean };

/** Growth exponent p (|f| ~ C·d^(−p)) over the last few decades of distance, or null when it cannot be fitted. */
function growth(pts: Decade[]): number | null {
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1], first = pts[Math.max(0, pts.length - 7)];
  if (!finite(last.lm) || !finite(first.lm)) return null;
  return -(last.lm - first.lm) / (last.ld - first.ld);
}

/**
 * How |f| behaves as x → c from one side (dir = +1: from the right, −1: from the left), within distance `room`.
 * The growth exponent p is fitted over the last few decades of distance that the number format can resolve.
 */
function side(f: Fn1, c: number, dir: 1 | -1, room: number): Side {
  // closest distance that still moves x away from c reliably
  const floor = Math.max(1e-11 * Math.abs(c), 1e-280);
  const tol = ONE_TOL(c);
  const pts: Decade[] = [];
  let allZero = true;
  for (let k = 0; k <= 40; k++) {
    const base = room * 10 ** -k;
    if (base < floor) break;
    let m = 0, y = 0, dm = base, pos = false, neg = false;
    for (const s of [1, 0.7, 0.45, 0.3]) {
      const x = c + dir * base * s;
      const dist = Math.abs(x - c);
      if (!(dist > 0)) continue;
      const v = f(x);
      if (Number.isNaN(v)) return { kind: 'undefined' };
      if (!finite(v)) {
        // ±∞ before reaching c: a pole if |f| was already growing at least like 1/d, otherwise (e^x near 710)
        // only a value too big for the number format
        const p = growth(pts);
        const recent = pts.slice(-7);
        const oneSign = !recent.some((q) => (v > 0 ? q.neg : q.pos));
        return p !== null && p >= 1 - tol && oneSign ? { kind: 'diverges', sign: Math.sign(v) } : { kind: 'unknown' };
      }
      if (v > 0) pos = true; else if (v < 0) neg = true;
      // the distance actually used (x is rounded), so the fit is not thrown off next to c ≠ 0
      if (Math.abs(v) >= m) { m = Math.abs(v); y = v; dm = dist; }
    }
    if (m > 0) allZero = false;
    pts.push({ ld: Math.log(dm), lm: Math.log(m), y, pos, neg });
  }
  if (allZero) return { kind: 'ok', p: 0 };
  // null: too few decades, or |f| reaches 0 near c; either way it is bounded there
  const p = growth(pts);
  if (p === null || p <= CONVERGE) return { kind: 'ok', p: Math.max(0, p ?? 0) };
  // f changes sign near c (sin(1/x)/x): a growing envelope does not prove divergence
  const recent = pts.slice(-7);
  if (recent.some((q) => q.pos) && recent.some((q) => q.neg)) return { kind: 'unknown' };
  if (p >= 1 - tol) return { kind: 'diverges', sign: Math.sign(pts[pts.length - 1].y) };
  // between: x^(−0.99) converges, 1/(x ln x) diverges, and both grow almost like 1/x
  return { kind: 'unknown' };
}

/**
 * Tanh-sinh quadrature on [p, q] (f is not evaluated at p or q). Returns the estimate, whether successive
 * levels agreed, and an estimate of the part of the integral lying closer to the ends than the last nodes.
 */
function tanhSinh(f: Fn1, p: number, q: number, pp: number, pq: number, mag: number, whole: number): { value: number; ok: boolean } {
  const L = q - p, half = L / 2;
  const term = (t: number): { v: number; off: number; fx: number } | null => {
    const u = (Math.PI / 2) * Math.sinh(Math.abs(t));
    const e = Math.exp(-2 * u);
    const off = (L * e) / (1 + e); // distance from the nearer end
    if (!(off > 0)) return null;
    const x = t < 0 ? p + off : q - off;
    if (x <= p || x >= q) return null;
    const w = ((Math.PI / 2) * Math.cosh(t) * half * 4 * e) / ((1 + e) * (1 + e));
    // next to an end the node is rounded to a representable x; scale f(x) back to the intended distance
    // with the end's growth exponent (|f| ~ C·d^(−p)), so 1/√(x − 1) keeps its accuracy near x = 1
    const actual = t < 0 ? x - p : q - x, pe = t < 0 ? pp : pq;
    const fx = f(x) * (pe > 0 && actual !== off ? (actual / off) ** pe : 1);
    return { v: w * fx, off, fx };
  };
  let sum = 0, prev = NaN, est = NaN, diff = NaN;
  // the node closest to each end, for the part of the integral beyond it
  const near = { l: { off: Infinity, fx: 0 }, r: { off: Infinity, fx: 0 } };
  const T = 6.5;
  for (let level = 0; level <= 8; level++) {
    const h = 2 ** -level;
    // level 0 takes every multiple of 1; later levels add only the odd multiples of h
    const step = level === 0 ? 1 : 2;
    const start = level === 0 ? 0 : 1;
    let bad = false;
    for (let k = start; k * h <= T; k += step) {
      for (const t of k === 0 ? [0] : [k * h, -k * h]) {
        const r = term(t);
        if (!r) continue;
        if (!finite(r.fx)) { bad = true; continue; }
        sum += r.v;
        const n = t < 0 ? near.l : near.r;
        if (r.off < n.off) { n.off = r.off; n.fx = r.fx; }
      }
    }
    if (bad) return { value: NaN, ok: false };
    prev = est;
    est = sum * h;
    const scale = Math.max(mag, Math.abs(est)), d = Math.abs(est - prev);
    if (level >= 4 && d <= 1e-11 * scale) break;
    // the error of tanh-sinh roughly squares with each level; when it only shrinks by a constant factor there
    // is a kink or a fast oscillation inside, and the caller splits the piece rather than going on
    if (level >= 4 && d > 1e-6 * scale && d > 0.1 * diff) return { value: est, ok: false };
    diff = d;
  }
  // next to a singular end the rounding of x near the end limits the agreement between levels: measure such a
  // piece against the whole integral (there are only a few of them, so their errors cannot add up)
  const scale = Math.max(mag, Math.abs(est), pp > 0 || pq > 0 ? whole : 0);
  const converged = Math.abs(est - prev) <= 1e-8 * scale;
  // the part between an end and its closest node: ∫₀^d C·s^(−p) ds = f(d)·d/(1 − p)
  const tail = (near.l.off < Infinity ? (near.l.fx * near.l.off) / (1 - pp) : 0) + (near.r.off < Infinity ? (near.r.fx * near.r.off) / (1 - pq) : 0);
  // a tail that is not negligible next to the whole integral means the ends are too singular for this number
  // format (next to 1 the nodes cannot get closer than about 1e-16, so 1/√(x − 1) always leaves a tail ~1e-8)
  const ok = converged && Math.abs(tail) <= 1e-6 * Math.max(whole, Math.abs(est));
  return { value: est + tail, ok };
}

/** Tanh-sinh with bisection where it does not settle (e.g. a kink such as |x| inside the piece). */
function piece(f: Fn1, p: number, q: number, pp: number, pq: number, work: { leaves: number; mean: number; whole: number }, depth = 0): number {
  if (++work.leaves > MAX_LEAVES) throw new OutOfBudget(false);
  // accuracy is measured against the size of this piece's share of the integral (mean |f| times its width),
  // so the errors of many small pieces cannot add up to a visible error
  const r = tanhSinh(f, p, q, pp, pq, work.mean * (q - p), work.whole);
  if (r.ok) return r.value;
  if (depth >= 30 || !finite(r.value)) return NaN;
  const m = p + (q - p) / 2;
  return piece(f, p, m, pp, 0, work, depth + 1) + piece(f, m, q, 0, pq, work, depth + 1);
}

/** f with a limit on evaluations and time: past it, the integral gives up with status 'unknown'. */
function budgeted(f: Fn1, maxEvals: number, maxMs: number): Fn1 {
  let n = 0;
  const end = now() + maxMs;
  return (x) => {
    if (++n > maxEvals) throw new OutOfBudget(false);
    if ((n & 1023) === 0 && now() > end) throw new OutOfBudget(true);
    return f(x);
  };
}

/**
 * ∫ₐᵇ f(x) dx, as a proper or improper integral. The work is limited (by default MAX_EVALS evaluations of f
 * and 150 ms, see setIntegralTimeLimit); past the limit the status is 'unknown' with reason 'work', and with
 * timedOut when the time limit was the one reached.
 */
export function definiteIntegral(f: Fn1, a: number, b: number, limit: { maxEvals?: number; maxMs?: number } = {}): DefiniteIntegral {
  if (!finite(a) || !finite(b)) return { value: NaN, status: 'unknown' };
  if (a === b) return { value: 0, status: 'ok' };
  const g = budgeted(f, limit.maxEvals ?? MAX_EVALS, limit.maxMs ?? maxMs);
  let r: DefiniteIntegral;
  try {
    r = integral(g, Math.min(a, b), Math.max(a, b));
  } catch (e) {
    if (e instanceof OutOfBudget) return e.time ? { value: NaN, status: 'unknown', reason: 'work', timedOut: true } : { value: NaN, status: 'unknown', reason: 'work' };
    throw e;
  }
  return a > b ? { ...r, value: r.value === 0 ? 0 : -r.value } : r;
}

function integral(f: Fn1, a: number, b: number): DefiniteIntegral {
  const inner = breakpoints(f, a, b);
  if (inner === 'undefined') return { value: NaN, status: 'undefined' };
  if (inner === 'overflow') return { value: NaN, status: 'unknown' };
  const pts = [a, ...inner.pts.sort((x, y) => x - y), b].filter((x, i, xs) => i === 0 || x > xs[i - 1]);
  // classify every piece end
  const ends: { left: Side; right: Side }[] = [];
  const signs = new Set<number>();
  const diverge = new Set<number>(), unknown = new Set<number>();
  for (let i = 0; i + 1 < pts.length; i++) {
    const room = (pts[i + 1] - pts[i]) / 2;
    const left = side(f, pts[i], 1, room), right = side(f, pts[i + 1], -1, room);
    for (const [s, c] of [[left, pts[i]], [right, pts[i + 1]]] as const) {
      if (s.kind === 'undefined') return { value: NaN, status: 'undefined' };
      if (s.kind === 'diverges') { signs.add(s.sign); diverge.add(c); }
      if (s.kind === 'unknown') unknown.add(c);
    }
    ends.push({ left, right });
  }
  // one side that diverges makes the integral diverge, even if another point could not be decided; the sign
  // is given only when everything else is finite (∞ − ∞ has no sign)
  if (diverge.size) return { value: signs.size === 1 && !signs.has(0) && !unknown.size ? [...signs][0] * Infinity : NaN, status: 'diverges', at: [...diverge] };
  if (unknown.size) return { value: NaN, status: 'unknown', at: [...unknown] };
  let total = 0;
  const work = { leaves: 0, mean: inner.mean, whole: inner.mean * (b - a) };
  for (let i = 0; i < ends.length; i++) {
    const { left, right } = ends[i];
    const v = piece(f, pts[i], pts[i + 1], left.kind === 'ok' ? left.p : 0, right.kind === 'ok' ? right.p : 0, work);
    if (!finite(v)) return { value: NaN, status: 'unknown' };
    total += v;
  }
  // the last digit or two of a sum of many terms are noise (∫₀^1e6 x dx gave 500000000000.00024)
  return { value: Number(total.toPrecision(15)), status: 'ok' };
}
