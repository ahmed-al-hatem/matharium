import { create, all, type MathNode } from 'mathjs';
import { origin, replace, track } from './tracked';

export const math = create(all, {});
math.import(
  {
    ln: (x: number) => Math.log(x),
    lg: (x: number) => Math.log10(x),
  },
  { override: false },
);

export class UndefinedSymbolError extends Error {
  constructor(public symbol: string, public isFunction = false) {
    super(isFunction ? `Unknown function: ${symbol}` : `Undefined variable: ${symbol}`);
  }
}

/** Values a compiled expression may reference by name. */
export type Scope = Record<string, unknown>;

const BUILTIN_CONST: Record<string, string> = {
  pi: 'Math.PI',
  e: 'Math.E',
  E: 'Math.E',
  PI: 'Math.PI',
  phi: '1.618033988749895',
  tau: '(2*Math.PI)',
  Infinity: 'Infinity',
  infinity: 'Infinity',
  true: '1',
  false: '0',
};

export type AngleUnit = 'rad' | 'deg';
let angleUnit: AngleUnit = 'rad';
/** Trig functions take (and inverse trig functions return) this unit in everything compiled afterwards. */
export function setAngleUnit(u: AngleUnit) { angleUnit = u; }
export const getAngleUnit = (): AngleUnit => angleUnit;

const RAD = Math.PI / 180;
/** Degree versions of the trig functions; exact at multiples of 30° and 45° so sin(30) is 0.5, not 0.49999999999999994. */
const snapTrig = (v: number) => { const r = Math.round(v * 2) / 2; return Math.abs(v - r) < 1e-12 ? r : v; };
const DEG = {
  sin: (x: number) => snapTrig(Math.sin(x * RAD)),
  cos: (x: number) => snapTrig(Math.cos(x * RAD)),
  tan: (x: number) => { const m = ((x % 180) + 180) % 180; return m === 90 ? NaN : m === 45 ? 1 : m === 135 ? -1 : m === 0 ? 0 : Math.tan(x * RAD); },
  sec: (x: number) => 1 / DEG.cos(x),
  csc: (x: number) => 1 / DEG.sin(x),
  cot: (x: number) => 1 / DEG.tan(x),
  asin: (x: number) => Math.asin(x) / RAD,
  acos: (x: number) => Math.acos(x) / RAD,
  atan: (x: number) => Math.atan(x) / RAD,
  atan2: (y: number, x: number) => Math.atan2(y, x) / RAD,
};
const DEG_FN: Record<string, keyof typeof DEG> = {
  sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot',
  asin: 'asin', acos: 'acos', atan: 'atan', arcsin: 'asin', arccos: 'acos', arctan: 'atan', atan2: 'atan2',
};

/** Degree trig functions to put in a mathjs scope (spreadsheet formulas, fallback evaluation); empty in radian mode. */
export function angleScope(unit = angleUnit): Record<string, (...a: number[]) => number> {
  return unit === 'deg' ? Object.fromEntries(Object.entries(DEG_FN).map(([n, k]) => [n, DEG[k]])) : {};
}

const MATH_FN: Record<string, string> = {
  sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan',
  asin: 'Math.asin', acos: 'Math.acos', atan: 'Math.atan',
  arcsin: 'Math.asin', arccos: 'Math.acos', arctan: 'Math.atan',
  sinh: 'Math.sinh', cosh: 'Math.cosh', tanh: 'Math.tanh',
  asinh: 'Math.asinh', acosh: 'Math.acosh', atanh: 'Math.atanh',
  exp: 'Math.exp', ln: 'Math.log', log10: 'Math.log10', lg: 'Math.log10', log2: 'Math.log2',
  sqrt: 'Math.sqrt', cbrt: 'Math.cbrt', abs: 'Math.abs', floor: 'Math.floor', ceil: 'Math.ceil',
  round: 'Math.round', sign: 'Math.sign', sgn: 'Math.sign', min: 'Math.min', max: 'Math.max',
  atan2: 'Math.atan2', hypot: 'Math.hypot',
};

function gamma(z: number): number {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

/** Real-valued power: (-8)^(1/3) = -2 like a graphing calculator would. */
function pow(a: number, b: number): number {
  if (a >= 0 || Number.isInteger(b)) return Math.pow(a, b);
  for (let q = 3; q <= 15; q += 2) {
    const p = Math.round(b * q);
    if (Math.abs(p / q - b) < 1e-12) return (p % 2 === 0 ? 1 : -1) * Math.pow(-a, b);
  }
  return NaN;
}

export const H = {
  pow,
  sec: (x: number) => 1 / Math.cos(x),
  csc: (x: number) => 1 / Math.sin(x),
  cot: (x: number) => 1 / Math.tan(x),
  // natural with one argument, as in mathjs (a log the user typed is log10 by now: see userLogs)
  log: (x: number, b?: number) => (b === undefined ? Math.log(x) : Math.log(x) / Math.log(b)),
  nthRoot: (x: number, n = 2) => pow(x, 1 / n),
  mod: (a: number, b: number) => ((a % b) + b) % b,
  fact: (n: number) => (Number.isInteger(n) && n >= 0 && n < 171 ? gamma(n + 1) : gamma(n + 1)),
  gamma,
  deg: DEG,
};

const HELPER_FN = new Set(['sec', 'csc', 'cot', 'log', 'nthRoot', 'mod', 'gamma']);

class Unsupported extends Error {}

/** Names that are "known" and must not be split into products (xy → x*y). */
export function isKnownName(name: string, scope: Scope) {
  return name in BUILTIN_CONST || name in MATH_FN || HELPER_FN.has(name) || name in scope;
}

const PRIME_CALL = /([A-Za-z]\w*)('+)\s*\(/g;
const primeName = (_m: string, n: string, q: string) => `${n}_d${q.length}(`;

/**
 * The user's logarithms: `log(x)` is the base-10 logarithm, as in Arab school curricula; `ln(x)` is the natural one and
 * `log(x, b)` has base b. Trees inside the app follow mathjs, where a one-argument `log` is natural, so a one-argument
 * `log` the user typed becomes `log10` here (unless `log` is the user's own function in `scope`).
 */
export function userLogs(node: MathNode, scope: Scope = {}): MathNode {
  if (typeof scope.log === 'function') return node;
  const fix = (n: any): MathNode => {
    if (n.isFunctionNode && n.fn?.isSymbolNode && n.fn.name === 'log' && n.args.length === 1) {
      return new math.FunctionNode('log10', [n.args[0].transform(fix)]) as MathNode;
    }
    return n;
  };
  return node.transform(fix);
}

/**
 * Text typed when `log` meant the natural logarithm (project files before version 7): each one-argument `log(…)`
 * becomes `ln(…)`, so it keeps its natural-log meaning; `log(x, b)` and text inside double quotes are left as they
 * are (a \" inside quotes does not end the text, as in the parser).
 */
export function legacyLogs(src: string): string {
  // which characters are code, not text in quotes
  const code: boolean[] = [];
  for (let i = 0, inStr = false; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      code[i] = false;
      if (ch === '\\') code[++i] = false;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') { code[i] = false; inStr = true; } else code[i] = true;
  }
  const cuts: number[] = [];
  for (const m of src.matchAll(/\blog\s*\(/g)) {
    const at = m.index!;
    if (!code[at]) continue; // inside a string
    let depth = 0, comma = false;
    for (let i = at + m[0].length - 1; i < src.length; i++) {
      if (!code[i]) continue;
      const ch = src[i];
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch) && --depth === 0) break;
      else if (ch === ',' && depth === 1) comma = true;
    }
    if (!comma) cuts.push(at);
  }
  let out = src;
  for (const at of cuts.reverse()) out = `${out.slice(0, at)}ln${out.slice(at + 3)}`;
  return out;
}

// ---------- whole numbers too big for a float ----------

/**
 * A whole number above 2^53 (a coefficient of (x + 1)^60, 3^40) cannot be a float without losing its last digits.
 * It is kept as a ConstantNode whose value is the nearest float, so it still evaluates and draws, and which also
 * carries its exact digits: the printers (format.ts, toText, toTex) show those.
 */
export function bigConstant(b: bigint): MathNode {
  const node = new math.ConstantNode(Number(b)) as MathNode & { exactInt?: string };
  if (b > BigInt(Number.MAX_SAFE_INTEGER) || b < -BigInt(Number.MAX_SAFE_INTEGER)) node.exactInt = b.toString();
  return node;
}

/** The exact digits of a constant made by bigConstant, or undefined. */
export function exactDigits(node: unknown): string | undefined {
  const n = node as { isConstantNode?: boolean; exactInt?: unknown };
  return n?.isConstantNode && typeof n.exactInt === 'string' ? n.exactInt : undefined;
}

/** Text of an app tree for the user: a natural log (mathjs `log` with one argument) reads `ln`, since `log` means base 10. */
export function toText(node: MathNode, options: Record<string, unknown> = {}): string {
  const handler = (n: any, o: any) => exactDigits(n)
    ?? (n.isFunctionNode && n.fn?.isSymbolNode && n.fn.name === 'log' && n.args.length === 1 ? `ln(${n.args[0].toString(o)})` : undefined);
  return node.toString({ ...options, handler } as never);
}

/** Parse with calculator-friendly tweaks: xy → x*y, f'(x) → f_d1(x), log(x) → log10(x) (see userLogs). */
export function parseExpr(src: string, scope: Scope = {}, vars: string[] = ['x', 'y', 'z', 't']): MathNode {
  const pre = src.replace(PRIME_CALL, primeName);
  let node: MathNode;
  try {
    node = math.parse(pre);
  } catch (e) {
    // keep the text before f'( → f_d1(, with the place of the error in it, so it can be found in what the user typed
    const err = e as Error & { source?: string; char?: number };
    if (e instanceof Error) {
      err.source = src;
      if (pre !== src && typeof err.char === 'number') err.char = origin(replace(track(src), PRIME_CALL, primeName), err.char - 1) + 1;
    }
    throw e;
  }
  const fix = (n: MathNode, path: string): MathNode => {
    if (path === 'fn') return n;
    // x(x + 1) is a product, not a call, unless x is a user function
    if ((n as any).isFunctionNode && (n as any).args.length === 1) {
      const name = (n as any).fn.name as string;
      if (vars.includes(name) && typeof scope[name] !== 'function') {
        const arg = (n as any).args[0].transform(fix) as MathNode;
        return new math.OperatorNode('*', 'multiply', [new math.SymbolNode(name) as MathNode, new math.ParenthesisNode(arg) as MathNode]) as MathNode;
      }
    }
    if ((n as any).isSymbolNode) {
      const name = (n as any).name as string;
      if (!isKnownName(name, scope) && name.length > 1 && [...name].every((ch) => vars.includes(ch))) {
        return [...name].map((ch) => new math.SymbolNode(ch) as MathNode)
          .reduce((a, b) => new math.OperatorNode('*', 'multiply', [a, b]) as MathNode);
      }
    }
    return n;
  };
  return userLogs(node.transform(fix), scope);
}

function gen(node: any, params: string[], scope: Scope): string {
  if (node.isParenthesisNode) return `(${gen(node.content, params, scope)})`;
  if (node.isConstantNode) {
    if (typeof node.value === 'number') return `(${node.value})`;
    if (typeof node.value === 'boolean') return node.value ? '1' : '0';
    throw new Unsupported();
  }
  if (node.isSymbolNode) {
    const n = node.name as string;
    if (params.includes(n)) return `p_${n}`;
    if (n in scope) {
      const v = scope[n];
      if (typeof v === 'number') return `(${v})`;
      throw new Unsupported();
    }
    if (n in BUILTIN_CONST) return BUILTIN_CONST[n];
    throw new UndefinedSymbolError(n);
  }
  if (node.isOperatorNode) {
    const a = node.args.map((x: any) => gen(x, params, scope));
    if (a.length === 1) {
      if (node.op === '-') return `(-${a[0]})`;
      if (node.op === '+') return `(+${a[0]})`;
      if (node.op === '!') return `H.fact(${a[0]})`;
      if (node.op === 'not') return `(${a[0]}?0:1)`;
      throw new Unsupported();
    }
    switch (node.op) {
      case '+': case '-': case '*': case '/': return `(${a[0]}${node.op}${a[1]})`;
      case '^': case '.^': return `H.pow(${a[0]},${a[1]})`;
      case '%': case 'mod': return `H.mod(${a[0]},${a[1]})`;
      case '<': case '>': case '<=': case '>=': return `((${a[0]}${node.op}${a[1]})?1:0)`;
      case '==': return `((${a[0]}===${a[1]})?1:0)`;
      case '!=': return `((${a[0]}!==${a[1]})?1:0)`;
      case 'and': return `((${a[0]}&&${a[1]})?1:0)`;
      case 'or': return `((${a[0]}||${a[1]})?1:0)`;
      case '.*': return `(${a[0]}*${a[1]})`;
      case './': return `(${a[0]}/${a[1]})`;
    }
    throw new Unsupported();
  }
  if (node.isRelationalNode) {
    const p = node.params.map((x: any) => gen(x, params, scope));
    const parts = node.conditionals.map((op: string, i: number) => {
      const o = op === 'smaller' ? '<' : op === 'larger' ? '>' : op === 'smallerEq' ? '<=' : op === 'largerEq' ? '>=' : op === 'equal' ? '===' : '!==';
      return `(${p[i]}${o}${p[i + 1]})`;
    });
    return `((${parts.join('&&')})?1:0)`;
  }
  if (node.isConditionalNode) {
    return `((${gen(node.condition, params, scope)})?(${gen(node.trueExpr, params, scope)}):(${gen(node.falseExpr, params, scope)}))`;
  }
  if (node.isAccessorNode) {
    const obj = node.object;
    if (obj.isSymbolNode && node.index?.dimensions?.length === 1) {
      const target = scope[obj.name] as any;
      const key = node.index.dimensions[0].value;
      if (target && typeof target === 'object' && typeof target[key] === 'number') return `(${target[key]})`;
    }
    throw new Unsupported();
  }
  if (node.isFunctionNode) {
    const name = node.fn.name as string;
    const args = node.args.map((x: any) => gen(x, params, scope)).join(',');
    if (name in scope && typeof scope[name] === 'function') return `S[${JSON.stringify(name)}](${args})`;
    if (angleUnit === 'deg' && name in DEG_FN) return `H.deg.${DEG_FN[name]}(${args})`;
    if (name in MATH_FN) return `${MATH_FN[name]}(${args})`;
    if (HELPER_FN.has(name)) return `H.${name}(${args})`;
    if (name === 'factorial') return `H.fact(${args})`;
    if (name === 'pow') return `H.pow(${args})`;
    const m = /^(\w+)_d(\d)$/.exec(name);
    if (m) throw new UndefinedSymbolError(m[1], true);
    throw new UndefinedSymbolError(name, true);
  }
  throw new Unsupported();
}

/** Compile an expression into a fast JS function of `params`. Falls back to mathjs evaluate. */
export function compileFn(node: MathNode, params: string[], scope: Scope): (...a: number[]) => number {
  try {
    const body = gen(node, params, scope);
    const fn = new Function('H', 'S', `return function(${params.map((p) => 'p_' + p).join(',')}){return ${body};}`)(H, scope);
    return fn as (...a: number[]) => number;
  } catch (e) {
    // EvalError: the page or runtime forbids new Function (a strict Content-Security-Policy, Cloudflare Workers)
    if (!(e instanceof Unsupported) && !(e instanceof EvalError)) throw e;
    const code = node.compile();
    const deg = angleScope();
    return (...a: number[]) => {
      const local: Record<string, unknown> = { ...deg, ...scope };
      params.forEach((p, i) => (local[p] = a[i]));
      try {
        const v = code.evaluate(local);
        return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : NaN;
      } catch {
        return NaN;
      }
    };
  }
}

/**
 * A rough bound on the floating-point rounding error of a constant tree's value (first order): every number and
 * named constant is off by up to one unit in the last place, and each operation passes on how far its value moves
 * when an argument moves by that much, plus its own rounding. NaN when a part cannot be estimated.
 */
function roundingError(node: any, evaluate: (n: MathNode) => number): { v: number; e: number } {
  const EPS = Number.EPSILON;
  if (node.isParenthesisNode) return roundingError(node.content, evaluate);
  if (node.isConstantNode || node.isSymbolNode) {
    const v = node.isConstantNode ? node.value : evaluate(node);
    return typeof v === 'number' ? { v, e: EPS * Math.abs(v) } : { v: NaN, e: NaN };
  }
  if (!(node.isOperatorNode || node.isFunctionNode) || !node.args.length) return { v: NaN, e: NaN };
  const parts = node.args.map((a: any) => roundingError(a, evaluate));
  const v = evaluate(node);
  if (!Number.isFinite(v) || parts.some((p: { e: number }) => !Number.isFinite(p.e))) return { v: NaN, e: NaN };
  let e = EPS * Math.abs(v);
  parts.forEach((p: { v: number; e: number }, i: number) => {
    const d = p.e + EPS * Math.abs(p.v);
    if (!d) return;
    const moved = node.clone();
    moved.args = parts.map((q: { v: number }, j: number) => new math.ConstantNode(j === i ? q.v + d : q.v));
    e += Math.abs(evaluate(moved) - v);
  });
  return { v, e };
}

/** Names whose call draws something new each time (they must not be run again to estimate rounding). */
const IMPURE = /^rand/i;

/**
 * The value of a constant tree with floating-point noise around 0 made exactly 0: sin(π) = 1.2e-16 and
 * 0.1 + 0.2 − 0.3 = 5.6e-17 are below their own rounding error, so they are 0; a small value the user typed, such as
 * 6.626e-34 or e^(−100), is well above it and stays as it is. Only tiny results (below 1e-9) are checked.
 */
export function withoutNoise(node: MathNode, value: number, evaluate: (n: MathNode) => number): number {
  if (!value || !Number.isFinite(value) || Math.abs(value) >= 1e-9) return value;
  let impure = false;
  node.traverse((n: any) => { if (n.isFunctionNode && IMPURE.test(n.fn?.name ?? '')) impure = true; });
  if (impure) return value;
  try {
    const { e } = roundingError(node, evaluate);
    return Number.isFinite(e) && Math.abs(value) <= 8 * e ? 0 : value;
  } catch {
    return value;
  }
}

/** Free symbols of a node (excluding function names and built-ins). */
export function freeSymbols(node: MathNode): Set<string> {
  const out = new Set<string>();
  node.traverse((n: any, path: string) => {
    if (n.isSymbolNode && path !== 'fn' && !(n.name in BUILTIN_CONST)) out.add(n.name);
  });
  return out;
}

const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi',
  'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega', 'Infinity', 'infinity', 'e', 'E']);

/** LaTeX for a user object name: A, P₁, a_1, eq1 (upright-italic word). */
export function texName(name: string): string {
  const m = /^([A-Za-z])_?(\d+)$/.exec(name);
  if (m) return `${m[1]}_{${m[2]}}`;
  if (/^[A-Za-z]$/.test(name)) return name;
  const sub = /^([A-Za-z])_([A-Za-z0-9]+)$/.exec(name);
  if (sub) return `${sub[1]}_{${sub[2]}}`;
  return `\\mathit{${name.replace(/_/g, '\\_')}}`;
}

/** f_d1 → f' (the parser's name for the derivative f'(x)). */
const PRIME = /^([A-Za-z]\w*?)_d(\d)$/;

const nameHandler = (node: any, options: any) => {
  const big = exactDigits(node);
  if (big !== undefined) return big;
  if (node.isSymbolNode && !GREEK.has(node.name) && /^[A-Za-z]\w*$/.test(node.name)) return texName(node.name);
  if (node.isFunctionNode && node.fn?.isSymbolNode) {
    const name = node.fn.name as string;
    const args = () => node.args.map((a: MathNode) => a.toTex(options)).join(',');
    // the natural log (ln, or mathjs log with one argument) is \ln, not an upright "ln" word
    if ((name === 'ln' || name === 'log') && node.args.length === 1) return `\\ln\\left(${args()}\\right)`;
    const p = PRIME.exec(name);
    if (p) return `${texName(p[1])}${"'".repeat(Number(p[2]))}\\left(${args()}\\right)`;
  }
  return undefined;
};

export function toTex(node: MathNode): string {
  try {
    // nameHandler drops the space mathjs puts before a name, so 2·x would read \cdotx and ⌊x⌋ \lfloorx, which
    // KaTeX cannot parse
    return node.toTex({ parenthesis: 'auto', implicit: 'hide', handler: nameHandler }).replace(/\\(cdot|lfloor|rfloor|lceil|rceil)(?=[A-Za-z])/g, '\\$1 ');
  } catch {
    return node.toString();
  }
}
