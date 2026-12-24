/**
 * The probability tool's work, in the worker thread: the Probability app's distributions (src/math/distributions.ts),
 * with the same parameter checks and the same three modes (P(X ≤ b), P(a ≤ X ≤ b), P(X ≥ a)) and inverse.
 */
import { checkParams, DIST_IDS, inverse, makeDist, ParamError, PARAMS, probability, type DistId, type ProbMode } from '../../src/math/distributions';
import { translate } from '../../src/i18n/strings';
import type { Lang } from './engine';

export { DIST_IDS };

export interface ProbArgs {
  distribution: DistId;
  /** Parameters by name (see PARAMS: mean, sd, df, n, p, …); a missing one takes the app's default. */
  params?: Record<string, number>;
  mode?: ProbMode;
  a?: number;
  b?: number;
  /** Find the bound that gives this probability, on the given side. */
  inverse?: { side: 'left' | 'right'; p: number };
  /** Also give the density (or P(X = x) for a discrete distribution) at these points. */
  at?: number[];
  lang?: Lang;
}

export interface ProbOut {
  distribution: DistId;
  name: string;
  discrete: boolean;
  params: Record<string, number>;
  mean: number | null;
  variance: number | null;
  sd: number | null;
  /** The probability asked for, with the event it is the probability of. */
  probability?: { event: string; value: number };
  inverse?: { event: string; bound: number };
  density?: { x: number; value: number }[];
  error?: string;
}

const finite = (v: number) => (Number.isFinite(v) ? v : null);

export function runProbability(a: ProbArgs): ProbOut {
  const lang = a.lang ?? 'en';
  const defs = PARAMS[a.distribution];
  if (!defs) throw new Error(`Unknown distribution: ${a.distribution}. Known: ${DIST_IDS.join(', ')}`);
  const unknown = Object.keys(a.params ?? {}).filter((k) => !defs.some((d) => d.key === k));
  if (unknown.length) throw new Error(`Unknown parameter ${unknown[0]} for ${a.distribution}: it takes ${defs.map((d) => d.key).join(', ')}`);
  const values = defs.map((d) => a.params?.[d.key] ?? d.def);
  const params = Object.fromEntries(defs.map((d, i) => [d.key, values[i]]));
  const base = { distribution: a.distribution, name: translate(lang, `prob.dist.${a.distribution}`), params };
  let dist;
  try {
    dist = makeDist(a.distribution, checkParams(a.distribution, values));
  } catch (e) {
    if (!(e instanceof ParamError)) throw e;
    const def = defs.find((d) => d.key === e.param);
    const error = `${def ? `${def.key} (${def.symbol})` : ''} ${translate(lang, e.key)}`.trim();
    return { ...base, discrete: false, mean: null, variance: null, sd: null, error };
  }
  const out: ProbOut = {
    ...base, discrete: dist.discrete, mean: finite(dist.mean), variance: finite(dist.variance), sd: finite(Math.sqrt(dist.variance)),
  };
  if (a.mode) {
    const lo = a.a ?? -Infinity, hi = a.b ?? Infinity;
    const event = a.mode === 'left' ? `P(X ≤ ${hi})` : a.mode === 'right' ? `P(X ≥ ${lo})` : `P(${lo} ≤ X ≤ ${hi})`;
    out.probability = { event, value: probability(dist, a.mode, lo, hi) };
  }
  if (a.inverse) {
    const bound = inverse(dist, a.inverse.side, a.inverse.p);
    out.inverse = { event: a.inverse.side === 'left' ? `P(X ≤ b) = ${a.inverse.p}` : `P(X ≥ a) = ${a.inverse.p}`, bound };
  }
  if (a.at?.length) out.density = a.at.map((x) => ({ x, value: dist.pdf(x) }));
  return out;
}
