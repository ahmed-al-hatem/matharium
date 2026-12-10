import { fiveNumber, mean, median, sd, sum } from '../../math/stats';

/** One line of a statistics summary; `id` names its label (`sci.stat.<id>` in i18n). */
export interface StatLine { id: string; value: number }

function need(xs: number[]) { if (!xs.length) throw new Error('Empty list'); }

/** Sample standard deviation (a calculator's sx). */
export function sampleSd(xs: number[]) {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}

/** One-variable statistics: n, Σx, Σx², x̄, σx, sx, min, Q1, median, Q3, max. */
export function stats1(xs: number[]): StatLine[] {
  need(xs);
  const [min, q1, med, q3, max] = fiveNumber(xs);
  return [
    { id: 'n', value: xs.length },
    { id: 'sumX', value: sum(xs) },
    { id: 'sumX2', value: sum(xs.map((x) => x * x)) },
    { id: 'meanX', value: mean(xs) },
    { id: 'sdX', value: sd(xs) },
    { id: 'sX', value: sampleSd(xs) },
    { id: 'min', value: min },
    { id: 'q1', value: q1 },
    { id: 'median', value: med },
    { id: 'q3', value: q3 },
    { id: 'max', value: max },
  ];
}

/** Two-variable statistics and the least-squares line y = a + bx. */
export function stats2(xs: number[], ys: number[]): StatLine[] {
  need(xs);
  if (xs.length !== ys.length) throw new Error('The lists must have the same length');
  const n = xs.length, mx = mean(xs), my = mean(ys);
  const sxx = sum(xs.map((x) => (x - mx) ** 2));
  const syy = sum(ys.map((y) => (y - my) ** 2));
  const sxy = sum(xs.map((x, i) => (x - mx) * (ys[i] - my)));
  const b = sxx ? sxy / sxx : NaN;
  return [
    { id: 'n', value: n },
    { id: 'meanX', value: mx },
    { id: 'meanY', value: my },
    { id: 'sumX', value: sum(xs) },
    { id: 'sumY', value: sum(ys) },
    { id: 'sumX2', value: sum(xs.map((x) => x * x)) },
    { id: 'sumY2', value: sum(ys.map((y) => y * y)) },
    { id: 'sumXY', value: sum(xs.map((x, i) => x * ys[i])) },
    { id: 'sdX', value: sd(xs) },
    { id: 'sdY', value: sd(ys) },
    { id: 'r', value: sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN },
    { id: 'a', value: my - b * mx },
    { id: 'b', value: b },
  ];
}

/** Statistics commands by lower-case name: a function of the numbers, or a whole summary. */
export const STAT_COMMANDS: Record<string, ((xs: number[]) => number) | 'stats1' | 'stats2'> = {
  mean, median,
  sd, stdev: sd,
  samplesd: sampleSd,
  sum: (xs) => sum(xs),
  min: (xs) => { need(xs); return Math.min(...xs); },
  max: (xs) => { need(xs); return Math.max(...xs); },
  length: (xs) => xs.length,
  stats1: 'stats1', stats: 'stats1',
  stats2: 'stats2',
};
