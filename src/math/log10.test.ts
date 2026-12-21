import { describe, expect, it } from 'vitest';
import { evaluateAll } from './engine';
import { legacyLogs, math, parseExpr, toText } from './compile';
import { evalSheet } from './sheet';
import { derivativeSteps } from './steps';
import { evaluateRows as casRows } from '../apps/cas/engine';
import { evaluateRows as sciRows } from '../apps/scientific/calc';
import type { MObj } from './types';

// Owner's decision (Dec 15): log is the base-10 logarithm, as in the Arab school curriculum; ln is the natural one; log(x, b) has base b.

const graph = (...inputs: string[]) => evaluateAll(inputs.map((input, i): MObj => ({ id: `o${i}`, name: `o${i}`, input, color: '#fff', visible: true })), 4);
const value = (...inputs: string[]) => { const r = graph(...inputs); return r[r.length - 1]; };
const sci = (...inputs: string[]) => sciRows(inputs.map((input) => ({ input })), { angle: 'rad', digits: 4, sigFigs: false }).results;

describe('graphing engine', () => {
  it('log(100) = 2, ln(e) = 1, log(8, 2) = 3', () => {
    expect(value('log(100)').display).toBe('= 2');
    expect(value('ln(e)').display).toBe('= 1');
    expect(value('log(8, 2)').display).toBe('= 3');
    expect(value('log(log(10^10))').display).toBe('= 1'); // nested calls are rewritten too
  });

  it('Solve(log(x) = 2) gives x = 100, Solve(ln(x) = 2) gives e²', () => {
    expect(value('Solve(log(x) = 2)').display).toBe('x = 100');
    expect(value('Solve(ln(x) = 2)').display).toBe('x = 7.3891');
  });

  it('Simplify(log(100)) = 2', () => expect(value('Simplify(log(100))').display).toBe('= 2'));

  it('the derivative of log(x) is 1/(x ln 10)', () => {
    const [, d] = graph('f(x) = log(x)', "f'(1)");
    expect(d.display).toBe('= 0.4343'); // 1/ln 10
    const steps = derivativeSteps(parseExpr('log(x)'), 'x')!;
    expect(steps[steps.length - 1].tex).toContain('\\ln\\left(10\\right)');
  });

  it('shows the base of log in the formula', () => {
    expect(value('f(x) = log(x)').tex).toContain('\\log_{10}');
  });

  it('a natural log the app writes out reads ln, not log', () => {
    expect(toText(math.parse('1 / (x * log(10))'))).toBe('1 / (x * ln(10))');
    expect(toText(math.parse('log10(x) + log(x, 2)'))).toBe('log10(x) + log(x, 2)');
  });
});

describe('spreadsheet and Scientific calculator', () => {
  it('=log(100) is 2 and =ln(e) is 1 in the spreadsheet', () => {
    const s = evalSheet({ A1: '=log(100)', A2: '=ln(e)', A3: '=log(8, 2)' }, {});
    expect(s.A1.v).toBe(2);
    expect(s.A2.v).toBe(1);
    expect(s.A3.v).toBe(3);
  });

  it('log(100) = 2 and ln(e) = 1 in the Scientific calculator', () => {
    const [a, b] = sci('log(100)', 'ln(e)');
    expect(a.display).toBe('2');
    expect(b.display).toBe('1');
  });
});

describe('CAS', () => {
  const rows = (...inputs: string[]) => casRows(inputs);
  it('log(100) and Simplify(log(100)) are 2; ln(e) is 1', () => {
    const [a, b, c] = rows('log(100)', 'Simplify(log(100))', 'ln(e)');
    expect(a.text).toBe('2');
    expect(b.text).toBe('2');
    expect(c.text).toBe('1');
  });

  it('Solve(log(x) = 2) gives x = 100', () => expect(rows('Solve(log(x) = 2)')[0].text).toBe('x = 100'));

  it('Derivative(log(x)) is 1/(x ln 10), shown with ln', () => {
    const [r] = rows('Derivative(log(x))');
    expect(r.text).toBe('1/(x·ln(10))');
    expect(r.tex).toContain('\\ln\\left(10\\right)');
  });

  it('a natural log in a result keeps its meaning through $ and :=', () => {
    const r = rows('Integral(1/x)', '$', 'f(x) := ln(x)', 'f(e)', 'g(x) := Integral(1/x)', 'g(e)');
    expect(r[0].text).toBe('ln(|x|)');
    expect(r[1].text).toBe('ln(|x|)');
    expect(r[3].text).toBe('1');
    expect(r[5].text).toBe('1');
  });

  it('a result drawn in the graph writes the natural log as ln', () => {
    expect(rows('Integral(1/x)')[0].graph).toBe('y = ln(abs(x))');
  });
});

describe('files from before log meant base 10', () => {
  it('rewrites a one-argument log to ln and leaves the rest', () => {
    expect(legacyLogs('f(x) = log(x)')).toBe('f(x) = ln(x)');
    expect(legacyLogs('log(log(x)) + 1')).toBe('ln(ln(x)) + 1');
    expect(legacyLogs('log (x^2)')).toBe('ln (x^2)');
    expect(legacyLogs('log(x, 2)')).toBe('log(x, 2)');
    expect(legacyLogs('log(max(1, x))')).toBe('ln(max(1, x))');
    expect(legacyLogs('Text("log(x)")')).toBe('Text("log(x)")');
    expect(legacyLogs('catalog(x) + ln(x) + log10(x)')).toBe('catalog(x) + ln(x) + log10(x)');
  });

  it('an escaped quote inside text does not stop the rewrite: Text("a\\"b") + log(x)', () => {
    expect(legacyLogs('Text("a\\"b") + log(x)')).toBe('Text("a\\"b") + ln(x)');
    expect(legacyLogs('Text("a\\"log(x)") + log(x)')).toBe('Text("a\\"log(x)") + ln(x)');
    expect(legacyLogs('Text("x\\\\") + log(x)')).toBe('Text("x\\\\") + ln(x)'); // an escaped backslash ends no string
    expect(legacyLogs('log(Text("a,b"))')).toBe('ln(Text("a,b"))'); // a comma in text is not a second argument
  });
});

describe('Derivative(log(x)) keeps ln 10 exact', () => {
  it('shows 1/(ln(10)·x), not 0.43429448190325176/x', () => {
    const d = value('Derivative(log(x))');
    expect(d.tex).toContain('\\ln\\left(10\\right)');
    expect(d.tex).not.toMatch(/0\.434/);
    expect(d.tex).toBe('o_{0}(x) = \\frac{1}{\\ln\\left(10\\right)\\cdot x}'); // \\cdot x, not \\cdotx (KaTeX could not read it)
    expect(d.value?.type === 'function' && d.value.f(2)).toBeCloseTo(1 / (2 * Math.LN10), 12);
  });

  it('works inside other functions and for the second derivative', () => {
    const d = value('Derivative(log(x^2 + 1))');
    expect(d.tex).toContain('\\ln\\left(10\\right)');
    expect(d.value?.type === 'function' && d.value.f(1)).toBeCloseTo(1 / Math.LN10, 12);
    const d2 = value('Derivative(log(x), 2)');
    expect(d2.tex).not.toMatch(/0\.434/);
    expect(d2.value?.type === 'function' && d2.value.f(2)).toBeCloseTo(-1 / (4 * Math.LN10), 12);
    const nested = value('Derivative(log(log(x)))');
    expect(nested.value?.type === 'function' && nested.value.f(100)).toBeCloseTo(1 / (Math.LN10 * Math.log(100) * 100), 12);
  });

  it('derivatives without log10 are unchanged', () => {
    expect(value('Derivative(x^3)').tex).toContain('3\\cdot{x}^{2}');
  });
});

describe('other bases keep their ln exact too', () => {
  it('log(x, 2), log2(x) and log(2, x): ln 2 stays a symbol', () => {
    for (const s of ['Derivative(log(x, 2))', 'Derivative(log2(x))']) {
      const d = value(s);
      expect(d.tex, s).toBe('o_{0}(x) = \\frac{1}{\\ln\\left(2\\right)\\cdot x}');
      expect(d.value?.type === 'function' && d.value.f(2), s).toBeCloseTo(1 / (2 * Math.LN2), 12);
    }
    const d = value('Derivative(log(2, x))'); // ln 2 / ln x
    expect(d.tex).not.toMatch(/0\.693/);
    expect(d.value?.type === 'function' && d.value.f(3)).toBeCloseTo(-Math.LN2 / (3 * Math.log(3) ** 2), 12);
  });

  it('a constant ln k from differentiating, (2^x)′ = 2^x ln 2, and a typed ln 2', () => {
    expect(value('Derivative(2^x)').tex).toBe('o_{0}(x) = {2}^{x}\\cdot\\ln\\left(2\\right)');
    expect(value('Derivative(ln(2) x)').tex).toBe('o_{0}(x) = \\ln\\left(2\\right)');
  });

  it('Taylor coefficients with ln 2 are numbers again', () => {
    const t = value('TaylorPolynomial(log(x, 2), 1, 2)');
    expect(t.value?.type === 'function' && t.value.f(2)).toBeCloseTo(1 / Math.LN2 - 1 / (2 * Math.LN2), 6);
  });

  it('CAS: log2 is a logarithm, not a letter', () => {
    expect(casRows(['Derivative(log2(x))'])[0].text).toBe('1/(x·ln(2))');
    expect(casRows(['log2(8)'])[0].text).toBe('3');
  });
});

describe('log with the other fixes merged (#20 Solve, #19 degree-mode calculus, #18 CAS integrals)', () => {
  const graphIn = (angle: 'rad' | 'deg', ...inputs: string[]) =>
    evaluateAll(inputs.map((input, i): MObj => ({ id: `o${i}`, name: `o${i}`, input, color: '#fff', visible: true })), 4, {}, { angle });

  it('Solve(log(x) = -3) gives x = 0.001 (exact 1/1000), not 0', () => {
    const r = value('Solve(log(x) = -3)');
    expect(r.display).toBe('x = 0.001');
    expect(r.exact).toBe('x = 1/1000');
    expect(r.displayKey).toBeUndefined();
  });

  it('Derivative(log(x)) reads 1/(ln(10)·x) in degree mode too', () => {
    const d = graphIn('deg', 'Derivative(log(x))').pop()!;
    expect(d.tex).toBe('o_{0}(x) = \\frac{1}{\\ln\\left(10\\right)\\cdot x}');
  });

  it("f'' and TaylorPolynomial of log(x) use the base-10 log", () => {
    expect(graphIn('rad', 'f(x) = log(x)', "f''(2)").pop()!.display).toBe('= −0.1086'); // −1/(4 ln 10)
    const t = graphIn('rad', 'f(x) = log(x)', 'TaylorPolynomial(f, 1, 2)').pop()!;
    expect(t.value?.type === 'function' && t.value.f(2)).toBeCloseTo(1 / Math.LN10 - 1 / (2 * Math.LN10), 6);
  });

  it('a natural log from a CAS definite integral keeps its meaning through $', () => {
    const [a, b] = casRows(['Integral(1/x, x, 1, 2)', '$1']);
    expect(a.text).toBe('ln(2)');
    expect(b.text).toBe('ln(2)');
    expect(b.approxText).toBe('0.693147');
    // an end singularity (taken as a one-sided limit of F): 2 ln 2 − 2, not 2 log₁₀ 2 − 2
    const [c, d] = casRows(['Integral(ln(x), x, 0, 2)', '$1']);
    expect(Number(c.ref)).toBeCloseTo(2 * Math.log(2) - 2, 10);
    expect(Number(d.ref)).toBeCloseTo(2 * Math.log(2) - 2, 10);
    // the base-10 log integrates as ln(x)/ln(10)
    expect(Number(casRows(['Integral(log(x), x, 0, 1)'])[0].ref)).toBeCloseTo(-1 / Math.LN10, 10);
  });
});
