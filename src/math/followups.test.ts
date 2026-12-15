import { describe, expect, it } from 'vitest';
import { evaluateAll } from './engine';
import { math, toTex } from './compile';
import { cancelRational, expandExact } from './expand';
import { toExact } from './exact';
import type { MObj } from './types';

let id = 0;
const o = (input: string, name = `f${id}`): MObj => ({ id: String(id++), name, input, color: '#fff', visible: true });
const last = (inputs: string[], angle: 'rad' | 'deg' = 'rad') => {
  const objs = inputs.map((s) => { const m = /^([A-Za-z]\w*) = (.*)$/.exec(s); return m ? o(m[2], m[1]) : o(s); });
  return evaluateAll(objs, 4, {}, { angle }).slice(-1)[0];
};
const text = (n: ReturnType<typeof expandExact>) => n?.toString() ?? null;

describe('Expand keeps roots exact', () => {
  it('expands with √n as a symbol and √n·√n = n', () => {
    const p = (s: string) => math.parse(s);
    expect(text(expandExact(p('(x + sqrt(2))^2')))).toBe('x ^ 2 + 2 * sqrt(2) * x + 2');
    expect(text(expandExact(p('(sqrt(3) + 1)(sqrt(3) - 1)')))).toBe('2');
    expect(text(expandExact(p('(x + pi)^2')))).toBe('x ^ 2 + 2 * pi * x + pi ^ 2');
  });
  it('rationalizes a denominator with a root', () => {
    const n = expandExact(math.parse('1/(x - sqrt(2))'));
    expect(n).not.toBeNull();
    const f = n!.compile();
    for (const x of [0, 1, 3]) expect(f.evaluate({ x })).toBeCloseTo(1 / (x - Math.SQRT2), 12);
    expect(n!.toString()).not.toMatch(/\/.*sqrt/);
  });
  it('gives up (null) on what it cannot expand exactly', () => {
    expect(expandExact(math.parse('sin(x)^2'))).toBeNull();
    expect(expandExact(math.parse('(x + 1)^0.5'))).toBeNull();
  });
  it('shows no float noise in the app', () => {
    expect(last(['Expand((x + sqrt(2))^2)']).display).toBe('= x² + 2√2·x + 2');
    expect(last(['Expand((x + 1)/sqrt(2))']).display).toBe('= √2·x/2 + √2/2');
    expect(last(['Expand((x - 1)(x + 1))']).display).toBe('= x² − 1');
  });
});

describe('Simplify cancels common factors', () => {
  it('cancels and says which x was lost', () => {
    expect(last(['Simplify((x^2 - 1)/(x - 1))']).display).toBe('= x + 1, x ≠ 1');
    expect(last(['Simplify((x^2 + 2x + 1)/(x + 1))']).display).toBe('= x + 1, x ≠ −1');
    expect(last(['Simplify((x^2 - 1)/(x^2 - 2x + 1))']).display).toBe('= (x + 1)/(x − 1)');
  });
  it('keeps the hole in the graph', () => {
    const v = last(['Simplify((x^2 - 1)/(x - 1))']).value as { type: string; f: (x: number) => number };
    expect(v.f(2)).toBeCloseTo(3, 12);
    expect(Number.isFinite(v.f(1))).toBe(false);
  });
  it('cancelRational normalizes to whole coprime coefficients', () => {
    const f = cancelRational(math.parse('(2x^2 + 4x + 2)/(4x^2 - 4)'), 'x', {})!.compile();
    for (const x of [0, 2, 5]) expect(f.evaluate({ x })).toBeCloseTo((x + 1) / (2 * (x - 1)), 12);
    expect(last(['Simplify((2x^2 + 4x + 2)/(4x^2 - 4))']).display).toBe('= (x + 1)/(2x − 2), x ≠ −1');
    // nothing to cancel: left to Simplify's other rules
    expect(cancelRational(math.parse('(2x + 2)/(4x - 4)'), 'x', {})).toBeNull();
    expect(cancelRational(math.parse('sin(x)/x'), 'x', {})).toBeNull();
  });
});

describe('equations with step functions', () => {
  it('a list for floor(x) = x is never complete', () => {
    const d = last(['Solve(floor(x) = x)']).display!;
    expect(d).toContain('x = 0');
    expect(d).toContain('not a complete list');
    expect(d).not.toContain('x = 100');
  });
  it('a solution set made of intervals is still found', () => {
    expect(last(['Solve(ceil(x) = 3)']).display).toBe('infinitely many solutions, e.g. every x in (2, 3]');
  });
});

describe('toExact rejects long fractions that only match by chance', () => {
  it('e^20 and 10000 ln 3 have no exact form', () => {
    expect(toExact(Math.exp(20))).toBeNull();
    expect(toExact(10000 * Math.log(3))).toBeNull();
    expect(toExact(123456789.123456)).toBeNull();
  });
  it('short fractions, integers and surds still do', () => {
    expect(toExact(3.5)?.text).toBe('7/2');
    expect(toExact(123456.5)?.text).toBe('246913/2');
    expect(toExact(2 ** 40)?.text).toBe(String(2 ** 40));
    expect(toExact(Math.SQRT2 / 2)?.text).toBe('√2/2');
  });
  it('Solve(ln(x) = 20) shows only the decimal', () => {
    const r = last(['Solve(ln(x) = 20)']);
    expect(r.display).toBe('x = 485165195.4098');
    expect(r.exact).toBeUndefined();
  });
});

describe('line equations and Rotate', () => {
  it('writes x, not 1x, and drops a 0 term', () => {
    expect(last(['l = Line((0, 0), (1, 1))', 'Line((0, 3), l)']).display).toBe('y = x + 3');
    expect(last(['l = Line((0, 0), (1, 1))', 'Perpendicular((0, 2), l)']).display).toBe('y = −x + 2');
    expect(last(['Line((0, 0), (1, 2))']).display).toBe('y = 2x');
    expect(last(['Line((0, 3), (1, 3))']).display).toBe('y = 3');
  });
  it('reads 90° as 90 degrees in degree mode too', () => {
    for (const angle of ['rad', 'deg'] as const) expect(last(['Rotate((1, 0), 90°)'], angle).display).toBe('(0, 1)');
    expect(last(['Rotate((1, 0), 90)'], 'deg').display).toBe('(0, 1)');
  });
});

describe('TeX', () => {
  it('typesets ln as \\ln, f\' with a prime and ⌊x⌋ readably', () => {
    expect(toTex(math.parse('log(x)'))).toBe('\\ln\\left(x\\right)');
    expect(toTex(math.parse('ln(x)'))).toBe('\\ln\\left(x\\right)');
    expect(toTex(math.parse('f_d1(2)'))).toBe("f'\\left(2\\right)");
    expect(toTex(math.parse('f_d2(x)'))).toBe("f''\\left(x\\right)");
    expect(toTex(math.parse('floor(x)'))).not.toContain('\\lfloorx');
  });
});
