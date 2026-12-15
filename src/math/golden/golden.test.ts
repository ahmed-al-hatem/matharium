import { describe, expect, it } from 'vitest';
import { COMMAND_TABLE } from '../commands';
import { commandCatalog, GRAPHING_COMMANDS } from '../commands/index';
import { CAS_COMMANDS } from '../../apps/cas/data';
import { CAS_REGISTRY } from '../../apps/cas/engine';
import { GOLDEN } from './answers';
import { argCount, check, normalizeText } from './run';
import type { GoldenCase } from './types';

/**
 * The golden reference answers (answers.ts) run through the real engines. A case marked `knownBug` must still
 * fail: when a fix makes it pass, this suite fails until the flag is removed (it.fails), so fixed bugs are noticed.
 */

const label = (k: GoldenCase) => `${k.app}: ${k.input}${k.setup ? `  [after ${k.setup.join('; ')}]` : ''}${k.opts?.angle === 'deg' ? ' (deg)' : ''}`;

describe('golden answers', () => {
  for (const k of GOLDEN) {
    if (k.knownBug) {
      it.fails(`${label(k)} — known bug: ${k.knownBug}`, () => { expect(check(k)).toEqual([]); });
    } else {
      it(label(k), () => { expect(check(k)).toEqual([]); });
    }
  }
});

/** The registries are the source of truth: every command each app runs, with its syntaxes. */
const CATALOG = commandCatalog();

const sigsOf = (k: GoldenCase): unknown[][] | undefined => CATALOG.find((c) => c.name === k.command)?.sigs[k.app];

/** The number of arguments a syntax takes: [min, max]; an argument ending in "…" may repeat. */
function arity(sig: unknown[]): [number, number] {
  const rest = sig.some((a) => typeof a === 'string' && a.endsWith('…'));
  return [sig.length, rest ? Infinity : sig.length];
}

describe('golden coverage', () => {
  it('the Graphing registry and the command table (help, autocomplete) list the same commands', () => {
    expect(GRAPHING_COMMANDS.map((c) => c.name).sort()).toEqual(COMMAND_TABLE.map((d) => d.name).sort());
  });

  it('the CAS registry, its handlers and the CAS command list agree', () => {
    expect(CAS_REGISTRY.map((c) => c.name)).toEqual(CAS_COMMANDS);
    for (const c of CAS_REGISTRY) expect(typeof c.run, c.name).toBe('function');
  });

  it('every command has a golden case for each syntax in each app that offers it', () => {
    const missing: string[] = [];
    for (const c of CATALOG) {
      for (const app of c.apps) {
        c.sigs[app]!.forEach((_, i) => {
          if (!GOLDEN.some((k) => k.app === app && k.command === c.name && (k.sig ?? (app === 'graphing' ? 0 : -1)) === i)) missing.push(`${app}: ${c.name} syntax ${i + 1}`);
        });
      }
    }
    expect(missing).toEqual([]);
  });

  it('each case names a known command and syntax, and its input fits that syntax', () => {
    const wrong: string[] = [];
    for (const k of GOLDEN) {
      const sigs = sigsOf(k);
      if (!sigs) { wrong.push(`${k.input}: unknown command ${k.command}`); continue; }
      // a Graphing case without a syntax covers the first one; a CAS case must name one, unless it is a known bug
      // about a syntax that is not offered yet
      const sig = k.sig ?? (k.app === 'graphing' ? 0 : undefined);
      if (sig === undefined) {
        if (!k.knownBug) wrong.push(`${k.input}: no syntax given`);
        continue;
      }
      if (!sigs[sig]) { wrong.push(`${k.input}: ${k.command} has no syntax ${sig + 1}`); continue; }
      const n = argCount(k.input);
      const [lo, hi] = arity(sigs[sig]);
      if (n !== null && new RegExp(`^${k.command}\\s*\\(`).test(k.input.trim()) && (n < lo || n > hi)) {
        wrong.push(`${k.input}: ${n} arguments for syntax ${sig + 1} of ${k.command}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('normalizes text the same way for equal answers', () => {
    expect(normalizeText('x² − 2 · x')).toBe(normalizeText('x^2-2x'));
    expect(normalizeText('= x ^ 3 + 3 * x ^ 2')).toBe(normalizeText('= x³ + 3x²'));
    expect(normalizeText('x = 2')).not.toBe(normalizeText('x = −2'));
  });
});
