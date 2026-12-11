import { describe, expect, it } from 'vitest';
import { chi2Gof, chi2Independence, InputError, prop1, prop2, tMean1, tMean2, zMean1, zMean2 } from './inference';

// reference values from scipy 1.13 (ttest_ind_from_stats, chi2_contingency, chisquare) and textbook formulas
const close = (got: number, want: number, tol = 1e-6) => expect(Math.abs(got - want)).toBeLessThan(tol * Math.max(1, Math.abs(want)));

describe('means', () => {
  it('one-mean t test and interval', () => {
    const r = tMean1({ mean: 5.2, sd: 1.1, n: 20, mu0: 5, alt: 'ne', level: 0.95 });
    close(r.stat, 0.8131156281817423);
    close(r.p, 0.42622408309139226);
    expect(r.df).toBe(19);
    close(r.ci![0], 4.6851841529381);
    close(r.ci![1], 5.7148158470619);
    close(r.critical.lo!, -2.093024054408263);
    close(r.critical.hi!, 2.093024054408263);
  });
  it('one-mean z test, one-sided', () => {
    const r = zMean1({ mean: 5.2, sd: 1.1, n: 20, mu0: 5, alt: 'gt', level: 0.95 });
    close(r.p, 0.20807588349315237);
    expect(r.critical.lo).toBeUndefined();
    close(r.critical.hi!, 1.6448536269514722);
    expect(zMean1({ mean: 5.2, sd: 1.1, n: 20, mu0: 5, alt: 'lt', level: 0.95 }).p).toBeCloseTo(1 - 0.20807588349315237, 12);
  });
  it('two-mean Welch and pooled t', () => {
    const w = tMean2({ mean1: 10.5, sd1: 2.1, n1: 15, mean2: 9.2, sd2: 3.4, n2: 12, alt: 'ne', level: 0.9 });
    close(w.stat, 1.1593595335795555);
    close(w.p, 0.2619189860233472);
    close(w.df!, 17.460909488285928);
    close(w.ci![0], -0.6476782339531206);
    close(w.ci![1], 3.2476782339531205);
    const p = tMean2({ mean1: 10.5, sd1: 2.1, n1: 15, mean2: 9.2, sd2: 3.4, n2: 12, alt: 'ne', level: 0.95, pooled: true });
    close(p.stat, 1.2211014533955555);
    close(p.p, 0.23343909318506006);
    expect(p.df).toBe(25);
  });
  it('two-mean z', () => {
    const r = zMean2({ mean1: 10, sd1: 2, n1: 25, mean2: 9, sd2: 2, n2: 25, alt: 'ne', level: 0.95 });
    close(r.stat, 1 / Math.sqrt(0.32));
    close(r.estimate!, 1);
  });
});

describe('proportions', () => {
  it('one proportion', () => {
    const r = prop1({ x: 58, n: 100, p0: 0.5, alt: 'ne', level: 0.95 });
    close(r.stat, 1.6);
    close(r.p, 0.10959858339911614);
    close(r.ci![0], 0.4832643101683205);
  });
  it('two proportions', () => {
    const r = prop2({ x1: 45, n1: 100, x2: 30, n2: 90, alt: 'gt', level: 0.95 });
    close(r.stat, 1.6427266128719296);
    close(r.p, 0.050219754989817726);
  });
});

describe('χ²', () => {
  it('independence', () => {
    const r = chi2Independence([[20, 15, 25], [30, 25, 10]], 0.95);
    close(r.stat, 10.74576465201465);
    close(r.p, 0.004640735900808557);
    expect(r.df).toBe(2);
    close(r.expected![0][0], (60 * 50) / 125);
    close(r.critical.hi!, 5.991464547107979);
  });
  it('goodness of fit, with proportions as expected values', () => {
    const counts = chi2Gof([18, 22, 30, 30], [25, 25, 25, 25], 0.95);
    close(counts.stat, 4.32);
    close(counts.p, 0.22891886433610517);
    const props = chi2Gof([18, 22, 30, 30], [0.25, 0.25, 0.25, 0.25], 0.95);
    close(props.stat, 4.32);
  });
});

describe('input checks', () => {
  const key = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof InputError ? e.key : String(e); } return null; };
  it('rejects unusable input with a translatable key', () => {
    expect(key(() => tMean1({ mean: 1, sd: 1, n: 1, mu0: 0, alt: 'ne', level: 0.95 }))).toBe('prob.err.sampleSize2');
    expect(key(() => zMean1({ mean: 1, sd: 0, n: 5, mu0: 0, alt: 'ne', level: 0.95 }))).toBe('prob.err.spread');
    expect(key(() => zMean1({ mean: 1, sd: 1, n: 5, mu0: 0, alt: 'ne', level: 1.5 }))).toBe('prob.err.level');
    expect(key(() => prop1({ x: 12, n: 10, p0: 0.5, alt: 'ne', level: 0.95 }))).toBe('prob.err.successes');
    expect(key(() => chi2Independence([[1, 2]], 0.95))).toBe('prob.err.tableSize');
    expect(key(() => chi2Independence([[0, 0], [1, 2]], 0.95))).toBe('prob.err.emptyLine');
    expect(key(() => chi2Gof([1, 2], [1, 0], 0.95))).toBe('prob.err.expected');
  });
});
