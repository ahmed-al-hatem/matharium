import type { MathNode } from 'mathjs';
import { compileFn, freeSymbols, isKnownName, math, parseExpr, setAngleUnit, texName, toTex, UndefinedSymbolError, withoutNoise, type AngleUnit, type Scope } from './compile';
import { asCommand, asList, asPolar, asPolarCurve, asTuple, normalize, splitDefinition, splitRelation } from './parser';
import { clean, fmt, fmtPt, derivative as numDeriv } from './solve';
import { exactRoots, derivativePoly, polyCoefficients, toExact, type Exact } from './exact';
import type { Step } from './steps';
import { asLine, dist, polygonArea } from './geometry';
import { polarRange, polarXY } from './polar';
import { differentiate } from './diff';
import { evalSheet } from './sheet';
import { describeError, MathError, type EngineErr } from './errors';
import type { EqForm, Fn1, Fn2, MObj, Resolved, Value, Vec2, Vec3 } from './types';
import { VARS, NUM_LITERAL, ANGLE_LITERAL, type Out, type Fmt, tryTex, piText, withExact, safeSteps } from './commands/shared';
import { graphingHandler } from './commands/index';

export class Engine {
  scope: Scope = {};
  values = new Map<string, Value>();
  nodes = new Map<string, { node: MathNode; param: string }>();
  /** All objects and the spreadsheet, for commands that look beyond their arguments (Locus, A1:A9 ranges). */
  objs: MObj[] = [];
  sheet: Record<string, string> = {};
  /** How the object being evaluated wants its line equations written. */
  eqForm: EqForm | undefined;
  constructor(public digits = 4, public opts: EvalOptions = {}) {}

  f(v: number) { return fmt(v, this.digits, this.opts.sigFigs); }
  /** f with the current object's rounding fixed, for text built later (exact forms are built on first read). */
  fNow(noise?: number): Fmt { const d = this.digits; return (v) => fmt(v, d, this.opts.sigFigs, noise); }
  fp(p: Vec2) { return fmtPt(p, this.digits, this.opts.sigFigs); }
  get deg() { return this.opts.angle === 'deg'; }

  /** Decimal display plus a lazily built exact one (fractions, √, π) from the same template. */
  dual(make: (n: Fmt) => string, exactFmt?: Fmt, f: Fmt = this.fNow()): Pick<Out, 'display' | 'exact'> {
    const ex = exactFmt ?? ((v: number) => toExact(v)?.text ?? f(v));
    return { display: make(f), exact: () => make(ex) };
  }

  /** Exact roots of a polynomial node (null if not a polynomial), and a formatter that prefers them. */
  polyRoots(node: MathNode | undefined, param: string, deriv = false): { exact: Exact[] | null; complete: boolean; fmt: Fmt } {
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
  value(n: MathNode): number {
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
    const handler = graphingHandler(name);
    if (handler) return handler({ eng: this, A, name, selfName, need, lineOf, reevaluate: (objs) => run(objs, this.digits, this.sheet, this.opts).results });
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
        if (out.retry) r.retry = out.retry;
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
