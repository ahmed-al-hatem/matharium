import type { MathNode } from 'mathjs';
import { bigConstant, math } from './compile';
import { rat, rationalForm, sqrtParts, type Fraction, type Poly } from './exact';

/**
 * Exact expansion for Expand and the cancelling of rational functions for Simplify.
 *
 * mathjs `rationalize` turns √2 into 1.4142135623730951 and 1/3 into 0.3333333333333333, so (x + √2)² came out
 * as x ^ 2 + 2.8284271247461903 * x + 2.0000000000000004. Here a polynomial is kept with fraction coefficients,
 * and √n (n a whole number), π and e stay symbols: √n·√n is n, and a √ in a denominator is removed by
 * multiplying by the conjugate (1/(√3 − 1) = (√3 + 1)/2).
 *
 * Coefficients are fractions of BigInts: (x + 1)^60 has coefficients near 1.18e17, past the 2^53 where a float
 * starts dropping digits, and mathjs `rationalize` (the old way past power 30) slows down exponentially with the
 * power. Big whole numbers leave as bigConstant nodes, which print with all their digits.
 */

/** An exact fraction: d > 0, n and d without a common factor. */
interface Q { n: bigint; d: bigint }

const babs = (a: bigint) => (a < 0n ? -a : a);
function bgcd(a: bigint, b: bigint): bigint {
  a = babs(a); b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
function q(n: bigint, d = 1n): Q {
  if (d < 0n) { n = -n; d = -d; }
  if (d === 1n) return { n, d };
  const g = bgcd(n, d);
  return g > 1n ? { n: n / g, d: d / g } : { n, d };
}
const ONE: Q = { n: 1n, d: 1n };
const qadd = (a: Q, b: Q) => (a.d === 1n && b.d === 1n ? { n: a.n + b.n, d: 1n } : q(a.n * b.d + b.n * a.d, a.d * b.d));
const qmul = (a: Q, b: Q) => (a.d === 1n && b.d === 1n ? { n: a.n * b.n, d: 1n } : q(a.n * b.n, a.d * b.d));
const qneg = (a: Q): Q => ({ n: -a.n, d: a.d });
const qdiv = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const qFrac = (f: Fraction): Q => q(BigInt(f.s) * BigInt(f.n), BigInt(f.d));

const bitLength = (a: bigint) => babs(a).toString(2).length;
/** The nearest float, also when the numerator and denominator are past the float range. */
function qNumber({ n, d }: Q): number {
  if (bitLength(n) < 1000 && bitLength(d) < 1000) return Number(n) / Number(d);
  const e = bitLength(n) - bitLength(d);
  const top = e < 64 ? n << BigInt(64 - e) : n, bottom = e > 64 ? d << BigInt(e - 64) : d;
  return Number(top / bottom) * 2 ** (e - 64);
}

/** A decimal as the exact fraction of its digits: 0.123456789123 → 123456789123/10^12. */
function decimalQ(v: number): Q {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(v));
  if (!m) throw new NotExpandable();
  const frac = m[3] ?? '';
  const exp = Number(m[4] ?? 0) - frac.length;
  const n = BigInt(m[1] + m[2] + frac);
  return exp >= 0 ? q(n * 10n ** BigInt(exp)) : q(n, 10n ** BigInt(-exp));
}

/** A monomial's exponents by symbol name, written "x^2*y" (sorted), and its coefficient. */
type MPoly = Map<string, Q>;
interface Ratio { num: MPoly; den: MPoly }

/** A √n stands for itself as this symbol while expanding. */
const ROOT = /^__root(\d+)$/;
const rootName = (n: number) => `__root${n}`;

class NotExpandable extends Error {}
/** The expansion would be too big to show: Expand reports it instead of working on it. */
export class ExpansionTooBig extends Error {}

/**
 * The most terms an expanded result may have, and the highest power. 500 terms of (x + y + z)^30 or (x + 1)^499
 * already fill many screens (and the coefficients of (x + 1)^499 have up to 150 digits); past that the text is
 * unreadable and KaTeX slows down for nothing. A power above 1000, even of 2x alone, gives a number with hundreds
 * of digits.
 */
export const EXPAND_MAX_TERMS = 500;
export const EXPAND_MAX_POW = 1000;
/** A safety net while expanding (the estimate below is checked first): intermediate results stay below this. */
const HARD_TERMS = 5000;

function key(exps: Record<string, number>): string {
  return Object.keys(exps).filter((s) => exps[s] !== 0).sort().map((s) => (exps[s] === 1 ? s : `${s}^${exps[s]}`)).join('*');
}

function parseKey(k: string): Record<string, number> {
  const out: Record<string, number> = {};
  if (!k) return out;
  for (const part of k.split('*')) {
    const [s, e] = part.split('^');
    out[s] = e ? Number(e) : 1;
  }
  return out;
}

const constant = (c: Q): MPoly => (c.n === 0n ? new Map() : new Map([['', c]]));

function addTo(p: MPoly, k: string, c: Q) {
  const sum = p.has(k) ? qadd(p.get(k)!, c) : c;
  if (sum.n === 0n) p.delete(k); else p.set(k, sum);
  if (p.size > HARD_TERMS) throw new ExpansionTooBig();
}

function add(a: MPoly, b: MPoly, sign = 1): MPoly {
  const out = new Map(a);
  for (const [k, c] of b) addTo(out, k, sign < 0 ? qneg(c) : c);
  return out;
}

/** √n·√n = n: a root symbol keeps the power 0 or 1. */
function mulMono(a: string, b: string): [string, Q] {
  if (!a) return [b, ONE];
  if (!b) return [a, ONE];
  const e = parseKey(a);
  for (const [s, k] of Object.entries(parseKey(b))) e[s] = (e[s] ?? 0) + k;
  let c = ONE;
  for (const s of Object.keys(e)) {
    const m = ROOT.exec(s);
    if (m && e[s] >= 2) {
      c = qmul(c, q(BigInt(m[1]) ** BigInt(Math.floor(e[s] / 2))));
      e[s] %= 2;
    }
  }
  return [key(e), c];
}

function mul(a: MPoly, b: MPoly): MPoly {
  const out: MPoly = new Map();
  for (const [ka, ca] of a) for (const [kb, cb] of b) {
    const [k, c] = mulMono(ka, kb);
    addTo(out, k, c === ONE ? qmul(ca, cb) : qmul(qmul(ca, cb), c));
  }
  return out;
}

/** a^n by repeated multiplication with a: each step multiplies the result so far by the few terms of a. */
function pow(a: MPoly, n: number): MPoly {
  let out = constant(ONE);
  for (let i = 0; i < n; i++) out = mul(out, a);
  return out;
}

const isConst = (p: MPoly) => p.size === 0 || (p.size === 1 && p.has(''));
const constOf = (p: MPoly): Q => (p.size === 0 ? { n: 0n, d: 1n } : p.get('')!);

/** p with √n replaced by −√n (the conjugate with respect to that root). */
function conjugate(p: MPoly, root: string): MPoly {
  const out: MPoly = new Map();
  for (const [k, c] of p) out.set(k, parseKey(k)[root] ? qneg(c) : c);
  return out;
}

function rootsIn(p: MPoly): string[] {
  const out = new Set<string>();
  for (const k of p.keys()) for (const s of Object.keys(parseKey(k))) if (ROOT.test(s)) out.add(s);
  return [...out];
}

/** A whole number from a constant node (no letters), or null. */
function wholeConst(n: any): number | null {
  try {
    const v = n.evaluate();
    return typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 1e6 ? v : null;
  } catch { return null; }
}

/** What building found besides the polynomial: a decimal that is not a simple fraction (0.123456789123). */
interface BuildState { decimal: boolean }

function build(raw: MathNode, st: BuildState): Ratio {
  const n = raw as any;
  if (n.isParenthesisNode) return build(n.content, st);
  if (n.isConstantNode) {
    if (typeof n.value !== 'number' || !Number.isFinite(n.value)) throw new NotExpandable();
    const v = n.value as number;
    let c: Q;
    if (Number.isInteger(v)) c = q(BigInt(v));
    else {
      const f = rat(v);
      if (f) c = qFrac(f);
      else { c = decimalQ(v); st.decimal = true; }
    }
    return { num: constant(c), den: constant(ONE) };
  }
  if (n.isSymbolNode) {
    if (n.name === 'Infinity' || n.name === 'infinity') throw new NotExpandable();
    return { num: new Map([[n.name, ONE]]), den: constant(ONE) };
  }
  if (n.isFunctionNode && n.fn?.name === 'sqrt' && n.args.length === 1) {
    const v = wholeConst(n.args[0]);
    if (v === null) throw new NotExpandable();
    const [k, m] = sqrtParts(v);
    const num: MPoly = m === 1 ? constant(q(BigInt(k))) : new Map([[rootName(m), q(BigInt(k))]]);
    return { num, den: constant(ONE) };
  }
  if (n.isOperatorNode) {
    const a = n.args.map((x: MathNode) => build(x, st)) as Ratio[];
    switch (n.fn) {
      case 'unaryMinus': return { num: add(new Map(), a[0].num, -1), den: a[0].den };
      case 'unaryPlus': return a[0];
      case 'add': case 'subtract':
        return { num: add(mul(a[0].num, a[1].den), mul(a[1].num, a[0].den), n.fn === 'add' ? 1 : -1), den: mul(a[0].den, a[1].den) };
      case 'multiply': return { num: mul(a[0].num, a[1].num), den: mul(a[0].den, a[1].den) };
      case 'divide':
        if (a[1].num.size === 0) throw new NotExpandable();
        return { num: mul(a[0].num, a[1].den), den: mul(a[0].den, a[1].num) };
      case 'pow': {
        if (!isConst(a[1].num) || !isConst(a[1].den)) throw new NotExpandable();
        const e = qdiv(constOf(a[1].num), constOf(a[1].den));
        if (e.d !== 1n) throw new NotExpandable();
        if (babs(e.n) > BigInt(EXPAND_MAX_POW)) throw new ExpansionTooBig();
        const k = Number(e.n);
        const p = { num: pow(a[0].num, Math.abs(k)), den: pow(a[0].den, Math.abs(k)) };
        return k >= 0 ? p : (p.num.size === 0 ? (() => { throw new NotExpandable(); })() : { num: p.den, den: p.num });
      }
    }
  }
  throw new NotExpandable();
}

/** Remove every √ from the denominator by multiplying by conjugates, and divide by a constant denominator. */
function rationalizeDen(r: Ratio): Ratio {
  let { num, den } = r;
  for (let i = 0; i < 6; i++) {
    const roots = rootsIn(den);
    if (!roots.length) break;
    const conj = conjugate(den, roots[0]);
    num = mul(num, conj);
    den = mul(den, conj);
  }
  if (rootsIn(den).length) throw new NotExpandable();
  if (isConst(den)) {
    const d = constOf(den);
    if (d.n === 0n) throw new NotExpandable();
    const out: MPoly = new Map();
    for (const [k, c] of num) out.set(k, qdiv(c, d));
    return { num: out, den: constant(ONE) };
  }
  return { num, den };
}

// ---------- how big an expansion gets, before doing it ----------

/** Exponents by letter (a function call such as sin(x) counts as a letter). */
type Degrees = Map<string, number>;
interface Size { n: number; d: number; nd: Degrees; dd: Degrees }

const CAP = 1e12;
const capped = (v: number) => (Number.isFinite(v) ? Math.min(v, CAP) : CAP);
/** The number of monomials of degree k in t terms, C(k + t − 1, t − 1): the most terms (a1 + … + at)^k can have. */
function monomials(t: number, k: number): number {
  if (t <= 1 || k === 0) return 1;
  let r = 1;
  for (let i = 1; i <= Math.min(k, t - 1); i++) { r = (r * (k + i)) / i; if (r > CAP) return CAP; }
  return Math.round(r);
}
const degMax = (a: Degrees, b: Degrees): Degrees => { const o = new Map(a); for (const [v, k] of b) o.set(v, Math.max(o.get(v) ?? 0, k)); return o; };
const degSum = (a: Degrees, b: Degrees): Degrees => { const o = new Map(a); for (const [v, k] of b) o.set(v, (o.get(v) ?? 0) + k); return o; };
const degTimes = (a: Degrees, k: number): Degrees => new Map([...a].map(([v, e]) => [v, ROOT.test(v) ? Math.min(e, 1) : e * k]));
/** At most one term for each combination of exponents: (x + x² + … + x¹⁰)^20 has 181 terms, not C(29, 9). */
const box = (d: Degrees) => capped([...d.values()].reduce((p, e) => p * (e + 1), 1));

function sizeOf(raw: MathNode): Size {
  const n = raw as any;
  const atom = (name: string | null): Size => ({ n: 1, d: 1, nd: new Map(name ? [[name, 1]] : []), dd: new Map() });
  if (n.isParenthesisNode) return sizeOf(n.content);
  if (n.isConstantNode) return atom(null);
  if (n.isSymbolNode) return atom(n.name);
  if (n.isOperatorNode && n.args.length === 1) return sizeOf(n.args[0]);
  if (n.isOperatorNode && n.args.length === 2) {
    const [a, b] = n.args.map(sizeOf) as Size[];
    switch (n.fn) {
      case 'add': case 'subtract':
        return { n: capped(a.n * b.d + b.n * a.d), d: capped(a.d * b.d), nd: degMax(degSum(a.nd, b.dd), degSum(b.nd, a.dd)), dd: degSum(a.dd, b.dd) };
      case 'multiply': return { n: capped(a.n * b.n), d: capped(a.d * b.d), nd: degSum(a.nd, b.nd), dd: degSum(a.dd, b.dd) };
      case 'divide': return { n: capped(a.n * b.d), d: capped(a.d * b.n), nd: degSum(a.nd, b.dd), dd: degSum(a.dd, b.nd) };
      case 'pow': {
        let k: unknown;
        try { k = n.args[1].evaluate(); } catch { k = NaN; }
        if (typeof k === 'number' && Number.isInteger(k)) {
          const m = Math.abs(k);
          const up = { n: monomials(a.n, m), d: monomials(a.d, m), nd: degTimes(a.nd, m), dd: degTimes(a.dd, m) };
          return k >= 0 ? up : { n: up.d, d: up.n, nd: up.dd, dd: up.nd };
        }
      }
    }
  }
  if (n.isFunctionNode && n.fn?.name === 'sqrt' && wholeConst(n.args[0]) !== null) return atom(rootName(wholeConst(n.args[0])!));
  return atom(raw.toString());
}

/** The highest whole power of anything but a single letter: (2x)^5000 is too big, x^5000 is not. */
function maxPower(raw: MathNode): number {
  let top = 0;
  raw.traverse((node: any) => {
    if (!(node.isOperatorNode && node.fn === 'pow')) return;
    let base = node.args[0];
    while (base.isParenthesisNode) base = base.content;
    if (base.isSymbolNode) return;
    try {
      const k = node.args[1].evaluate();
      if (typeof k === 'number' && Number.isInteger(k)) top = Math.max(top, Math.abs(k));
    } catch { /* not a number */ }
  });
  return top;
}

/**
 * Would expanding `node` give more than EXPAND_MAX_TERMS terms (in its numerator or denominator) or need a power
 * above EXPAND_MAX_POW? An upper bound worked out from the tree, without expanding: Expand reports "too big"
 * instead of hanging. Used by the Graphing and the CAS Expand.
 */
export function expansionTooBig(node: MathNode): boolean {
  if (maxPower(node) > EXPAND_MAX_POW) return true;
  const s = sizeOf(node);
  return Math.max(Math.min(s.n, box(s.nd)), Math.min(s.d, box(s.dd))) > EXPAND_MAX_TERMS;
}

/** The highest whole power in `node` is small enough for mathjs `rationalize` to finish quickly. */
export const rationalizeIsQuick = (node: MathNode) => maxPower(node) <= 8;

// ---------- back to a tree ----------

/** A coefficient as a node: whole numbers of any size stay exact; after a decimal in the input, a decimal. */
function qNode(c: Q, decimal: boolean): MathNode {
  if (decimal && c.d !== 1n) return new math.ConstantNode(qNumber(c)) as MathNode;
  return c.d === 1n ? bigConstant(c.n) : new math.OperatorNode('/', 'divide', [bigConstant(c.n), bigConstant(c.d)]) as MathNode;
}

const constNode = (c: Q, decimal: boolean): MathNode => {
  const node = qNode(c.n < 0n ? qneg(c) : c, decimal);
  return (c.n < 0n ? new math.OperatorNode('-', 'unaryMinus', [node]) : node) as MathNode;
};

function symbolNode(s: string): MathNode {
  const m = ROOT.exec(s);
  return (m ? new math.FunctionNode('sqrt', [new math.ConstantNode(Number(m[1]))]) : new math.SymbolNode(s)) as MathNode;
}

function monoNode(k: string, c: Q, decimal: boolean): MathNode {
  const factors: MathNode[] = [];
  const e = parseKey(k);
  for (const s of Object.keys(e)) {
    const b = symbolNode(s);
    factors.push(e[s] === 1 ? b : new math.OperatorNode('^', 'pow', [b, new math.ConstantNode(e[s])]) as MathNode);
  }
  const abs = c.n < 0n ? qneg(c) : c;
  if (!factors.length) return constNode(c, decimal);
  // n/d · x  →  n·x/d, so x/2 rather than 1/2 x
  let prod = factors.reduce((a, b) => new math.OperatorNode('*', 'multiply', [a, b]) as MathNode);
  if (decimal && abs.d !== 1n) prod = new math.OperatorNode('*', 'multiply', [qNode(abs, true), prod]) as MathNode;
  else {
    if (abs.n !== 1n) prod = new math.OperatorNode('*', 'multiply', [bigConstant(abs.n), prod]) as MathNode;
    if (abs.d !== 1n) prod = new math.OperatorNode('/', 'divide', [prod, bigConstant(abs.d)]) as MathNode;
  }
  return c.n < 0n ? new math.OperatorNode('-', 'unaryMinus', [prod]) as MathNode : prod;
}

function polyNode(p: MPoly, decimal = false): MathNode {
  if (p.size === 0) return new math.ConstantNode(0) as MathNode;
  const terms = [...p].map(([k, c]) => monoNode(k, c, decimal));
  return terms.reduce((a, b) => new math.OperatorNode('+', 'add', [a, b]) as MathNode);
}

/**
 * The expansion of `node` with exact coefficients and a denominator without roots, or null when the expression
 * is not a ratio of polynomials in its letters, √n, π and e (sin x, x^(1/2): the caller falls back to its own
 * way). Numbers in `scope` (sliders) stay letters, as before. A decimal that is not a simple fraction
 * (0.123456789123) is worked with exactly and the coefficients it gives are shown as decimals.
 * Throws ExpansionTooBig when the result would be too big to show (see expansionTooBig).
 */
export function expandExact(node: MathNode): MathNode | null {
  if (expansionTooBig(node)) throw new ExpansionTooBig();
  try {
    const st: BuildState = { decimal: false };
    const r = rationalizeDen(build(node, st));
    const num = polyNode(r.num, st.decimal);
    return isConst(r.den) ? num : new math.OperatorNode('/', 'divide', [new math.ParenthesisNode(num), new math.ParenthesisNode(polyNode(r.den, st.decimal))]) as MathNode;
  } catch (e) {
    if (e instanceof NotExpandable || e instanceof RangeError) return null;
    throw e;
  }
}

// ---------- cancelling a rational function in one variable ----------

const F = (n: number, d = 1) => math.fraction(n, d) as unknown as Fraction;

const intGcd = (a: number, b: number): number => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const pTrim = (p: Poly): Poly => { let n = p.length; while (n > 0 && p[n - 1].n === 0) n--; return p.slice(0, n); };

/** Remainder of a ÷ b (b not zero). */
function pRem(a: Poly, b: Poly): Poly {
  let r = pTrim(a.slice());
  const db = b.length - 1, lead = b[db];
  while (r.length - 1 >= db && r.length) {
    const k = r.length - 1 - db, q = r[r.length - 1].div(lead);
    for (let i = 0; i <= db; i++) r[i + k] = r[i + k].sub(q.mul(b[i]));
    r = pTrim(r);
  }
  return r;
}

/** Quotient of an exact division a ÷ b. */
function pDiv(a: Poly, b: Poly): Poly {
  const r = pTrim(a.slice());
  const db = b.length - 1, lead = b[db];
  const quo: Fraction[] = Array.from({ length: Math.max(0, r.length - db) }, () => F(0));
  for (let k = r.length - 1 - db; k >= 0; k--) {
    const c = r[k + db].div(lead);
    quo[k] = c;
    for (let i = 0; i <= db; i++) r[i + k] = r[i + k].sub(c.mul(b[i]));
  }
  return quo;
}

function pGcd(a: Poly, b: Poly): Poly {
  let [x, y] = [pTrim(a), pTrim(b)];
  while (y.length) [x, y] = [y, pRem(x, y)];
  return x;
}

const toMPoly = (p: Poly, v: string): MPoly => {
  const out: MPoly = new Map();
  p.forEach((c, i) => { if (c.n !== 0) out.set(i === 0 ? '' : i === 1 ? v : `${v}^${i}`, qFrac(c)); });
  return out;
};

/**
 * A rational function of `v` with its common factor cancelled: (x² − 1)/(x − 1) → x + 1. Null when it is not a
 * rational function with rational coefficients or nothing cancels. The result is undefined nowhere the caller
 * did not already know: the caller keeps the original expression for the values (and its holes).
 */
export function cancelRational(node: MathNode, v: string, scope: Record<string, unknown>): MathNode | null {
  const r = rationalForm(node, v, scope);
  if (!r || pTrim(r.den).length < 2) return null;
  const g = pGcd(r.num, r.den);
  if (g.length < 2) return null;
  let num = pDiv(r.num, g), den = pDiv(r.den, g);
  // whole coefficients, without a common factor, and a positive leading coefficient below: (x + 1)/(x − 1)
  const all = [...num, ...den];
  const lcm = all.reduce((m, c) => (m * c.d) / intGcd(m, c.d), 1);
  const content = all.reduce((g0, c) => intGcd(g0, Math.round(Math.abs(c.valueOf() * lcm))), 0) || 1;
  const k = F(lcm, content).mul(den[den.length - 1].valueOf() < 0 ? -1 : 1);
  num = num.map((c) => c.mul(k)); den = den.map((c) => c.mul(k));
  // a constant denominator goes into the coefficients
  if (pTrim(den).length === 1) return polyNode(toMPoly(num.map((c) => c.div(den[0])), v));
  return new math.OperatorNode('/', 'divide', [new math.ParenthesisNode(polyNode(toMPoly(num, v))), new math.ParenthesisNode(polyNode(toMPoly(den, v)))]) as MathNode;
}
