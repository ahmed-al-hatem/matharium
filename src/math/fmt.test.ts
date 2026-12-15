import { describe, expect, it } from 'vitest';
import { fmt } from './solve';
import { toExact } from './exact';
import { withoutNoise, math } from './compile';
import { evaluateAll } from './engine';
import { evaluateRows as sciRows } from '../apps/scientific/calc';
import { evaluateRows as casRows } from '../apps/cas/engine';

const one = (input: string) => evaluateAll([{ id: 'a', name: 'a', input, color: '#fff', visible: true }], 4)[0];
const display = (input: string) => one(input).display;
const sci = (input: string) => sciRows([{ input }], { angle: 'rad', digits: 4, sigFigs: false }).results[0];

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
    expect(fmt(Math.sin(Math.PI), 4)).toBe('0'); // numeric-method results keep the default floor
    expect(fmt(0.1 + 0.2 - 0.3, 4)).toBe('0');
    expect(fmt(0, 4)).toBe('0');
    expect(fmt(-0, 4)).toBe('0');
    for (const input of ['sin(pi)', '0.1+0.2-0.3', 'cos(pi/2)', 'tan(pi)', 'sqrt(2)^2-2', 'sin(pi)*1e-30']) {
      expect(display(input), input).toBe('= 0');
      expect(sciRows([{ input }], { angle: 'rad', digits: 4, sigFigs: false }).results[0].display, input).toBe('0');
    }
    expect(sciRows([{ input: 'sin(180)' }], { angle: 'deg', digits: 4, sigFigs: false }).results[0].display).toBe('0');
    expect(casRows(['Numeric(sin(pi))'])[0].text).toBe('0');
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

describe('review of #27: small numbers are shown as they are, and never with a wrong exact form', () => {
  it('1e-10 shows "= 1e−10" with no exact form, not "exact = 0" (Graphing and Scientific)', () => {
    expect(toExact(1e-10)).toBeNull();
    expect(toExact(-1e-10)).toBeNull();
    expect(toExact(5e-10)).toBeNull(); // was 0·√26
    expect(toExact(1e-4)).toBeNull();
    expect(toExact(0)?.text).toBe('0');
    expect(toExact(0.001)?.text).toBe('1/1000');
    expect(toExact(1 / 3)?.text).toBe('1/3');
    expect(toExact(Math.SQRT2 / 2)?.text).toBe('√2/2');
    const r = one('1*1e-10');
    expect(r.display).toBe('= 1e−10');
    expect(r.exact ?? r.display).toBe('= 1e−10');
    const s = sci('1*1e-10');
    expect(s.display).toBe('1e−10');
    expect(s.exact).toBeUndefined();
  });

  it('values below 1e-12 are not shown as 0: 6.626e−34, 1.6e−19, 1e−13, 1e−320', () => {
    for (const [input, out] of [['1*6.626e-34', '6.626e−34'], ['1*1.6e-19', '1.6e−19'], ['1e-13*1', '1e−13'], ['1*1e-320', '1e−320'],
      ['e^(-100)', '3.72e−44'], ['6.626e-34*(1+2)', '1.988e−33'], ['-6.626e-34*1', '−6.626e−34']]) {
      expect(display(input), input).toBe(`= ${out}`);
      expect(sci(input).display, input).toBe(out);
    }
    expect(casRows(['1*6.626e-34'])[0].text).toBe('6.626e−34');
    expect(casRows(['1e-13'])[0].text).toBe('1e−13');
    expect(casRows(['6.626e-34*x'])[0].text).toBe('6.626e−34·x');
  });

  it('a value defined from a small one keeps it: h = 6.626e-34, E = h·5e14', () => {
    const r = evaluateAll([
      { id: 'h', name: 'h', input: 'h = 6.626e-34*1', color: '#fff', visible: true },
      { id: 'E', name: 'E', input: 'E = h*5e14', color: '#fff', visible: true },
    ], 4);
    expect(r[1].display).toBe('= 3.313e−19');
  });

  it('withoutNoise: noise is 0, a small value well above its rounding error stays', () => {
    const run = (n: any) => n.evaluate();
    const check = (src: string) => { const n = math.parse(src); return withoutNoise(n, run(n), run); };
    expect(check('sin(pi)')).toBe(0);
    expect(check('0.1 + 0.2 - 0.3')).toBe(0);
    expect(check('6.626e-34')).toBe(6.626e-34);
    expect(check('exp(-100)')).toBe(Math.exp(-100));
    expect(check('1e-30 * (2 + 3)')).toBe(1e-30 * 5);
    expect(check('2 + 3')).toBe(5);
  });
});
