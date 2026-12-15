import { COMMAND_BY_NAME, type ArgKey } from '../commands';
import type { Engine } from '../engine';
import type { asLine } from '../geometry';
import type { MObj, Resolved } from '../types';
import type { Out } from './shared';

/** The apps that run commands: the Graphing app's engine and the CAS. */
export type App = 'graphing' | 'cas';

/** What a Graphing command gets: the engine (scope, formatting, parsing of arguments) and its arguments as typed. */
export interface GraphingCtx {
  eng: Engine;
  /** The arguments, as typed, split at top-level commas. */
  A: string[];
  /** The command's name (one handler may serve several, e.g. Mean, Median and SD). */
  name: string;
  /** The name of the object the command defines (for its TeX, f(x) = …). */
  selfName: string;
  /** Throws "needs n arguments" when fewer were given. */
  need: (n: number) => void;
  /** The line an argument names, or throws "expected a line". */
  lineOf: (s: string) => NonNullable<ReturnType<typeof asLine>>;
  /** Evaluates other objects with this engine's settings (Locus moves a point and re-evaluates what depends on it). */
  reevaluate: (objs: MObj[]) => Resolved[];
}

export type GraphingHandler = (c: GraphingCtx) => Out;

export interface GraphingCommand {
  name: string;
  app: 'graphing';
  /** The signatures, from the command table (src/math/commands.ts), which also holds the help text and Arabic names. */
  sigs: ArgKey[][];
  run: GraphingHandler;
}

/** A Graphing command: its signatures come from the command table, so a command without an entry there fails here. */
export function graphing(name: string, run: GraphingHandler): GraphingCommand {
  const def = COMMAND_BY_NAME.get(name);
  if (!def) throw new Error(`${name} is not in COMMAND_TABLE`);
  return { name, app: 'graphing', sigs: def.sigs, run };
}
