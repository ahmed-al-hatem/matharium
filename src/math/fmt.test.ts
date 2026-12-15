import { describe, expect, it } from 'vitest';
import { fmt } from './solve';
import { evaluateAll } from './engine';
import { evaluateRows as sciRows } from '../apps/scientific/calc';
import { evaluateRows as casRows } from '../apps/cas/engine';

const display = (input: string) => evaluateAll([{ id: 'a', name: 'a', input, color: '#fff', visible: true }], 4)[0].display;

describe('a number that is not 0 never shows as 0', () => {
  it('3e-5*1 at 4 decimal places shows 0.00003 (it showed 0)', () => {
    expect(fmt(3e-5, 4)).toBe('0.00003');
    expect(fmt(-3e-5, 4)).toBe('−0.00003');
    expect(fmt(1.23456e-5, 4)).toBe('0.00001235');
    expect(fmt(1.234e-9, 4)).toBe('1.234e−9');
    expect(fmt(0.3, 0)).toBe('0.3');
    expect(display('3e-5*1')).toBe('= 0.00003');
    expect(sciRows([{ input: '3e-5*1' }], { angle: 'rad', digits: 4, sigFigs: false }).results[0].display).toBe('0.00003');
    expect(casRows(['Numeric(3e-5*1)'])[0].text).toMatch(/^(0\.00003|3e-5)$/);
  });

  it('floating-point noise around 0 still shows 0 (sin(π), 0.1 + 0.2 − 0.3)', () => {
    expect(fmt(Math.sin(Math.PI), 4)).toBe('0');
    expect(fmt(0.1 + 0.2 - 0.3, 4)).toBe('0');
    expect(fmt(0, 4)).toBe('0');
    expect(fmt(-0, 4)).toBe('0');
  });

  it('values that do not round to 0 are unchanged', () => {
    expect(fmt(Math.PI, 3)).toBe('3.142');
    expect(fmt(0.00012345, 4)).toBe('0.0001');
    expect(fmt(-2.5, 4)).toBe('−2.5');
    expect(fmt(0.000123456, 2, true)).toBe('0.00012');
  });
});

describe('numbers past 2^53 do not show made-up digits as exact', () => {
  it('2^60, 10^20 + 1 and 123456789·987654321 show in scientific notation', () => {
    expect(fmt(2 ** 60)).toBe('1.15292150460685e+18');
    expect(fmt(1e20 + 1)).toBe('1e+20');
    expect(fmt(123456789 * 987654321)).toBe('1.21932631112635e+17');
    expect(fmt(-(2 ** 60))).toBe('−1.15292150460685e+18');
    expect(fmt(2 ** 60, 3, true)).toBe('1.15e+18');
    expect(display('2^60')).toBe('= 1.15292150460685e+18');
    expect(display('10^20+1')).toBe('= 1e+20');
    expect(display('123456789*987654321')).toBe('= 1.21932631112635e+17');
  });

  it('whole numbers below 2^53 are still shown in full', () => {
    expect(fmt(2 ** 53 - 1)).toBe('9007199254740991');
    expect(fmt(123456789)).toBe('123456789');
    expect(fmt(123456, 2, true)).toBe('120000');
  });

  it('the CAS keeps exact big integers exact', () => {
    expect(casRows(['2^60'])[0].text).toBe('1152921504606846976');
    expect(casRows(['10^20+1'])[0].text).toBe('100000000000000000001');
  });
});
