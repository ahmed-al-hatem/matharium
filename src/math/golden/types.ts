/**
 * Types of the golden reference answers (see docs/GOLDEN-ANSWERS.md).
 *
 * A golden case runs one input through the real engine of one app and states what a correct answer is. The
 * expected values are worked out by hand, not copied from the engine's output: when the engine is wrong the case
 * keeps the right answer and is marked `knownBug`, so the suite stays green and flips once the bug is fixed.
 */

/** Which engine runs the case: the Graphing/Geometry/3D engine (src/math/engine.ts) or the CAS (src/apps/cas). */
export type GoldenApp = 'graphing' | 'cas';

/**
 * What a correct answer looks like. Every field that is given must hold. Text is compared after normalization
 * (see normalizeText): spaces, the Unicode minus, superscript digits and multiplication signs do not matter.
 */
export interface GoldenExpect {
  /** The value line (Graphing `display`, CAS `text`): one of these. */
  display?: string | string[];
  /** Pieces the value line must contain (all of them), for answers whose full wording may vary. */
  displayHas?: string[];
  /** Pieces the value line must not contain. */
  displayLacks?: string[];
  /** The exact form (Graphing `exact`): one of these, or null when there must be no separate exact form. */
  exact?: string | string[] | null;
  /** The CAS numeric (≈) line: one of these. */
  approx?: string | string[];
  /** A numeric value (Graphing `value.value`), within `tol` (relative to max(1, |value|); default 1e-9). */
  value?: number;
  tol?: number;
  /**
   * The result, as a function of `vars` (default x), equals this expression (mathjs syntax, natural `log`)
   * at the points `at`. Graphing: the function object; CAS: the result in engine syntax (`ref`).
   */
  fn?: string;
  /** The result is an antiderivative of this expression (its numeric derivative equals it at `at`). */
  deriv?: string;
  vars?: string[];
  at?: number[];
  /** A function of x and y (SlopeField) equals this expression. */
  fxy?: string;
  /** Points of the result (`value.pts`, in order, or the one point `value.p`). */
  pts?: number[][];
  /** Every point of the result (sampled for curves and surfaces) satisfies expression = 0 (in x, y and z). */
  implicit?: string;
  /** Part of the result object that must match (numbers within 1e-9). Graphing: `value`; CAS: the result. */
  match?: Record<string, unknown>;
  /** An error with this code (Graphing `err.code`, CAS `errCode`). */
  error?: string;
  /** Worked steps are offered. */
  steps?: boolean;
  /** Pieces the LaTeX must contain. */
  texHas?: string[];
  /** Pieces the LaTeX must not contain. */
  texLacks?: string[];
}

export interface GoldenCase {
  app: GoldenApp;
  /** The command the case covers, as named in the app's command table. */
  command: string;
  /**
   * Which of the command's syntaxes (signatures) the case covers: its index in the command table. Every syntax
   * needs at least one case; the case's argument count must match the syntax.
   */
  sig?: number;
  /** The input, as typed. */
  input: string;
  /** Rows before the input: Graphing objects (`name = …` or `f(x) = …`) or CAS rows. */
  setup?: string[];
  /** Graphing options: angle unit and decimal places. */
  opts?: { angle?: 'deg' | 'rad'; digits?: number };
  expect: GoldenExpect;
  /** The current engine gets this wrong: what is wrong. The case runs as an expected failure until it is fixed. */
  knownBug?: string;
  /** Why this answer is right, or the convention it follows. */
  note?: string;
}
