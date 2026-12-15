import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMAND_TABLE } from '../commands';
import { CAS_COMMANDS, CAS_SIGNATURES } from '../../apps/cas/data';
import { CAS_HANDLED } from '../../apps/cas/engine';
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

/** Graphing commands as the engine's switch names them (a command there must also be in the command table). */
function engineCases(): string[] {
  const src = readFileSync(new URL('../engine.ts', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('command(name: string'), src.indexOf("throw new MathError('unknownCmd'"));
  return [...body.matchAll(/case '([A-Z]\w*)'/g)].map((m) => m[1]);
}

const sigsOf = (k: GoldenCase): string[][] | number[][] | undefined =>
  k.app === 'cas' ? CAS_SIGNATURES[k.command] : COMMAND_TABLE.find((d) => d.name === k.command)?.sigs.map((s) => s.map(() => 0));

/** The number of arguments a syntax takes: [min, max]; an argument ending in "…" may repeat. */
function arity(sig: unknown[]): [number, number] {
  const rest = sig.some((a) => typeof a === 'string' && a.endsWith('…'));
  return [sig.length, rest ? Infinity : sig.length];
}

describe('golden coverage', () => {
  it('every Graphing command the engine handles is in the command table', () => {
    const table = new Set(COMMAND_TABLE.map((d) => d.name));
    expect(engineCases().filter((n) => !table.has(n))).toEqual([]);
  });

  it('the CAS command list, its syntaxes and its engine agree', () => {
    expect([...CAS_COMMANDS].map((n) => n.toLowerCase()).sort()).toEqual([...CAS_HANDLED].sort());
    expect(Object.keys(CAS_SIGNATURES).sort()).toEqual([...CAS_COMMANDS].sort());
  });

  it('every Graphing command has a golden case for each of its syntaxes', () => {
    const missing: string[] = [];
    for (const d of COMMAND_TABLE) {
      d.sigs.forEach((_, i) => {
        if (!GOLDEN.some((k) => k.app === 'graphing' && k.command === d.name && (k.sig ?? 0) === i)) missing.push(`${d.name} syntax ${i + 1}`);
      });
    }
    expect(missing).toEqual([]);
  });

  it('every CAS command has a golden case for each of its syntaxes', () => {
    const missing: string[] = [];
    for (const name of CAS_COMMANDS) {
      CAS_SIGNATURES[name].forEach((_, i) => {
        if (!GOLDEN.some((k) => k.app === 'cas' && k.command === name && k.sig === i)) missing.push(`${name} syntax ${i + 1}`);
      });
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
