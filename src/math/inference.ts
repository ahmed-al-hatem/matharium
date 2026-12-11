/**
 * Hypothesis tests and confidence intervals for the probability calculator's Statistics tab, from summary statistics.
 * Each procedure gives the statistic, its p-value for the chosen alternative, a confidence interval where one exists,
 * and the reference distribution with its critical region (for the plot).
 */
import { makeDist, type Dist } from './distributions';

/** The alternative hypothesis: two-sided (≠), less (<) or greater (>). */
export type Alt = 'ne' | 'lt' | 'gt';

export const PROCEDURES = ['zMean1', 'tMean1', 'zMean2', 'tMean2', 'prop1', 'prop2', 'chi2Ind', 'chi2Gof'] as const;
export type ProcId = (typeof PROCEDURES)[number];

export interface InferenceResult {
  /** 'z', 't' or 'χ²' */
  statName: 'z' | 't' | 'χ²';
  stat: number;
  df?: number;
  p: number;
  /** the point estimate the interval is around (mean, difference, proportion…) */
  estimate?: number;
  se?: number;
  /** two-sided confidence interval at the chosen level */
  ci?: [number, number];
  /** reference distribution of the statistic under H0 */
  dist: Dist;
  /** reject H0 when the statistic is ≤ lo or ≥ hi (at α = 1 − level) */
  critical: { lo?: number; hi?: number };
  alt: Alt;
  /** χ² procedures: the expected counts */
  expected?: number[][];
}

/** Thrown for unusable input; `key` is an i18n key. */
export class InputError extends Error {
  constructor(public key: string) { super(key); }
}

const need = (ok: boolean, key: string) => { if (!ok) throw new InputError(key); };
const finite = (...xs: number[]) => need(xs.every(Number.isFinite), 'prob.err.number');
const level01 = (level: number) => need(level > 0 && level < 1, 'prob.err.level');
const STD_NORMAL = () => makeDist('normal', [0, 1]);

function pValue(d: Dist, stat: number, alt: Alt) {
  if (alt === 'lt') return d.cdf(stat);
  if (alt === 'gt') return d.sf(stat);
  return Math.min(1, 2 * Math.min(d.cdf(stat), d.sf(stat)));
}

function critical(d: Dist, alt: Alt, alpha: number) {
  if (alt === 'lt') return { lo: d.quantile(alpha) };
  if (alt === 'gt') return { hi: d.quantile(1 - alpha) };
  return { lo: d.quantile(alpha / 2), hi: d.quantile(1 - alpha / 2) };
}

/** A z or t procedure: statistic (estimate − null) / se, interval estimate ± q·se (interval se may differ, as for proportions). */
function location(d: Dist, statName: 'z' | 't', estimate: number, nullValue: number, se: number, ciSe: number, alt: Alt, level: number, df?: number): InferenceResult {
  level01(level);
  need(se > 0 && ciSe >= 0, 'prob.err.spread');
  const stat = (estimate - nullValue) / se;
  const q = d.quantile(1 - (1 - level) / 2);
  return {
    statName, stat, df, p: pValue(d, stat, alt), estimate, se, ci: [estimate - q * ciSe, estimate + q * ciSe],
    dist: d, critical: critical(d, alt, 1 - level), alt,
  };
}

const sampleSize = (...ns: number[]) => need(ns.every((n) => Number.isInteger(n) && n >= 1), 'prob.err.sampleSize');

export interface Mean1 { mean: number; sd: number; n: number; mu0: number; alt: Alt; level: number }
export function zMean1({ mean, sd, n, mu0, alt, level }: Mean1): InferenceResult {
  finite(mean, sd, n, mu0); sampleSize(n);
  const se = sd / Math.sqrt(n);
  return location(STD_NORMAL(), 'z', mean, mu0, se, se, alt, level);
}
export function tMean1({ mean, sd, n, mu0, alt, level }: Mean1): InferenceResult {
  finite(mean, sd, n, mu0); sampleSize(n); need(n >= 2, 'prob.err.sampleSize2');
  const se = sd / Math.sqrt(n);
  return location(makeDist('t', [n - 1]), 't', mean, mu0, se, se, alt, level, n - 1);
}

export interface Mean2 { mean1: number; sd1: number; n1: number; mean2: number; sd2: number; n2: number; alt: Alt; level: number; pooled?: boolean }
/** H0: μ₁ − μ₂ = 0, with known σ₁ and σ₂. */
export function zMean2({ mean1, sd1, n1, mean2, sd2, n2, alt, level }: Mean2): InferenceResult {
  finite(mean1, sd1, n1, mean2, sd2, n2); sampleSize(n1, n2);
  const se = Math.sqrt((sd1 * sd1) / n1 + (sd2 * sd2) / n2);
  return location(STD_NORMAL(), 'z', mean1 - mean2, 0, se, se, alt, level);
}
/** H0: μ₁ − μ₂ = 0; Welch's t (unequal variances) unless `pooled`. */
export function tMean2({ mean1, sd1, n1, mean2, sd2, n2, alt, level, pooled }: Mean2): InferenceResult {
  finite(mean1, sd1, n1, mean2, sd2, n2); sampleSize(n1, n2); need(n1 >= 2 && n2 >= 2, 'prob.err.sampleSize2');
  let se: number, df: number;
  if (pooled) {
    df = n1 + n2 - 2;
    const sp2 = ((n1 - 1) * sd1 * sd1 + (n2 - 1) * sd2 * sd2) / df;
    se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
  } else {
    const v1 = (sd1 * sd1) / n1, v2 = (sd2 * sd2) / n2;
    se = Math.sqrt(v1 + v2);
    df = (v1 + v2) ** 2 / ((v1 * v1) / (n1 - 1) + (v2 * v2) / (n2 - 1));
  }
  need(df > 0, 'prob.err.spread');
  return location(makeDist('t', [df]), 't', mean1 - mean2, 0, se, se, alt, level, df);
}

const successes = (x: number, n: number) => need(Number.isInteger(x) && x >= 0 && x <= n, 'prob.err.successes');

export interface Prop1 { x: number; n: number; p0: number; alt: Alt; level: number }
/** One-proportion z test (se from p₀) with the Wald interval (se from p̂). */
export function prop1({ x, n, p0, alt, level }: Prop1): InferenceResult {
  finite(x, n, p0); sampleSize(n); successes(x, n); need(p0 > 0 && p0 < 1, 'prob.err.p0');
  const ph = x / n;
  return location(STD_NORMAL(), 'z', ph, p0, Math.sqrt((p0 * (1 - p0)) / n), Math.sqrt((ph * (1 - ph)) / n), alt, level);
}

export interface Prop2 { x1: number; n1: number; x2: number; n2: number; alt: Alt; level: number }
/** Two-proportion z test of p₁ = p₂ (pooled se) with the unpooled interval for p₁ − p₂. */
export function prop2({ x1, n1, x2, n2, alt, level }: Prop2): InferenceResult {
  finite(x1, n1, x2, n2); sampleSize(n1, n2); successes(x1, n1); successes(x2, n2);
  const p1 = x1 / n1, p2 = x2 / n2, pp = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2));
  const ciSe = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  return location(STD_NORMAL(), 'z', p1 - p2, 0, se, ciSe, alt, level);
}

function chi2Result(stat: number, df: number, level: number, expected: number[][]): InferenceResult {
  level01(level);
  const d = makeDist('chi2', [df]);
  return { statName: 'χ²', stat, df, p: d.sf(stat), dist: d, critical: { hi: d.quantile(level) }, alt: 'gt', expected };
}

/** χ² test of independence on an r × c table of observed counts. */
export function chi2Independence(table: number[][], level: number): InferenceResult {
  const r = table.length, c = table[0]?.length ?? 0;
  need(r >= 2 && c >= 2 && table.every((row) => row.length === c), 'prob.err.tableSize');
  need(table.every((row) => row.every((v) => Number.isFinite(v) && v >= 0)), 'prob.err.counts');
  const rows = table.map((row) => row.reduce((a, b) => a + b, 0));
  const cols = table[0].map((_, j) => table.reduce((a, row) => a + row[j], 0));
  const total = rows.reduce((a, b) => a + b, 0);
  need(rows.every((v) => v > 0) && cols.every((v) => v > 0), 'prob.err.emptyLine');
  const expected = rows.map((ri) => cols.map((cj) => (ri * cj) / total));
  let stat = 0;
  table.forEach((row, i) => row.forEach((o, j) => { stat += (o - expected[i][j]) ** 2 / expected[i][j]; }));
  return chi2Result(stat, (r - 1) * (c - 1), level, expected);
}

/**
 * χ² goodness of fit. `expected` may be counts or proportions: it is scaled to the observed total.
 * df = categories − 1 − `estimated` (parameters estimated from the data).
 */
export function chi2Gof(observed: number[], expected: number[], level: number, estimated = 0): InferenceResult {
  const k = observed.length;
  need(k >= 2 && expected.length === k, 'prob.err.tableSize');
  need(observed.every((v) => Number.isFinite(v) && v >= 0), 'prob.err.counts');
  need(expected.every((v) => Number.isFinite(v) && v > 0), 'prob.err.expected');
  const n = observed.reduce((a, b) => a + b, 0), e = expected.reduce((a, b) => a + b, 0);
  need(n > 0, 'prob.err.counts');
  const exp = expected.map((v) => (v * n) / e);
  const stat = observed.reduce((s, o, i) => s + (o - exp[i]) ** 2 / exp[i], 0);
  const df = k - 1 - estimated;
  need(df >= 1, 'prob.err.tableSize');
  return chi2Result(stat, df, level, [exp]);
}
