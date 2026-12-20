import type { MathNode } from 'mathjs';
import { prettyNode } from '../../apps/cas/format';
import { compileFn, math, toTex, toText } from '../compile';
import { condTexts, domainConds } from '../domain';
import { solveEquation } from '../equation';
import { MathError } from '../errors';
import { factoredTex, factoredText, factorPoly, polyCoefficients, toExact } from '../exact';
import { cancelRational, EXPAND_MAX_POW, EXPAND_MAX_TERMS, expandExact, ExpansionTooBig, rationalizeIsQuick } from '../expand';
import { implicitOf, intersectGeom } from '../geometry';
import { asCommand, asTuple, splitRelation } from '../parser';
import { clean, extrema, roots, solveSystem } from '../solve';
import { factorSteps, solveSteps, systemSteps } from '../steps';
import type { Fn1, Fn2, Value, Vec2 } from '../types';
import { type Fmt, nonZero, prettyPrintable, SOLVE_EN, solveMessage, VARS } from './shared';
import { graphing, type GraphingHandler } from './types';

/** Algebra: solving, simplifying, factoring and steps. */

const runSolve: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const eqs = A.filter((a) => !/^[a-z]$/.test(a));
  if (eqs.length >= 2) {
    const F = compileFn(eng.eqNode(eqs[0]), ['x', 'y'], eng.scope) as Fn2;
    const G = compileFn(eng.eqNode(eqs[1]), ['x', 'y'], eng.scope) as Fn2;
    const sol = solveSystem(F, G, 20);
    const sys = [eng.sides(eqs[0]), eng.sides(eqs[1])];
    return {
      steps: () => systemSteps(sys, eng.scope),
      value: { type: 'text', text: '', pts: sol },
      ...(sol.length ? eng.dual((m) => sol.map((p) => `{x = ${m(p.x)}, y = ${m(p.y)}}`).join(', ')) : { display: SOLVE_EN['solve.none'], displayKey: { key: 'solve.none' } }),
    };
  }
  const n = eng.eqNode(eqs[0]);
  const unk = eng.unknowns(n);
  const v = A.find((a) => /^[a-z]$/.test(a)) ?? (unk.includes('x') ? 'x' : unk[0] ?? 'x');
  const extra = unk.filter((u) => u !== v).join(', ');
  if (extra) throw new MathError('unknownVars', [extra], `Unknown values: ${extra}`);
  const [lhs, rhs] = eng.sides(eqs[0]);
  const scope = eng.scope;
  const steps = () => solveSteps(lhs, rhs, v, scope);
  // exact for polynomials and invertible equations, numeric otherwise; roots outside the domain are dropped
  const sol = solveEquation(lhs, rhs, v, scope);
  if (sol.kind !== 'roots') return { steps, value: { type: 'text', text: '' }, ...solveMessage(sol, v, eng.fNow()) };
  const r = sol.roots;
  const value: Value = { type: 'text', text: '', pts: v === 'x' ? r.map((x) => ({ x, y: 0 })) : undefined };
  const f = nonZero(eng.fNow(), eng.digits);
  if (!r.length || (!sol.certain && !sol.complete)) return { steps, value, ...solveMessage(sol, v, f) };
  // polynomial roots keep their exact forms (√, fractions); the rest are recognised from the decimal
  const exact = sol.certain ? sol.exact : undefined;
  const fmtRoot: Fmt = (x) => {
    const e = exact?.find((c) => Math.abs(c.value - x) < 1e-6 * Math.max(1, Math.abs(x))) ?? toExact(x);
    return e && (e.value !== 0 || x === 0) ? e.text : f(x);
  };
  return { steps, value, display: r.map((x) => `${v} = ${f(x)}`).join(', '), exact: () => r.map((x) => `${v} = ${fmtRoot(x)}`).join(', ') };
};

const runRoots: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const { f, node, param } = eng.fn(A[0]);
  const [a, b] = A.length >= 3 ? [eng.num(A[1]), eng.num(A[2])] : [-100, 100];
  const pts = roots(f, a, b).map((x) => ({ x, y: 0 }));
  return { value: { type: 'points', pts }, ...eng.ptsDisplay(pts, eng.polyRoots(node, param).fmt) };
};

const runExtremum: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const { f, node, param } = eng.fn(A[0]);
  const [a, b] = A.length >= 3 ? [eng.num(A[1]), eng.num(A[2])] : [-50, 50];
  const crit = eng.polyRoots(node, param, true);
  // numeric extrema are only accurate to ~1e-8: snap them to the exact critical points when known
  const pts = extrema(f, a, b).map((p) => {
    const e = crit.exact?.find((c) => Math.abs(c.value - p.x) < 1e-5 * Math.max(1, Math.abs(p.x)));
    return e ? { x: clean(e.value), y: clean(f(e.value)) } : { x: clean(p.x), y: clean(p.y) };
  });
  return { value: { type: 'points', pts }, ...eng.ptsDisplay(pts, crit.fmt) };
};

const runIntersect: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const va = eng.obj(A[0]), vb = eng.obj(A[1]);
  const isFn = (v: Value | undefined, s: string) => v?.type === 'function' || (!v && !splitRelation(s) && !asTuple(s));
  let pts: Vec2[] | null = null;
  let xFmt: Fmt | undefined;
  if (va && vb) pts = intersectGeom(va, vb);
  if (!pts && isFn(va, A[0]) && isFn(vb, A[1])) {
    const fa = eng.fn(A[0]), fb = eng.fn(A[1]);
    const f = fa.f, g = fb.f;
    pts = roots((x) => f(x) - g(x), -100, 100).map((x) => ({ x, y: clean(f(x)) }));
    if (fa.node && fb.node && fa.param === fb.param) {
      xFmt = eng.polyRoots(new math.OperatorNode('-', 'subtract', [fa.node, new math.ParenthesisNode(fb.node)]) as MathNode, fa.param).fmt;
    }
  }
  if (!pts) {
    const ga = va ? implicitOf(va) : compileFn(eng.eqNode(A[0]), ['x', 'y'], eng.scope) as Fn2;
    const gb = vb ? implicitOf(vb) : compileFn(eng.eqNode(A[1]), ['x', 'y'], eng.scope) as Fn2;
    if (isFn(va, A[0]) && gb) { const f = eng.fn(A[0]).f; pts = roots((x) => gb(x, f(x))).map((x) => ({ x, y: clean(f(x)) })); }
    else if (isFn(vb, A[1]) && ga) { const f = eng.fn(A[1]).f; pts = roots((x) => ga(x, f(x))).map((x) => ({ x, y: clean(f(x)) })); }
    else if (ga && gb) pts = solveSystem(ga, gb, 20);
  }
  if (!pts) throw new MathError('cantIntersect', [], 'Could not find where these objects intersect');
  return { value: { type: 'points', pts }, ...eng.ptsDisplay(pts, xFmt) };
};

const runSimplify: GraphingHandler = ({ eng, A, need, name, selfName }) => {
  need(1);
  const n = eng.node(A[0]);
  const letters = eng.unknowns(n);
  // exactly first: √2 and 1/3 stay exact, a √ leaves the denominator, a common factor of a fraction cancels
  let exact: MathNode | null;
  try {
    exact = name === 'Expand' ? expandExact(n) : letters.length === 1 ? cancelRational(n, letters[0], eng.scope) : null;
  } catch (e) {
    if (e instanceof ExpansionTooBig) throw new MathError('expandTooBig', [EXPAND_MAX_TERMS, EXPAND_MAX_POW], `This expansion is too big to show: more than ${EXPAND_MAX_TERMS} terms or a power above ${EXPAND_MAX_POW}`);
    throw e;
  }
  let r: MathNode;
  if (exact) r = exact;
  // mathjs rationalize slows down exponentially with the power ((x + 1)^31 never finished): past a small power
  // what expandExact cannot do (sin(x), √x) is only simplified
  else if (name === 'Expand' && !rationalizeIsQuick(n)) r = math.simplify(n);
  else try { r = name === 'Expand' ? math.rationalize(n) as MathNode : math.simplify(n); } catch { r = math.simplify(n); }
  const unk = eng.unknowns(r);
  const param = unk.find((u) => VARS.includes(u)) ?? 'x';
  eng.nodes.set(selfName, { node: r, param });
  if (!unk.length) { const value = eng.value(r); return { value: { type: 'number', value }, ...eng.dual((m) => `= ${m(value)}`, undefined, eng.fNow(0)) }; }
  let text = toText(r);
  if (exact || prettyPrintable(r)) { try { text = prettyNode(r).text; } catch { /* plain text */ } }
  if (exact && name === 'Simplify') {
    // what the cancelled form no longer says: (x² − 1)/(x − 1) = x + 1 only for x ≠ 1
    const had = condTexts(domainConds(n, param, eng.scope), param, eng.scope);
    const has = new Set(condTexts(domainConds(r, param, eng.scope), param, eng.scope).map((c) => c.text));
    const lost = had.filter((c) => !has.has(c.text));
    if (lost.length) text += `, ${lost.map((c) => c.text).join(', ')}`;
  }
  // the values come from the expression as given, so the graph keeps its holes
  const src = exact ? n : r;
  if (unk.includes('x') && unk.includes('y')) return { value: { type: 'surface', f: compileFn(src, ['x', 'y'], eng.scope) as Fn2 }, display: `= ${text}` };
  return { value: { type: 'function', f: compileFn(src, [param], eng.scope) as Fn1, param, tex: toTex(r) }, display: `= ${text}` };
};

const runFactor: GraphingHandler = ({ eng, A, need, selfName }) => {
  need(1);
  const { f, node, param } = eng.fn(A[0]);
  const c = node && polyCoefficients(node, param, eng.scope);
  if (!c) throw new MathError('factorPoly', [], 'Factor needs a polynomial with rational coefficients');
  const fz = factorPoly(c);
  if (node) eng.nodes.set(selfName, { node, param });
  return { value: { type: 'function', f, param, tex: factoredTex(fz, param) }, display: `= ${factoredText(fz, param)}`, steps: () => factorSteps(c, param) };
};

const runSteps: GraphingHandler = ({ eng, A, need, selfName }) => {
  need(1);
  // Steps(Solve(…)), Steps(Derivative(…)), Steps(Factor(…)), or an equation / system to solve
  const bad = new MathError('stepsCmd', [], 'Steps works with Solve, Derivative and Factor');
  const inner = A.length === 1 ? asCommand(A[0]) : null;
  if (inner && !['Solve', 'NSolve', 'Derivative', 'Factor'].includes(inner.name)) throw bad;
  const out = inner ? eng.command(inner.name, inner.args, selfName) : eng.command('Solve', A, selfName);
  if (!out.steps) throw bad;
  return { ...out, stepsOpen: true };
};

export const ALGEBRA_COMMANDS = [
  graphing('Solve', runSolve),
  graphing('NSolve', runSolve),
  graphing('Roots', runRoots),
  graphing('Extremum', runExtremum),
  graphing('Intersect', runIntersect),
  graphing('Simplify', runSimplify),
  graphing('Expand', runSimplify),
  graphing('Factor', runFactor),
  graphing('Steps', runSteps),
];
