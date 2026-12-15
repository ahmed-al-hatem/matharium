import { texName, toTex } from '../compile';
import { fitExpr, FITS } from '../fit';
import { r2Text } from './shared';
import { graphing, type GraphingHandler } from './types';

/** Regression: fitting a curve to points. */

const runFitLine: GraphingHandler = ({ eng, A, need, name, selfName }) => {
  need(name === 'FitPoly' ? 2 : 1);
  const fit = FITS[name](eng.ptList(A[0]), name === 'FitPoly' ? eng.num(A[1]) : undefined);
  // full precision for f' and Derivative, rounded coefficients for display
  eng.nodes.set(selfName, { node: eng.node(fitExpr(fit)), param: 'x' });
  const tex = toTex(eng.node(fitExpr(fit, eng.digits)));
  return {
    value: { type: 'function', f: fit.f, param: 'x', tex },
    tex: `${texName(selfName)}(x) = ${tex}`,
    display: `R² = ${r2Text(fit.r2, Math.max(4, eng.digits))}`,
  };
};

export const FIT_COMMANDS = [
  graphing('FitLine', runFitLine),
  graphing('FitPoly', runFitLine),
  graphing('FitExp', runFitLine),
  graphing('FitLog', runFitLine),
  graphing('FitPow', runFitLine),
  graphing('FitSin', runFitLine),
];
