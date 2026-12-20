import type { MathNode } from 'mathjs';
import { compileFn, getAngleUnit, math, setAngleUnit, type Scope } from './compile';

/**
 * Symbolic derivative that matches how functions are evaluated, including in degree mode.
 *
 * In degree mode sin(x) means sin(x°) = sin(x·π/180), so d/dx sin(x) = (π/180)·cos(x), and asin(x) returns
 * degrees, so d/dx asin(x) = (180/π)/√(1 − x²). The expression is rewritten in radians with the factors as
 * placeholder symbols (deg_ = π/180, rad_ = 180/π), differentiated by mathjs, and rewritten back in degrees.
 * ln is differentiated as mathjs's natural log. log10(u) (the user's log) is differentiated as ln(u)/ln 10 with ln 10
 * kept as a placeholder symbol (ln10_), so the result reads 1/(ln(10)·x) rather than 0.43429448190325176/x. The same
 * holds for log2(u) and log(u, b), which are ln(u)/ln(b), and for the natural log of any whole number from 2 up
 * (ln2_ for ln 2): Derivative(log(x, 2)) reads 1/(ln(2)·x), not 1.4426950408889634/x.
 */

const TRIG = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot']);
const ARC: Record<string, string> = { asin: 'asin', acos: 'acos', atan: 'atan', arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
const ARC_NAMES = new Set(Object.values(ARC));
const DEG = 'deg_', RAD = 'rad_';
/** ln n (n a whole number ≥ 2) as a placeholder symbol: ln10_, ln2_. */
const LN = /^ln(\d+)_$/;
const lnSym = (k: number) => new math.SymbolNode(`ln${k}_`) as MathNode;

const fnName = (n: any): string | undefined => (n.isFunctionNode ? n.fn.name : undefined);
const strip = (n: any): any => (n.isParenthesisNode ? strip(n.content) : n);
const isSym = (n: any, name: string) => n.isSymbolNode && n.name === name;
const call = (name: string, args: MathNode[]) => new math.FunctionNode(new math.SymbolNode(name), args) as MathNode;
const times = (a: MathNode, b: MathNode) => new math.OperatorNode('*', 'multiply', [a, b]) as MathNode;
const paren = (n: MathNode) => new math.ParenthesisNode(n) as MathNode;
/** A whole number from 2 to 10^6 written as a constant, or null. */
const wholeBase = (n: any): number | null => {
  const k = n.isConstantNode ? Number(n.value) : NaN;
  return Number.isInteger(k) && k >= 2 && k <= 1e6 ? k : null;
};
const usesLn = (n: MathNode) => { let found = false; n.traverse((c: any) => { if (c.isSymbolNode && LN.test(c.name)) found = true; }); return found; };
/** ln(b) for the engine: the placeholder when b is a whole number, else mathjs log(b). */
const lnOf = (b: MathNode): MathNode => { const k = wholeBase(strip(b)); return k === null ? call('log', [b]) : lnSym(k); };
/** ln(u)/ln(b): a logarithm in base b. */
const logBase = (u: MathNode, b: MathNode) => paren(new math.OperatorNode('/', 'divide', [lnOf(u), lnOf(b)]) as MathNode);

/** ln k that differentiating made (d/dx 2^x = ln(2)·2^x) as the placeholder too, so simplify keeps it exact. */
const lnConstants = (n: MathNode): MathNode => n.transform((c: any) => (fnName(c) === 'log' && c.args.length === 1 && wholeBase(strip(c.args[0])) !== null ? lnSym(wholeBase(strip(c.args[0]))!) : c));

/** Rewrite for mathjs: ln → log, arcsin → asin; in degree mode also make the angle conversions explicit. */
function toEngine(n: MathNode, deg: boolean): MathNode {
  const s = strip(n);
  // π/180 and 180/π from an earlier derivative: back to the symbols, so a second derivative collects them
  if (deg && s.isOperatorNode && s.op === '/' && s.args.length === 2) {
    const [p, q] = s.args.map(strip);
    if (isSym(p, 'pi') && q.isConstantNode && Number(q.value) === 180) return new math.SymbolNode(DEG) as MathNode;
    if (isSym(q, 'pi') && p.isConstantNode && Number(p.value) === 180) return new math.SymbolNode(RAD) as MathNode;
  }
  const m = n.map((c) => toEngine(c, deg)) as any;
  const name = fnName(m);
  // ln 10 from an earlier derivative (or typed), ln 2: the symbol again, so simplify does not fold it into 2.302585…
  if ((name === 'ln' || name === 'log') && m.args.length === 1 && wholeBase(strip(m.args[0])) !== null) return lnSym(wholeBase(strip(m.args[0]))!);
  if ((name === 'log10' || name === 'lg') && m.args.length === 1) return logBase(m.args[0], new math.ConstantNode(10) as MathNode);
  if (name === 'log2' && m.args.length === 1) return logBase(m.args[0], new math.ConstantNode(2) as MathNode);
  if (name === 'log' && m.args.length === 2) return logBase(m.args[0], m.args[1]);
  if (name === 'ln' && m.args.length === 1) return call('log', m.args);
  if (name && TRIG.has(name) && m.args.length === 1 && deg) return call(name, [times(new math.SymbolNode(DEG) as MathNode, paren(m.args[0]))]);
  if (name && ARC[name] && m.args.length === 1) {
    const f = call(ARC[name], m.args);
    return deg ? paren(times(new math.SymbolNode(RAD) as MathNode, f)) : f;
  }
  return m;
}

/**
 * Degree mode, after differentiating: sin(deg_·u) is the degree-mode sin(u) and rad_·asin(u) the degree-mode
 * asin(u). Other radian calls are converted with explicit factors. deg_ and rad_ stay symbols, so simplify
 * can collect them; constants() turns them into π/180 and 180/π afterwards.
 */
function toDegrees(n: MathNode): MathNode {
  const s = n as any;
  const name = fnName(s);
  if (name && TRIG.has(name) && s.args.length === 1) {
    const arg = strip(s.args[0]);
    if (arg.isOperatorNode && arg.op === '*' && arg.args.length === 2 && isSym(arg.args[0], DEG)) return call(name, [toDegrees(arg.args[1])]);
    // any other radian argument r: sin(r) = sin((r/deg_)°)
    return call(name, [new math.OperatorNode('/', 'divide', [paren(toDegrees(arg)), new math.SymbolNode(DEG)]) as MathNode]);
  }
  if (s.isOperatorNode && s.op === '*' && s.args.length === 2 && isSym(s.args[0], RAD)) {
    const f = strip(s.args[1]);
    if (fnName(f) && ARC_NAMES.has(fnName(f)!)) return call(fnName(f)!, f.args.map(toDegrees));
  }
  // a radian asin(u) is deg_·asin(u) in degrees
  if (name && ARC_NAMES.has(name)) return paren(times(new math.SymbolNode(DEG) as MathNode, call(name, s.args.map(toDegrees))));
  return n.map(toDegrees);
}

/**
 * deg_ → π/180, rad_ → 180/π, log → ln (the app's name for the natural log); ln10_ → mathjs log(10), also the natural
 * log, which reads ln(10) in text (toText) and \ln(10) in TeX.
 */
function constants(n: MathNode): MathNode {
  const s = n as any;
  const ln = s.isSymbolNode ? LN.exec(s.name) : null;
  if (ln) return call('log', [new math.ConstantNode(Number(ln[1])) as MathNode]);
  if (isSym(s, DEG)) return math.parse('(pi / 180)') as MathNode;
  if (isSym(s, RAD)) return math.parse('(180 / pi)') as MathNode;
  if (fnName(s) === 'log' && s.args.length === 1) return call('ln', [constants(s.args[0])]);
  return n.map(constants);
}

/** Rename trig functions so that simplify does not evaluate, say, cos(60) in radians. */
const FROZEN = '_frozen_';
function freeze(n: MathNode, on: boolean): MathNode {
  const s = n as any;
  const name = fnName(s);
  const m = n.map((c) => freeze(c, on)) as any;
  if (on && name && (TRIG.has(name) || ARC_NAMES.has(name))) return call(name + FROZEN, m.args);
  if (!on && name?.endsWith(FROZEN)) return call(name.slice(0, -FROZEN.length), m.args);
  return m;
}

/** d/dv of a node, in the given angle unit, simplified. Throws when mathjs cannot differentiate it. */
export function differentiate(node: MathNode, v: string, deg = false): MathNode {
  const d = lnConstants(math.derivative(toEngine(node, deg), v, { simplify: false }));
  // with ln 10 in it, 1/ln10_/x reads 1/(ln(10)·x)
  const simplify = (x: MathNode) => (usesLn(x) ? math.simplify(x, [...(math.simplify as any).rules, 'n1/n2/n3 -> n1/(n2*n3)']) : math.simplify(x));
  const simple = deg ? freeze(simplify(freeze(toDegrees(d), true)), false) : simplify(d);
  return constants(simple);
}

/** Does the node use a trig function (whose meaning depends on the angle unit)? */
export function hasTrig(node: MathNode): boolean {
  let found = false;
  node.traverse((n: any) => { const name = fnName(n); if (name && (TRIG.has(name) || name in ARC)) found = true; });
  return found;
}

/**
 * f(a), f'(a), …, f⁽ⁿ⁾(a) for Taylor polynomials, differentiated in radian form with the angle factors
 * kept as the symbols deg_/rad_ (bound to π/180 and 180/π only when evaluating), evaluated in radians.
 * Throws when mathjs cannot differentiate the node.
 */
export function derivativesAt(node: MathNode, v: string, n: number, a: number, deg: boolean, scope: Scope): number[] {
  // deg_/rad_ stay symbols so simplify never folds (pi/180)^k into a value it treats as zero.
  let d = toEngine(node, deg);
  const lns: Scope = {};
  d.traverse((c: any) => { const m = c.isSymbolNode ? LN.exec(c.name) : null; if (m) lns[c.name] = Math.log(Number(m[1])); });
  const local: Scope = { ...scope, ...lns, ...(deg ? { [DEG]: Math.PI / 180, [RAD]: 180 / Math.PI } : {}) };
  const out: number[] = [];
  const at = (m: MathNode) => (compileFn(m, [v], local) as (x: number) => number)(a);
  const unit = getAngleUnit();
  try {
    setAngleUnit('rad');
    out.push(at(d));
    for (let k = 1; k <= n; k++) {
      d = math.derivative(d, v);
      out.push(at(d));
    }
  } finally {
    setAngleUnit(unit);
  }
  return out;
}
