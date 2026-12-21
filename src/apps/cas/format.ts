import type { MathNode } from 'mathjs';
import { bigConstant, exactDigits, math, texName } from '../../math/compile';
import { fmt } from '../../math/solve';

/**
 * Prints a symbolic result the way a student writes it: terms by descending degree (x − 1, not -1+x),
 * the coefficient first and e^… last in a product ((x − 1)e^x), negative powers as a fraction, √ for ^(1/2).
 * Works on the mathjs tree of the engine's output, so it does not depend on the engine.
 */

// ---------- model ----------

/**
 * A rational coefficient (or a decimal one: d = 1, n not an integer). Past 2^53 a whole numerator or denominator
 * is also kept exactly in bn / bd (n and d are then only the nearest floats, for signs and ordering).
 */
interface Coef { n: number; d: number; bn?: bigint; bd?: bigint }
type Atom =
  | { k: 'sym'; name: string }
  | { k: 'num'; v: Coef }
  | { k: 'fn'; name: string; args: Sum[] }
  | { k: 'sum'; s: Sum }
  | { k: 'raw'; text: string; tex: string };
interface Factor { base: Atom; exp: Sum }
interface Term { c: Coef; f: Factor[] }
export type Sum = Term[];

const gcd = (a: number, b: number): number => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
function coef(n: number, d = 1): Coef {
  if (d < 0) { n = -n; d = -d; }
  if (Number.isInteger(n) && Number.isInteger(d)) { const g = gcd(n, d); return { n: n / g, d: d / g }; }
  return { n: n / d, d: 1 };
}
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
/** The exact fraction of a coefficient, or null for a decimal one. */
function exactOf(c: Coef): [bigint, bigint] | null {
  if (c.bn !== undefined && c.bd !== undefined) return [c.bn, c.bd];
  return Number.isSafeInteger(c.n) && Number.isSafeInteger(c.d) ? [BigInt(c.n), BigInt(c.d)] : null;
}
/** A coefficient from an exact fraction: plain numbers when they fit a float exactly, else with bn / bd. */
function bigCoef(n: bigint, d = 1n): Coef {
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n, b = d;
  while (b) [a, b] = [b, a % b];
  if (a > 1n) { n /= a; d /= a; }
  if (n <= SAFE && n >= -SAFE && d <= SAFE) return { n: Number(n), d: Number(d) };
  return { n: Number(n), d: Number(d), bn: n, bd: d };
}
/** a·b, exactly when both are fractions and the result passes 2^53. */
function cmul(a: Coef, b: Coef): Coef {
  const r = coef(a.n * b.n, a.d * b.d);
  if (a.bn === undefined && b.bn === undefined && Number.isSafeInteger(r.n) && Number.isSafeInteger(r.d)) return r;
  const x = exactOf(a), y = exactOf(b);
  return x && y ? bigCoef(x[0] * y[0], x[1] * y[1]) : r;
}
const cinv = (a: Coef) => (a.bn !== undefined ? bigCoef(a.bd!, a.bn) : coef(a.d, a.n));
const cneg = (a: Coef): Coef => (a.bn !== undefined ? { n: -a.n, d: a.d, bn: -a.bn, bd: a.bd } : coef(-a.n, a.d));
const cabs = (a: Coef): Coef => (a.n < 0 ? cneg(a) : a);
/** The numerator and the denominator of a coefficient, each as a whole coefficient. */
const cnum = (a: Coef): Coef => (a.bn !== undefined ? bigCoef(a.bn) : coef(a.n));
const cden = (a: Coef): Coef => (a.bd !== undefined ? bigCoef(a.bd) : coef(a.d));
const isOneC = (a: Coef) => a.n === 1 && a.d === 1 && a.bn === undefined;
const cval = (a: Coef) => a.n / a.d;
const ONE: Sum = [{ c: coef(1), f: [] }];
const isNum = (s: Sum): Coef | null => (s.length === 1 && s[0].f.length === 0 ? s[0].c : s.length === 0 ? coef(0) : null);
const negate = (s: Sum): Sum => s.map((t) => ({ ...t, c: cneg(t.c) }));

function atomOf(s: Sum): Atom {
  const n = isNum(s);
  if (n) return { k: 'num', v: n };
  if (s.length === 1 && s[0].c.n === 1 && s[0].c.d === 1 && s[0].f.length === 1) {
    const [fa] = s[0].f;
    const e = isNum(fa.exp);
    if (e && e.n === 1 && e.d === 1) return fa.base;
  }
  return { k: 'sum', s };
}

function mul(a: Sum, b: Sum): Sum {
  if (a.length === 1 && b.length === 1) return [{ c: cmul(a[0].c, b[0].c), f: [...a[0].f, ...b[0].f] }];
  const side = (s: Sum): Term => (s.length === 1 ? s[0] : { c: coef(1), f: [{ base: { k: 'sum', s }, exp: ONE }] });
  const x = side(a), y = side(b);
  return [{ c: cmul(x.c, y.c), f: [...x.f, ...y.f] }];
}

function recip(s: Sum): Sum {
  if (s.length === 1) {
    const t = s[0];
    return [{ c: cinv(t.c), f: t.f.map((fa) => ({ base: fa.base, exp: negate(fa.exp) })) }];
  }
  return [{ c: coef(1), f: [{ base: { k: 'sum', s }, exp: negate(ONE) }] }];
}

function pow(base: Sum, exp: Sum): Sum {
  const e = isNum(exp);
  const b = isNum(base);
  if (e && e.d === 1 && Number.isInteger(e.n)) {
    if (b && b.d === 1 && Number.isInteger(b.n) && Math.abs(b.n ** e.n) < 1e15 && e.n >= 0) return [{ c: coef(b.n ** e.n), f: [] }];
    // (x^2)^3 → x^6 and (2x)^2 → 4x^2: safe for integer powers only
    if (base.length === 1 && Number.isInteger(base[0].c.n) && Math.abs(base[0].c.n ** Math.abs(e.n)) < 1e15) {
      const t = base[0];
      const c = e.n >= 0 ? coef(t.c.n ** e.n, t.c.d ** e.n) : coef(t.c.d ** -e.n, t.c.n ** -e.n);
      return [{ c, f: t.f.map((fa) => ({ base: fa.base, exp: mul(fa.exp, exp) })) }];
    }
  }
  return [{ c: coef(1), f: [{ base: atomOf(base), exp }] }];
}

/** The engine's integer constant in periodic solutions (_n) is shown as k. */
const SYM_RENAME: Record<string, string> = { _n: 'k' };

export function toModel(node: MathNode): Sum {
  const n = node as any;
  if (n.isParenthesisNode) return toModel(n.content);
  if (n.isConstantNode) {
    const big = exactDigits(n);
    if (big !== undefined) return [{ c: bigCoef(BigInt(big)), f: [] }];
    const v = Number(n.value);
    return [{ c: coef(v), f: [] }];
  }
  if (n.isSymbolNode) return [{ c: coef(1), f: [{ base: { k: 'sym', name: SYM_RENAME[n.name] ?? n.name }, exp: ONE }] }];
  if (n.isOperatorNode) {
    const a = n.args.map((x: MathNode) => toModel(x));
    if (a.length === 1) {
      if (n.op === '-') return negate(a[0]);
      if (n.op === '+') return a[0];
      if (n.op === '!') return [{ c: coef(1), f: [{ base: { k: 'fn', name: 'factorial', args: [a[0]] }, exp: ONE }] }];
    } else if (a.length === 2) {
      switch (n.op) {
        case '+': return [...a[0], ...a[1]];
        case '-': return [...a[0], ...negate(a[1])];
        case '*': return mul(a[0], a[1]);
        case '/': return mul(a[0], recip(a[1]));
        case '^': return pow(a[0], a[1]);
      }
    }
  }
  if (n.isFunctionNode) {
    const name = n.fn.name as string;
    const args: Sum[] = n.args.map((x: MathNode) => toModel(x));
    if (name === 'sqrt' && args.length === 1) return pow(args[0], [{ c: coef(1, 2), f: [] }]);
    if (name === 'cbrt' && args.length === 1) return pow(args[0], [{ c: coef(1, 3), f: [] }]);
    if (name === 'exp' && args.length === 1) return pow([{ c: coef(1), f: [{ base: { k: 'sym', name: 'e' }, exp: ONE }] }], args[0]);
    return [{ c: coef(1), f: [{ base: { k: 'fn', name, args }, exp: ONE }] }];
  }
  return [{ c: coef(1), f: [{ base: { k: 'raw', text: node.toString(), tex: node.toTex() }, exp: ONE }] }];
}

// ---------- degrees and order ----------

/** Degree of a term in `v` (powers of v only; anything else counts 0). */
function termDegree(t: Term, v: string | null): number {
  if (!v) return 0;
  let d = 0;
  for (const fa of t.f) {
    const e = isNum(fa.exp);
    if (!e) continue;
    if (fa.base.k === 'sym' && fa.base.name === v) d += cval(e);
    else if (fa.base.k === 'sum') d += sumDegree(fa.base.s, v) * cval(e);
  }
  return d;
}
const sumDegree = (s: Sum, v: string | null) => Math.max(0, ...s.map((t) => termDegree(t, v)));

function hasSym(s: Sum, v: string): boolean {
  const atom = (a: Atom): boolean => (a.k === 'sym' ? a.name === v : a.k === 'fn' ? a.args.some((x) => hasSym(x, v)) : a.k === 'sum' ? hasSym(a.s, v) : false);
  return s.some((t) => t.f.some((fa) => atom(fa.base) || hasSym(fa.exp, v)));
}

const CONSTS = new Set(['e', 'pi', 'i', 'Infinity', 'k']);
/** The variable that orders terms: x if present, else the first other letter. */
export function mainVar(s: Sum): string | null {
  const names = new Set<string>();
  const walk = (x: Sum) => x.forEach((t) => t.f.forEach((fa) => {
    if (fa.base.k === 'sym' && !CONSTS.has(fa.base.name)) names.add(fa.base.name);
    if (fa.base.k === 'fn') fa.base.args.forEach(walk);
    if (fa.base.k === 'sum') walk(fa.base.s);
    walk(fa.exp);
  }));
  walk(s);
  if (names.has('x')) return 'x';
  return [...names].sort()[0] ?? null;
}

/** Total degree of a term in all letters (for sums without x). */
function totalDegree(t: Term): number {
  let d = 0;
  for (const fa of t.f) {
    const e = isNum(fa.exp);
    if (e && fa.base.k === 'sym' && !CONSTS.has(fa.base.name)) d += cval(e);
  }
  return d;
}

/** Terms by descending degree in x (or total degree without x), positive terms first on a tie, constants last. */
function orderTerms(s: Sum, v: string | null): Sum {
  const key = (t: Term) => (t.f.length === 0 ? -Infinity : v === 'x' ? termDegree(t, v) + (hasSym([t], v) ? 0.5 : 0) : totalDegree(t));
  return s.map((t, i) => ({ t, i, k: key(t) }))
    .sort((a, b) => b.k - a.k || (a.t.c.n < 0 ? 1 : 0) - (b.t.c.n < 0 ? 1 : 0) || a.i - b.i).map((x) => x.t);
}

/** Factor order in a product: √2, then a, b, x², then (x − 1)(x + 1)(x² + 1), then sin(x), then e^x. */
function factorKey(fa: Factor, v: string | null): [number, number, number, string] {
  const b = fa.base;
  if (b.k === 'num') return [0, 0, 0, ''];
  if (b.k === 'sym') {
    if (b.name === 'e') return [5, 0, 0, ''];
    if (b.name === 'pi' || b.name === 'i') return [0.5, 0, 0, b.name];
    return [1, 0, 0, b.name];
  }
  if (b.k === 'sum') {
    // (x − 1)(x + 1), (x − 1)(x − 2)(x − 3): smaller constants first, the negative one first on a tie
    const c = b.s.find((t) => t.f.length === 0);
    const k = c ? cval(c.c) : 0;
    return [2, sumDegree(b.s, v), Math.abs(k) * 2 + (k > 0 ? 1 : 0), ''];
  }
  return [3, 0, 0, b.k === 'fn' ? b.name : ''];
}
function sortFactors(f: Factor[], v: string | null): Factor[] {
  return f.map((fa, i) => ({ fa, i, k: factorKey(fa, v) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.k[3].localeCompare(b.k[3]) || a.i - b.i)
    .map((x) => x.fa);
}

// ---------- printing ----------

interface Out { text: string; tex: string }
const SUP: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
const sup = (n: number) => String(n).split('').map((ch) => SUP[ch]).join('');
const MINUS = '−';

const TEX_FN = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'arcsin', 'arccos', 'arctan', 'ln', 'log', 'exp', 'min', 'max', 'gcd', 'det']);
const FN_NAME: Record<string, string> = { log: 'ln', asin: 'arcsin', acos: 'arccos', atan: 'arctan' };

function coefOut(c: Coef): Out {
  if (c.bn !== undefined) {
    const n = c.bn.toString(), d = c.bd!.toString();
    return c.bd === 1n ? { text: n, tex: n } : { text: `${n}/${d}`, tex: `\\frac{${n}}{${d}}` };
  }
  if (c.d !== 1) return { text: `${c.n}/${c.d}`, tex: `\\frac{${c.n}}{${c.d}}` };
  if (Number.isInteger(c.n)) return { text: String(c.n), tex: String(c.n) };
  const s = fmt(c.n, 12, false, 0);
  return { text: s, tex: s.replace(/−/g, '-') };
}

function symOut(name: string): Out {
  if (name === 'pi') return { text: 'π', tex: '\\pi' };
  if (name === 'Infinity') return { text: '∞', tex: '\\infty' };
  if (name === 'e' || name === 'i') return { text: name, tex: name };
  return { text: name, tex: texName(name) };
}

function atomOut(a: Atom, v: string | null): Out {
  switch (a.k) {
    case 'sym': return symOut(a.name);
    case 'num': return coefOut(a.v);
    case 'raw': return { text: a.text, tex: a.tex };
    case 'sum': { const s = sumOut(a.s, v); return { text: `(${s.text})`, tex: `\\left(${s.tex}\\right)` }; }
    case 'fn': {
      const args = a.args.map((x) => sumOut(x, v));
      if (a.name === 'abs' && args.length === 1) return { text: `|${args[0].text}|`, tex: `\\left|${args[0].tex}\\right|` };
      if (a.name === 'factorial' && args.length === 1) {
        const inner = a.args[0];
        const simple = isNum(inner) || (inner.length === 1 && inner[0].f.length === 1 && inner[0].c.n === 1 && inner[0].c.d === 1);
        return simple ? { text: `${args[0].text}!`, tex: `${args[0].tex}!` } : { text: `(${args[0].text})!`, tex: `\\left(${args[0].tex}\\right)!` };
      }
      const name = FN_NAME[a.name] ?? a.name;
      const tn = TEX_FN.has(name) ? `\\${name}` : `\\operatorname{${name}}`;
      return { text: `${name}(${args.map((x) => x.text).join(', ')})`, tex: `${tn}\\left(${args.map((x) => x.tex).join(', ')}\\right)` };
    }
  }
}

/** Does the base need brackets before ^? */
function baseNeedsParens(a: Atom): boolean {
  if (a.k === 'num') return a.v.d !== 1 || a.v.n < 0 || !Number.isInteger(a.v.n);
  return a.k === 'raw';
}

function factorOut(fa: Factor, v: string | null): Out {
  const e = isNum(fa.exp);
  const base = atomOut(fa.base, v);
  const wrap = baseNeedsParens(fa.base);
  const bt = wrap ? `(${base.text})` : base.text, bx = wrap ? `\\left(${base.tex}\\right)` : base.tex;
  if (e && e.n === 1 && e.d === 1) return base;
  if (e && e.n === 1 && (e.d === 2 || e.d === 3)) {
    const inner = fa.base.k === 'sum' ? sumOut(fa.base.s, v) : base;
    const single = fa.base.k === 'sym' || (fa.base.k === 'num' && fa.base.v.d === 1 && fa.base.v.n >= 0);
    const t = single ? inner.text : `(${inner.text})`;
    return { text: `${e.d === 2 ? '√' : '∛'}${t}`, tex: e.d === 2 ? `\\sqrt{${inner.tex}}` : `\\sqrt[3]{${inner.tex}}` };
  }
  if (e && e.d === 1 && Number.isInteger(e.n)) return { text: `${bt}${sup(e.n)}`, tex: `{${bx}}^{${e.n}}` };
  const ex = sumOut(fa.exp, v);
  const simpleExp = fa.exp.length === 1 && (fa.exp[0].f.length === 0 ? fa.exp[0].c.d === 1 && fa.exp[0].c.n >= 0 : fa.exp[0].f.length === 1 && fa.exp[0].c.n === 1 && fa.exp[0].c.d === 1 && isNum(fa.exp[0].f[0].exp)?.n === 1 && isNum(fa.exp[0].f[0].exp)?.d === 1);
  return { text: `${bt}^${simpleExp ? ex.text : `(${ex.text})`}`, tex: `{${bx}}^{${ex.tex}}` };
}

const isLetterStart = (s: string) => /^[A-Za-zα-ωπ√∛|]/.test(s);
const singleSym = (s: string) => /^[A-Za-zπ][⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*$/.test(s);

function joinText(parts: string[]): string {
  let out = '';
  for (const p of parts) {
    if (!out) { out = p; continue; }
    const prevNum = /^[\d./]+$/.test(out);
    const glue = out.endsWith(')') || p.startsWith('(') || (prevNum && isLetterStart(p)) || (singleSym(lastToken(out)) && singleSym(p));
    out += glue && !/^\d/.test(p) ? p : `·${p}`;
  }
  return out;
}
const lastToken = (s: string) => /[A-Za-zπ][⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*$/.exec(s)?.[0] ?? '';

function joinTex(parts: string[]): string {
  return parts.reduce((a, p) => (!a ? p : /\d$/.test(a) && /^\d/.test(p) ? `${a} \\cdot ${p}` : `${a} ${p}`), '');
}

/** Unsigned product of a term, as numerator / denominator. */
function termOut(t: Term, v: string | null): Out {
  const num: Factor[] = [], den: Factor[] = [];
  for (const fa of t.f) {
    const e = isNum(fa.exp);
    if (e && cval(e) < 0) den.push({ base: fa.base, exp: [{ c: coef(-e.n, e.d), f: [] }] });
    else num.push(fa);
  }
  const cn = cnum(cabs(t.c)), cd = cden(t.c);
  const nParts = sortFactors(num, v).map((fa) => factorOut(fa, v));
  const dParts = sortFactors(den, v).map((fa) => factorOut(fa, v));
  if (!isOneC(cn) || !nParts.length) nParts.unshift(coefOut(cn));
  if (!isOneC(cd)) dParts.unshift(coefOut(cd));
  const nt = joinText(nParts.map((p) => p.text)), nx = joinTex(nParts.map((p) => p.tex));
  if (!dParts.length) return { text: nt, tex: nx };
  const dt = joinText(dParts.map((p) => p.text)), dx = joinTex(dParts.map((p) => p.tex));
  const dWrap = dParts.length > 1 || /[+−\-·/ ]/.test(dt.replace(/^\(.*\)$/, ''));
  // a sum inside brackets, (ln(x) + 1), needs no second pair: only what is left outside every bracket counts
  let outside = nt, prev = '';
  while (outside !== prev) { prev = outside; outside = outside.replace(/\([^()]*\)/g, ''); }
  const nWrap = /[+−]/.test(outside);
  return { text: `${nWrap ? `(${nt})` : nt}/${dWrap ? `(${dt})` : dt}`, tex: `\\frac{${nx}}{${dx}}` };
}

function sumOut(s: Sum, v: string | null): Out {
  const terms = orderTerms(s.filter((t) => t.c.n !== 0), v);
  if (!terms.length) return { text: '0', tex: '0' };
  let text = '', tex = '';
  terms.forEach((t, i) => {
    const neg = t.c.n < 0;
    const o = termOut(t, v);
    if (i === 0) { text = (neg ? MINUS : '') + o.text; tex = (neg ? '-' : '') + o.tex; return; }
    text += neg ? ` ${MINUS} ${o.text}` : ` + ${o.text}`;
    tex += neg ? ` - ${o.tex}` : ` + ${o.tex}`;
  });
  return { text, tex };
}

// ---------- public ----------

export interface Pretty { text: string; tex: string }

const BIG_INT = /(?<![\w.])(\d{16,})(?![\d.]|e[+-]?\d)/g;
const BIG_NAME = /^__big(\d+)$/;

/**
 * Parse a result string from the engine (mathjs syntax is accepted too). Whole numbers of 16 digits or more
 * (the engine keeps them exact: (2x − 3)^35 has 84702742261530624·x^30) stay exact as bigConstant nodes, which
 * the printer shows with all their digits; mathjs alone would round them to floats.
 */
export function parseResult(src: string): MathNode {
  if (!BIG_INT.test(src)) return math.parse(src);
  BIG_INT.lastIndex = 0;
  const node = math.parse(src.replace(BIG_INT, '(__big$1)'));
  return node.transform((n: any) => {
    const inner = n.isParenthesisNode ? n.content : n;
    const m = inner.isSymbolNode ? BIG_NAME.exec(inner.name) : null;
    return m ? bigConstant(BigInt(m[1])) : n;
  });
}

/** Pretty text and TeX of an expression tree. */
export function prettyNode(node: MathNode, v?: string | null): Pretty {
  const m = toModel(node);
  return sumOut(m, v === undefined ? mainVar(m) : v);
}

/** Pretty text and TeX of a result string; integers and fractions of any size are kept exactly. */
export function pretty(src: string, v?: string | null): Pretty {
  const s = src.trim();
  const big = /^(-?)(\d+)(?:\/(\d+))?$/.exec(s);
  if (big && (big[2].length > 15 || (big[3]?.length ?? 0) > 15)) {
    const sign = big[1] ? MINUS : '';
    return big[3] ? { text: `${sign}${big[2]}/${big[3]}`, tex: `${big[1]}\\frac{${big[2]}}{${big[3]}}` } : { text: sign + big[2], tex: big[1] + big[2] };
  }
  return prettyNode(parseResult(s), v);
}

/** Model pieces for formatting a ± b over a common denominator. */
export function splitFraction(src: string, v: string | null): { num: Pretty; den: Pretty | null; negative: boolean } | null {
  const m = toModel(parseResult(src));
  if (m.length !== 1) return null;
  const t = m[0];
  const num: Factor[] = [], den: Factor[] = [];
  for (const fa of t.f) {
    const e = isNum(fa.exp);
    if (e && cval(e) < 0) den.push({ base: fa.base, exp: [{ c: coef(-e.n, e.d), f: [] }] });
    else num.push(fa);
  }
  const numT: Term = { c: cnum(cabs(t.c)), f: num };
  const denT: Term | null = !isOneC(cden(t.c)) || den.length ? { c: cden(t.c), f: den } : null;
  return { num: termOut(numT, v), den: denT ? termOut(denT, v) : null, negative: t.c.n < 0 };
}

/** Is there a √ (power 1/2) anywhere in the result? */
export function hasRoot(src: string): boolean {
  let found = false;
  const walk = (s: Sum) => s.forEach((t) => t.f.forEach((fa) => {
    const e = isNum(fa.exp);
    if (e && e.d !== 1) found = true;
    if (fa.base.k === 'sum') walk(fa.base.s);
    if (fa.base.k === 'fn') fa.base.args.forEach(walk);
  }));
  walk(toModel(parseResult(src)));
  return found;
}
