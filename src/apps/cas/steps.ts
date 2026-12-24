import { parseExpr } from '../../math/compile';
import { polyCoefficients } from '../../math/exact';
import { derivativeSteps, factorSteps, solveSteps, systemSteps, type Step } from '../../math/steps';
import type { StepsRef } from './engine';

/**
 * The worked steps of a CAS row (its `steps` reference), computed when asked for. Shared by the CAS app's
 * "Show steps" and the MCP server's solve_steps tool.
 */
export function loadSteps(ref: StepsRef): Step[] | null {
  const p = (s: string) => parseExpr(s, {}, [ref.kind === 'system' ? 'x' : ref.v]);
  switch (ref.kind) {
    case 'solve': return solveSteps(p(ref.lhs), p(ref.rhs), ref.v);
    case 'system': return systemSteps(ref.eqs.map(([l, r]) => [parseExpr(l), parseExpr(r)]));
    case 'factor': { const poly = polyCoefficients(p(ref.expr), ref.v); return poly ? factorSteps(poly, ref.v) : null; }
    case 'derivative': return derivativeSteps(p(ref.expr), ref.v);
  }
}
