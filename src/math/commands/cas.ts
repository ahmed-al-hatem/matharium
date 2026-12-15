import type { ArgKey } from '../commands';

/**
 * The CAS app's commands: names and syntaxes. Their handlers live with the CAS engine (src/apps/cas/engine.ts), which
 * runs nerdamer; it pairs each entry here with its handler and fails at load when one is missing on either side.
 * The argument names are the Graphing command table's (src/math/commands.ts), so the help shows both apps' syntaxes
 * in the same words and languages. Syntaxes the CAS shares with Graphing (Integral(f, a, b), Solve(eq1, eq2),
 * Derivative(f, n)) come last, so the CAS's own forms keep their numbers.
 */

export interface CasCommandSpec {
  name: string;
  app: 'cas';
  /** The syntaxes as argument lists; `more` means more arguments like the one before. The golden answers need a case for each. */
  sigs: ArgKey[][];
}

const cas = (name: string, sigs: ArgKey[][]): CasCommandSpec => ({ name, app: 'cas', sigs });

export const CAS_COMMAND_SPECS: CasCommandSpec[] = [
  cas('Simplify', [['expression']]),
  cas('Expand', [['expression'], ['equation']]),
  cas('Factor', [['expression']]),
  cas('Solve', [['equation'], ['equation', 'variable'], ['equations'], ['equations', 'variables'], ['equation', 'equation2', 'more']]),
  cas('Substitute', [['expression', 'variable', 'value'], ['expression', 'substitution', 'more'], ['expression', 'substitutions']]),
  cas('Derivative', [['function'], ['function', 'variable'], ['function', 'variable', 'order'], ['function', 'order']]),
  cas('Integral', [['function'], ['function', 'variable'], ['function', 'variable', 'pStart', 'pEnd'], ['function', 'pStart', 'pEnd']]),
  cas('Limit', [['function', 'value'], ['function', 'variable', 'value']]),
  cas('Sum', [['expression', 'variable', 'pStart', 'pEnd']]),
  cas('Numeric', [['expression'], ['expression', 'digits']]),
  cas('Numerator', [['expression']]),
  cas('Denominator', [['expression']]),
  cas('PartialFractions', [['function'], ['function', 'variable']]),
  cas('GCD', [['expression', 'expression2', 'more'], ['list']]),
  cas('LCM', [['expression', 'expression2', 'more'], ['list']]),
  cas('Divisors', [['integer']]),
  cas('IsPrime', [['integer']]),
];
