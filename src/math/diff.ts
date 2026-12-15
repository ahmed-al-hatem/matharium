import type { MathNode } from 'mathjs';
import { compileFn, getAngleUnit, math, setAngleUnit, type Scope } from './compile';

/**
 * Symbolic derivative that matches how functions are evaluated, including in degree mode.
 *
 * In degree mode sin(x) means sin(x°) = sin(x·π/180), so d/dx sin(x) = (π/180)·cos(x), and asin(x) returns
 * degrees, so d/dx asin(x) = (180/π)/√(1 − x²). The expression is rewritten in radians with the factors as
 * placeholder symbols (deg_ = π/180, rad_ = 180/π), differentiated by mathjs, and rewritten back in degrees.
 * ln is differentiated as mathjs's natural log.
 */

const TRIG = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot']);
const ARC: Record<string, string> = { asin: 'asin', acos: 'acos', atan: 'atan', arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
const ARC_NAMES = new Set(Object.values(ARC));
const DEG = 'deg_', RAD = 'rad_';

const fnName = (n: any): string | undefined => (n.isFunctionNode ? n.fn.name : undefined);
const strip = (n: any): any => (n.isParenthesisNode ? strip(n.content) : n);
const isSym = (n: any, name: string) => n.isSymbolNode && n.name === name;
const call = (name: string, args: MathNode[]) => new math.FunctionNode(new math.SymbolNode(name), args) as MathNode;
const times = (a: MathNode, b: MathNode) => new math.OperatorNode('*', 'multiply', [a, b]) as MathNode;
const paren = (n: MathNode) => new math.ParenthesisNode(n) as MathNode;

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

/** deg_ → π/180, rad_ → 180/π, log → ln (the app's name for the natural log). */
function constants(n: MathNode): MathNode {
  const s = n as any;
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
  const d = math.derivative(toEngine(node, deg), v, { simplify: false });
  const simple = deg ? freeze(math.simplify(freeze(toDegrees(d), true)), false) : math.simplify(d);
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
  const local: Scope = deg ? { ...scope, [DEG]: Math.PI / 180, [RAD]: 180 / Math.PI } : scope;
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
