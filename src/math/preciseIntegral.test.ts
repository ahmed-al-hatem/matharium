import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { definiteIntegral, PRECISE_MS, setIntegralTimeLimit } from './quad';
import { clearPrecise, computePrecise, integralKey, preciseVersion, subscribePrecise } from './preciseIntegral';
import { improperNote } from './commands/shared';
import { evaluateAll } from './engine';
import { translate } from '../i18n/i18n';
import type { MObj } from './types';

/** ∫₀¹⁰ |sin 100x| dx: about 271,000 evaluations, so a 1 ms limit always cuts it off. */
const f = (x: number) => Math.abs(Math.sin(100 * x));
const exact = (636 + 1 - Math.cos(1000 - 318 * Math.PI)) / 100;

let id = 0;
const o = (input: string, name = `q${id}`): MObj => ({ id: String(id++), name, input, color: '#fff', visible: true });

describe('definiteIntegral: a time-out is told apart from other unknowns', () => {
  it('marks the time limit with timedOut', () => {
    expect(definiteIntegral(f, 0, 10, { maxMs: 1 })).toMatchObject({ value: NaN, status: 'unknown', reason: 'work', timedOut: true });
  });
  it('does not mark the evaluation limit', () => {
    const r = definiteIntegral(f, 0, 10, { maxEvals: 5000, maxMs: 60_000 });
    expect(r).toMatchObject({ status: 'unknown', reason: 'work' });
    expect(r.timedOut).toBeUndefined();
  });
  it('does not mark an unknown convergence', () => {
    const r = definiteIntegral((x) => x ** -0.99, 0, 1);
    expect(r.status).toBe('unknown');
    expect(r.reason).toBeUndefined();
    expect(r.timedOut).toBeUndefined();
  });
  it('gives the value with a longer limit', () => {
    expect(definiteIntegral(f, 0, 10, { maxMs: 60_000 })).toMatchObject({ value: expect.closeTo(exact, 10), status: 'ok' });
  });
  it('keeps the default limit at 150 ms and the longer one at 2 s', () => {
    const old = setIntegralTimeLimit(150);
    expect(old).toBe(150);
    setIntegralTimeLimit(old);
    expect(PRECISE_MS).toBe(2000);
  });
});

describe('Compute more precisely (Graphing rows)', () => {
  let old = 150;
  beforeEach(() => { clearPrecise(); old = setIntegralTimeLimit(1); });
  afterEach(() => { setIntegralTimeLimit(old); clearPrecise(); });

  it('offers a recomputation only for an integral cut off by the time limit', () => {
    const [cut] = evaluateAll([o('Integral(abs(sin(100x)), 0, 10)')]);
    expect(cut.displayKey?.key).toBe('integral.tooHard');
    expect(cut.retry).toEqual(expect.any(String));
    // with time to spare, other integrals and other unknowns offer nothing
    setIntegralTimeLimit(60_000);
    const others = evaluateAll([o('Integral(x^2, 0, 3)'), o('Integral(x^(-0.99), 0, 1)'), o('Integral(1/x, 0, 1)')]);
    for (const r of others) expect(r.retry, r.obj.input).toBeUndefined();
  });

  it('replaces the cut-off result with the longer computation, and keeps it', () => {
    const objs = [o('Integral(abs(sin(100x)), 0, 10)')];
    const key = evaluateAll(objs)[0].retry!;
    let told = 0;
    const stop = subscribePrecise(() => told++);
    const v0 = preciseVersion();
    const r = computePrecise(key);
    stop();
    expect(r).toMatchObject({ value: expect.closeTo(exact, 10), status: 'ok' });
    expect(told).toBe(1);
    expect(preciseVersion()).toBe(v0 + 1);
    // evaluated again (still with the 1 ms limit): the kept result, no button
    for (let i = 0; i < 2; i++) {
      const again = evaluateAll(objs)[0];
      expect(again.display).toBe('= 6.3644');
      expect((again.value as { value: number }).value).toBeCloseTo(exact, 10);
      expect(again.retry).toBeUndefined();
    }
    // the offer was used up
    expect(computePrecise(key)).toBeNull();
  });

  it('computes again with the short limit when the integrand changes (a slider moves)', () => {
    const a = o('a = 100', 'a'), I = o('Integral(abs(sin(a x)), 0, 10)');
    const key = evaluateAll([a, I])[1].retry!;
    computePrecise(key);
    expect(evaluateAll([a, I])[1].display).toBe('= 6.3644');
    const moved = evaluateAll([{ ...a, input: 'a = 101' }, I])[1];
    expect(moved.displayKey?.key).toBe('integral.tooHard');
    expect(moved.retry).toEqual(expect.any(String));
    expect(moved.retry).not.toBe(key);
  });

  it('IntegralBetween offers it too', () => {
    const r = evaluateAll([o('IntegralBetween(abs(sin(100x)), 0, 0, 10)')])[0];
    expect(r.retry).toEqual(expect.any(String));
    computePrecise(r.retry!);
    expect(evaluateAll([o('IntegralBetween(abs(sin(100x)), 0, 0, 10)')])[0].display).toBe('= 6.3644');
  });

  it('the key follows the text, the bounds and the values', () => {
    expect(integralKey('I', f, 0, 10)).toBe(integralKey('I', (x) => Math.abs(Math.sin(100 * x)), 0, 10));
    expect(integralKey('I', f, 0, 10)).not.toBe(integralKey('I', f, 0, 11));
    expect(integralKey('I', f, 0, 10)).not.toBe(integralKey('J', f, 0, 10));
    expect(integralKey('I', f, 0, 10)).not.toBe(integralKey('I', (x) => 2 * f(x), 0, 10));
  });
});

describe('messages', () => {
  it('a longer computation that was cut off too says so, without a button', () => {
    expect(improperNote({ value: NaN, status: 'unknown', reason: 'work', timedOut: true }, true)?.displayKey?.key).toBe('integral.tooHardLong');
    expect(improperNote({ value: NaN, status: 'unknown', reason: 'work', timedOut: true })?.displayKey?.key).toBe('integral.tooHard');
  });
  it('exist in English and Arabic', () => {
    for (const k of ['integral.tooHardLong', 'integral.morePrecise', 'integral.computing', 'integral.morePreciseHint']) {
      expect(translate('en', k), k).not.toBe(k);
      expect(translate('ar', k), k).toMatch(/[؀-ۿ]/);
    }
    expect(translate('en', 'integral.morePrecise')).toBe('Compute more precisely');
    expect(translate('ar', 'integral.morePrecise')).toBe('احسب بدقة أكبر');
  });
});
