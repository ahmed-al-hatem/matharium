/** The operations the worker thread runs, by name. Each takes plain JSON arguments and returns plain JSON. */
import { runCas, runEvaluate } from './engine';

export const OPS = {
  cas: runCas,
  evaluate: runEvaluate,
};

export type OpName = keyof typeof OPS;
export type OpArgs<K extends OpName> = Parameters<(typeof OPS)[K]>[0];
export type OpResult<K extends OpName> = ReturnType<(typeof OPS)[K]>;
