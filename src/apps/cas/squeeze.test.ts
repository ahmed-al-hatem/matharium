import { describe, expect, it } from 'vitest';
import nerdamer from 'nerdamer';
import { math } from '../../math/compile';
import { evaluateRows } from './engine';
import { type EngineLimit, limitByBounds } from './squeeze';

const N = nerdamer as unknown as (s: string) => { toString(): string };

/** The engine's limit, as engine.ts asks it. */
const engine = (v: string, at: string): EngineLimit => (n, side) => {
  try {
    const r = N(`limit(${n.toString()},${v},${at},${side})`).toString();
    return /limit\(|\b(NaN|undefined)\b/.test(r) ? null : r;
  } catch { return null; }
};

const at0 = { at: '0', value: 0 };
const run = (input: string) => evaluateRows([input])[0];

describe('limitByBounds', () => {
  it('squeezes a vanishing factor times a bounded one to 0', () => {
    expect(limitByBounds(math.parse('x * sin(1 / x)'), 'x', at0, engine('x', '0'))).toEqual({ kind: 'zero' });
    expect(limitByBounds(math.parse('x^2 * (sin(1 / x) + cos(1 / x))'), 'x', at0, engine('x', '0'))).toEqual({ kind: 'zero' });
  });

  it('finds that sin(1/x) and (1/x)·sin(1/x) have no limit at 0', () => {
    expect(limitByBounds(math.parse('sin(1 / x)'), 'x', at0, engine('x', '0'))).toEqual({ kind: 'oscillates' });
    expect(limitByBounds(math.parse('(1 / x) * sin(1 / x)'), 'x', at0, engine('x', '0'))).toEqual({ kind: 'oscillates' });
  });

  it('gives nothing for a factor that is not bounded', () => {
    expect(limitByBounds(math.parse('x * tan(1 / x)'), 'x', at0, engine('x', '0'))).toBeNull();
    expect(limitByBounds(math.parse('sin(1 / x) / sin(1 / x)'), 'x', at0, engine('x', '0'))).toBeNull();
  });

  it('does not trust a wrong limit of the vanishing factor: the numeric check catches it', () => {
    // an engine that wrongly says 1/x → 0 would make (1/x)·sin(1/x) "squeeze" to 0
    const liar: EngineLimit = (n, side) => (n.toString() === '1 / x' ? '0' : engine('x', '0')(n, side));
    expect(limitByBounds(math.parse('(1 / x) * sin(1 / x)'), 'x', at0, liar)).toBeNull();
  });

  it('does not answer where the function is not real on one side', () => {
    expect(limitByBounds(math.parse('sqrt(x) * sin(1 / x)'), 'x', at0, engine('x', '0'))).toBeNull();
  });
});

describe('Limit in the CAS with an oscillating factor', () => {
  it('answers 0 by the squeeze theorem', () => {
    for (const s of ['Limit(x sin(1/x), 0)', 'Limit(x^2 cos(1/x), 0)', 'Limit(x (sin(1/x) + cos(1/x)), 0)', 'Limit(x sin(1/x)/(x + 2), 0)']) {
      expect(run(s), s).toMatchObject({ kind: 'value', text: '0' });
    }
  });

  it('says that an oscillating function has no limit, never a number', () => {
    for (const s of ['Limit(sin(1/x), 0)', 'Limit(cos(1/x), 0)', 'Limit((1/x) sin(1/x), 0)', 'Limit((1 + x) sin(1/x), 0)', 'Limit(sin(x), x, Infinity)']) {
      expect(run(s), s).toMatchObject({ kind: 'error', errCode: 'limitOscillates' });
    }
  });

  it('keeps "could not be determined" when it cannot be sure', () => {
    for (const s of ['Limit(sqrt(x) sin(1/x), 0)', 'Limit(sin(1/x) + x, 0)', 'Limit(sin(1/x)^2, 0)']) {
      expect(run(s), s).toMatchObject({ kind: 'error', errCode: 'limitUnknown' });
    }
  });

  it('leaves the limits the engine already knows alone', () => {
    expect(run('Limit(sin(x)/x, 0)')).toMatchObject({ kind: 'value', text: '1' });
    expect(run('Limit(1/x, 0)')).toMatchObject({ kind: 'error', errCode: 'noLimit' });
    expect(run('Limit(a x sin(1/x), x, 0)')).toMatchObject({ kind: 'error', errCode: 'limitUnknown' });
  });
});
