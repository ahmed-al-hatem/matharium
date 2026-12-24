/** The operations the worker thread runs, by name. Each takes plain JSON arguments and returns plain JSON. */
import { runCas, runEvaluate, runSteps } from './engine';
import { runPlot } from './plot';
import { runProbability } from './probability';

export const OPS = {
  cas: runCas,
  evaluate: runEvaluate,
  steps: runSteps,
  plot: runPlot,
  probability: runProbability,
};

export type OpName = keyof typeof OPS;
export type OpArgs<K extends OpName> = Parameters<(typeof OPS)[K]>[0];
export type OpResult<K extends OpName> = ReturnType<(typeof OPS)[K]>;
