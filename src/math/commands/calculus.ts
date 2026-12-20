import { polyAt, RIEMANN_RULES, type RiemannRule, riemannSum, solveODE, taylorCoeffs, taylorText } from '../calculus';
import { compileFn, parseExpr, texName, toTex } from '../compile';
import { derivativesAt, differentiate, hasTrig } from '../diff';
import { MathError } from '../errors';
import { integralFor } from '../preciseIntegral';
import { derivative as numDeriv, integrate } from '../solve';
import { derivativeSteps } from '../steps';
import type { Fn1, Value } from '../types';
import { improperNote } from './shared';
import { graphing, type GraphingHandler } from './types';

/** Calculus: derivatives, integrals, series and differential equations. */

const runDerivative: GraphingHandler = ({ eng, A, need, selfName }) => {
  need(1);
  const { f, node, param } = eng.fn(A[0]);
  const order = A.length > 1 ? Math.round(eng.num(A[1])) : 1;
  if (node) {
    try {
      let d = node;
      for (let i = 0; i < order; i++) d = differentiate(d, param, eng.deg);
      eng.nodes.set(selfName, { node: d, param });
      const scope = eng.scope;
      // the step-by-step rules are the radian ones (d/dx sin x = cos x)
      const stepsOk = order === 1 && !(eng.deg && hasTrig(node));
      return {
        value: { type: 'function', f: compileFn(d, [param], eng.scope) as Fn1, param, tex: toTex(d) }, display: undefined,
        tex: `${texName(selfName)}(${param}) = ${toTex(d)}`,
        steps: () => (stepsOk ? derivativeSteps(node, param, scope) : null),
      };
    } catch { /* fall back to numeric */ }
  }
  let g = f;
  for (let i = 0; i < order; i++) { const h = g; g = (x) => numDeriv(h, x); }
  return { value: { type: 'function', f: g, param, tex: '' } };
};

const runIntegral: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const { f, param } = eng.fn(A[0]);
  if (A.length >= 3) {
    const a = eng.num(A[1]), b = eng.num(A[2]);
    const { r, retry, precise } = integralFor(`Integral(${A.join(',')})`, f, a, b);
    const value = r.value;
    return { value: { type: 'integral', f, a, b, value }, ...(improperNote(r, precise) ?? eng.dual((n) => `= ${n(value)}`)), retry };
  }
  const F: Fn1 = (x) => integrate(f, 0, x, 200);
  return { value: { type: 'function', f: F, param, tex: '' }, display: 'numeric antiderivative, F(0) = 0' };
};

const runIntegralBetween: GraphingHandler = ({ eng, A, need }) => {
  need(4);
  const f = eng.fn(A[0]).f, g = eng.fn(A[1]).f;
  const a = eng.num(A[2]), b = eng.num(A[3]);
  const { r, retry, precise } = integralFor(`IntegralBetween(${A.join(',')})`, (x) => f(x) - g(x), a, b);
  const value = r.value;
  return { value: { type: 'between', f, g, a, b, value }, ...(improperNote(r, precise) ?? { display: `= ${eng.f(value)}` }), retry };
};

const runRiemannSum: GraphingHandler = ({ eng, A, need }) => {
  need(4);
  const { f } = eng.fn(A[0]);
  const a = eng.num(A[1]), b = eng.num(A[2]);
  const n = Math.round(eng.num(A[3]));
  if (n < 1 || n > 10000) throw new MathError('riemannN', [], 'n must be between 1 and 10000');
  const rule = (A[4] ?? 'left').replace(/["']/g, '').trim().toLowerCase() as RiemannRule;
  const rules = RIEMANN_RULES.map((r) => `"${r}"`).join(', ');
  if (!RIEMANN_RULES.includes(rule)) throw new MathError('riemannRule', [rules], `Rule must be one of ${rules}`);
  const value = riemannSum(f, a, b, n, rule);
  return { value: { type: 'riemann', f, a, b, n, rule, value }, display: `= ${eng.f(value)}` };
};

const runTaylorPolynomial: GraphingHandler = ({ eng, A, need, selfName }) => {
  need(3);
  const { f, node, param } = eng.fn(A[0]);
  const a = eng.num(A[1]);
  const n = Math.round(eng.num(A[2]));
  if (n < 0 || n > 20) throw new MathError('taylorDegree', [], 'Degree must be between 0 and 20');
  let derivs: number[] | null = null;
  if (node) {
    try { derivs = derivativesAt(node, param, n, a, eng.deg, eng.scope); derivs[0] = f(a); } catch { derivs = null; }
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
  const pn = parseExpr(taylorText(derivs, a, eng.deg ? Math.PI / 180 : 1));
  eng.nodes.set(selfName, { node: pn, param: 'x' });
  return { value: { type: 'function', f: polyAt(c, a), param: 'x', tex: toTex(pn) }, tex: `${texName(selfName)}(x) = ${toTex(pn)}` };
};

const runSlopeField: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  return { value: { type: 'slopefield', F: eng.fxy(A[0]) } };
};

const runSolveODE: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const F = eng.fxy(A[0]);
  const p = eng.pt(A[1]);
  return { value: { type: 'function', f: solveODE(F, p.x, p.y), param: 'x', tex: '' }, display: `y(${eng.f(p.x)}) = ${eng.f(p.y)}` };
};

const runTangent: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const { f } = eng.fn(A[1]);
  const pv = eng.values.get(A[0].trim());
  const x0 = pv?.type === 'point' ? pv.p.x : eng.num(A[0]);
  const y0 = f(x0), m = numDeriv(f, x0);
  const v: Value = { type: 'line', a: { x: x0, y: y0 }, b: { x: x0 + 1, y: y0 + m } };
  return { value: v, display: eng.lineEq(v.a, v.b) };
};

export const CALCULUS_COMMANDS = [
  graphing('Derivative', runDerivative),
  graphing('Integral', runIntegral),
  graphing('IntegralBetween', runIntegralBetween),
  graphing('RiemannSum', runRiemannSum),
  graphing('TaylorPolynomial', runTaylorPolynomial),
  graphing('SlopeField', runSlopeField),
  graphing('SolveODE', runSolveODE),
  graphing('Tangent', runTangent),
];
