import { definiteIntegral, PRECISE_MS, type DefiniteIntegral } from './quad';
import type { Fn1 } from './types';

/**
 * "Compute more precisely" for definite integrals of the Graphing, Geometry and 3D rows.
 *
 * An integral that the default time limit (150 ms) cuts off gets a key; the row shows a button for it. Pressing the
 * button computes that same integral again with PRECISE_MS (only then, so typing never waits for it) and keeps the
 * result here. While the integral stays the same, every later evaluation of the row takes the kept result instead of
 * the 150 ms one, so a re-render or an edit of another row does not lose it. The key is the integral's source text,
 * its bounds and its values at a few points: moving a slider the integrand depends on makes a new key, which is
 * computed with the short limit again (and offers the button again).
 */

/** Integrals that were cut off, by key: how to compute them again. Only the last few are kept. */
const offers = new Map<string, () => DefiniteIntegral>();
/** Results of the longer computation, by key. */
const results = new Map<string, DefiniteIntegral>();
const MAX_KEPT = 200;

let version = 0;
const listeners = new Set<() => void>();

function keep<T>(m: Map<string, T>, key: string, v: T) {
  m.delete(key);
  m.set(key, v);
  // a Map keeps insertion order: drop the oldest
  if (m.size > MAX_KEPT) m.delete(m.keys().next().value!);
}

/** The key of ∫ f over [a, b] written as `src`: the text, the bounds and f at seven points inside. */
export function integralKey(src: string, f: Fn1, a: number, b: number): string {
  const at: string[] = [];
  for (let k = 1; k < 8; k++) {
    let y: number;
    try { y = f(a + ((b - a) * k) / 8); } catch { y = NaN; }
    at.push(String(y));
  }
  return `${src}\u0000${a}\u0000${b}\u0000${at.join(',')}`;
}

/**
 * ∫ₐᵇ f with the default limit, or the result of an earlier longer computation of the same integral. `retry` is
 * the key to pass to computePrecise when the default time limit cut the integral off.
 */
export function integralFor(src: string, f: Fn1, a: number, b: number): { r: DefiniteIntegral; retry?: string; precise?: true } {
  const key = integralKey(src, f, a, b);
  const done = results.get(key);
  if (done) return { r: done, precise: true };
  const r = definiteIntegral(f, a, b);
  if (!r.timedOut) return { r };
  keep(offers, key, () => definiteIntegral(f, a, b, { maxMs: PRECISE_MS }));
  return { r, retry: key };
}

/**
 * Computes the integral offered under `key` with the longer time limit and keeps the result; the rows show it once
 * they are evaluated again (subscribers are told). Returns null when there is no such integral any more.
 */
export function computePrecise(key: string): DefiniteIntegral | null {
  const run = offers.get(key);
  if (!run) return null;
  const r = run();
  offers.delete(key);
  keep(results, key, r);
  version++;
  listeners.forEach((l) => l());
  return r;
}

/** Changes whenever a longer computation finished (for re-evaluating the rows). */
export const preciseVersion = () => version;
export function subscribePrecise(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Forgets every kept result (tests). */
export function clearPrecise() {
  offers.clear();
  results.clear();
}
