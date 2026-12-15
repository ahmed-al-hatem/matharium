import { ALGEBRA_COMMANDS } from './algebra';
import { ANNOTATE_COMMANDS } from './annotate';
import { CALCULUS_COMMANDS } from './calculus';
import { FIT_COMMANDS } from './fit';
import { GEOMETRY_COMMANDS } from './geometry';
import { SPACE_COMMANDS } from './space';
import { STATS_COMMANDS } from './stats';
import { CAS_COMMAND_SPECS } from './cas';
import type { App, GraphingCommand, GraphingHandler } from './types';

export type { App, GraphingCommand, GraphingCtx, GraphingHandler } from './types';
export type { CasCommandSpec } from './cas';

/**
 * The Graphing app's commands, one module per area. The engine runs a command by looking it up here, and the golden
 * answers check that every command and every signature listed here has a reference answer.
 */
export const GRAPHING_COMMANDS: GraphingCommand[] = [
  ...ALGEBRA_COMMANDS, ...CALCULUS_COMMANDS, ...GEOMETRY_COMMANDS, ...STATS_COMMANDS, ...FIT_COMMANDS, ...SPACE_COMMANDS,
  ...ANNOTATE_COMMANDS,
];

let byName: Map<string, GraphingHandler> | undefined;

/** The handler of a Graphing command, or undefined for a name that is not one. */
export function graphingHandler(name: string): GraphingHandler | undefined {
  byName ??= new Map(GRAPHING_COMMANDS.map((c) => [c.name, c.run]));
  return byName.get(name);
}

/** A command with the apps that offer it and its syntaxes in each (the CAS and Graphing syntaxes may differ). */
export interface CatalogEntry {
  name: string;
  apps: App[];
  sigs: Partial<Record<App, string[][]>>;
}

/** Every command of every app, from the two registries (Graphing above, the CAS in ./cas). */
export function commandCatalog(): CatalogEntry[] {
  const out = new Map<string, CatalogEntry>();
  const add = (name: string, app: App, sigs: string[][]) => {
    const e = out.get(name) ?? { name, apps: [], sigs: {} };
    e.apps.push(app);
    e.sigs[app] = sigs;
    out.set(name, e);
  };
  for (const c of GRAPHING_COMMANDS) add(c.name, 'graphing', c.sigs);
  for (const c of CAS_COMMAND_SPECS) add(c.name, 'cas', c.sigs);
  return [...out.values()];
}
