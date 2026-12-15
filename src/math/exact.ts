import type { MathNode } from 'mathjs';
import { compileFn, math, type Scope } from './compile';

/** A number in exact form: plain text for the value line and LaTeX for rendering. */
export interface Exact { value: number; text: string; tex: string }

const TOL = 1e-10;
const MINUS = '−';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export const gcd = (a: number, b: number): number => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const sup = (n: number) => String(n).replace(/\d/g, (d) => SUP[+d]);
const minus = (s: string) => s.replace(/-/g, MINUS);

/** Best p/q with q ≤ maxDen within tol of v (continued fraction convergents), or null. */
export function rationalApprox(v: number, maxDen = 1000, tol = TOL): [number, number] | null {
  if (!Number.isFinite(v)) return null;
  const x = Math.abs(v), sign = v < 0 ? -1 : 1;
  let h0 = 0, h1 = 1, k0 = 1, k1 = 0, y = x;
  for (let i = 0; i < 64; i++) {
    const a = Math.floor(y);
    const h2 = a * h1 + h0, k2 = a * k1 + k0;
    if (k2 > maxDen || !Number.isSafeInteger(h2)) break;
    [h0, h1, k0, k1] = [h1, h2, k1, k2];
    if (Math.abs(x - h1 / k1) <= tol * Math.max(1, x)) return [sign * h1 || 0, k1];
    const frac = y - a;
    if (frac < 1e-15) break;
    y = 1 / frac;
  }
  return null;
}

/** n = k²·m with m squarefree. */
export function sqrtParts(n: number): [number, number] {
  let k = 1, m = n;
  for (let p = 2; p * p <= m; p++) while (m % (p * p) === 0) { m /= p * p; k *= p; }
  return [k, m];
}

const SQUAREFREE = Array.from({ length: 99 }, (_, i) => i + 2).filter((n) => sqrtParts(n)[0] === 1);

// ---------- formatting ----------

export function ratExact(p: number, q: number): Exact {
  const g = gcd(p, q) || 1;
  p /= g; q /= g;
  if (q < 0) { p = -p; q = -q; }
  const neg = p < 0 ? '-' : '';
  return {
    value: p / q,
    text: minus(q === 1 ? `${p}` : `${p}/${q}`),
    tex: q === 1 ? `${p}` : `${neg}\\frac{${Math.abs(p)}}{${q}}`,
  };
}

/** (p/q)·R for a radical symbol R such as √2 or π. */
function scaled(p: number, q: number, sym: string, symTex: string, value: number): Exact {
  const g = gcd(p, q) || 1;
  p /= g; q /= g;
  const neg = p < 0 ? MINUS : '';
  const c = Math.abs(p) === 1 ? '' : String(Math.abs(p));
  return {
    value,
    text: `${neg}${c}${sym}${q === 1 ? '' : `/${q}`}`,
    tex: `${neg ? '-' : ''}${q === 1 ? `${c}${symTex}` : `\\frac{${c}${symTex}}{${q}}`}`,
  };
}

/** (a + b√n)/c in lowest terms. */
export function surd(a: number, b: number, n: number, c: number): Exact {
  const [k, m] = sqrtParts(n);
  b *= k; n = m;
  if (n === 1) { a += b; b = 0; }
  if (c < 0) { a = -a; b = -b; c = -c; }
  const value = (a + b * Math.sqrt(n)) / c;
  if (b === 0) return ratExact(a, c);
  if (a === 0) return scaled(b, c, `√${n}`, `\\sqrt{${n}}`, value);
  const g = gcd(gcd(a, b), c);
  a /= g; b /= g; c /= g;
  const bt = Math.abs(b) === 1 ? '' : String(Math.abs(b));
  const num = `${a} ${b < 0 ? '-' : '+'} ${bt}√${n}`;
  const numTex = `${a} ${b < 0 ? '-' : '+'} ${bt}\\sqrt{${n}}`;
  return { value, text: minus(c === 1 ? num : `(${num})/${c}`), tex: c === 1 ? numTex : `\\frac{${numTex}}{${c}}` };
}

/**
 * The most digits (|p|·q) a fraction p/q may carry to be believed. The match is checked to about 10 significant
 * digits (TOL), and some fraction with |p|·q ≈ N lies that close to a random number with a chance of about N·TOL,
 * so only fractions much shorter than the check count: e²⁰ = 485165195.40978974 is not 2425825977/5.
 */
const MAX_DIGITS = 1e7;

/**
 * rationalApprox with the tolerance relative to v, never 0 for a v that is not 0 (1e-10 is not 0/1), and only a
 * fraction short enough to be told from chance (MAX_DIGITS).
 */
function nonZeroApprox(v: number, maxDen: number): [number, number] | null {
  const r = rationalApprox(v, maxDen);
  return r && r[0] !== 0 && Math.abs(r[0] / r[1] - v) <= TOL * Math.abs(v) && Math.abs(r[0]) * r[1] <= MAX_DIGITS ? r : null;
}

/**
 * Recognise a float as an exact value: p/q (q ≤ 1000), (p/q)√n, (p/q)π or (a ± b√n)/c.
 * Returns null unless the match holds to ~1e-10 of v, so arbitrary decimals stay decimal; a value that is not 0
 * never reads as 0 (1e-10 has no exact form here rather than "0").
 */
export function toExact(v: number): Exact | null {
  if (!Number.isFinite(v)) return null;
  if (v === 0) return ratExact(0, 1);
  if (Number.isSafeInteger(v)) return ratExact(v, 1);
  if (Math.abs(v) >= 1e9) return null;
  const r = nonZeroApprox(v, 1000);
  if (r) return ratExact(r[0], r[1]);
  for (const n of SQUAREFREE) {
    const s = nonZeroApprox(v / Math.sqrt(n), 100);
    if (s) return scaled(s[0], s[1], `√${n}`, `\\sqrt{${n}}`, v);
  }
  const p = nonZeroApprox(v / Math.PI, 100);
  if (p) return scaled(p[0], p[1], 'π', '\\pi', v);
  const tol = TOL * Math.max(1, Math.abs(v));
  for (const n of SQUAREFREE) {
    const rt = Math.sqrt(n);
    for (let c = 1; c <= 24; c++) {
      for (let b = 1; b <= 24; b++) {
        for (const sb of [b, -b]) {
          const a = c * v - sb * rt;
          const ar = Math.round(a);
          if (ar !== 0 && Math.abs(ar) <= 1000 && Math.abs(a - ar) <= tol * c) return { ...surd(ar, sb, n, c), value: v };
        }
      }
    }
  }
  return null;
}

// ---------- polynomials with rational coefficients ----------
// A polynomial is an array of coefficients in ascending order: [c0, c1, …, cn].

/** mathjs fraction (fraction.js): sign s, numerator n ≥ 0, denominator d > 0. */
export interface Fraction {
  s: number; n: number; d: number;
  add(x: Fraction | number): Fraction; sub(x: Fraction | number): Fraction;
  mul(x: Fraction | number): Fraction; div(x: Fraction | number): Fraction;
  valueOf(): number;
}
export type Poly = Fraction[];

const F = (n: number, d = 1) => math.fraction(n, d) as unknown as Fraction;
const ZERO = F(0);
const isZero = (f: Fraction) => f.n === 0;

/**
 * A float coefficient as an exact fraction (denominator ≤ 10⁶), or null if it does not look rational.
 * The match is relative, so a small non-zero value (10⁻¹²) is never read as 0.
 */
export function rat(v: number): Fraction | null {
  const r = rationalApprox(v, 1e6, 1e-12);
  if (!r || Math.abs(v - r[0] / r[1]) > 1e-12 * Math.abs(v)) return null;
  return F(r[0], r[1]);
}

export function trim(p: Poly): Poly {
  let n = p.length;
  while (n > 0 && isZero(p[n - 1])) n--;
  return p.slice(0, n);
}

export const degree = (p: Poly) => trim(p).length - 1;

export function evalPoly(p: Poly, x: Fraction): Fraction {
  let s = ZERO;
  for (let i = p.length - 1; i >= 0; i--) s = s.mul(x).add(p[i]);
  return s;
}

export function derivativePoly(p: Poly): Poly {
  return trim(p.slice(1).map((c, i) => c.mul(i + 1)));
}

/** Divide by (x − r): returns the quotient and the remainder p(r). */
export function syntheticDivision(p: Poly, r: Fraction): { quotient: Poly; remainder: Fraction } {
  const n = p.length - 1;
  if (n < 1) return { quotient: [], remainder: p[0] ?? ZERO };
  const q: Fraction[] = new Array(n);
  let carry = p[n];
  for (let i = n - 1; i >= 0; i--) { q[i] = carry; carry = p[i].add(carry.mul(r)); }
  return { quotient: q, remainder: carry };
}

/** p = content · ints, where ints are coprime integers with a positive leading coefficient. */
export function primitive(p: Poly): { content: Fraction; ints: number[] } {
  p = trim(p);
  if (!p.length) return { content: ZERO, ints: [] };
  const l = p.reduce((m, c) => (m * c.d) / gcd(m, c.d), 1);
  let ints = p.map((c) => c.mul(l).valueOf() as number);
  let g = ints.reduce((m, c) => gcd(m, c), 0);
  if (ints[ints.length - 1] < 0) g = -g;
  ints = ints.map((c) => c / g || 0);
  return { content: F(g).div(l), ints };
}

const divisors = (n: number): number[] => {
  n = Math.abs(n);
  const out: number[] = [];
  for (let i = 1; i * i <= n; i++) if (n % i === 0) { out.push(i); if (i * i !== n) out.push(n / i); }
  return out;
};

/** The smallest rational root of p (rational root theorem), or null. */
export function rationalRoot(p: Poly): Fraction | null {
  const { ints } = primitive(p);
  if (ints.length < 2) return null;
  if (ints[0] === 0) return ZERO;
  const a0 = ints[0], an = ints[ints.length - 1];
  if (Math.abs(a0) > 1e9 || Math.abs(an) > 1e9) return null;
  const cands: Fraction[] = [];
  for (const num of divisors(a0)) for (const den of divisors(an)) cands.push(F(num, den), F(-num, den));
  cands.sort((x, y) => (x.valueOf() as number) - (y.valueOf() as number));
  return cands.find((c) => isZero(evalPoly(p, c))) ?? null;
}

/** Every rational root with multiplicity (ascending) and what is left after dividing them out. */
export function rationalRoots(p: Poly): { roots: Fraction[]; rest: Poly } {
  let rest = trim(p);
  const roots: Fraction[] = [];
  for (let r = rationalRoot(rest); r && rest.length > 1; r = rationalRoot(rest)) {
    roots.push(r);
    rest = syntheticDivision(rest, r).quotient;
  }
  return { roots: roots.sort((a, b) => (a.valueOf() as number) - (b.valueOf() as number)), rest };
}

/** Real roots of a·x² + b·x + c in exact form (empty when the discriminant is negative). */
export function quadraticRoots(q: Poly): Exact[] {
  const { ints } = primitive(q);
  const [c, b, a] = ints;
  const D = b * b - 4 * a * c;
  if (D < 0) return [];
  if (D === 0) return [ratExact(-b, 2 * a)];
  return [surd(-b, -1, D, 2 * a), surd(-b, 1, D, 2 * a)].sort((x, y) => x.value - y.value);
}

/**
 * Distinct real roots of p in exact form. `complete` is false when part of p (degree ≥ 3, no
 * rational roots) could hide roots that have no closed form here.
 */
export function exactRoots(p: Poly): { roots: Exact[]; complete: boolean } {
  p = trim(p);
  if (p.length <= 1) return { roots: [], complete: p.length === 1 };
  const { roots, rest } = rationalRoots(p);
  const out: Exact[] = [];
  for (const r of roots) if (!out.some((e) => e.value === r.valueOf())) out.push(ratExact(r.s * r.n, r.d));
  const d = rest.length - 1;
  if (d === 2) out.push(...quadraticRoots(rest));
  return { roots: out.sort((a, b) => a.value - b.value), complete: d <= 2 };
}

// ---------- expanding rational expressions ----------

/** A rational function num(v)/den(v) with exact coefficients. */
export interface RationalForm { num: Poly; den: Poly }

/**
 * Largest degree expanded here. (x + 1)^12 has degree 12; past this bound the expression is not treated as a
 * polynomial and callers fall back to their numeric paths, so nothing hangs (math.rationalize did, from (x + 1)^5).
 */
const MAX_DEG = 64;

class NotRational extends Error {}
const ONE = F(1);

/** Exact coefficients only: fraction.js keeps n and d as plain numbers, so past 2^53 they would round silently. */
function safe(p: Poly): Poly {
  for (const c of p) if (!Number.isSafeInteger(c.n) || !Number.isSafeInteger(c.d)) throw new NotRational();
  return p;
}
const samePoly = (a: Poly, b: Poly) => a.length === b.length && a.every((c, i) => c.s === b[i].s && c.n === b[i].n && c.d === b[i].d);

function pAdd(a: Poly, b: Poly): Poly {
  const out: Poly = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) out.push((a[i] ?? ZERO).add(b[i] ?? ZERO));
  return safe(trim(out));
}

function pMul(a: Poly, b: Poly): Poly {
  if (!a.length || !b.length) return [];
  if (a.length + b.length - 2 > MAX_DEG) throw new NotRational();
  const out: Poly = new Array(a.length + b.length - 1).fill(ZERO);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] = out[i + j].add(a[i].mul(b[j]));
  return safe(trim(out));
}

/** Constant denominators are folded into the numerator; a common power of v is cancelled (x²/x → x). */
function norm(r: RationalForm): RationalForm {
  let { num, den } = r;
  if (!den.length) throw new NotRational(); // division by zero
  let k = 0;
  while (k < num.length - 1 && k < den.length - 1 && isZero(num[k]) && isZero(den[k])) k++;
  if (k) { num = num.slice(k); den = den.slice(k); }
  if (!num.length) return { num: [], den: [ONE] };
  if (den.length === 1) return { num: safe(num.map((c) => c.div(den[0]))), den: [ONE] };
  return { num, den };
}

function rAdd(a: RationalForm, b: RationalForm, sign: 1 | -1): RationalForm {
  const bn = sign === 1 ? b.num : b.num.map((c) => c.mul(-1));
  if (samePoly(a.den, b.den)) return norm({ num: pAdd(a.num, bn), den: a.den });
  return norm({ num: pAdd(pMul(a.num, b.den), pMul(bn, a.den)), den: pMul(a.den, b.den) });
}

const rMul = (a: RationalForm, b: RationalForm) => norm({ num: pMul(a.num, b.num), den: pMul(a.den, b.den) });
const rDiv = (a: RationalForm, b: RationalForm) => norm({ num: pMul(a.num, b.den), den: pMul(a.den, b.num) });

function rPow(a: RationalForm, k: number): RationalForm {
  if (k < 0) return rPow(rDiv({ num: [ONE], den: [ONE] }, a), -k);
  if (Math.max(a.num.length - 1, a.den.length - 1) * k > MAX_DEG) throw new NotRational();
  let out: RationalForm = { num: [ONE], den: [ONE] };
  for (let i = 0; i < k; i++) out = rMul(out, a);
  return out;
}

function hasVar(n: MathNode, v: string): boolean {
  let hit = false;
  n.traverse((c: MathNode, path: string) => { const s = c as unknown as { isSymbolNode?: boolean; name: string }; if (s.isSymbolNode && path !== 'fn' && s.name === v) hit = true; });
  return hit;
}

/**
 * A number that is exactly p/q (q ≤ 10⁶) as a constant form: 0.1 and a slider at 2.5 are, but π, √2 and
 * 10⁻¹² are not (a close fraction such as 3126535/995207 is not π).
 */
function constant(x: unknown): RationalForm {
  const r = typeof x === 'number' && Number.isFinite(x) ? rationalApprox(x, 1e6, 1e-12) : null;
  if (!r || r[0] / r[1] !== x) throw new NotRational();
  return { num: trim([F(r[0], r[1])]), den: [ONE] };
}

/** The value of a part without v (π, sqrt(4), a slider). */
function constantPart(n: MathNode, scope: Scope): RationalForm {
  let x: unknown;
  try { x = compileFn(n, [], scope)(); } catch { throw new NotRational(); }
  return constant(x);
}

function build(raw: MathNode, v: string, scope: Record<string, unknown>): RationalForm {
  const n = raw as MathNode & Record<string, any>;
  if (n.isParenthesisNode) return build(n.content, v, scope);
  if (n.isSymbolNode && n.name === v) return { num: [ZERO, ONE], den: [ONE] };
  if (n.isOperatorNode) {
    const [a, b] = n.args as MathNode[];
    switch (n.fn) {
      case 'unaryPlus': return build(a, v, scope);
      case 'unaryMinus': return rAdd({ num: [], den: [ONE] }, build(a, v, scope), -1);
      case 'add': return rAdd(build(a, v, scope), build(b, v, scope), 1);
      case 'subtract': return rAdd(build(a, v, scope), build(b, v, scope), -1);
      case 'multiply': return rMul(build(a, v, scope), build(b, v, scope));
      case 'divide': return rDiv(build(a, v, scope), build(b, v, scope));
      case 'pow': {
        if (hasVar(b, v)) throw new NotRational();
        const e = build(b, v, scope);
        const k = e.num.length ? (e.num[0].valueOf() as number) : 0;
        if (e.num.length <= 1 && Number.isInteger(k)) return rPow(build(a, v, scope), k);
        if (hasVar(a, v)) throw new NotRational(); // x^(1/2)
        return constantPart(n, scope);
      }
    }
  }
  if (hasVar(n, v)) throw new NotRational();
  // functions the user defined can change without the text changing, so they are not cached as constants
  if (n.isFunctionNode && typeof scope[n.fn.name] === 'function') throw new NotRational();
  return n.isConstantNode ? constant(n.value) : constantPart(n, scope);
}

const formCache = new Map<string, RationalForm | null>();

/**
 * `node` written as one fraction num(v)/den(v) with rational coefficients (common powers of v cancelled), or null
 * when it is not one (functions of v, v in an exponent, irrational constants) or would expand past degree 64.
 * Names with numeric values in `scope` (sliders) are substituted. Cached; the work is bounded by the degree cap.
 */
export function rationalForm(node: MathNode, variable = 'x', scope: Record<string, unknown> = {}): RationalForm | null {
  const sub = node.transform((n: MathNode, path: string) => {
    const s = n as unknown as { isSymbolNode?: boolean; name: string };
    if (s.isSymbolNode && path !== 'fn' && s.name !== variable && typeof scope[s.name] === 'number') {
      return new math.ConstantNode(scope[s.name] as number) as MathNode;
    }
    return n;
  });
  const key = `${variable}|${sub.toString()}`;
  if (formCache.has(key)) return formCache.get(key)!;
  let out: RationalForm | null = null;
  try { out = build(sub, variable, scope); } catch (e) { if (!(e instanceof NotRational)) throw e; }
  if (formCache.size > 500) formCache.clear();
  formCache.set(key, out);
  return out;
}

/**
 * Coefficients of `node` as a polynomial in `variable` (ascending). Names with numeric values in `scope`
 * (sliders) are substituted. Null when it is not a polynomial with rational coefficients (or is too large).
 */
export function polyCoefficients(node: MathNode, variable = 'x', scope: Record<string, unknown> = {}): Poly | null {
  const r = rationalForm(node, variable, scope);
  return r && r.den.length === 1 ? r.num : null;
}

// ---------- factoring ----------

export interface Factorization {
  /** Rational constant in front (carries the sign). */
  content: Fraction;
  /** Primitive integer polynomials (ascending coefficients) with their multiplicity. */
  factors: { ints: number[]; mult: number }[];
}

const isqrt = (n: number) => { const r = Math.round(Math.sqrt(n)); return r * r === n ? r : null; };

/** a·x^(2k) − b with a and b perfect squares → (√a·x^k − √b)(√a·x^k + √b). */
export function differenceOfSquares(ints: number[]): [number[], number[]] | null {
  const n = ints.length - 1;
  if (n < 2 || n % 2 || ints.slice(1, n).some((c) => c !== 0)) return null;
  const a = isqrt(ints[n]), b = ints[0] < 0 ? isqrt(-ints[0]) : null;
  if (!a || !b) return null;
  const half = (s: number) => { const p = new Array(n / 2 + 1).fill(0); p[0] = s * b; p[n / 2] = a; return p; };
  return [half(-1), half(1)];
}

const toPoly = (ints: number[]): Poly => ints.map((c) => F(c));

// ---------- factors of degree ≥ 2 (x⁴ + 4 = (x² − 2x + 2)(x² + 2x + 2)) ----------

/** Exact quotient p/q of integer polynomials (ascending), or null when q does not divide p over the integers. */
export function divideExact(p: number[], q: number[]): number[] | null {
  const P = p.map((c) => BigInt(c)), Q = q.map((c) => BigInt(c));
  const n = P.length - 1, m = Q.length - 1;
  if (m > n || Q[m] === 0n) return null;
  const out: bigint[] = new Array(n - m + 1).fill(0n);
  for (let i = n - m; i >= 0; i--) {
    const c = P[i + m];
    if (c % Q[m] !== 0n) return null;
    const k = c / Q[m];
    out[i] = k;
    for (let j = 0; j <= m; j++) P[i + j] -= k * Q[j];
  }
  return P.every((c) => c === 0n) ? out.map(Number) : null;
}

/** Same degree: x² − 2x + 2 before x² + 2x + 2, x² − 2 before x² − 3 (fixes the order of the factors shown). */
function byShape(a: number[], b: number[]): number {
  if (a.length !== b.length) return a.length - b.length;
  for (let i = a.length - 2; i >= 1; i--) if (a[i] !== b[i]) return a[i] - b[i];
  return b[0] - a[0];
}

/** How a factor of degree ≥ 2 was found, for the steps. */
export type HigherHow =
  /** a·x⁴ + b·x² + c as a quadratic in u = x² whose Δ = b² − 4ac is a perfect square */
  | { kind: 'biquadratic'; D: number }
  /** A²x⁴ + b·x² + C² = (A·x² + C)² − (k·x)² */
  | { kind: 'squares'; A: number; C: number; k: number }
  /** Kronecker's search over the possible integer factors */
  | { kind: 'search' };

/**
 * A split of a primitive integer polynomial with no rational roots into two factors of degree ≥ 2:
 * `parts` when found; `none` when it is proven irreducible over the rationals; `unknown` when the search
 * would take too long (then nothing is claimed).
 */
export type HigherSplit = { parts: [number[], number[]]; how: HigherHow } | { none: true } | { unknown: true };

const higherCache = new Map<string, HigherSplit>();

export function higherFactor(ints: number[]): HigherSplit {
  const key = ints.join(',');
  let out = higherCache.get(key);
  if (!out) {
    out = findHigher(ints);
    if (higherCache.size > 500) higherCache.clear();
    higherCache.set(key, out);
  }
  return out;
}

function findHigher(ints: number[]): HigherSplit {
  const n = ints.length - 1;
  // rationalRoot only rules out linear factors when it could try every candidate
  const noLinear = Math.abs(ints[0]) <= 1e9 && Math.abs(ints[n]) <= 1e9;
  // a cubic (or lower) without a rational root cannot split
  if (n <= 3) return noLinear ? { none: true } : { unknown: true };
  const found = (q: number[], how: HigherHow): HigherSplit | null => {
    const r = divideExact(ints, q);
    if (!r) return null;
    const parts = [q, r].sort(byShape) as [number[], number[]];
    return { parts, how };
  };
  if (n === 4 && ints[1] === 0 && ints[3] === 0) {
    const [c, , b, , a] = ints;
    const D = b * b - 4 * a * c;
    const s = D >= 0 ? isqrt(D) : null;
    if (s !== null) {
      // a·u² + b·u + c with rational roots in u: split it as a quadratic and put x² back for u
      const uf = factorPoly([F(c), F(b), F(a)]).factors.flatMap((f) => Array<number[]>(f.mult).fill(f.ints));
      if (uf.length === 2) {
        const hit = found([uf[0][0], 0, uf[0][1]], { kind: 'biquadratic', D });
        if (hit) return hit;
      }
    }
    const A = isqrt(a), C0 = c > 0 ? isqrt(c) : null;
    if (A && C0) {
      for (const C of [C0, -C0]) {
        const k = isqrt(2 * A * C - b);
        if (k) { const hit = found([C, -k, A], { kind: 'squares', A, C, k }); if (hit) return hit; }
      }
    }
  }
  let complete = true;
  for (let d = 2; d <= n / 2; d++) {
    const q = kronecker(ints, d);
    if (q === null) { complete = false; continue; }
    if (q !== 'none') { const hit = found(q, { kind: 'search' }); if (hit) return hit; }
  }
  return complete && noLinear ? { none: true } : { unknown: true };
}

/** Positive divisors of a nonzero integer (n ≤ 1e9). */
const posDivisors = (n: number): number[] => {
  n = Math.abs(n);
  const lo: number[] = [], hi: number[] = [];
  for (let i = 1; i * i <= n; i++) if (n % i === 0) { lo.push(i); if (i * i !== n) hi.unshift(n / i); }
  return [...lo, ...hi];
};

/** Combinations of values tried at most; beyond that the search gives up instead of freezing the app. */
const MAX_TRIES = 200000;

/**
 * A factor of degree d with integer coefficients (Kronecker): its values at d + 1 integers divide the
 * polynomial's values there, and d + 1 values fix it. 'none' when no such factor exists, null when the
 * number of combinations is too large.
 */
function kronecker(ints: number[], d: number): number[] | 'none' | null {
  // small points, values and degrees keep the interpolation exact to well under 10⁻³ (see interpolate)
  if (d > 4) return null;
  const n = ints.length - 1;
  const at = (x: number) => ints.reduceRight((s, c) => s * x + c, 0);
  const cands: { x: number; ds: number[] }[] = [];
  for (const x of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
    const y = at(x);
    if (y === 0 || !Number.isSafeInteger(y) || Math.abs(y) > 1e6) continue;
    cands.push({ x, ds: posDivisors(y) });
  }
  if (cands.length < d + 1) return null;
  const pts = cands.sort((p, q) => p.ds.length - q.ds.length).slice(0, d + 1);
  // the first value is taken positive: q and −q are the same factor
  const choices = pts.map((p, i) => (i === 0 ? p.ds : [...p.ds, ...p.ds.map((v) => -v)]));
  if (choices.reduce((m, c) => m * c.length, 1) > MAX_TRIES) return null;
  const xs = pts.map((p) => p.x);
  const an = ints[n], a0 = ints[0];
  const idx = new Array(d + 1).fill(0);
  for (;;) {
    const q = interpolate(xs, idx.map((k, i) => choices[i][k]));
    if (q && q.length === d + 1 && q[d] !== 0) {
      const sgn = q[d] < 0 ? -1 : 1;
      const qq = q.map((c) => c * sgn || 0);
      if (an % qq[d] === 0 && a0 % qq[0] === 0 && divideExact(ints, qq)) return qq;
    }
    let i = 0;
    while (i <= d && ++idx[i] === choices[i].length) idx[i++] = 0;
    if (i > d) return 'none';
  }
}

/**
 * The integer polynomial through (xs[i], ys[i]) (Newton form), or null when a coefficient is not an integer.
 * With |x| ≤ 6, |y| ≤ 10⁶ and at most 5 points every intermediate stays below ~10¹¹, so rounding errors are far
 * below the 10⁻³ tolerance: a true integer factor is never missed. A wrong candidate is harmless, because
 * every candidate is confirmed by exact division.
 */
function interpolate(xs: number[], ys: number[]): number[] | null {
  const m = xs.length;
  const c = ys.slice();
  for (let j = 1; j < m; j++) for (let i = m - 1; i >= j; i--) c[i] = (c[i] - c[i - 1]) / (xs[i] - xs[i - j]);
  let p = [c[m - 1]];
  for (let k = m - 2; k >= 0; k--) {
    // p·(x − x_k) + c_k
    const next = new Array(p.length + 1).fill(0);
    for (let i = 0; i < p.length; i++) { next[i + 1] += p[i]; next[i] -= xs[k] * p[i]; }
    next[0] += c[k];
    p = next;
  }
  const out: number[] = [];
  for (const v of p) {
    const r = Math.round(v);
    if (Math.abs(v - r) > 1e-3) return null;
    out.push(r);
  }
  while (out.length > 1 && out[out.length - 1] === 0) out.pop();
  return out;
}

function split(ints: number[]): number[][] {
  if (ints.length <= 2) return [ints];
  const ds = differenceOfSquares(ints);
  if (ds) return [...split(ds[0]), ...split(ds[1])];
  const p = toPoly(ints);
  const r = rationalRoot(p);
  if (!r) {
    const h = higherFactor(ints);
    return 'parts' in h ? [...split(h.parts[0]), ...split(h.parts[1])] : [ints];
  }
  const lin = [-r.s * r.n, r.d];
  return [lin, ...split(primitive(syntheticDivision(p, r).quotient).ints)];
}

/**
 * Factor over the rationals: common factor, then difference of squares, then rational roots with
 * synthetic division, then factors of degree ≥ 2 (x⁴ + 4 = (x² − 2x + 2)(x² + 2x + 2)). What remains is
 * irreducible, unless higherFactor gave up on a large search.
 */
export function factorPoly(p: Poly): Factorization {
  const { content, ints } = primitive(p);
  const factors: Factorization['factors'] = [];
  const push = (f: number[]) => {
    const same = factors.find((g) => g.ints.length === f.length && g.ints.every((c, i) => c === f[i]));
    if (same) same.mult++; else factors.push({ ints: f, mult: 1 });
  };
  let k = 0;
  while (k < ints.length - 1 && ints[k] === 0) k++;
  if (k) factors.push({ ints: [0, 1], mult: k });
  const rest = ints.slice(k);
  if (rest.length > 1) for (const f of split(rest)) push(f);
  return { content, factors };
}

/** Plain-text polynomial: x² − 5x + 6. */
export function polyText(ints: number[], v = 'x'): string {
  const terms: string[] = [];
  for (let i = ints.length - 1; i >= 0; i--) {
    const c = ints[i];
    if (!c) continue;
    const a = Math.abs(c);
    const body = i === 0 ? String(a) : `${a === 1 ? '' : a}${v}${i > 1 ? sup(i) : ''}`;
    terms.push(terms.length ? `${c < 0 ? MINUS : '+'} ${body}` : `${c < 0 ? MINUS : ''}${body}`);
  }
  return terms.join(' ') || '0';
}

export function polyTex(ints: number[], v = 'x'): string {
  let s = '';
  for (let i = ints.length - 1; i >= 0; i--) {
    const c = ints[i];
    if (!c) continue;
    const a = Math.abs(c);
    const body = i === 0 ? String(a) : `${a === 1 ? '' : a}${v}${i > 1 ? `^{${i}}` : ''}`;
    s += s ? `${c < 0 ? '-' : '+'}${body}` : `${c < 0 ? '-' : ''}${body}`;
  }
  return s || '0';
}

function renderFactored(f: Factorization, v: string, tex: boolean): string {
  const { content, factors } = f;
  const c = ratExact(content.s * content.n, content.d);
  if (!factors.length) return tex ? c.tex : c.text;
  // a lone factor such as x² + 1 is shown bare; otherwise every sum gets parentheses
  const wrap = factors.length > 1 || c.value !== 1;
  const parts = factors.map(({ ints, mult }) => {
    const inner = tex ? polyTex(ints, v) : polyText(ints, v);
    const base = ints.filter((k) => k).length > 1 && (wrap || mult > 1) ? (tex ? `\\left(${inner}\\right)` : `(${inner})`) : inner;
    return mult > 1 ? (tex ? `${base}^{${mult}}` : `${base}${sup(mult)}`) : base;
  });
  let lead = '';
  if (c.value === -1) lead = tex ? '-' : MINUS;
  else if (c.value !== 1) lead = tex ? c.tex : content.d === 1 ? c.text : `(${c.text})`;
  return lead + parts.join('');
}

export const factoredText = (f: Factorization, v = 'x') => renderFactored(f, v, false);
export const factoredTex = (f: Factorization, v = 'x') => renderFactored(f, v, true);
