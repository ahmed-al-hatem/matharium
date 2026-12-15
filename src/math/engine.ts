import type { MathNode } from 'mathjs';
import { compileFn, freeSymbols, isKnownName, math, parseExpr, setAngleUnit, texName, toTex, toText, UndefinedSymbolError, withoutNoise, type AngleUnit, type Scope } from './compile';
import { asCommand, asList, asPolar, asPolarCurve, asTuple, normalize, splitDefinition, splitRelation } from './parser';
import { clean, extrema, fmt, fmtPt, integrate, derivative as numDeriv, roots, solveSystem } from './solve';
import { definiteIntegral, type DefiniteIntegral } from './quad';
import { exactRoots, factoredTex, factoredText, factorPoly, derivativePoly, polyCoefficients, toExact, type Exact } from './exact';
import { derivativeSteps, factorSteps, solveSteps, systemSteps, type Step } from './steps';
import { angle, asLine, canHostPoint, circleThrough, dist, implicitOf, intersectGeom, mid, paramRange, pointAt, polygonArea, projectOnLine, sub } from './geometry';
import { FITS, fitExpr } from './fit';
import { polarRange, polarXY } from './polar';
import { RIEMANN_RULES, polyAt, riemannSum, solveODE, taylorCoeffs, taylorText, type RiemannRule } from './calculus';
import { derivativesAt, differentiate, hasTrig } from './diff';
import { binomialPmf, fiveNumber, histogram, mean, median, normalCdf, normalPdf, sd } from './stats';
import { evalSheet } from './sheet';
import { describeError, MathError, type EngineErr } from './errors';
import { parseString } from './annotate';
import type { DisplayKey, EqForm, Fn1, Fn2, MObj, Resolved, Value, Vec2, Vec3 } from './types';
import { INNER, OUTER, solveEquation, type IntervalEnd, type Solution } from './equation';
import { cancelRational, expandExact } from './expand';
import { condTexts, domainConds } from './domain';
import { prettyNode } from '../apps/cas/format';

const VARS = ['x', 'y', 'z', 't'];
const NUM_LITERAL = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
/** A number, optionally in degrees (normalize turns ° into *(pi/180)). */
const ANGLE_LITERAL = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*(\*\(pi\/180\))?\s*$/i;
const DEG_SUFFIX = /^([\s\S]*)\*\(pi\/180\)\s*$/;

interface Out {
  value: Value; display?: string; tex?: string;
  /** Translated form of display (the UI shows it instead; display stays the English text). */
  displayKey?: DisplayKey;
  /** exact form of display, built only when shown */
  exact?: () => string;
  steps?: () => Step[] | null; stepsOpen?: boolean;
}

type Fmt = (v: number) => string;

/** The value line of a definite integral that diverges or cannot be decided (never a number for it). */
function improperNote(r: DefiniteIntegral): Pick<Out, 'display' | 'displayKey'> | null {
  if (r.status === 'undefined') return { display: 'The function is not defined on the whole interval', displayKey: { key: 'integral.undefined' } };
  if (r.status === 'unknown' && r.reason === 'work') return { display: 'This integral needs too much computation to evaluate here', displayKey: { key: 'integral.tooHard' } };
  if (r.status === 'unknown') return { display: 'Could not determine whether the integral converges', displayKey: { key: 'integral.unknown' } };
  if (r.status !== 'diverges') return null;
  if (r.value === Infinity) return { display: 'The integral diverges (to +∞)', displayKey: { key: 'integral.divergesPos' } };
  if (r.value === -Infinity) return { display: 'The integral diverges (to −∞)', displayKey: { key: 'integral.divergesNeg' } };
  return { display: 'The integral diverges', displayKey: { key: 'integral.diverges' } };
}

const texEscape = (s: string) => s.replace(/([#$%&_{}])/g, '\\$1').replace(/\^/g, '\\hat{}');

function tryTex(src: string): string {
  const rel = splitRelation(src);
  if (rel) return `${tryTex(rel.lhs)} ${({ '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge' })[rel.op]} ${tryTex(rel.rhs)}`;
  const tup = asTuple(src);
  if (tup) return `\\left(${tup.map(tryTex).join(', ')}\\right)`;
  const pol = asPolar(src);
  if (pol) return `\\left(${tryTex(pol[0])};\\ ${angleTex(pol[1])}\\right)`;
  const list = asList(src);
  if (list) return `\\left\\{${list.map(tryTex).join(', ')}\\right\\}`;
  const cmd = asCommand(src);
  if (cmd) return `\\mathrm{${cmd.name}}\\left(${cmd.args.map(tryTex).join(', ')}\\right)`;
  try {
    return toTex(parseExpr(src));
  } catch {
    return `\\text{${texEscape(src)}}`;
  }
}

function angleTex(src: string): string {
  const m = DEG_SUFFIX.exec(src.trim());
  return m ? `${tryTex(m[1])}^\\circ` : tryTex(src);
}

/** R² rounded down, so a good fit never shows as a perfect 1. */
function r2Text(r2: number, digits: number) {
  if (r2 >= 1 - 1e-12) return '1';
  const p = 10 ** digits;
  return fmt(Math.floor(r2 * p) / p, digits);
}

/** "6π", "2π", "π" for a θ bound. */
function piText(v: number) {
  const k = v / Math.PI;
  if (Math.abs(k - Math.round(k)) < 1e-9) return Math.round(k) === 1 ? 'π' : `${Math.round(k)}π`;
  return fmt(v, 4);
}

/** English text of the solve messages; the UI translates them through `displayKey` (i18n keys solve.*). */
const SOLVE_EN: Record<string, string> = {
  'solve.none': 'no real solution',
  'solve.noneFound': 'no real solution found with |{v}| ≤ {r}',
  'solve.undetermined': 'the solutions could not be determined: none found with |{v}| ≤ {r}, but the search could not be completed',
  'solve.partial': '{list} (not a complete list: there may be more solutions)',
  'solve.all': 'all real numbers ({v} ∈ ℝ)',
  'solve.allExcept': 'all real numbers with {cond}',
  'solve.allDefined': 'every {v} where both sides are defined',
  'solve.allExceptDefined': 'every {v} with {cond} where both sides are defined',
  'solve.intervals': 'infinitely many solutions, e.g. every {v} in {set}',
  'solve.unknown': 'the solutions could not be determined',
};

const fillKey = (text: string, args: Record<string, string> = {}) => text.replace(/\{(\w+)\}/g, (m, k: string) => args[k] ?? m);

/** A partial list shows the roots nearest 0, no more than this many (sin x = 0.5 has infinitely many). */
const PARTIAL_MAX = 10;

/** f, except that a non-zero root is never shown as 0: x² = 10⁻¹² gives x = ±0.000001, not x = 0. */
const nonZero = (f: Fmt, digits: number): Fmt => (x) => { const s = f(x); return s === '0' && x !== 0 ? fmt(x, digits, true).replace(/-/g, '−') : s; };

/** 45123.7 → 40000: a round radius that the search did cover. */
const roundDown = (x: number) => { const p = Math.pow(10, Math.floor(Math.log10(x))); return Math.floor(x / p) * p; };

/** One interval of solutions: [2, 3), with ≈ on an end that is only known to rounding. */
const intervalText = ({ lo, hi }: { lo: IntervalEnd; hi: IntervalEnd }, f: Fmt) =>
  `${lo.open ? '(' : '['}${lo.approx ? '≈' : ''}${f(lo.x)}, ${hi.approx ? '≈' : ''}${f(hi.x)}${hi.open ? ')' : ']'}`;

/**
 * The value line of a Solve that is not a plain list of roots: no solution, an identity, intervals, or a list
 * from a numeric search that could not be completed (it says so instead of passing for every solution).
 */
function solveMessage(sol: Solution, v: string, f: Fmt): Pick<Out, 'display' | 'displayKey'> {
  let key: string;
  const args: Record<string, string> = { v };
  switch (sol.kind) {
    case 'roots':
      if (sol.roots.length) {
        key = 'solve.partial';
        const near = sol.roots.slice().sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, PARTIAL_MAX).sort((a, b) => a - b);
        args.list = near.map((x) => `${v} = ${f(x)}`).join(', ');
      }
      else if (sol.certain) key = 'solve.none';
      else if (sol.complete) { key = 'solve.noneFound'; args.r = String(OUTER); }
      else if (sol.reach >= INNER) { key = 'solve.undetermined'; args.r = String(roundDown(sol.reach)); }
      else key = 'solve.unknown';
      break;
    case 'all':
      if (sol.conds.length) args.cond = sol.conds.map((c) => c.text).join(', ');
      key = sol.conds.length ? (sol.undefinedElsewhere ? 'solve.allExceptDefined' : 'solve.allExcept') : sol.undefinedElsewhere ? 'solve.allDefined' : 'solve.all';
      break;
    case 'intervals': key = 'solve.intervals'; args.set = sol.intervals.map((i) => intervalText(i, f)).join(' ∪ '); break;
    default: key = 'solve.unknown';
  }
  return { display: fillKey(SOLVE_EN[key], args), displayKey: { key, args } };
}

export class Engine {
  scope: Scope = {};
  values = new Map<string, Value>();
  nodes = new Map<string, { node: MathNode; param: string }>();
  /** All objects and the spreadsheet, for commands that look beyond their arguments (Locus, A1:A9 ranges). */
  objs: MObj[] = [];
  sheet: Record<string, string> = {};
  /** How the object being evaluated wants its line equations written. */
  private eqForm: EqForm | undefined;
  constructor(public digits = 4, public opts: EvalOptions = {}) {}

  private f(v: number) { return fmt(v, this.digits, this.opts.sigFigs); }
  /** f with the current object's rounding fixed, for text built later (exact forms are built on first read). */
  private fNow(noise?: number): Fmt { const d = this.digits; return (v) => fmt(v, d, this.opts.sigFigs, noise); }
  private fp(p: Vec2) { return fmtPt(p, this.digits, this.opts.sigFigs); }
  private get deg() { return this.opts.angle === 'deg'; }

  /** Decimal display plus a lazily built exact one (fractions, √, π) from the same template. */
  private dual(make: (n: Fmt) => string, exactFmt?: Fmt, f: Fmt = this.fNow()): Pick<Out, 'display' | 'exact'> {
    const ex = exactFmt ?? ((v: number) => toExact(v)?.text ?? f(v));
    return { display: make(f), exact: () => make(ex) };
  }

  /** Exact roots of a polynomial node (null if not a polynomial), and a formatter that prefers them. */
  private polyRoots(node: MathNode | undefined, param: string, deriv = false): { exact: Exact[] | null; complete: boolean; fmt: Fmt } {
    let c = node ? polyCoefficients(node, param, this.scope) : null;
    if (c && deriv) c = derivativePoly(c);
    const r = c && c.length > 1 ? exactRoots(c) : null;
    const exact = r?.roots ?? null;
    const f = this.fNow();
    const fmt: Fmt = (v) => exact?.find((e) => Math.abs(e.value - v) < 1e-6 * Math.max(1, Math.abs(v)))?.text ?? toExact(v)?.text ?? f(v);
    return { exact, complete: !!r?.complete, fmt };
  }

  register(name: string, v: Value) {
    this.values.set(name, v);
    const s = this.scope;
    switch (v.type) {
      case 'number': s[name] = v.value; break;
      case 'integral': case 'riemann': case 'between': s[name] = v.value; break;
      case 'bars': if (v.value !== undefined) s[name] = v.value; break;
      case 'numbers': s[name] = v.values; break;
      case 'angle': s[name] = this.deg ? (v.value * 180) / Math.PI : v.value; break;
      case 'function': {
        s[name] = v.f;
        // f' and f'' are built on first use: symbolic derivatives are slow and rarely needed
        const n = this.nodes.get(name);
        const deg = this.deg;
        const deriv = (order: 1 | 2, fallback: () => Fn1): Fn1 => {
          if (n) {
            try {
              let d = differentiate(n.node, n.param, deg);
              if (order === 2) d = differentiate(d, n.param, deg);
              return compileFn(d, [n.param], s) as Fn1;
            } catch { /* numeric fallback */ }
          }
          return fallback();
        };
        const lazy = (key: string, make: () => Fn1) => {
          let cached: Fn1 | undefined;
          Object.defineProperty(s, key, { configurable: true, enumerable: true, get: () => (cached ??= make()) });
        };
        lazy(`${name}_d1`, () => deriv(1, () => (x) => numDeriv(v.f, x)));
        lazy(`${name}_d2`, () => deriv(2, () => { const d1 = s[`${name}_d1`] as Fn1; return (x) => numDeriv(d1, x); }));
        break;
      }
      case 'surface': s[name] = v.f; break;
      case 'point': s[name] = { x: v.p.x, y: v.p.y }; break;
      case 'point3d': s[name] = { ...v.p }; break;
      case 'segment': case 'vector': s[name] = dist(v.a, v.b); break;
      case 'polygon': s[name] = polygonArea(v.pts); break;
      case 'circle': s[name] = 2 * Math.PI * v.r; break;
    }
  }

  // ---------- argument helpers ----------
  node(src: string) { return parseExpr(normalize(src), this.scope); }

  /** A constant tree's value, with floating-point noise around 0 made 0 (sin(π) is 0; 6.626e-34 stays). */
  private value(n: MathNode): number {
    const run = (m: MathNode) => compileFn(m, [], this.scope)();
    return withoutNoise(n, run(n), run);
  }

  num(src: string): number {
    const n = this.node(src);
    const v = compileFn(n, [], this.scope)();
    if (!Number.isFinite(v)) throw new MathError('notNumber', [src], `Not a number: ${src}`);
    return v;
  }

  obj(src: string): Value | undefined {
    const name = src.trim();
    if (this.values.has(name)) return this.values.get(name);
    // unknown bare name: let evaluateAll retry once it is defined (or auto-create a slider)
    if (/^[A-Za-z]\w*$/.test(name) && !VARS.includes(name) && !(name in this.scope) && !isKnownName(name, this.scope)) {
      throw new UndefinedSymbolError(name);
    }
    const tup = asTuple(src);
    if (tup) return this.evalTuple(tup).value;
    const pol = asPolar(src);
    if (pol) return this.evalPolar(pol).value;
    const list = asList(src);
    if (list) return this.evalList(list);
    const cmd = asCommand(src);
    if (cmd) return this.command(cmd.name, cmd.args, 'tmp').value;
    return undefined;
  }

  /** Points of a list literal or a named list / polygon. */
  ptList(src: string): Vec2[] {
    const v = this.obj(src);
    if (v?.type === 'points' || v?.type === 'polygon') return v.pts;
    throw new MathError('expectPoints', [src], `Expected a list of points: ${src}`);
  }

  pt(src: string): Vec2 {
    const v = this.obj(src);
    if (v?.type === 'point') return v.p;
    if (v?.type === 'point3d') return { x: v.p.x, y: v.p.y };
    throw new MathError('expectPoint', [src], `Expected a point: ${src}`);
  }

  pt3(src: string): Vec3 {
    const v = this.obj(src);
    if (v?.type === 'point3d') return v.p;
    if (v?.type === 'point') return { ...v.p, z: 0 };
    throw new MathError('expectPoint', [src], `Expected a point: ${src}`);
  }

  /** A function of x: either a function object or an expression in x. */
  fn(src: string): { f: Fn1; node?: MathNode; param: string } {
    const name = src.trim();
    const v = this.values.get(name);
    if (v?.type === 'function') return { f: v.f, node: this.nodes.get(name)?.node, param: v.param };
    if (v) throw new MathError('notFunction', [name], `${name} is not a function`);
    // a bare unknown name here is a missing function, not a number to turn into a slider
    if (/^[A-Za-z]\w*$/.test(name) && !VARS.includes(name) && !(name in this.scope)) throw new UndefinedSymbolError(name, true);
    const n = this.node(src);
    const syms = [...freeSymbols(n)].filter((s) => !(s in this.scope));
    const param = syms.find((s) => VARS.includes(s)) ?? 'x';
    return { f: compileFn(n, [param], this.scope) as Fn1, node: n, param };
  }

  /** Equation (or expression = 0) as difference node. */
  eqNode(src: string): MathNode {
    const rel = splitRelation(normalize(src));
    if (!rel) return this.node(src);
    return new math.OperatorNode('-', 'subtract', [this.node(rel.lhs), new math.ParenthesisNode(this.node(rel.rhs))]) as MathNode;
  }

  /** Both sides of an equation; an expression counts as expression = 0. */
  sides(src: string): [MathNode, MathNode] {
    const rel = splitRelation(normalize(src));
    return rel ? [this.node(rel.lhs), this.node(rel.rhs)] : [this.node(src), new math.ConstantNode(0) as MathNode];
  }

  /** A function of x and y: a two-variable function object or an expression in x, y. */
  fxy(src: string): Fn2 {
    const v = this.values.get(src.trim());
    if (v?.type === 'surface') return v.f;
    const n = this.node(src);
    const bad = this.unknowns(n).filter((u) => u !== 'x' && u !== 'y');
    if (bad.length) throw new UndefinedSymbolError(bad[0]);
    return compileFn(n, ['x', 'y'], this.scope) as Fn2;
  }

  /** Numbers from a list literal {1, 2, 3}, a list object, or a spreadsheet range A1:A20. */
  list(src: string): number[] {
    const s = src.trim();
    const range = /^([A-L])([1-9]\d*):([A-L])([1-9]\d*)$/.exec(s);
    if (range) {
      const cells = evalSheet(this.sheet, this.scope, this.opts.angle);
      const out: number[] = [];
      const [c1, c2] = [range[1], range[3]].map((c) => c.charCodeAt(0)).sort((a, b) => a - b);
      const [r1, r2] = [+range[2], +range[4]].sort((a, b) => a - b);
      for (let c = c1; c <= c2; c++) for (let r = r1; r <= r2; r++) {
        const v = cells[`${String.fromCharCode(c)}${r}`]?.v;
        if (typeof v === 'number') out.push(v);
      }
      if (!out.length) throw new MathError('noNumbers', [s], `No numbers in ${s}`);
      return out;
    }
    const v = this.values.get(s);
    if (v?.type === 'numbers') return v.values;
    if (v) throw new MathError('notNumberList', [s], `${s} is not a list of numbers`);
    const items = asList(s);
    if (items) return items.map((i) => this.num(i));
    if (/^[A-Za-z]\w*$/.test(s)) throw new UndefinedSymbolError(s);
    throw new MathError('expectList', [src], `Expected a list: ${src}`);
  }

  unknowns(n: MathNode) { return [...freeSymbols(n)].filter((s) => !(s in this.scope)); }

  evalTuple(parts: string[]): Out {
    const free = parts.every((p) => NUM_LITERAL.test(p));
    const c = parts.map((p) => clean(this.num(p)));
    if (c.length === 3) return { value: { type: 'point3d', p: { x: c[0], y: c[1], z: c[2] } }, ...this.dual((n) => `(${c.map(n).join(', ')})`) };
    return { value: { type: 'point', p: { x: c[0], y: c[1] }, free }, ...(free ? {} : this.ptDisplay({ x: c[0], y: c[1] })) };
  }

  /** "(r; θ)": a point given by its distance from the origin and its angle. */
  evalPolar([rs, ts]: [string, string]): Out {
    const free = NUM_LITERAL.test(rs) && ANGLE_LITERAL.test(ts);
    const r = this.num(rs), th = this.num(ts);
    const p = { x: clean(r * Math.cos(th)), y: clean(r * Math.sin(th)) };
    return { value: { type: 'point', p, free }, display: this.fp(p) };
  }

  evalList(list: string[]): Value {
    if (list.length && list.every((s) => !asTuple(s) && !asPolar(s))) return { type: 'numbers', values: list.map((s) => this.num(s)) };
    const items = list.map((s) => { const pol = asPolar(s); return pol ? this.evalPolar(pol).value : this.evalTuple(asTuple(s) ?? [s]).value; });
    if (items.every((v) => v.type === 'point')) return { type: 'points', pts: items.map((v) => (v as { p: Vec2 }).p) };
    if (items.every((v) => v.type === 'point3d')) return { type: 'points3d', pts: items.map((v) => (v as { p: Vec3 }).p) };
    throw new MathError('listPointsOnly', [], 'Lists may contain points only');
  }

  ptDisplay(p: Vec2) {
    return this.dual((n) => `(${n(p.x)}, ${n(p.y)})`);
  }

  /** Points as "(x, y), …"; xFmt formats x exactly when the x values are known roots. */
  ptsDisplay(pts: Vec2[], xFmt?: Fmt) {
    if (!pts.length) return { display: 'none' };
    const ex = (v: number) => toExact(v)?.text ?? this.f(v);
    return {
      display: pts.map((p) => this.fp(p)).join(', '),
      exact: () => pts.map((p) => `(${(xFmt ?? ex)(p.x)}, ${ex(p.y)})`).join(', '),
    };
  }

  // ---------- commands ----------
  command(name: string, args: string[], selfName: string): Out {
    const A = args;
    const need = (n: number) => { if (A.length < n) throw new MathError('needArgs', [name, n], `${name} needs ${n} argument${n > 1 ? 's' : ''}`); };
    const lineOf = (s: string) => {
      const v = this.obj(s);
      const l = v && asLine(v);
      if (!l) throw new MathError('expectLine', [s], `Expected a line: ${s}`);
      return l;
    };
    switch (name) {
      case 'Solve': case 'NSolve': {
        need(1);
        const eqs = A.filter((a) => !/^[a-z]$/.test(a));
        if (eqs.length >= 2) {
          const F = compileFn(this.eqNode(eqs[0]), ['x', 'y'], this.scope) as Fn2;
          const G = compileFn(this.eqNode(eqs[1]), ['x', 'y'], this.scope) as Fn2;
          const sol = solveSystem(F, G, 20);
          const sys = [this.sides(eqs[0]), this.sides(eqs[1])];
          return {
            steps: () => systemSteps(sys, this.scope),
            value: { type: 'text', text: '', pts: sol },
            ...(sol.length ? this.dual((m) => sol.map((p) => `{x = ${m(p.x)}, y = ${m(p.y)}}`).join(', ')) : { display: SOLVE_EN['solve.none'], displayKey: { key: 'solve.none' } }),
          };
        }
        const n = this.eqNode(eqs[0]);
        const unk = this.unknowns(n);
        const v = A.find((a) => /^[a-z]$/.test(a)) ?? (unk.includes('x') ? 'x' : unk[0] ?? 'x');
        const extra = unk.filter((u) => u !== v).join(', ');
        if (extra) throw new MathError('unknownVars', [extra], `Unknown values: ${extra}`);
        const [lhs, rhs] = this.sides(eqs[0]);
        const scope = this.scope;
        const steps = () => solveSteps(lhs, rhs, v, scope);
        // exact for polynomials and invertible equations, numeric otherwise; roots outside the domain are dropped
        const sol = solveEquation(lhs, rhs, v, scope);
        if (sol.kind !== 'roots') return { steps, value: { type: 'text', text: '' }, ...solveMessage(sol, v, this.fNow()) };
        const r = sol.roots;
        const value: Value = { type: 'text', text: '', pts: v === 'x' ? r.map((x) => ({ x, y: 0 })) : undefined };
        const f = nonZero(this.fNow(), this.digits);
        if (!r.length || (!sol.certain && !sol.complete)) return { steps, value, ...solveMessage(sol, v, f) };
        // polynomial roots keep their exact forms (√, fractions); the rest are recognised from the decimal
        const exact = sol.certain ? sol.exact : undefined;
        const fmtRoot: Fmt = (x) => {
          const e = exact?.find((c) => Math.abs(c.value - x) < 1e-6 * Math.max(1, Math.abs(x))) ?? toExact(x);
          return e && (e.value !== 0 || x === 0) ? e.text : f(x);
        };
        return { steps, value, display: r.map((x) => `${v} = ${f(x)}`).join(', '), exact: () => r.map((x) => `${v} = ${fmtRoot(x)}`).join(', ') };
      }
      case 'Roots': {
        need(1);
        const { f, node, param } = this.fn(A[0]);
        const [a, b] = A.length >= 3 ? [this.num(A[1]), this.num(A[2])] : [-100, 100];
        const pts = roots(f, a, b).map((x) => ({ x, y: 0 }));
        return { value: { type: 'points', pts }, ...this.ptsDisplay(pts, this.polyRoots(node, param).fmt) };
      }
      case 'Extremum': {
        need(1);
        const { f, node, param } = this.fn(A[0]);
        const [a, b] = A.length >= 3 ? [this.num(A[1]), this.num(A[2])] : [-50, 50];
        const crit = this.polyRoots(node, param, true);
        // numeric extrema are only accurate to ~1e-8: snap them to the exact critical points when known
        const pts = extrema(f, a, b).map((p) => {
          const e = crit.exact?.find((c) => Math.abs(c.value - p.x) < 1e-5 * Math.max(1, Math.abs(p.x)));
          return e ? { x: clean(e.value), y: clean(f(e.value)) } : { x: clean(p.x), y: clean(p.y) };
        });
        return { value: { type: 'points', pts }, ...this.ptsDisplay(pts, crit.fmt) };
      }
      case 'Intersect': {
        need(2);
        const va = this.obj(A[0]), vb = this.obj(A[1]);
        const isFn = (v: Value | undefined, s: string) => v?.type === 'function' || (!v && !splitRelation(s) && !asTuple(s));
        let pts: Vec2[] | null = null;
        let xFmt: Fmt | undefined;
        if (va && vb) pts = intersectGeom(va, vb);
        if (!pts && isFn(va, A[0]) && isFn(vb, A[1])) {
          const fa = this.fn(A[0]), fb = this.fn(A[1]);
          const f = fa.f, g = fb.f;
          pts = roots((x) => f(x) - g(x), -100, 100).map((x) => ({ x, y: clean(f(x)) }));
          if (fa.node && fb.node && fa.param === fb.param) {
            xFmt = this.polyRoots(new math.OperatorNode('-', 'subtract', [fa.node, new math.ParenthesisNode(fb.node)]) as MathNode, fa.param).fmt;
          }
        }
        if (!pts) {
          const ga = va ? implicitOf(va) : compileFn(this.eqNode(A[0]), ['x', 'y'], this.scope) as Fn2;
          const gb = vb ? implicitOf(vb) : compileFn(this.eqNode(A[1]), ['x', 'y'], this.scope) as Fn2;
          if (isFn(va, A[0]) && gb) { const f = this.fn(A[0]).f; pts = roots((x) => gb(x, f(x))).map((x) => ({ x, y: clean(f(x)) })); }
          else if (isFn(vb, A[1]) && ga) { const f = this.fn(A[1]).f; pts = roots((x) => ga(x, f(x))).map((x) => ({ x, y: clean(f(x)) })); }
          else if (ga && gb) pts = solveSystem(ga, gb, 20);
        }
        if (!pts) throw new MathError('cantIntersect', [], 'Could not find where these objects intersect');
        return { value: { type: 'points', pts }, ...this.ptsDisplay(pts, xFmt) };
      }
      case 'Derivative': {
        need(1);
        const { f, node, param } = this.fn(A[0]);
        const order = A.length > 1 ? Math.round(this.num(A[1])) : 1;
        if (node) {
          try {
            let d = node;
            for (let i = 0; i < order; i++) d = differentiate(d, param, this.deg);
            this.nodes.set(selfName, { node: d, param });
            const scope = this.scope;
            // the step-by-step rules are the radian ones (d/dx sin x = cos x)
            const stepsOk = order === 1 && !(this.deg && hasTrig(node));
            return {
              value: { type: 'function', f: compileFn(d, [param], this.scope) as Fn1, param, tex: toTex(d) }, display: undefined,
              tex: `${texName(selfName)}(${param}) = ${toTex(d)}`,
              steps: () => (stepsOk ? derivativeSteps(node, param, scope) : null),
            };
          } catch { /* fall back to numeric */ }
        }
        let g = f;
        for (let i = 0; i < order; i++) { const h = g; g = (x) => numDeriv(h, x); }
        return { value: { type: 'function', f: g, param, tex: '' } };
      }
      case 'Integral': {
        need(1);
        const { f, param } = this.fn(A[0]);
        if (A.length >= 3) {
          const a = this.num(A[1]), b = this.num(A[2]);
          const r = definiteIntegral(f, a, b);
          const value = r.value;
          return { value: { type: 'integral', f, a, b, value }, ...(improperNote(r) ?? this.dual((n) => `= ${n(value)}`)) };
        }
        const F: Fn1 = (x) => integrate(f, 0, x, 200);
        return { value: { type: 'function', f: F, param, tex: '' }, display: 'numeric antiderivative, F(0) = 0' };
      }
      case 'IntegralBetween': {
        need(4);
        const f = this.fn(A[0]).f, g = this.fn(A[1]).f;
        const a = this.num(A[2]), b = this.num(A[3]);
        const r = definiteIntegral((x) => f(x) - g(x), a, b);
        const value = r.value;
        return { value: { type: 'between', f, g, a, b, value }, ...(improperNote(r) ?? { display: `= ${this.f(value)}` }) };
      }
      case 'RiemannSum': {
        need(4);
        const { f } = this.fn(A[0]);
        const a = this.num(A[1]), b = this.num(A[2]);
        const n = Math.round(this.num(A[3]));
        if (n < 1 || n > 10000) throw new MathError('riemannN', [], 'n must be between 1 and 10000');
        const rule = (A[4] ?? 'left').replace(/["']/g, '').trim().toLowerCase() as RiemannRule;
        const rules = RIEMANN_RULES.map((r) => `"${r}"`).join(', ');
        if (!RIEMANN_RULES.includes(rule)) throw new MathError('riemannRule', [rules], `Rule must be one of ${rules}`);
        const value = riemannSum(f, a, b, n, rule);
        return { value: { type: 'riemann', f, a, b, n, rule, value }, display: `= ${this.f(value)}` };
      }
      case 'TaylorPolynomial': {
        need(3);
        const { f, node, param } = this.fn(A[0]);
        const a = this.num(A[1]);
        const n = Math.round(this.num(A[2]));
        if (n < 0 || n > 20) throw new MathError('taylorDegree', [], 'Degree must be between 0 and 20');
        let derivs: number[] | null = null;
        if (node) {
          try { derivs = derivativesAt(node, param, n, a, this.deg, this.scope); derivs[0] = f(a); } catch { derivs = null; }
        }
        if (!derivs) {
          if (n > 4) throw new MathError('cantDiff', [], 'Cannot differentiate this function symbolically');
          derivs = [f(a)];
          for (let k = 1; k <= n; k++) {
            let g = f;
            for (let i = 0; i < k; i++) { const h = g; g = (x) => numDeriv(h, x); }
            derivs.push(g(a));
          }
        }
        if (!derivs.every(Number.isFinite)) throw new MathError('notDiffAt', [], 'The function is not differentiable at this point');
        const c = taylorCoeffs(derivs);
        // coefficients as fractions where they are rational (in degree mode: rational multiples of (π/180)^k)
        const pn = parseExpr(taylorText(derivs, a, this.deg ? Math.PI / 180 : 1));
        this.nodes.set(selfName, { node: pn, param: 'x' });
        return { value: { type: 'function', f: polyAt(c, a), param: 'x', tex: toTex(pn) }, tex: `${texName(selfName)}(x) = ${toTex(pn)}` };
      }
      case 'SlopeField': {
        need(1);
        return { value: { type: 'slopefield', F: this.fxy(A[0]) } };
      }
      case 'SolveODE': {
        need(2);
        const F = this.fxy(A[0]);
        const p = this.pt(A[1]);
        return { value: { type: 'function', f: solveODE(F, p.x, p.y), param: 'x', tex: '' }, display: `y(${this.f(p.x)}) = ${this.f(p.y)}` };
      }
      case 'Mean': case 'Median': case 'SD': {
        need(1);
        const xs = A.length > 1 ? A.map((a) => this.num(a)) : this.list(A[0]);
        const value = (name === 'Mean' ? mean : name === 'Median' ? median : sd)(xs);
        return { value: { type: 'number', value }, display: `= ${this.f(value)}` };
      }
      case 'Histogram': {
        need(1);
        const xs = this.list(A[0]);
        const w = A.length > 1 ? this.num(A[1]) : (Math.max(...xs) - Math.min(...xs) || 1) / Math.ceil(Math.log2(xs.length) + 1);
        return { value: { type: 'bars', bars: histogram(xs, w) }, display: `n = ${xs.length}` };
      }
      case 'BoxPlot': {
        need(1);
        const s5 = fiveNumber(this.list(A[0]));
        const y = A.length > 1 ? this.num(A[1]) : 1;
        return { value: { type: 'boxplot', s: s5, y }, display: s5.map((v) => this.f(v)).join(', ') };
      }
      case 'Normal': {
        need(2);
        const mu = this.num(A[0]), sig = this.num(A[1]);
        if (!(sig > 0)) throw new MathError('sigmaPositive', [], 'σ must be positive');
        const f = normalPdf(mu, sig);
        if (A.length >= 4) {
          const a = this.num(A[2]), b = this.num(A[3]);
          const value = normalCdf(mu, sig, b) - normalCdf(mu, sig, a);
          return { value: { type: 'integral', f, a, b, value }, display: `P(${this.f(a)} ≤ X ≤ ${this.f(b)}) = ${this.f(value)}` };
        }
        if (A.length === 3 && A[2].trim() !== 'x') {
          const x = this.num(A[2]);
          const value = normalCdf(mu, sig, x);
          return { value: { type: 'number', value }, display: `P(X ≤ ${this.f(x)}) = ${this.f(value)}` };
        }
        return { value: { type: 'function', f, param: 'x', tex: '' }, display: `μ = ${this.f(mu)}, σ = ${this.f(sig)}` };
      }
      case 'Binomial': {
        need(2);
        const n = this.num(A[0]), p = this.num(A[1]);
        const pmf = binomialPmf(n, p);
        const ranged = A.length >= 4;
        const lo = ranged ? this.num(A[2]) : 0, hi = ranged ? this.num(A[3]) : -1;
        const bars = pmf.map((h, k) => ({ x0: k - 0.5, x1: k + 0.5, h, hi: k >= lo && k <= hi }));
        if (ranged) {
          const value = pmf.reduce((s, h, k) => (k >= lo && k <= hi ? s + h : s), 0);
          return { value: { type: 'bars', bars, value }, display: `P(${this.f(lo)} ≤ X ≤ ${this.f(hi)}) = ${this.f(value)}` };
        }
        return { value: { type: 'bars', bars }, display: `μ = ${this.f(n * p)}, σ = ${this.f(Math.sqrt(n * p * (1 - p)))}` };
      }
      case 'Point': {
        need(1);
        const src = A[0].trim();
        let target = this.obj(src);
        if (!target) { const g = this.fn(src); target = { type: 'function', f: g.f, param: g.param, tex: '' }; }
        if (!canHostPoint(target)) throw new MathError('pointHost', [], 'Point needs a function, circle, line, segment, polygon or curve');
        const t = A.length > 1 ? this.num(A[1]) : target.type === 'curve' ? target.t0 : 0;
        const q = pointAt(target, t);
        if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) throw new MathError('pointOutside', [], 'The point is outside the object');
        const p = { x: clean(q.x), y: clean(q.y) };
        return { value: { type: 'point', p, free: false, on: { src, target, t } }, display: this.fp(p) };
      }
      case 'Locus': {
        need(2);
        const qName = A[0].trim(), pName = A[1].trim();
        const nameOf = (o: MObj) => splitDefinition(o.input).name ?? o.name;
        const byName = new Map(this.objs.map((o) => [nameOf(o), o]));
        if (!byName.has(qName)) throw new UndefinedSymbolError(qName);
        const pv = this.values.get(pName);
        if (!pv) throw new UndefinedSymbolError(pName);
        if (pv.type !== 'point' || !pv.on) throw new MathError('locusMover', [pName, `${pName} = Point(c)`], `${pName} must be a point on an object, e.g. ${pName} = Point(c)`);
        const on = pv.on;
        // everything Q is built from (except other loci), re-evaluated with P moved along its object
        const deps = new Set<MObj>();
        const stack = [qName];
        while (stack.length) {
          const o = byName.get(stack.pop()!);
          if (!o || deps.has(o) || /\bLocus\s*\(/.test(o.input)) continue;
          deps.add(o);
          for (const w of o.input.match(/[A-Za-z]\w*/g) ?? []) if (byName.has(w)) stack.push(w);
        }
        const pObj = byName.get(pName)!, qObj = byName.get(qName)!;
        if (!deps.has(pObj)) throw new MathError('locusIndep', [qName, pName], `${qName} does not depend on ${pName}`);
        const [t0, t1] = paramRange(on.target);
        const N = 200;
        const pts: Vec2[] = [];
        for (let i = 0; i <= N; i++) {
          const t = t0 + ((t1 - t0) * i) / N;
          const moved = [...deps].map((o) => (o === pObj ? { ...o, input: `${pName} = Point(${on.src}, ${t})` } : o));
          const q = run(moved, this.digits, this.sheet, this.opts).results.find((r) => r.obj.id === qObj.id)?.value;
          pts.push(q?.type === 'point' ? q.p : { x: NaN, y: NaN });
        }
        if (!pts.some((p) => Number.isFinite(p.x))) throw new MathError('locusPoint', [qName], `${qName} must be a point`);
        return { value: { type: 'polyline', pts } };
      }
      case 'Simplify': case 'Expand': {
        need(1);
        const n = this.node(A[0]);
        const letters = this.unknowns(n);
        // exactly first: √2 and 1/3 stay exact, a √ leaves the denominator, a common factor of a fraction cancels
        const exact = name === 'Expand' ? expandExact(n) : letters.length === 1 ? cancelRational(n, letters[0], this.scope) : null;
        let r: MathNode;
        if (exact) r = exact;
        else try { r = name === 'Expand' ? math.rationalize(n) as MathNode : math.simplify(n); } catch { r = math.simplify(n); }
        const unk = this.unknowns(r);
        const param = unk.find((u) => VARS.includes(u)) ?? 'x';
        this.nodes.set(selfName, { node: r, param });
        if (!unk.length) { const value = this.value(r); return { value: { type: 'number', value }, ...this.dual((m) => `= ${m(value)}`, undefined, this.fNow(0)) }; }
        let text = toText(r);
        if (exact || prettyPrintable(r)) { try { text = prettyNode(r).text; } catch { /* plain text */ } }
        if (exact && name === 'Simplify') {
          // what the cancelled form no longer says: (x² − 1)/(x − 1) = x + 1 only for x ≠ 1
          const had = condTexts(domainConds(n, param, this.scope), param, this.scope);
          const has = new Set(condTexts(domainConds(r, param, this.scope), param, this.scope).map((c) => c.text));
          const lost = had.filter((c) => !has.has(c.text));
          if (lost.length) text += `, ${lost.map((c) => c.text).join(', ')}`;
        }
        // the values come from the expression as given, so the graph keeps its holes
        const src = exact ? n : r;
        if (unk.includes('x') && unk.includes('y')) return { value: { type: 'surface', f: compileFn(src, ['x', 'y'], this.scope) as Fn2 }, display: `= ${text}` };
        return { value: { type: 'function', f: compileFn(src, [param], this.scope) as Fn1, param, tex: toTex(r) }, display: `= ${text}` };
      }
      case 'Factor': {
        need(1);
        const { f, node, param } = this.fn(A[0]);
        const c = node && polyCoefficients(node, param, this.scope);
        if (!c) throw new MathError('factorPoly', [], 'Factor needs a polynomial with rational coefficients');
        const fz = factorPoly(c);
        if (node) this.nodes.set(selfName, { node, param });
        return { value: { type: 'function', f, param, tex: factoredTex(fz, param) }, display: `= ${factoredText(fz, param)}`, steps: () => factorSteps(c, param) };
      }
      case 'Steps': {
        need(1);
        // Steps(Solve(…)), Steps(Derivative(…)), Steps(Factor(…)), or an equation / system to solve
        const bad = new MathError('stepsCmd', [], 'Steps works with Solve, Derivative and Factor');
        const inner = A.length === 1 ? asCommand(A[0]) : null;
        if (inner && !['Solve', 'NSolve', 'Derivative', 'Factor'].includes(inner.name)) throw bad;
        const out = inner ? this.command(inner.name, inner.args, selfName) : this.command('Solve', A, selfName);
        if (!out.steps) throw bad;
        return { ...out, stepsOpen: true };
      }
      case 'Tangent': {
        need(2);
        const { f } = this.fn(A[1]);
        const pv = this.values.get(A[0].trim());
        const x0 = pv?.type === 'point' ? pv.p.x : this.num(A[0]);
        const y0 = f(x0), m = numDeriv(f, x0);
        const v: Value = { type: 'line', a: { x: x0, y: y0 }, b: { x: x0 + 1, y: y0 + m } };
        return { value: v, display: this.lineEq(v.a, v.b) };
      }
      case 'Segment': { need(2); const a = this.pt(A[0]), b = this.pt(A[1]); return { value: { type: 'segment', a, b }, ...this.dual((n) => `= ${n(dist(a, b))}`) }; }
      case 'Line': { need(2); const a = this.pt(A[0]); const bv = this.obj(A[1]); const l = bv && asLine(bv);
        const b = l ? { x: a.x + l.d.x, y: a.y + l.d.y } : this.pt(A[1]);
        return { value: { type: 'line', a, b }, display: this.lineEq(a, b) }; }
      case 'Ray': { need(2); return { value: { type: 'ray', a: this.pt(A[0]), b: this.pt(A[1]) } }; }
      case 'Vector': {
        need(1);
        if (A.length === 1) {
          const v = this.obj(A[0]);
          if (v?.type === 'point3d') return { value: { type: 'vector3d', a: { x: 0, y: 0, z: 0 }, b: v.p } };
          const b = this.pt(A[0]);
          return { value: { type: 'vector', a: { x: 0, y: 0 }, b }, ...this.ptDisplay(b) };
        }
        const va = this.obj(A[0]), vb = this.obj(A[1]);
        if (va?.type === 'point3d' || vb?.type === 'point3d') return { value: { type: 'vector3d', a: this.pt3(A[0]), b: this.pt3(A[1]) } };
        const a = this.pt(A[0]), b = this.pt(A[1]);
        return { value: { type: 'vector', a, b }, ...this.ptDisplay(sub(b, a)) };
      }
      case 'Circle': {
        need(2);
        if (A.length >= 3) {
          const c = circleThrough(this.pt(A[0]), this.pt(A[1]), this.pt(A[2]));
          if (!c) throw new MathError('collinear', [], 'Points are collinear');
          return { value: { type: 'circle', ...c }, display: this.circleEq(c.c, c.r) };
        }
        const c = this.pt(A[0]);
        const second = this.obj(A[1]);
        // a slider radius may pass through negative values while animating
        const r = second?.type === 'point' ? dist(c, second.p) : Math.abs(this.num(A[1]));
        return { value: { type: 'circle', c, r }, display: this.circleEq(c, r) };
      }
      case 'Polygon': {
        need(3);
        const pts = A.map((a) => this.pt(a));
        return { value: { type: 'polygon', pts }, ...this.dual((n) => `area = ${n(polygonArea(pts))}`) };
      }
      case 'Midpoint': {
        need(1);
        let p: Vec2;
        if (A.length === 1) { const v = this.obj(A[0]); if (v?.type !== 'segment') throw new MathError('expectSegment', [], 'Expected a segment'); p = mid(v.a, v.b); }
        else p = mid(this.pt(A[0]), this.pt(A[1]));
        return { value: { type: 'point', p, free: false }, ...this.ptDisplay(p) };
      }
      case 'Perpendicular': case 'Parallel': {
        need(2);
        const p = this.pt(A[0]); const l = lineOf(A[1]);
        const d = name === 'Parallel' ? l.d : { x: -l.d.y, y: l.d.x };
        const b = { x: p.x + d.x, y: p.y + d.y };
        return { value: { type: 'line', a: p, b }, display: this.lineEq(p, b) };
      }
      case 'PerpendicularBisector': {
        need(2);
        const a = this.pt(A[0]), b = this.pt(A[1]); const m = mid(a, b); const d = sub(b, a);
        const e = { x: m.x - d.y, y: m.y + d.x };
        return { value: { type: 'line', a: m, b: e }, display: this.lineEq(m, e) };
      }
      case 'Distance': {
        need(2);
        const a = this.pt(A[0]); const bv = this.obj(A[1]);
        const l = bv && asLine(bv);
        const value = l ? dist(a, projectOnLine(a, l)) : dist(a, this.pt(A[1]));
        return { value: { type: 'number', value }, ...this.dual((n) => `= ${n(value)}`) };
      }
      case 'Angle': {
        need(3);
        const a = this.pt(A[0]), b = this.pt(A[1]), c = this.pt(A[2]);
        const value = angle(a, b, c);
        const deg = (value * 180) / Math.PI;
        // in degrees: "= 45°"; in radians: "= 0.7854 rad", exactly "= π/4"
        const exact = this.deg ? () => `= ${toExact(deg)?.text ?? this.f(deg)}°` : () => { const rad = toExact(value); return rad ? `= ${rad.text}` : `= ${this.f(value)} rad`; };
        return { value: { type: 'angle', a, b, c, value }, display: this.deg ? `= ${this.f(deg)}°` : `= ${this.f(value)} rad`, exact };
      }
      case 'Area': {
        need(1);
        const v = this.obj(A[0]);
        let value: number;
        if (v?.type === 'polygon') value = polygonArea(v.pts);
        else if (v?.type === 'circle') value = Math.PI * v.r ** 2;
        else if (A.length >= 3) value = polygonArea(A.map((a) => this.pt(a)));
        else throw new MathError('areaNeeds', [], 'Area needs a polygon or circle');
        return { value: { type: 'number', value }, ...this.dual((n) => `= ${n(value)}`) };
      }
      case 'Length': {
        need(1);
        const v = this.obj(A[0]);
        let value: number;
        if (v && (v.type === 'segment' || v.type === 'vector')) value = dist(v.a, v.b);
        else if (v?.type === 'circle') value = 2 * Math.PI * v.r;
        else if (v?.type === 'point') value = Math.hypot(v.p.x, v.p.y);
        else throw new MathError('lengthNeeds', [], 'Length needs a segment, vector or circle');
        return { value: { type: 'number', value }, ...this.dual((n) => `= ${n(value)}`) };
      }
      case 'Slope': {
        need(1);
        const l = lineOf(A[0]);
        const value = l.d.y / l.d.x;
        return { value: { type: 'number', value }, ...this.dual((n) => `= ${n(value)}`) };
      }
      case 'Reflect': {
        need(2);
        const p = this.pt(A[0]); const m = this.obj(A[1]);
        const l = m && asLine(m);
        const q = l ? projectOnLine(p, l) : this.pt(A[1]);
        const r = { x: 2 * q.x - p.x, y: 2 * q.y - p.y };
        return { value: { type: 'point', p: r, free: false }, ...this.ptDisplay(r) };
      }
      case 'Rotate': {
        need(2);
        // 90° is already in radians (normalize made it 90*(pi/180)); a bare 90 is degrees in degree mode
        const degIn = DEG_SUFFIX.exec(A[1].trim());
        const p = this.pt(A[0]);
        const th = degIn ? this.num(degIn[1]) * Math.PI / 180 : this.num(A[1]) * (this.deg ? Math.PI / 180 : 1);
        const c = A[2] ? this.pt(A[2]) : { x: 0, y: 0 };
        const dx = p.x - c.x, dy = p.y - c.y;
        const r = { x: clean(c.x + dx * Math.cos(th) - dy * Math.sin(th)), y: clean(c.y + dx * Math.sin(th) + dy * Math.cos(th)) };
        return { value: { type: 'point', p: r, free: false }, ...this.ptDisplay(r) };
      }
      case 'Translate': {
        need(2);
        const p = this.pt(A[0]); const v = this.obj(A[1]);
        const d = v?.type === 'vector' ? sub(v.b, v.a) : this.pt(A[1]);
        const r = { x: p.x + d.x, y: p.y + d.y };
        return { value: { type: 'point', p: r, free: false }, ...this.ptDisplay(r) };
      }
      case 'Curve': {
        need(5);
        const is3 = A.length >= 6;
        const t = A[is3 ? 3 : 2].trim();
        const t0 = this.num(A[is3 ? 4 : 3]), t1 = this.num(A[is3 ? 5 : 4]);
        const c = (i: number) => compileFn(this.node(A[i]), [t], this.scope) as Fn1;
        if (is3) return { value: { type: 'curve3d', fx: c(0), fy: c(1), fz: c(2), t0, t1 } };
        return { value: { type: 'curve', fx: c(0), fy: c(1), t0, t1 } };
      }
      case 'Surface': {
        need(9);
        const u = A[3].trim(), v = A[6].trim();
        const c = (i: number) => compileFn(this.node(A[i]), [u, v], this.scope) as Fn2;
        return { value: { type: 'psurface', fx: c(0), fy: c(1), fz: c(2), u0: this.num(A[4]), u1: this.num(A[5]), v0: this.num(A[7]), v1: this.num(A[8]) } };
      }
      case 'Text': {
        need(1);
        const text = parseString(A[0]);
        if (text === null) throw new MathError('textString', [], 'Text needs a quoted string, e.g. Text("hello", (1, 2))');
        const screen = A[2] !== undefined && parseString(A[2]) === 'screen';
        const p = A[1] ? this.pt(A[1]) : { x: 0, y: 0 };
        return { value: { type: 'label', text, p, screen }, tex: `${texName(selfName)} = \\text{${texEscape(text)}}` };
      }
      case 'Stroke': {
        need(1);
        const items = A.length === 1 ? asList(A[0]) ?? A : A;
        const pts = items.map((a) => this.pt(a));
        if (pts.length < 2) throw new MathError('strokePoints', [], 'Stroke needs at least two points');
        return { value: { type: 'stroke', pts, arrow: false }, tex: `${texName(selfName)} = \\mathrm{Stroke}\\left(${pts.length}\\right)` };
      }
      case 'Arrow': {
        need(2);
        return { value: { type: 'stroke', pts: [this.pt(A[0]), this.pt(A[1])], arrow: true } };
      }
      case 'FitLine': case 'FitPoly': case 'FitExp': case 'FitLog': case 'FitPow': case 'FitSin': {
        need(name === 'FitPoly' ? 2 : 1);
        const fit = FITS[name](this.ptList(A[0]), name === 'FitPoly' ? this.num(A[1]) : undefined);
        // full precision for f' and Derivative, rounded coefficients for display
        this.nodes.set(selfName, { node: this.node(fitExpr(fit)), param: 'x' });
        const tex = toTex(this.node(fitExpr(fit, this.digits)));
        return {
          value: { type: 'function', f: fit.f, param: 'x', tex },
          tex: `${texName(selfName)}(x) = ${tex}`,
          display: `R² = ${r2Text(fit.r2, Math.max(4, this.digits))}`,
        };
      }
      case 'Sphere': {
        need(2);
        const c = this.pt3(A[0]); const r = this.num(A[1]);
        return { value: { type: 'sphere', c, r }, display: `r = ${this.f(r)}` };
      }
    }
    throw new MathError('unknownCmd', [name], `Unknown command: ${name}`);
  }

  /** The line through a and b, written in the current object's equation form. */
  lineEq(a: Vec2, b: Vec2) {
    let A = b.y - a.y, B = a.x - b.x, C = A * a.x + B * a.y;
    const sign = (v: number) => (v < 0 ? '−' : '+');
    if (this.eqForm === 'parametric') {
      return `X = ${this.fp(a)} + λ(${this.f(b.x - a.x)}, ${this.f(b.y - a.y)})`;
    }
    if (this.eqForm === 'implicit') {
      // ax + by = c with a positive leading coefficient, in lowest whole terms, or scaled so the largest of a, b is 1
      if (A < 0 || (A === 0 && B < 0)) { A = -A; B = -B; C = -C; }
      const whole = [A, B, C].every((v) => Math.abs(v - Math.round(v)) < 1e-9);
      const gcd = (p: number, q: number): number => (q ? gcd(q, p % q) : p);
      const k = whole ? gcd(gcd(Math.round(Math.abs(A)), Math.round(Math.abs(B))), Math.round(Math.abs(C))) || 1 : Math.max(Math.abs(A), Math.abs(B));
      A /= k; B /= k; C /= k;
      // 1x is x
      const term = (v: number, s: string) => (Math.abs(Math.abs(v) - 1) < 1e-12 ? s : `${this.f(Math.abs(v))}${s}`);
      if (Math.abs(A) < 1e-12) return `${B < 0 ? '−' : ''}${term(B, 'y')} = ${this.f(C)}`;
      const x = term(A, 'x');
      return Math.abs(B) < 1e-12 ? `${x} = ${this.f(C)}` : `${x} ${sign(B)} ${term(B, 'y')} = ${this.f(C)}`;
    }
    if (Math.abs(B) < 1e-12) return `x = ${this.f(a.x)}`;
    const m = -A / B, c = C / B;
    // y = x + 3, not 1x; y = 3, not 0x + 3; y = 2x, not 2x + 0 (as shown, after rounding)
    const ms = this.f(m), cs = this.f(Math.abs(c));
    if (ms === '0' || ms === '−0') return `y = ${this.f(c)}`;
    const mx = ms === '1' ? 'x' : ms === '−1' || ms === '-1' ? '−x' : `${ms}x`;
    return cs === '0' ? `y = ${mx}` : `y = ${mx} ${sign(c)} ${cs}`;
  }

  circleEq(c: Vec2, r: number) {
    const t = (v: number, n: string) => (Math.abs(v) < 1e-12 ? `${n}²` : `(${n} ${v > 0 ? '−' : '+'} ${this.f(Math.abs(v))})²`);
    return `${t(c.x, 'x')} + ${t(c.y, 'y')} = ${this.f(r * r)}`;
  }

  // ---------- main evaluation ----------
  /** Evaluate one object with its own rounding and equation form. */
  evalObject(obj: MObj): Out {
    const digits = this.digits;
    if (obj.digits !== undefined) this.digits = obj.digits;
    this.eqForm = obj.eqForm;
    try { return this.evalBody(obj); } finally { this.digits = digits; this.eqForm = undefined; }
  }

  private evalBody(obj: MObj): Out {
    const def = splitDefinition(obj.input);
    const name = def.name ?? obj.name;
    const body = def.body;
    if (!body) throw new MathError('empty', [], 'Empty input');

    if (def.params) {
      const cmd = asCommand(body);
      if (cmd) {
        const out = this.command(cmd.name, cmd.args, name);
        return { ...out, tex: out.tex ?? `${texName(name)}(${def.params.join(', ')}) = ${tryTex(body)}` };
      }
      const n = this.node(body);
      const p = def.params;
      const extra = this.unknowns(n).filter((s) => !p.includes(s));
      if (extra.length) throw new UndefinedSymbolError(extra[0]);
      const tex = `${texName(name)}(${p.join(', ')}) = ${toTex(n)}`;
      if (p.length === 1) {
        this.nodes.set(name, { node: n, param: p[0] });
        return { value: { type: 'function', f: compileFn(n, p, this.scope) as Fn1, param: p[0], tex: toTex(n) }, tex };
      }
      if (p.length === 2) return { value: { type: 'surface', f: compileFn(n, p, this.scope) as Fn2 }, tex };
      throw new MathError('maxTwoVars', [], 'Functions of up to two variables are supported');
    }

      const cmd = asCommand(body);
    if (cmd) {
      const out = this.command(cmd.name, cmd.args, name);
      const isFn = out.value.type === 'function';
      return { ...out, tex: out.tex ?? (isFn ? `${texName(name)}(${(out.value as { param: string }).param}) = ${tryTex(body)}` : `${texName(name)} = ${tryTex(body)}`) };
    }

    const list = asList(body);
    if (list) return { value: this.evalList(list), tex: `${texName(name)} = ${tryTex(body)}` };

    const tup = asTuple(body);
    if (tup) {
      const out = this.evalTuple(tup);
      return { ...out, tex: `${texName(name)} = ${tryTex(body)}` };
    }

    const pol = asPolar(body);
    if (pol) return { ...this.evalPolar(pol), tex: `${texName(name)} = ${tryTex(body)}` };

    const polar = asPolarCurve(body);
    if (polar) {
      const n = this.node(polar);
      const bad = this.unknowns(n).filter((s) => s !== 'theta');
      if (bad.length) throw new UndefinedSymbolError(bad[0]);
      const r = compileFn(n, ['theta'], this.scope) as Fn1;
      const t1 = polarRange(r);
      return { value: { type: 'curve', ...polarXY(r), t0: 0, t1 }, tex: `r = ${toTex(n)}`, display: `0 ≤ θ ≤ ${piText(t1)}` };
    }

    const rel = splitRelation(body);
    if (rel) {
      const ln = this.node(rel.lhs), rn = this.node(rel.rhs);
      const rhsSyms = this.unknowns(rn);
      const all = new Set([...this.unknowns(ln), ...rhsSyms]);
      const bad = [...all].filter((s) => !VARS.includes(s));
      if (bad.length) throw new UndefinedSymbolError(bad[0]);
      const relTex = `${toTex(ln)} ${({ '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge' })[rel.op]} ${toTex(rn)}`;
      const tex = def.name ? `${texName(name)}: ${relTex}` : relTex;
      if (rel.lhs === 'y' && !rhsSyms.includes('y') && !rhsSyms.includes('z')) {
        this.nodes.set(name, { node: rn, param: 'x' });
        return { value: { type: 'function', f: compileFn(rn, ['x'], this.scope) as Fn1, param: 'x', tex: toTex(rn), ineq: rel.op === '=' ? undefined : rel.op }, tex };
      }
      if (rel.lhs === 'z' && !rhsSyms.includes('z') && rel.op === '=') {
        return { value: { type: 'surface', f: compileFn(rn, ['x', 'y'], this.scope) as Fn2 }, tex };
      }
      const diff = new math.OperatorNode('-', 'subtract', [ln, new math.ParenthesisNode(rn)]) as MathNode;
      if (all.has('z')) {
        if (rel.op !== '=') throw new MathError('ineq3d', [], '3D inequalities are not supported');
        return { value: { type: 'implicit3d', F: compileFn(diff, ['x', 'y', 'z'], this.scope) as (x: number, y: number, z: number) => number }, tex };
      }
      return { value: { type: 'implicit', F: compileFn(diff, ['x', 'y'], this.scope) as Fn2, op: rel.op }, tex };
    }

    // plain expression
    const n = this.node(body);
    const unk = this.unknowns(n);
    const bad = unk.filter((s) => !VARS.includes(s));
    if (bad.length) throw new UndefinedSymbolError(bad[0]);
    if (unk.length === 0) {
      const value = this.value(n);
      const isSlider = !!obj.slider && NUM_LITERAL.test(body);
      return {
        value: { type: 'number', value, slider: isSlider },
        tex: `${texName(name)} = ${toTex(n)}`,
        ...(isSlider || NUM_LITERAL.test(body) ? {} : this.dual((m) => `= ${m(value)}`, undefined, this.fNow(0))),
      };
    }
    if (unk.includes('z')) throw new MathError('useEquationZ', [], 'Use an equation, e.g. z = …');
    if (unk.includes('x') && unk.includes('y')) {
      return { value: { type: 'surface', f: compileFn(n, ['x', 'y'], this.scope) as Fn2 }, tex: `${texName(name)}(x, y) = ${toTex(n)}` };
    }
    if (unk.includes('y')) {
      return { value: { type: 'implicit', F: compileFn(n, ['x', 'y'], this.scope) as Fn2, op: '=' }, tex: `${toTex(n)} = 0` };
    }
    const param = unk[0];
    this.nodes.set(name, { node: n, param });
    return { value: { type: 'function', f: compileFn(n, [param], this.scope) as Fn1, param, tex: toTex(n) }, tex: `${texName(name)}(${param}) = ${toTex(n)}` };
  }
}

/** Adds `exact`, computed on first read and left undefined when it says the same as `display`. */
function withExact(r: Resolved, make: () => string) {
  let cached: string | undefined | null = null;
  Object.defineProperty(r, 'exact', {
    enumerable: true,
    get: () => {
      if (cached === null) { const e = make(); cached = e === r.display ? undefined : e; }
      return cached;
    },
  });
}

/** Functions the CAS printer writes as the user reads them (it would write log10 for the user's log, f_d1 for f'). */
const PRETTY_FNS = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'abs', 'exp', 'ln']);

/** Can the CAS printer write this tree (x² + 2x rather than x ^ 2 + 2 * x)? */
function prettyPrintable(node: MathNode): boolean {
  let ok = true;
  node.traverse((n: any) => {
    if (n.isFunctionNode && !PRETTY_FNS.has(n.fn?.name)) ok = false;
    if (n.isConstantNode && typeof n.value === 'number' && !Number.isInteger(n.value)) ok = false;
    if (!(n.isFunctionNode || n.isOperatorNode || n.isConstantNode || n.isSymbolNode || n.isParenthesisNode)) ok = false;
  });
  return ok;
}

/** Steps are an extra: a bug in them must never break the row. */
function safeSteps(make: () => Step[] | null): Step[] | null {
  try { return make(); } catch { return null; }
}

/** Evaluate all objects, resolving dependencies regardless of order. */
export function evaluateAll(objs: MObj[], digits = 4, sheet: Record<string, string> = {}, opts: EvalOptions = {}): Resolved[] {
  return run(objs, digits, sheet, opts).results;
}

/** Names → numbers / functions / points, for evaluating spreadsheet formulas. */
export function evaluateScope(objs: MObj[], opts: EvalOptions = {}): Scope {
  return run(objs, 4, {}, opts).eng.scope;
}

/** Display and angle options from Settings. */
export interface EvalOptions { sigFigs?: boolean; angle?: AngleUnit }

const CIRCULAR: EngineErr = { code: 'circular', args: [] };

function run(objs: MObj[], digits: number, sheet: Record<string, string> = {}, opts: EvalOptions = {}): { results: Resolved[]; eng: Engine } {
  setAngleUnit(opts.angle ?? 'rad');
  const eng = new Engine(digits, opts);
  eng.objs = objs;
  eng.sheet = sheet;
  const res = new Map<string, Resolved>();
  const nameOf = (o: MObj) => splitDefinition(o.input).name ?? o.name;
  const names = new Set(objs.map(nameOf));
  let pending = objs.slice();
  for (let pass = 0; pass <= objs.length && pending.length; pass++) {
    const next: MObj[] = [];
    for (const o of pending) {
      try {
        const out = eng.evalObject(o);
        eng.register(nameOf(o), out.value);
        const r: Resolved = { obj: o, value: out.value, display: out.display, tex: out.tex ?? tryTex(o.input) };
        if (out.displayKey) r.displayKey = out.displayKey;
        if (out.exact) withExact(r, out.exact);
        if (out.steps) { const make = out.steps; let cached: Step[] | null | undefined; r.steps = () => (cached === undefined ? (cached = safeSteps(make)) : cached); }
        if (out.stepsOpen) r.stepsOpen = true;
        res.set(o.id, r);
      } catch (e) {
        if (e instanceof UndefinedSymbolError && names.has(e.symbol) && !eng.values.has(e.symbol) && e.symbol !== nameOf(o)) {
          next.push(o);
          continue;
        }
        const missing = e instanceof UndefinedSymbolError && !e.isFunction && !names.has(e.symbol) ? [e.symbol] : undefined;
        res.set(o.id, { obj: o, error: (e as Error).message || 'Invalid input', err: describeError(e, o.input), tex: tryTex(o.input), missing });
      }
    }
    if (next.length === pending.length) {
      for (const o of next) res.set(o.id, { obj: o, error: 'Circular or missing dependency', err: CIRCULAR, tex: tryTex(o.input) });
      break;
    }
    pending = next;
  }
  // conditions to show objects, once every value they may refer to is known
  for (const o of objs) {
    const cond = o.showIf?.trim();
    const r = res.get(o.id);
    if (!cond || !r) continue;
    try { r.hidden = eng.num(cond) === 0; } catch (e) {
      r.showIfError = (e as Error).message || 'Invalid condition';
      r.showIfErr = (e as Error).message ? describeError(e, cond) : { code: 'invalidCondition', args: [] };
    }
  }
  return { results: objs.map((o) => res.get(o.id)!), eng };
}

/** Collect every undefined single-letter symbol in an input (for auto sliders). */
export function missingSymbols(input: string, objs: MObj[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < 6; i++) {
    const trial = [...objs, ...out.map((s, k) => ({ id: `__s${k}`, name: s, input: `${s} = 1`, color: '', visible: false })),
      { id: '__probe', name: '__probe', input, color: '', visible: false }];
    const r = evaluateAll(trial).find((x) => x.obj.id === '__probe');
    const m = r?.missing?.[0];
    if (!m || out.includes(m) || !/^[a-wA-W]$|^[a-z]_?\d$/.test(m)) break;
    out.push(m);
  }
  return out;
}
