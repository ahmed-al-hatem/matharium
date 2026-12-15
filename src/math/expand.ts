import type { MathNode } from 'mathjs';
import { math } from './compile';
import { rat, rationalForm, sqrtParts, type Fraction, type Poly } from './exact';

/**
 * Exact expansion for Expand and the cancelling of rational functions for Simplify.
 *
 * mathjs `rationalize` turns √2 into 1.4142135623730951 and 1/3 into 0.3333333333333333, so (x + √2)² came out
 * as x ^ 2 + 2.8284271247461903 * x + 2.0000000000000004. Here a polynomial is kept with fraction coefficients,
 * and √n (n a whole number), π and e stay symbols: √n·√n is n, and a √ in a denominator is removed by
 * multiplying by the conjugate (1/(√3 − 1) = (√3 + 1)/2).
 */

const F = (n: number, d = 1) => math.fraction(n, d) as unknown as Fraction;

/** A monomial's exponents by symbol name, written "x^2*y" (sorted), and its coefficient. */
type MPoly = Map<string, Fraction>;
interface Ratio { num: MPoly; den: MPoly }

/** A √n stands for itself as this symbol while expanding. */
const ROOT = /^__root(\d+)$/;
const rootName = (n: number) => `__root${n}`;

class NotExpandable extends Error {}
const MAX_TERMS = 400;
const MAX_POW = 30;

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

const constant = (c: Fraction): MPoly => (c.n === 0 ? new Map() : new Map([['', c]]));

function addTo(p: MPoly, k: string, c: Fraction) {
  const sum = p.has(k) ? p.get(k)!.add(c) : c;
  if (sum.n === 0) p.delete(k); else p.set(k, sum);
  if (p.size > MAX_TERMS) throw new NotExpandable();
}

function add(a: MPoly, b: MPoly, sign = 1): MPoly {
  const out = new Map(a);
  for (const [k, c] of b) addTo(out, k, sign < 0 ? c.mul(-1) : c);
  return out;
}

/** √n·√n = n: a root symbol keeps the power 0 or 1. */
function mulMono(a: string, b: string): [string, Fraction] {
  const e = parseKey(a);
  for (const [s, k] of Object.entries(parseKey(b))) e[s] = (e[s] ?? 0) + k;
  let c = F(1);
  for (const s of Object.keys(e)) {
    const m = ROOT.exec(s);
    if (m && e[s] >= 2) {
      const n = Number(m[1]);
      c = c.mul(F(n ** Math.floor(e[s] / 2)));
      e[s] %= 2;
    }
  }
  return [key(e), c];
}

function mul(a: MPoly, b: MPoly): MPoly {
  const out: MPoly = new Map();
  for (const [ka, ca] of a) for (const [kb, cb] of b) {
    const [k, c] = mulMono(ka, kb);
    addTo(out, k, ca.mul(cb).mul(c));
  }
  return out;
}

function pow(a: MPoly, n: number): MPoly {
  let out = constant(F(1));
  for (let i = 0; i < n; i++) out = mul(out, a);
  return out;
}

const isConst = (p: MPoly) => p.size === 0 || (p.size === 1 && p.has(''));
const constOf = (p: MPoly) => (p.size === 0 ? F(0) : p.get('')!);

/** p with √n replaced by −√n (the conjugate with respect to that root). */
function conjugate(p: MPoly, root: string): MPoly {
  const out: MPoly = new Map();
  for (const [k, c] of p) out.set(k, parseKey(k)[root] ? c.mul(-1) : c);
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

function build(raw: MathNode): Ratio {
  const n = raw as any;
  if (n.isParenthesisNode) return build(n.content);
  if (n.isConstantNode) {
    const f = typeof n.value === 'number' ? rat(n.value) : null;
    if (!f) throw new NotExpandable();
    return { num: constant(f), den: constant(F(1)) };
  }
  if (n.isSymbolNode) {
    if (n.name === 'Infinity' || n.name === 'infinity') throw new NotExpandable();
    return { num: new Map([[n.name, F(1)]]), den: constant(F(1)) };
  }
  if (n.isFunctionNode && n.fn?.name === 'sqrt' && n.args.length === 1) {
    const v = wholeConst(n.args[0]);
    if (v === null) throw new NotExpandable();
    const [k, m] = sqrtParts(v);
    const num: MPoly = m === 1 ? constant(F(k)) : new Map([[rootName(m), F(k)]]);
    return { num, den: constant(F(1)) };
  }
  if (n.isOperatorNode) {
    const a = n.args.map(build) as Ratio[];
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
        const e = constOf(a[1].num).div(constOf(a[1].den));
        const k = e.valueOf();
        if (!Number.isInteger(k) || Math.abs(k) > MAX_POW) throw new NotExpandable();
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
    if (d.n === 0) throw new NotExpandable();
    const out: MPoly = new Map();
    for (const [k, c] of num) out.set(k, c.div(d));
    return { num: out, den: constant(F(1)) };
  }
  return { num, den };
}

// ---------- back to a tree ----------

const constNode = (c: Fraction): MathNode => {
  const v = c.valueOf();
  const abs = Math.abs(v);
  const node = c.d === 1 ? new math.ConstantNode(abs) : new math.OperatorNode('/', 'divide', [new math.ConstantNode(c.n), new math.ConstantNode(c.d)]);
  return (v < 0 ? new math.OperatorNode('-', 'unaryMinus', [node as MathNode]) : node) as MathNode;
};

function symbolNode(s: string): MathNode {
  const m = ROOT.exec(s);
  return (m ? new math.FunctionNode('sqrt', [new math.ConstantNode(Number(m[1]))]) : new math.SymbolNode(s)) as MathNode;
}

function monoNode(k: string, c: Fraction): MathNode {
  const factors: MathNode[] = [];
  const e = parseKey(k);
  for (const s of Object.keys(e)) {
    const b = symbolNode(s);
    factors.push(e[s] === 1 ? b : new math.OperatorNode('^', 'pow', [b, new math.ConstantNode(e[s])]) as MathNode);
  }
  const abs = c.valueOf() < 0 ? c.mul(-1) : c;
  if (!factors.length) return constNode(c);
  // n/d · x  →  n·x/d, so x/2 rather than 1/2 x
  let prod = factors.reduce((a, b) => new math.OperatorNode('*', 'multiply', [a, b]) as MathNode);
  if (abs.n !== 1) prod = new math.OperatorNode('*', 'multiply', [new math.ConstantNode(abs.n), prod]) as MathNode;
  if (abs.d !== 1) prod = new math.OperatorNode('/', 'divide', [prod, new math.ConstantNode(abs.d)]) as MathNode;
  return c.valueOf() < 0 ? new math.OperatorNode('-', 'unaryMinus', [prod]) as MathNode : prod;
}

function polyNode(p: MPoly): MathNode {
  if (p.size === 0) return new math.ConstantNode(0) as MathNode;
  const terms = [...p].map(([k, c]) => monoNode(k, c));
  return terms.reduce((a, b) => new math.OperatorNode('+', 'add', [a, b]) as MathNode);
}

/**
 * The expansion of `node` with exact coefficients and a denominator without roots, or null when the expression
 * is not a ratio of polynomials in its letters, √n, π and e (sin x, x^(1/2), 0.123456789123: the caller falls
 * back to its own way). Numbers in `scope` (sliders) stay letters, as before.
 */
export function expandExact(node: MathNode): MathNode | null {
  try {
    const r = rationalizeDen(build(node));
    const num = polyNode(r.num);
    return isConst(r.den) ? num : new math.OperatorNode('/', 'divide', [new math.ParenthesisNode(num), new math.ParenthesisNode(polyNode(r.den))]) as MathNode;
  } catch (e) {
    if (e instanceof NotExpandable || e instanceof RangeError) return null;
    throw e;
  }
}

// ---------- cancelling a rational function in one variable ----------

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
  const q: Fraction[] = Array.from({ length: Math.max(0, r.length - db) }, () => F(0));
  for (let k = r.length - 1 - db; k >= 0; k--) {
    const c = r[k + db].div(lead);
    q[k] = c;
    for (let i = 0; i <= db; i++) r[i + k] = r[i + k].sub(c.mul(b[i]));
  }
  return q;
}

function pGcd(a: Poly, b: Poly): Poly {
  let [x, y] = [pTrim(a), pTrim(b)];
  while (y.length) [x, y] = [y, pRem(x, y)];
  return x;
}

const toMPoly = (p: Poly, v: string): MPoly => {
  const out: MPoly = new Map();
  p.forEach((c, i) => { if (c.n !== 0) out.set(i === 0 ? '' : i === 1 ? v : `${v}^${i}`, c); });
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
