import { describe, expect, it } from 'vitest';
import { evaluateAll, type EvalOptions } from './engine';
import { polyAt, taylorCoeffs, taylorText } from './calculus';
import { derivativesAt, differentiate } from './diff';
import { getAngleUnit, math, setAngleUnit } from './compile';
import type { MathNode } from 'mathjs';
import type { MObj, Resolved } from './types';

let id = 0;
const o = (input: string, name = `o${id}`): MObj => ({ id: String(id++), name, input, color: '#fff', visible: true });
const deg = { angle: 'deg' } as const;
const rad = { angle: 'rad' } as const;
const run = (inputs: [string, string][], opts: EvalOptions) => {
  const r = evaluateAll(inputs.map(([input, name]) => o(input, name)), 4, {}, opts);
  return (name: string) => r[inputs.findIndex(([, n]) => n === name)];
};
const fn = (r: Resolved) => (r.value as { f: (x: number) => number }).f;
const val = (r: Resolved) => (r.value?.type === 'number' ? r.value.value : NaN);
const D = Math.PI / 180;
const p = (s: string) => math.parse(s) as MathNode;

describe('derivatives in degree mode (f(x) = sin(x) means sin of x degrees)', () => {
  const inputs: [string, string][] = [
    ['f(x) = sin(x)', 'f'], ["f'(30)", 'a'], ['Derivative(f)', 'g'], ['Tangent(30, f)', 't'],
    ['Derivative(f, 2)', 'h'], ["f''(30)", 'b'],
  ];
  it("f'(30), Derivative(f), f'' and Tangent agree", () => {
    const r = run(inputs, deg);
    expect(val(r('a'))).toBeCloseTo(D * Math.cos(Math.PI / 6), 12);
    expect(r('a').display).toBe('= 0.0151');
    expect(r('g').tex).toBe('g(x) = \\frac{\\pi}{180}\\cdot\\cos\\left(x\\right)');
    expect(fn(r('g'))(30)).toBeCloseTo(val(r('a')), 14);
    // the tangent's slope is f'(30)
    expect(r('t').display).toBe('y = 0.0151x + 0.0466');
    expect(val(r('b'))).toBeCloseTo(-D * D * 0.5, 14);
    expect(fn(r('h'))(30)).toBeCloseTo(val(r('b')), 14);
    expect(r('h').tex).toContain('\\frac{\\pi}{180}');
  });
  it('radian mode is unchanged', () => {
    const r = run(inputs, rad);
    expect(val(r('a'))).toBeCloseTo(Math.cos(30), 12);
    expect(r('a').display).toBe('= 0.1543');
    expect(r('g').tex).toBe('g(x) = \\cos\\left(x\\right)');
    expect(r('t').display).toBe('y = 0.1543x − 5.6156');
    expect(val(r('b'))).toBeCloseTo(-Math.sin(30), 12);
    expect(r('h').tex).toBe('h(x) = -\\sin\\left(x\\right)');
  });
  it('steps are offered only where the radian rules hold', () => {
    expect(run([['Derivative(sin(x))', 'd']], deg)('d').steps?.()).toBeNull();
    expect(run([['Derivative(sin(x))', 'd']], rad)('d').steps?.()).toBeTruthy();
    // no trig: same steps in both modes
    expect(run([['Derivative(x^3)', 'd']], deg)('d').steps?.()).toBeTruthy();
  });
  it('inverse trig returns degrees, constants keep their degree meaning', () => {
    const s = run([['Derivative(asin(x))', 's'], ['Derivative(sin(30) x)', 'c'], ['Derivative(cos(2x))', 'k']], deg);
    expect(fn(s('s'))(0.5)).toBeCloseTo(180 / Math.PI / Math.sqrt(0.75), 10);
    expect(fn(s('c'))(7)).toBeCloseTo(0.5, 14);
    expect(fn(s('k'))(15)).toBeCloseTo(-2 * D * Math.sin(Math.PI / 6), 14);
    // and in radians
    const r = run([['Derivative(asin(x))', 's'], ['Derivative(sin(30) x)', 'c']], rad);
    expect(fn(r('s'))(0.5)).toBeCloseTo(1 / Math.sqrt(0.75), 12);
    expect(fn(r('c'))(7)).toBeCloseTo(Math.sin(30), 12);
  });
  it('differentiates ln symbolically in both modes', () => {
    for (const opts of [deg, rad]) {
      const r = run([['Derivative(ln(x))', 'l']], opts)('l');
      expect(r.tex).toBe('l(x) = \\frac{1}{x}');
    }
  });
  it('differentiate() keeps π/180 as a factor', () => {
    expect(differentiate(p('sin(x)'), 'x', true).toString()).toBe('(pi / 180) * cos(x)');
    expect(differentiate(p('sin(x)'), 'x', false).toString()).toBe('cos(x)');
    expect(differentiate(p('x^2'), 'x', true).toString()).toBe('2 * x');
  });
});

describe('TaylorPolynomial', () => {
  it('sin(x) at 0, degree 3, in degree mode is (π/180)x − (π/180)³x³/6', () => {
    const t = run([['TaylorPolynomial(sin(x), 0, 3)', 'p']], deg)('p');
    expect(t.tex).toBe('p(x) = \\frac{\\pi}{180}~x-\\frac{\\left({\\frac{\\pi}{180}}\\right)^{3}~{x}^{3}}{6}');
    expect(fn(t)(10)).toBeCloseTo(D * 10 - (D * 10) ** 3 / 6, 14);
  });
  it('sin(x) at 0, degree 3, in radians is x − x³/6', () => {
    const t = run([['TaylorPolynomial(sin(x), 0, 3)', 'p']], rad)('p');
    expect(t.tex).toBe('p(x) = x-\\frac{{x}^{3}}{6}');
    expect(fn(t)(0.5)).toBeCloseTo(0.5 - 0.125 / 6, 14);
  });
  it('ln(x) at 1, degree 4, has the exact coefficients 1/3 and −1/4 in both modes', () => {
    for (const opts of [deg, rad]) {
      const t = run([['TaylorPolynomial(ln(x), 1, 4)', 'q']], opts)('q');
      expect(t.tex).toBe('q(x) = x-1-\\frac{{\\left(x-1\\right)}^{2}}{2}+\\frac{{\\left(x-1\\right)}^{3}}{3}-\\frac{{\\left(x-1\\right)}^{4}}{4}');
      const h = 0.2;
      expect(fn(t)(1 + h)).toBeCloseTo(h - h ** 2 / 2 + h ** 3 / 3 - h ** 4 / 4, 14);
    }
  });
  it('high degrees stay correct in degree mode (no tiny factor rounded to 0)', () => {
    const t = run([['TaylorPolynomial(cos(x), 0, 12)', 'p']], deg)('p');
    // Σ (−1)^k (π/3)^2k / (2k)! for k ≤ 6
    let sum = 0, term = 1;
    for (let k = 0; k <= 6; k++) { sum += term; term *= -((Math.PI / 3) ** 2) / ((2 * k + 1) * (2 * k + 2)); }
    expect(fn(t)(60)).toBeCloseTo(sum, 13);
    expect(Math.abs(fn(t)(60) - 0.5)).toBeLessThan(1e-10);
    expect(t.tex).toContain('12!');
  });
  it('keeps decimals where a coefficient is not rational', () => {
    const t = run([['TaylorPolynomial(exp(x), 1, 2)', 'p']], rad)('p');
    expect(t.tex).toBe('p(x) = 2.718282+2.718282~\\left(x-1\\right)+1.359141~{\\left(x-1\\right)}^{2}');
  });
  it('derivativesAt and taylorText', () => {
    const ds = derivativesAt(p('sin(x)'), 'x', 3, 0, true, {});
    expect(ds[1]).toBeCloseTo(D, 16);
    expect(ds[3]).toBeCloseTo(-(D ** 3), 20);
    expect(taylorText([0, 1, 0, -1], 0)).toBe('x - x^3 / 6');
    expect(taylorText([0, D, 0, -(D ** 3)], 0, D)).toBe('(pi / 180) x - (pi / 180)^3 x^3 / 6');
    expect(taylorText([0, 1, -1, 2, -6], 1)).toBe('(x - 1) - (x - 1)^2 / 2 + (x - 1)^3 / 3 - (x - 1)^4 / 4');
    expect(taylorText([Math.E, Math.E], 1)).toBe('2.718282 + 2.718282 (x - 1)');
    expect(taylorText([0, 0], 0)).toBe('0');
  });
  it('degree-mode Taylor text keeps small coefficients (review of #19)', () => {
    // −(π/180)³·cos 30°/3! ≈ −7.674·10⁻⁷ was shown as −1·10⁻⁶
    const s = run([['TaylorPolynomial(sin(x), 30, 4)', 'p']], deg)('p');
    expect(s.tex).toContain('-7.673818\\cdot10^{-7}~{\\left(x-30\\right)}^{3}');
    expect(s.tex).toContain('0.01511499~\\left(x-30\\right)');
    const c = run([['TaylorPolynomial(cos(x), 60, 4)', 'p']], deg)('p');
    expect(c.tex).toContain('+7.673818\\cdot10^{-7}~{\\left(x-60\\right)}^{3}');
  });
  it('the Taylor formula agrees with the plotted curve', () => {
    for (const [f, a] of [['sin(x)', 30], ['cos(x)', 60], ['tan(x)', 20], ['sin(x)', 47]] as const) {
      const ds = derivativesAt(p(f), 'x', 6, a, true, {});
      const text = taylorText(ds, a, D);
      const curve = polyAt(taylorCoeffs(ds), a);
      for (const x of [a - 15, a + 10, a + 25]) {
        expect(math.evaluate(text, { x })).toBeCloseTo(curve(x), 6);
      }
    }
    // radian mode: e/12! ≈ 5.7·10⁻⁹ is no longer rounded away
    expect(run([['TaylorPolynomial(exp(x), 1, 12)', 'p']], rad)('p').tex).toContain('5.674891\\cdot10^{-9}~{\\left(x-1\\right)}^{12}');
  });
  it('derivativesAt restores the caller\'s angle unit', () => {
    for (const unit of ['deg', 'rad'] as const) {
      setAngleUnit(unit);
      derivativesAt(p('sin(x)'), 'x', 2, 0, unit !== 'deg', {});
      expect(getAngleUnit()).toBe(unit);
    }
    setAngleUnit('rad');
  });
  it('leaves out derivatives that are 0 up to rounding error', () => {
    expect(taylorText([Math.sin(Math.PI), -1, -Math.sin(Math.PI), 1], Math.PI)).toBe('-(x - 3.14159265358979) + (x - 3.14159265358979)^3 / 6');
    expect(taylorText([Math.exp(-30), Math.exp(-30)], -30)).toBe('9.357623e-14 + 9.357623e-14 (x + 30)');
    expect(taylorText([0.3, 1], 0.1 + 0.2)).toBe('3 / 10 + (x - 0.3)');
  });
});
