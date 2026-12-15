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
 * When the growth rate is too close to the borderline p = 1 to decide, or the quadrature does not settle,
 * the status is 'unknown' rather than a guess.
 */
export type IntegralStatus = 'ok' | 'diverges' | 'unknown' | 'undefined';

export interface DefiniteIntegral {
  /** The value when status is 'ok'; ±Infinity for a divergence of one sign; otherwise NaN. */
  value: number;
  status: IntegralStatus;
}

const finite = Number.isFinite;

/** Points per sampling pass when looking for poles and jumps. */
const SAMPLES = 2000;
/** At most this many split points (poles, jumps, sharp peaks). */
const MAX_BREAKS = 120;
/** Growth exponents: at or above DIVERGE the integral diverges; at or below CONVERGE it converges. */
const DIVERGE = 0.99;
const CONVERGE = 0.9;

type Side = { kind: 'ok'; p: number } | { kind: 'diverges'; sign: number } | { kind: 'unknown' } | { kind: 'undefined' };

/** The point in [lo, hi] where |f| is largest (ternary search; finds a pole inside a bracket). */
function peak(f: Fn1, lo: number, hi: number): number {
  const g = (x: number) => { const y = Math.abs(f(x)); return Number.isNaN(y) ? -1 : y; };
  for (let i = 0; i < 200; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (!(m1 > lo) || !(m2 < hi) || !(m1 < m2)) break;
    const g1 = g(m1), g2 = g(m2);
    if (g1 === Infinity) return m1;
    if (g2 === Infinity) return m2;
    if (g1 < g2) lo = m1; else hi = m2;
  }
  return (lo + hi) / 2;
}

/** The point in [lo, hi] where f changes the most (bisection; finds a jump inside a bracket). */
function jump(f: Fn1, lo: number, hi: number): number {
  let flo = f(lo), fhi = f(hi);
  for (let i = 0; i < 200; i++) {
    const m = lo + (hi - lo) / 2;
    if (!(m > lo && m < hi)) break;
    const fm = f(m);
    if (!finite(fm)) return m;
    if (Math.abs(fm - flo) >= Math.abs(fhi - fm)) { hi = m; fhi = fm; } else { lo = m; flo = fm; }
  }
  return hi;
}

/** The point in [lo, hi] where the slope of f changes (keeps the half that is least like a straight line). */
function kink(f: Fn1, lo: number, hi: number): number {
  const bend = (l: number, r: number) => Math.abs(f((l + r) / 2) - (f(l) + f(r)) / 2);
  for (let i = 0; i < 200; i++) {
    const m = lo + (hi - lo) / 2;
    if (!(m > lo && m < hi)) break;
    if (bend(lo, m) >= bend(m, hi)) hi = m; else lo = m;
  }
  return hi;
}

/** Candidate split points strictly inside (a, b), from one sampling pass. */
function breakpoints(f: Fn1, a: number, b: number): number[] | 'undefined' | 'overflow' {
  const n = SAMPLES, xs: number[] = [], ys: number[] = [];
  for (let i = 0; i <= n; i++) { const x = i === n ? b : a + ((b - a) * i) / n; xs.push(x); ys.push(f(x)); }
  const out: { x: number; w: number }[] = [];
  for (let i = 1; i < n; i++) {
    if (!finite(ys[i])) {
      // undefined on a whole stretch (e.g. √x for x < 0), not just at one point; or too big for the number format
      if (!finite(ys[i - 1]) && i > 1) return Number.isNaN(ys[i]) && Number.isNaN(ys[i - 1]) ? 'undefined' : 'overflow';
      out.push({ x: xs[i], w: Infinity });
    }
  }
  const d = (i: number) => (finite(ys[i]) && finite(ys[i + 1]) ? Math.abs(ys[i + 1] - ys[i]) : NaN);
  for (let i = 1; i < n; i++) {
    const [l, c, r] = [Math.abs(ys[i - 1]), Math.abs(ys[i]), Math.abs(ys[i + 1])];
    // a local maximum of |f|: a pole, an integrable spike or just a smooth peak (splitting there is harmless)
    if (finite(l) && finite(c) && finite(r) && c > l && c >= r && c > 0) {
      out.push({ x: peak(f, xs[i - 1], xs[i + 1]), w: c / Math.max(Math.min(l, r), 1e-300) });
    }
  }
  for (let i = 1; i < n - 1; i++) {
    // a kink (such as |x| at 0): the second difference spikes
    const s = (k: number) => (finite(ys[k - 1]) && finite(ys[k]) && finite(ys[k + 1]) ? Math.abs(ys[k + 1] - 2 * ys[k] + ys[k - 1]) : NaN);
    // a kink between two samples shows in two neighbouring second differences: compare with those two steps away
    const si = s(i), sl = i > 2 ? s(i - 2) : 0, sr = i < n - 3 ? s(i + 2) : 0;
    if (si > 3 * Math.max(finite(sl) ? sl : 0, finite(sr) ? sr : 0) && si > 1e-12 * (1 + Math.abs(ys[i]))) {
      out.push({ x: kink(f, xs[i - 1], xs[i + 1]), w: si / Math.max(sl || 0, sr || 0, 1e-300) });
    }
  }
  for (let i = 0; i < n; i++) {
    const di = d(i);
    if (!(di > 0)) continue;
    const dl = i > 0 ? d(i - 1) : 0, dr = i < n - 1 ? d(i + 1) : 0;
    // a jump: one step changes far more than its neighbours
    if (di > 3 * Math.max(finite(dl) ? dl : 0, finite(dr) ? dr : 0) && di > 1e-12 * (1 + Math.abs(ys[i]))) {
      out.push({ x: jump(f, xs[i], xs[i + 1]), w: di / Math.max(dl || 0, dr || 0, 1e-300) });
    }
  }
  return out.sort((p, q) => q.w - p.w).slice(0, MAX_BREAKS).map((p) => p.x).filter((x) => x > a && x < b);
}

/**
 * How |f| behaves as x → c from one side (dir = +1: from the right, −1: from the left), within distance `room`.
 * The growth exponent p is fitted over the last few decades of distance that the number format can resolve.
 */
function side(f: Fn1, c: number, dir: 1 | -1, room: number): Side {
  // closest distance that still moves x away from c reliably
  const floor = Math.max(1e-11 * Math.abs(c), 1e-280);
  const pts: { ld: number; lm: number; y: number }[] = [];
  let allZero = true;
  for (let k = 0; k <= 40; k++) {
    const base = room * 10 ** -k;
    if (base < floor) break;
    let m = 0, y = 0;
    for (const s of [1, 0.7, 0.45, 0.3]) {
      const x = c + dir * base * s;
      const dist = Math.abs(x - c);
      if (!(dist > 0)) continue;
      const v = f(x);
      if (Number.isNaN(v)) return { kind: 'undefined' };
      if (!finite(v)) return { kind: 'diverges', sign: Math.sign(v) };
      if (Math.abs(v) >= m) { m = Math.abs(v); y = v; }
    }
    if (m > 0) allZero = false;
    pts.push({ ld: Math.log(base), lm: Math.log(m), y });
  }
  if (allZero || pts.length < 2) return { kind: 'ok', p: 0 };
  const last = pts[pts.length - 1];
  const first = pts[Math.max(0, pts.length - 7)];
  if (!finite(last.lm) || !finite(first.lm)) {
    // |f| reaches 0 near c: it is bounded there
    return { kind: 'ok', p: 0 };
  }
  const p = -(last.lm - first.lm) / (last.ld - first.ld);
  if (p >= DIVERGE) return { kind: 'diverges', sign: Math.sign(last.y) };
  if (p <= CONVERGE) return { kind: 'ok', p: Math.max(0, p) };
  return { kind: 'unknown' };
}

/**
 * Tanh-sinh quadrature on [p, q] (f is not evaluated at p or q). Returns the estimate, whether successive
 * levels agreed, and an estimate of the part of the integral lying closer to the ends than the last nodes.
 */
function tanhSinh(f: Fn1, p: number, q: number, pp: number, pq: number): { value: number; ok: boolean } {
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
  let sum = 0, prev = NaN, est = NaN;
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
    if (level >= 4 && Math.abs(est - prev) <= 1e-11 * Math.max(1, Math.abs(est))) break;
  }
  const converged = Math.abs(est - prev) <= 1e-8 * Math.max(1, Math.abs(est));
  // the part between an end and its closest node: ∫₀^d C·s^(−p) ds = f(d)·d/(1 − p)
  const tail = (near.l.off < Infinity ? (near.l.fx * near.l.off) / (1 - pp) : 0) + (near.r.off < Infinity ? (near.r.fx * near.r.off) / (1 - pq) : 0);
  // a tail that is not negligible means the ends are too singular for this number format
  const ok = converged && Math.abs(tail) <= 1e-6 * Math.max(1, Math.abs(est));
  return { value: est + tail, ok };
}

/** Tanh-sinh with bisection where it does not settle (e.g. a kink such as |x| inside the piece). */
function piece(f: Fn1, p: number, q: number, pp: number, pq: number, depth = 0): number {
  const r = tanhSinh(f, p, q, pp, pq);
  if (r.ok) return r.value;
  if (depth >= 10 || !finite(r.value)) return NaN;
  const m = p + (q - p) / 2;
  return piece(f, p, m, pp, 0, depth + 1) + piece(f, m, q, 0, pq, depth + 1);
}

/** ∫ₐᵇ f(x) dx, as a proper or improper integral. */
export function definiteIntegral(f: Fn1, a: number, b: number): DefiniteIntegral {
  if (!finite(a) || !finite(b)) return { value: NaN, status: 'unknown' };
  if (a === b) return { value: 0, status: 'ok' };
  if (a > b) {
    const r = definiteIntegral(f, b, a);
    return { value: r.value === 0 ? 0 : -r.value, status: r.status };
  }
  const inner = breakpoints(f, a, b);
  if (inner === 'undefined') return { value: NaN, status: 'undefined' };
  if (inner === 'overflow') return { value: NaN, status: 'unknown' };
  const pts = [a, ...inner.sort((x, y) => x - y), b].filter((x, i, xs) => i === 0 || x > xs[i - 1]);
  // classify every piece end
  const ends: { left: Side; right: Side }[] = [];
  let unknown = false;
  const signs = new Set<number>();
  for (let i = 0; i + 1 < pts.length; i++) {
    const room = (pts[i + 1] - pts[i]) / 2;
    const left = side(f, pts[i], 1, room), right = side(f, pts[i + 1], -1, room);
    for (const s of [left, right]) {
      if (s.kind === 'undefined') return { value: NaN, status: 'undefined' };
      if (s.kind === 'diverges') signs.add(s.sign);
      if (s.kind === 'unknown') unknown = true;
    }
    ends.push({ left, right });
  }
  if (signs.size) return { value: signs.size === 1 && !signs.has(0) ? [...signs][0] * Infinity : NaN, status: 'diverges' };
  if (unknown) return { value: NaN, status: 'unknown' };
  let total = 0;
  for (let i = 0; i < ends.length; i++) {
    const { left, right } = ends[i];
    const v = piece(f, pts[i], pts[i + 1], left.kind === 'ok' ? left.p : 0, right.kind === 'ok' ? right.p : 0);
    if (!finite(v)) return { value: NaN, status: 'unknown' };
    total += v;
  }
  return { value: total, status: 'ok' };
}
