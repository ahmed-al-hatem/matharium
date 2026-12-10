import { describe, expect, it } from 'vitest';
import {
  betaI, DIST_IDS, erf, gammaP, gammaQ, inverse, logGamma, makeDist, ParamError, PARAMS, phi, phiInv, plotRange, probability,
  type DistId,
} from './distributions';
// reference values computed with scipy 1.13 (scipy.stats), see the PR for the script
import REF from './distributions.ref.json';

const TOL = 1e-6;
/** absolute error below 1e-6, or relative error below 1e-6 for large values */
const close = (got: number, want: number, tol = TOL) => {
  if (!(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)))) throw new Error(`got ${got}, expected ${want}`);
};
const defaults = (id: DistId) => makeDist(id, PARAMS[id].map((p) => p.def));

describe('special functions', () => {
  it('logGamma matches known values', () => {
    close(logGamma(1), 0, 1e-14);
    close(logGamma(0.5), Math.log(Math.sqrt(Math.PI)), 1e-14);
    close(logGamma(10), Math.log(362880), 1e-13);
    close(logGamma(100.5), 361.4355404677776, 1e-12);
  });
  it('incomplete gamma and beta', () => {
    close(gammaP(1, 2), 1 - Math.exp(-2), 1e-14);
    close(gammaP(3, 2) + gammaQ(3, 2), 1, 1e-15);
    expect(gammaQ(10, 30)).toBeGreaterThan(0);
    close(betaI(1, 1, 0.3), 0.3, 1e-14);
    close(betaI(2, 3, 0.4), 0.5248, 1e-12);
    close(betaI(0.5, 0.5, 0.5), 0.5, 1e-12);
  });
  it('erf and the normal cumulative', () => {
    close(erf(1), 0.8427007929497149, 1e-14);
    close(phi(1.96), 0.975002, 1e-6);
    close(phi(1.96), 0.9750021048517795, 1e-13);
    close(phi(-8), 6.220960574271785e-16, 1e-25);
  });
  it('phiInv inverts phi across the range', () => {
    for (const p of [1e-12, 1e-6, 0.001, 0.025, 0.3, 0.5, 0.8, 0.975, 0.999999]) close(phi(phiInv(p)), p, 1e-14);
    close(phiInv(0.975), 1.959963984540054, 1e-12);
    expect(phiInv(0)).toBe(-Infinity);
    expect(phiInv(1)).toBe(Infinity);
  });
});

describe('the acceptance values', () => {
  it('Φ(1.96) = 0.975002', () => close(makeDist('normal', [0, 1]).cdf(1.96), 0.975002));
  it('t₀.₉₇₅ with 10 degrees of freedom = 2.228139', () => close(makeDist('t', [10]).quantile(0.975), 2.228139));
  it('P(Binomial(10, 0.5) ≤ 3) = 0.171875', () => close(makeDist('binomial', [10, 0.5]).cdf(3), 0.171875, 1e-12));
});

describe('every distribution matches scipy', () => {
  for (const [name, r] of Object.entries(REF as Record<string, { id: DistId; params: number[]; x: number[]; pdf: number[]; cdf: number[]; sf: number[]; p: number[]; q: number[] }>)) {
    it(name, () => {
      const d = makeDist(r.id, r.params);
      r.x.forEach((x, i) => {
        close(d.pdf(x), r.pdf[i]);
        close(d.cdf(x), r.cdf[i]);
        close(d.sf(x), r.sf[i]);
      });
      r.p.forEach((p, i) => close(d.quantile(p), r.q[i]));
    });
  }
  it('covers all 16 distributions', () => {
    expect(new Set(Object.values(REF).map((r) => r.id))).toEqual(new Set(DIST_IDS));
    expect(DIST_IDS).toHaveLength(16);
  });
});

describe('consistency', () => {
  it('quantile inverts the cumulative', () => {
    for (const id of DIST_IDS) {
      const d = defaults(id);
      for (const p of [0.01, 0.2, 0.5, 0.8, 0.99]) {
        const x = d.quantile(p);
        if (d.discrete) {
          expect(Number.isInteger(x)).toBe(true);
          expect(d.cdf(x)).toBeGreaterThanOrEqual(p - 1e-12);
          if (x > d.support[0]) expect(d.cdf(x - 1)).toBeLessThan(p);
        } else close(d.cdf(x), p, 1e-9);
      }
    }
  });
  it('densities integrate and masses sum to 1', () => {
    for (const id of DIST_IDS) {
      const d = defaults(id);
      const [a, b] = plotRange(d);
      let total = 0;
      if (d.discrete) for (let k = d.support[0]; k <= Math.min(d.support[1], b + 200); k++) total += d.pdf(k);
      else {
        // Simpson on the inner range plus the exact tails outside it
        const lo = Math.max(a, d.support[0]), hi = Math.min(b, d.support[1]);
        const n = 4000, h = (hi - lo) / n;
        const f = (x: number) => { const y = d.pdf(x); return Number.isFinite(y) ? y : 0; };
        let s = f(lo) + f(hi);
        for (let i = 1; i < n; i++) s += f(lo + i * h) * (i % 2 ? 4 : 2);
        total = (s * h) / 3 + d.cdf(lo) + d.sf(hi);
      }
      expect(Math.abs(total - 1), id).toBeLessThan(1e-4);
    }
  });
  it('cdf + sf = 1', () => {
    for (const id of DIST_IDS) {
      const d = defaults(id);
      const [a, b] = plotRange(d);
      for (let i = 0; i <= 10; i++) close(d.cdf(a + ((b - a) * i) / 10) + d.sf(a + ((b - a) * i) / 10), 1, 1e-12);
    }
  });
  it('large parameters stay finite and accurate', () => {
    const bin = makeDist('binomial', [100000, 0.3]);
    close(bin.cdf(30000), 0.5014, 1e-3);
    const poi = makeDist('poisson', [10000]);
    close(poi.quantile(0.5), 10000, 0);
    expect(makeDist('t', [1e6]).quantile(0.975)).toBeCloseTo(1.96, 2);
  });
});

describe('modes and inverse', () => {
  const N = makeDist('normal', [0, 1]);
  const B = makeDist('binomial', [10, 0.5]);
  it('the three modes', () => {
    close(probability(N, 'left', 0, 1.96), 0.9750021048517795);
    close(probability(N, 'right', -1.96, 0), 0.9750021048517795);
    close(probability(N, 'interval', -1.96, 1.96), 0.950004209703559);
    close(probability(B, 'left', 0, 3), 0.171875);
    close(probability(B, 'right', 7, 0), 0.171875); // P(X ≥ 7)
    close(probability(B, 'interval', 3, 7), 0.890625); // P(3 ≤ X ≤ 7)
    expect(probability(N, 'interval', 2, 1)).toBe(0);
  });
  it('inverse gives the bound for a probability', () => {
    close(inverse(N, 'left', 0.975), 1.959963984540054);
    close(inverse(N, 'right', 0.025), 1.959963984540054);
    expect(inverse(B, 'left', 0.171875)).toBe(3);
    expect(inverse(B, 'left', 0.2)).toBe(4);
    expect(inverse(B, 'right', 0.171875)).toBe(7);
    expect(inverse(B, 'right', 0.2)).toBe(7);
  });
});

describe('parameters', () => {
  const err = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ParamError ? e.key : 'other'; } return null; };
  it('rejects invalid values with a translatable key', () => {
    expect(err(() => makeDist('normal', [0, 0]))).toBe('prob.err.positive');
    expect(err(() => makeDist('normal', [0, NaN]))).toBe('prob.err.number');
    expect(err(() => makeDist('binomial', [2.5, 0.5]))).toBe('prob.err.integer');
    expect(err(() => makeDist('binomial', [10, 1.5]))).toBe('prob.err.max');
    expect(err(() => makeDist('uniform', [2, 1]))).toBe('prob.err.order');
    expect(err(() => makeDist('hypergeometric', [10, 20, 5]))).toBe('prob.err.notAbove');
    expect(err(() => makeDist('binomial', [2e6, 0.5]))).toBe('prob.err.tooLarge');
  });
  it('handles the degenerate edges', () => {
    expect(makeDist('binomial', [5, 0]).cdf(0)).toBe(1);
    expect(makeDist('binomial', [5, 1]).pdf(5)).toBe(1);
    expect(makeDist('binomial', [5, 1]).cdf(4)).toBe(0);
    expect(makeDist('pascal', [3, 1]).cdf(0)).toBe(1);
  });
});
