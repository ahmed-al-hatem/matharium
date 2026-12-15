/**
 * The CAS app's commands: names and syntaxes. Their handlers live with the CAS engine (src/apps/cas/engine.ts), which
 * runs nerdamer; it pairs each entry here with its handler and fails at load when one is missing on either side.
 */

export interface CasCommandSpec {
  name: string;
  app: 'cas';
  /** The syntaxes as argument lists; an argument ending in "…" may repeat. The golden answers need a case for each. */
  sigs: string[][];
}

const cas = (name: string, sigs: string[][]): CasCommandSpec => ({ name, app: 'cas', sigs });

export const CAS_COMMAND_SPECS: CasCommandSpec[] = [
  cas('Simplify', [['expression']]),
  cas('Expand', [['expression'], ['equation']]),
  cas('Factor', [['expression']]),
  cas('Solve', [['equation'], ['equation', 'variable'], ['{equations}'], ['{equations}', '{variables}']]),
  cas('Substitute', [['expression', 'variable', 'value'], ['expression', 'variable = value…'], ['expression', '{variable = value, …}']]),
  cas('Derivative', [['function'], ['function', 'variable'], ['function', 'variable', 'order']]),
  cas('Integral', [['function'], ['function', 'variable'], ['function', 'variable', 'start', 'end']]),
  cas('Limit', [['function', 'point'], ['function', 'variable', 'point']]),
  cas('Sum', [['expression', 'variable', 'start', 'end']]),
  cas('Numeric', [['expression'], ['expression', 'digits']]),
  cas('Numerator', [['expression']]),
  cas('Denominator', [['expression']]),
  cas('PartialFractions', [['function'], ['function', 'variable']]),
  cas('GCD', [['a', 'b…'], ['{list}']]),
  cas('LCM', [['a', 'b…'], ['{list}']]),
  cas('Divisors', [['integer']]),
  cas('IsPrime', [['integer']]),
];
