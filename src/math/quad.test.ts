import { describe, expect, it } from 'vitest';
import { definiteIntegral, MAX_EVALS, setIntegralTimeLimit } from './quad';
import { evaluateAll } from './engine';
import { translate } from '../i18n/i18n';
import { displayIn, type MObj } from './types';

let id = 0;
const o = (input: string, name = `q${id}`): MObj => ({ id: String(id++), name, input, color: '#fff', visible: true });
const one = (input: string, angle: 'rad' | 'deg' = 'rad') => evaluateAll([o(input, 'a')], 4, {}, { angle })[0];
const valueOf = (input: string, angle: 'rad' | 'deg' = 'rad') => (one(input, angle).value as { value: number }).value;

describe('definiteIntegral', () => {
  it('integrates proper integrals to full precision', () => {
    expect(definiteIntegral((x) => x * x, 0, 1).value).toBeCloseTo(1 / 3, 13);
    expect(definiteIntegral(Math.sin, 0, 3).value).toBeCloseTo(1 - Math.cos(3), 13);
    expect(definiteIntegral((x) => 1 / (1 + x * x), -100, 100).value).toBeCloseTo(2 * Math.atan(100), 12);
    // about 103,000 evaluations, within the evaluation limit; on a slow machine with coverage on it can pass the 150 ms time limit
    expect(definiteIntegral((x) => Math.sin(100 * x), 0, 10, { maxMs: 10_000 }).value).toBeCloseTo((1 - Math.cos(1000)) / 100, 12);
    expect(definiteIntegral((x) => 1 / (x * x + 1e-6), -1, 1).value).toBeCloseTo(2000 * Math.atan(1000), 8);
  });
  it('handles integrable end singularities', () => {
    expect(definiteIntegral((x) => 1 / Math.sqrt(x), 0, 1)).toMatchObject({ value: expect.closeTo(2, 12), status: 'ok' });
    expect(definiteIntegral(Math.log, 0, 1)).toMatchObject({ value: expect.closeTo(-1, 12), status: 'ok' });
    expect(definiteIntegral((x) => 1 / Math.sqrt(1 - x * x), -1, 1).value).toBeCloseTo(Math.PI, 8);
    expect(definiteIntegral((x) => 1 / Math.sqrt(x - 1), 1, 2).value).toBeCloseTo(2, 8);
    expect(definiteIntegral((x) => x ** x, 0, 1).value).toBeCloseTo(0.7834305107121344, 12);
  });
  it('handles integrable singularities inside the interval', () => {
    expect(definiteIntegral((x) => 1 / Math.sqrt(Math.abs(x)), -1, 1).value).toBeCloseTo(4, 10);
    expect(definiteIntegral((x) => Math.log(Math.abs(x)), -1, 2).value).toBeCloseTo(2 * Math.log(2) - 3, 10);
    expect(definiteIntegral((x) => Math.sin(x) / x, -1, 1).value).toBeCloseTo(2 * 0.946083070367183, 12);
  });
  it('splits at jumps and kinks', () => {
    expect(definiteIntegral(Math.floor, 0, 2.5).value).toBeCloseTo(2, 12);
    expect(definiteIntegral(Math.round, 0, 3).value).toBeCloseTo(4.5, 12);
    expect(definiteIntegral(Math.sign, -1, 2).value).toBeCloseTo(1, 12);
    expect(definiteIntegral(Math.abs, -1, 2).value).toBeCloseTo(2.5, 12);
  });
  it('reports divergence, with the sign when there is one', () => {
    expect(definiteIntegral((x) => 1 / x ** 2, -1, 1)).toMatchObject({ value: Infinity, status: 'diverges' });
    expect(definiteIntegral((x) => 1 / x, 0, 1)).toMatchObject({ value: Infinity, status: 'diverges' });
    expect(definiteIntegral(Math.tan, 0, 3)).toMatchObject({ value: NaN, status: 'diverges' });
    expect(definiteIntegral((x) => 1 / x, -1, 1)).toMatchObject({ value: NaN, status: 'diverges' });
    expect(definiteIntegral((x) => 1 / (x - 2), 0, 3)).toMatchObject({ value: NaN, status: 'diverges' });
    expect(definiteIntegral((x) => -1 / (x - 0.3) ** 2, 0, 1)).toMatchObject({ value: -Infinity, status: 'diverges' });
    expect(definiteIntegral((x) => 1 / Math.cos(x) ** 2, 0, 2).status).toBe('diverges');
  });
  it('flips the sign for reversed bounds', () => {
    expect(definiteIntegral((x) => 1 / Math.sqrt(x), 1, 0).value).toBeCloseTo(-2, 12);
    expect(definiteIntegral((x) => 1 / x, 1, 0).value).toBe(-Infinity);
  });
  it('says "unknown" near the borderline instead of guessing', () => {
    // x^(−0.95) converges (to 20) and 1/(x ln x) diverges, but both grow almost like 1/x
    expect(definiteIntegral((x) => x ** -0.95, 0, 1).status).toBe('unknown');
    expect(definiteIntegral((x) => 1 / (x * Math.log(x)), 0, 0.5).status).toBe('unknown');
  });
  it('never calls a slowly convergent power singularity divergent (review of #18)', () => {
    // ∫₀¹ x^(−p) = 1/(1 − p): 100, 111.1, 200, 1000. A fitted exponent cannot tell these from 1/x.
    for (const p of [0.99, 0.991, 0.995, 0.999]) {
      expect(definiteIntegral((x) => x ** -p, 0, 1).status, String(p)).toBe('unknown');
      expect(definiteIntegral((x) => (1 - x) ** -p, 0, 1).status, `(1 − x)^−${p}`).toBe('unknown');
    }
    // just above 1 it does diverge
    expect(definiteIntegral((x) => x ** -1.02, 0, 1)).toMatchObject({ value: Infinity, status: 'diverges' });
    expect(definiteIntegral((x) => 1 / (x - 1), 0, 1)).toMatchObject({ value: -Infinity, status: 'diverges', at: [1] });
  });
  it('does not call an oscillating integrand divergent: ∫₀¹ sin(1/x)/x ≈ 0.6247 converges', () => {
    expect(definiteIntegral((x) => Math.sin(1 / x) / x, 0, 1).status).toBe('unknown');
    expect(definiteIntegral((x) => Math.cos(1 / x) / x, 0, 1).status).toBe('unknown');
    // one sign: still divergent
    expect(definiteIntegral((x) => (2 + Math.sin(1 / x)) / x, 0, 1).status).toBe('diverges');
  });
  it('finds a pole at 0 that is not on the sampling grid', () => {
    expect(definiteIntegral((x) => 1 / x ** 2, -1, 101)).toMatchObject({ value: Infinity, status: 'diverges', at: [0] });
    expect(definiteIntegral((x) => 1 / x, -1, 101)).toMatchObject({ status: 'diverges', at: [0] });
    expect(definiteIntegral((x) => 1 / Math.sqrt(Math.abs(x)), -1, 101).value).toBeCloseTo(2 + 2 * Math.sqrt(101), 10);
  });
  it('gives up within the work limit: ∫₀¹⁰⁰ |sin 500x| took 13 s', () => {
    let n = 0;
    const t = performance.now();
    const r = definiteIntegral((x) => { n++; return Math.abs(Math.sin(500 * x)); }, 0, 100);
    const ms = performance.now() - t;
    expect(r).toMatchObject({ status: 'unknown', reason: 'work' });
    expect(n).toBeLessThanOrEqual(MAX_EVALS + 1);
    // the limit is 150 ms; leave room for a slow test machine
    expect(ms).toBeLessThan(1000);
    for (const f of [(x: number) => Math.abs(Math.sin(5000 * x)), (x: number) => Math.sqrt(Math.abs(Math.sin(500 * x)))]) {
      const t2 = performance.now();
      expect(definiteIntegral(f, 0, 10).status).toBe('unknown');
      expect(performance.now() - t2).toBeLessThan(1000);
    }
    // a smaller limit is respected too
    n = 0;
    expect(definiteIntegral((x) => { n++; return Math.abs(Math.sin(100 * x)); }, 0, 10, { maxEvals: 5000 }).status).toBe('unknown');
    expect(n).toBeLessThanOrEqual(5001);
  });
  it('stays accurate over many pieces: ∫₀¹⁰ |sin 100x| = (636 + 1 − cos(1000 − 318π))/100', () => {
    const exact = (636 + 1 - Math.cos(1000 - 318 * Math.PI)) / 100;
    // about 271,000 evaluations, within the evaluation limit; the time it takes depends on the machine
    expect(definiteIntegral((x) => Math.abs(Math.sin(100 * x)), 0, 10, { maxMs: 10_000 })).toMatchObject({ value: expect.closeTo(exact, 10), status: 'ok' });
  });
  it('has no rounding noise in the last digits: ∫₀^1e6 x dx = 5·10¹¹', () => {
    expect(definiteIntegral((x) => x, 0, 1e6).value).toBe(5e11);
  });
  it('says "undefined" when f is undefined on part of the interval', () => {
    expect(definiteIntegral(Math.sqrt, -1, 1)).toMatchObject({ value: NaN, status: 'undefined' });
  });
  it('does not call an overflow a divergence', () => {
    // e^800 is finite but beyond the number format
    expect(definiteIntegral(Math.exp, 0, 800).status).toBe('unknown');
    // e^x only overflows next to 710: it was reported as divergent
    expect(definiteIntegral(Math.exp, 0, 710).status).toBe('unknown');
    expect(definiteIntegral(Math.exp, 0, 709.9).status).toBe('unknown');
    // a true pole that overflows the number format still diverges
    expect(definiteIntegral((x) => 1 / x ** 3, 0, 1)).toMatchObject({ value: Infinity, status: 'diverges' });
  });
});

describe('Integral(f, a, b) in the graphing engine', () => {
  it('Integral(1/sqrt(x), 0, 1) = 2 (was ∞)', () => {
    expect(valueOf('Integral(1/sqrt(x), 0, 1)')).toBeCloseTo(2, 10);
    expect(one('Integral(1/sqrt(x), 0, 1)').display).toBe('= 2');
  });
  it('Integral(ln(x), 0, 1) = −1 (was −∞)', () => {
    expect(valueOf('Integral(ln(x), 0, 1)')).toBeCloseTo(-1, 10);
    expect(one('Integral(ln(x), 0, 1)').display).toBe('= −1');
  });
  it('Integral(tan(x), 0, 3) diverges (was 6.2055)', () => {
    const r = one('Integral(tan(x), 0, 3)');
    expect(r.displayKey?.key).toBe('integral.diverges');
    expect(r.display).toBe('The integral diverges');
    expect(r.exact).toBeUndefined();
    expect(r.value).toMatchObject({ type: 'integral', a: 0, b: 3 });
    expect(valueOf('Integral(tan(x), 0, 3)')).toBeNaN();
  });
  it('Integral(floor(x), 0, 2.5) = 2 (was 2.0008)', () => {
    expect(valueOf('Integral(floor(x), 0, 2.5)')).toBeCloseTo(2, 12);
    expect(one('Integral(floor(x), 0, 2.5)').display).toBe('= 2');
  });
  it('a pole of one sign diverges to ±∞', () => {
    expect(one('Integral(1/x^2, -1, 1)').displayKey?.key).toBe('integral.divergesPos');
    expect(one('Integral(-1/x, 0, 1)').displayKey?.key).toBe('integral.divergesNeg');
    expect(valueOf('Integral(1/x^2, -1, 1)')).toBe(Infinity);
  });
  it('a borderline case is not guessed', () => {
    expect(one('Integral(x^(-0.95), 0, 1)').displayKey?.key).toBe('integral.unknown');
  });
  it('keeps proper integrals and their exact form', () => {
    expect(one('Integral(x^2, 0, 1)').exact).toBe('= 1/3');
    expect(one('Integral(x^2, 0, 1)').display).toBe('= 0.3333');
  });
  it('works in degree mode: tan(x°) has its pole at 90', () => {
    expect(one('Integral(tan(x), 0, 100)', 'deg').displayKey?.key).toBe('integral.diverges');
    expect(valueOf('Integral(tan(x), 0, 60)', 'deg')).toBeCloseTo((180 / Math.PI) * Math.log(2), 8);
  });
  it('IntegralBetween also reports divergence', () => {
    expect(one('IntegralBetween(1/x, 0, 0, 1)').displayKey?.key).toBe('integral.divergesPos');
    expect(valueOf('IntegralBetween(x, x^2, 0, 1)')).toBeCloseTo(1 / 6, 12);
  });
  it('Integral(x^(-0.99), 0, 1) and Integral(sin(1/x)/x, 0, 1) are not called divergent', () => {
    expect(one('Integral(x^(-0.99), 0, 1)').displayKey?.key).toBe('integral.unknown');
    expect(one('Integral(sin(1/x)/x, 0, 1)').displayKey?.key).toBe('integral.unknown');
  });
  it('Integral(exp(x), 0, 710) is not called divergent', () => {
    expect(one('Integral(exp(x), 0, 710)').displayKey?.key).toBe('integral.unknown');
  });
  it('Integral(abs(sin(500x)), 0, 100) stops at the work limit', () => {
    const t = performance.now();
    expect(one('Integral(abs(sin(500x)), 0, 100)').displayKey?.key).toBe('integral.tooHard');
    expect(performance.now() - t).toBeLessThan(1000);
  });
  it('Integral(abs(sin(100x)), 0, 10) is still computed', () => {
    // within the evaluation limit; a slow machine could pass the 150 ms time limit, so it is lifted here
    const old = setIntegralTimeLimit(10_000);
    try {
      expect(one('Integral(abs(sin(100x)), 0, 10)').display).toBe('= 6.3644');
    } finally {
      setIntegralTimeLimit(old);
    }
  });
  it('Integral(x, 0, 1e6) = 500000000000 without noise', () => {
    expect(one('Integral(x, 0, 10^6)').display).toBe('= 500000000000');
    expect(valueOf('Integral(x, 0, 10^6)')).toBe(5e11);
  });
  it('Integral(sqrt(x), -1, 1) says the function is undefined there (was "= undefined")', () => {
    expect(one('Integral(sqrt(x), -1, 1)').displayKey?.key).toBe('integral.undefined');
  });
  it('isolates ±∞ in the Arabic messages so it does not show as ∞+', () => {
    expect(translate('ar', 'integral.divergesPos')).toContain('\u2066+∞\u2069');
    expect(translate('ar', 'integral.divergesNeg')).toContain('\u2066−∞\u2069');
  });
  it('the row shows the message in the UI language (displayIn, same DisplayKey shape as Solve)', () => {
    const r = one('Integral(1/x^2, -1, 1)');
    expect(r.displayKey).toEqual({ key: 'integral.divergesPos' });
    expect(displayIn(r, (k) => translate('ar', k))).toBe('التكامل متباعد (نحو \u2066+∞\u2069)');
    expect(displayIn(r, (k) => translate('en', k))).toBe(r.display);
  });
  it('the messages exist in English and Arabic', () => {
    for (const k of ['integral.diverges', 'integral.divergesPos', 'integral.divergesNeg', 'integral.unknown', 'integral.undefined', 'integral.tooHard']) {
      expect(translate('en', k), k).not.toBe(k);
      expect(translate('ar', k), k).toMatch(/[؀-ۿ]/);
    }
    expect(translate('en', 'integral.diverges')).toBe(one('Integral(tan(x), 0, 3)').display);
  });
});
