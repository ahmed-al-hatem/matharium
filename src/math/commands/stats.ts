import { MathError } from '../errors';
import { binomialPmf, fiveNumber, histogram, mean, median, normalCdf, normalPdf, sd } from '../stats';
import { graphing, type GraphingHandler } from './types';

/** Statistics and probability. */

const runMean: GraphingHandler = ({ eng, A, need, name }) => {
  need(1);
  const xs = A.length > 1 ? A.map((a) => eng.num(a)) : eng.list(A[0]);
  const value = (name === 'Mean' ? mean : name === 'Median' ? median : sd)(xs);
  return { value: { type: 'number', value }, display: `= ${eng.f(value)}` };
};

const runHistogram: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const xs = eng.list(A[0]);
  const w = A.length > 1 ? eng.num(A[1]) : (Math.max(...xs) - Math.min(...xs) || 1) / Math.ceil(Math.log2(xs.length) + 1);
  return { value: { type: 'bars', bars: histogram(xs, w) }, display: `n = ${xs.length}` };
};

const runBoxPlot: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const s5 = fiveNumber(eng.list(A[0]));
  const y = A.length > 1 ? eng.num(A[1]) : 1;
  return { value: { type: 'boxplot', s: s5, y }, display: s5.map((v) => eng.f(v)).join(', ') };
};

const runNormal: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const mu = eng.num(A[0]), sig = eng.num(A[1]);
  if (!(sig > 0)) throw new MathError('sigmaPositive', [], 'σ must be positive');
  const f = normalPdf(mu, sig);
  if (A.length >= 4) {
    const a = eng.num(A[2]), b = eng.num(A[3]);
    const value = normalCdf(mu, sig, b) - normalCdf(mu, sig, a);
    return { value: { type: 'integral', f, a, b, value }, display: `P(${eng.f(a)} ≤ X ≤ ${eng.f(b)}) = ${eng.f(value)}` };
  }
  if (A.length === 3 && A[2].trim() !== 'x') {
    const x = eng.num(A[2]);
    const value = normalCdf(mu, sig, x);
    return { value: { type: 'number', value }, display: `P(X ≤ ${eng.f(x)}) = ${eng.f(value)}` };
  }
  return { value: { type: 'function', f, param: 'x', tex: '' }, display: `μ = ${eng.f(mu)}, σ = ${eng.f(sig)}` };
};

const runBinomial: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const n = eng.num(A[0]), p = eng.num(A[1]);
  const pmf = binomialPmf(n, p);
  const ranged = A.length >= 4;
  const lo = ranged ? eng.num(A[2]) : 0, hi = ranged ? eng.num(A[3]) : -1;
  const bars = pmf.map((h, k) => ({ x0: k - 0.5, x1: k + 0.5, h, hi: k >= lo && k <= hi }));
  if (ranged) {
    const value = pmf.reduce((s, h, k) => (k >= lo && k <= hi ? s + h : s), 0);
    return { value: { type: 'bars', bars, value }, display: `P(${eng.f(lo)} ≤ X ≤ ${eng.f(hi)}) = ${eng.f(value)}` };
  }
  return { value: { type: 'bars', bars }, display: `μ = ${eng.f(n * p)}, σ = ${eng.f(Math.sqrt(n * p * (1 - p)))}` };
};

export const STATS_COMMANDS = [
  graphing('Mean', runMean),
  graphing('Median', runMean),
  graphing('SD', runMean),
  graphing('Histogram', runHistogram),
  graphing('BoxPlot', runBoxPlot),
  graphing('Normal', runNormal),
  graphing('Binomial', runBinomial),
];
