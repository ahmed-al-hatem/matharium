import { describe, expect, it } from 'vitest';
import { math } from '../../math/compile';
import { divisors, evaluateRow, evaluateRows, isPrime, newSession, type CasResult } from './engine';
import { setIntegralTimeLimit } from '../../math/quad';
import { CAS_COMMANDS } from './data';

/**
 * Every symbolic result is checked numerically: the result string (engine syntax, `ref`) is evaluated with
 * mathjs at seeded random points and compared with what it must equal there.
 */

let seed = 12345;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
/** Random points in [lo, hi], away from 0 and the integers (poles of the test functions). */
const points = (n = 5, lo = 0.3, hi = 2.7) => Array.from({ length: n }, () => {
  let v = lo + (hi - lo) * rand();
  if (Math.abs(v - Math.round(v)) < 0.05) v += 0.1;
  return v;
});

const run1 = (input: string): CasResult => evaluateRows([input])[0];
function ev(expr: string, scope: Record<string, number>): number {
  const v = math.evaluate(expr.replace(/\blog\(/g, 'log('), scope);
  return typeof v === 'number' ? v : NaN;
}
function close(a: number, b: number, tol = 1e-6) {
  expect(Number.isFinite(a), `value ${a}`).toBe(true);
  expect(Math.abs(a - b)).toBeLessThan(tol * Math.max(1, Math.abs(b)));
}

/** The result equals `expected` (an expression of the same letters) at random points. */
function same(input: string, expected: string, vars = ['x']) {
  const r = run1(input);
  expect(r.kind, `${input}: ${r.errCode} ${r.error ?? ''}`).toBe('value');
  for (const _ of [0, 1, 2, 3, 4]) {
    const scope = Object.fromEntries(vars.map((v) => [v, points(1)[0]]));
    close(ev(r.ref!, scope), ev(expected, scope));
  }
  return r;
}

const fd = (f: (x: number) => number, x: number, h = 1e-5) => (f(x + h) - f(x - h)) / (2 * h);

/** d/dx of the result equals the integrand. */
function antideriv(input: string, integrand: string) {
  const r = run1(`Integral(${input})`);
  expect(r.kind, `${input}: ${r.errCode}`).toBe('value');
  for (const x of points()) close(fd((t) => ev(r.ref!, { x: t }), x), ev(integrand, { x }), 1e-5);
  return r;
}

/** The result equals the derivative of `expr`. */
function deriv(expr: string) {
  const r = run1(`Derivative(${expr})`);
  expect(r.kind).toBe('value');
  for (const x of points()) close(ev(r.ref!, { x }), fd((t) => ev(expr, { x: t }), x), 1e-5);
  return r;
}

/** Every root solves lhs = rhs, and there are `count` of them. */
function roots(input: string, lhs: string, rhs: string, count: number, scope: Record<string, number> = {}) {
  const r = run1(input);
  expect(r.kind, `${input}: ${r.errCode}`).toBe('solutions');
  expect(r.roots).toHaveLength(count);
  for (const root of r.roots!) {
    const x = ev(root, scope);
    close(ev(lhs, { ...scope, x }), ev(rhs, { ...scope, x }), 1e-8);
  }
  return r;
}

describe('acceptance examples', () => {
  it('Integral(x e^x) gives (x − 1)e^x', () => {
    const r = antideriv('x e^x', 'x * e^x');
    expect(r.text).toBe('(x − 1)e^x');
  });
  it('Solve(x^2 - 2 = 0) gives x = ±√2', () => {
    const r = roots('Solve(x^2 - 2 = 0)', 'x^2 - 2', '0', 2);
    expect(r.text).toBe('x = ±√2');
  });
  it('Limit(sin(x)/x, x, 0) gives 1', () => {
    const r = run1('Limit(sin(x)/x, x, 0)');
    expect(r.text).toBe('1');
    close(ev(r.ref!, {}), Math.sin(1e-6) / 1e-6);
  });
  it('Factor(x^4 - 1) gives (x − 1)(x + 1)(x² + 1)', () => {
    const r = same('Factor(x^4 - 1)', 'x^4 - 1');
    expect(r.text).toBe('(x − 1)(x + 1)(x² + 1)');
  });
});

describe('Simplify, Expand, Factor', () => {
  it('expands', () => {
    expect(same('Expand((x + 1)^3)', '(x + 1)^3').text).toBe('x³ + 3x² + 3x + 1');
    same('Expand((2x - 3)(x + 4))', '(2x - 3)(x + 4)');
    same('Expand((a + b)^2)', '(a + b)^2', ['a', 'b']);
    same('Expand(x(x - 1)(x + 2))', 'x * (x - 1) * (x + 2)');
  });
  it('simplifies', () => {
    expect(same('Simplify((x^2 - 1)/(x - 1))', '(x^2 - 1)/(x - 1)').text).toBe('x + 1');
    expect(same('Simplify(sin(x)^2 + cos(x)^2)', '1').text).toBe('1');
    same('Simplify((x^2 + 2x + 1)/(x + 1) + 1/x)', '(x^2 + 2x + 1)/(x + 1) + 1/x');
    same('Simplify(2x + 3x - x)', '4x');
  });
  it('factors', () => {
    expect(same('Factor(x^3 - 6x^2 + 11x - 6)', 'x^3 - 6x^2 + 11x - 6').text).toBe('(x − 1)(x − 2)(x − 3)');
    expect(same('Factor(2x^2 - 8)', '2x^2 - 8').text).toBe('2(x − 2)(x + 2)');
    same('Factor(x^2 - y^2)', 'x^2 - y^2', ['x', 'y']);
    same('Factor(x^3 + x^2 + x + 1)', 'x^3 + x^2 + x + 1');
    expect(run1('Factor(360)').text).toBe('2³·3²·5');
  });
});

describe('Solve', () => {
  it('solves polynomials exactly', () => {
    expect(roots('Solve(x^3 - 6x^2 + 11x - 6 = 0)', 'x^3 - 6x^2 + 11x - 6', '0', 3).text).toBe('{x = 1, x = 2, x = 3}');
    roots('Solve(x^2 - 5x + 6)', 'x^2 - 5x + 6', '0', 2);
    roots('Solve(2x + 3 = 7)', '2x + 3', '7', 1);
    roots('Solve(x^4 - 5x^2 + 4 = 0)', 'x^4 - 5x^2 + 4', '0', 4);
    roots('Solve(x^2 + x - 1 = 0)', 'x^2 + x - 1', '0', 2);
    roots('Solve(x^3 = 2)', 'x^3', '2', 1);
  });
  it('keeps only real solutions', () => {
    expect(roots('Solve(x^2 + 1 = 0)', 'x^2 + 1', '0', 0).text).toBe('{ }');
  });
  it('gives the quadratic formula with parameters', () => {
    const r = run1('Solve(a x^2 + b x + c = 0, x)');
    expect(r.text).toBe('x = (−b ± √(b² − 4ac))/(2a)');
    const s = { a: 1.3, b: 4.1, c: 0.7 };
    for (const root of r.roots!) close(ev(`a*${'x'}^2 + b*x + c`, { ...s, x: ev(root, s) }), 0, 1e-8);
  });
  it('solves exponential and trig equations', () => {
    roots('Solve(e^x = 5)', 'e^x', '5', 1);
    const r = run1('Solve(sin(x) = 1/2)');
    expect(r.text).toBe('{x = π/6 + 2πk, x = 5π/6 + 2πk}');
    for (const root of r.roots!) for (const k of [-1, 0, 2]) close(Math.sin(ev(root, { _n: k })), 0.5, 1e-9);
  });
  it('solves systems', () => {
    const lin = run1('Solve({x + y = 3, x - y = 1}, {x, y})');
    expect(lin.text).toBe('{x = 2, y = 1}');
    const non = run1('Solve({x^2 + y^2 = 25, x - y = 1})');
    expect(non.systemRoots).toHaveLength(2);
    for (const sol of non.systemRoots!) {
      const [x, y] = [ev(sol.x, {}), ev(sol.y, {})];
      close(x * x + y * y, 25); close(x - y, 1);
    }
    const three = run1('Solve({x + y + z = 6, x - y = 0, 2x + z = 4})');
    for (const sol of three.systemRoots!) {
      const [x, y, z] = [ev(sol.x, {}), ev(sol.y, {}), ev(sol.z, {})];
      close(x + y + z, 6); close(x - y, 0); close(2 * x + z, 4);
    }
  });
});

describe('Derivative', () => {
  it('differentiates', () => {
    expect(deriv('sin(x^2)').text).toBe('2x·cos(x²)');
    deriv('x^3 e^x');
    deriv('ln(x^2 + 1)');
    deriv('(x + 1)/(x - 3)');
    deriv('sqrt(x) cos(x)');
    deriv('tan(x)');
  });
  it('takes higher derivatives and other variables', () => {
    const r = run1('Derivative(x^3 e^x, x, 2)');
    for (const x of points()) close(ev(r.ref!, { x }), (6 * x + 6 * x * x + x ** 3) * Math.exp(x));
    const t = run1('Derivative(t^2 sin(t), t)');
    for (const v of points()) close(ev(t.ref!, { t: v }), 2 * v * Math.sin(v) + v * v * Math.cos(v));
  });
});

describe('Integral', () => {
  it('integrates', () => {
    antideriv('x^2 sin(x)', 'x^2 * sin(x)');
    antideriv('1/(x^2 + 1)', '1/(x^2 + 1)');
    antideriv('ln(x)', 'log(x)');
    antideriv('sin(x)^2', 'sin(x)^2');
    antideriv('x/(x^2 + 1)', 'x/(x^2 + 1)');
    antideriv('e^x sin(x)', 'e^x * sin(x)');
    antideriv('sqrt(x)', 'sqrt(x)');
    antideriv('x ln(x)', 'x * log(x)');
  });
  it('integrates rational functions through partial fractions', () => {
    expect(antideriv('1/(x^2 - 1)', '1/(x^2 - 1)').text).not.toMatch(/i|atan/);
    antideriv('(2x + 3)/(x^2 - x - 2)', '(2x + 3)/(x^2 - x - 2)');
  });
  it('computes definite integrals', () => {
    expect(run1('Integral(x^2, x, 0, 1)').text).toBe('1/3');
    close(ev(run1('Integral(sin(x), x, 0, pi)').ref!, {}), 2);
  });
  it('says when it cannot integrate', () => {
    expect(run1('Integral(e^(x^2))').errCode).toBe('cantIntegrate');
  });
  it('reports divergent integrals instead of F(b) − F(a)', () => {
    // were −2, 0, −ln 2 and ln(−sec 3) + iπ
    for (const input of ['Integral(1/x^2,x,-1,1)', 'Integral(1/x,x,-1,1)', 'Integral(1/(x-2),x,0,3)', 'Integral(tan(x),x,0,3)', 'Integral(1/x, x, 0, 1)']) {
      expect(run1(input), input).toMatchObject({ kind: 'error', errCode: 'diverges' });
    }
  });
  it('evaluates convergent improper integrals as limits', () => {
    expect(run1('Integral(1/sqrt(x),x,0,1)')).toMatchObject({ kind: 'value', text: '2', ref: '2' });
    expect(run1('Integral(ln(x), x, 0, 1)')).toMatchObject({ kind: 'value', ref: '-1' });
    close(ev(run1('Integral(1/sqrt(1 - x^2), x, -1, 1)').ref!, {}), Math.PI);
  });
  it('shows a numeric value when F(b) − F(a) disagrees with the integral', () => {
    // nerdamer's antiderivative jumps at π, so F(2π) − F(0) = 0
    const r = run1('Integral(1/(2 + cos(x)), x, 0, 2pi)');
    expect(r.text).toBe('≈ 3.627599');
    close(Number(r.ref), (2 * Math.PI) / Math.sqrt(3), 1e-10);
  });
  it('gives a numeric value for a definite integral without an elementary antiderivative', () => {
    const r = run1('Integral(e^(x^2), x, 0, 1)');
    expect(r.text).toMatch(/^≈ 1\.46265/);
  });
  it('takes the limit of F before calling an end singularity divergent (was "diverges"; main gave 100)', () => {
    expect(run1('Integral(x^(-0.99), x, 0, 1)')).toMatchObject({ kind: 'value', text: '100' });
    expect(run1('Integral(x^(-0.999), x, 0, 1)')).toMatchObject({ kind: 'value', text: '1000' });
    expect(run1('Integral(x^(-0.95), x, 0, 1)')).toMatchObject({ kind: 'value', text: '20' });
    expect(run1('Integral(1/(1-x)^(0.99), x, 0, 1)')).toMatchObject({ kind: 'value', text: '100' });
    // bounds in the other order, and a short interval
    expect(run1('Integral(x^(-0.99), x, 1, 0)')).toMatchObject({ kind: 'value', text: '−100' });
    expect(math.evaluate(run1('Integral(x^(-0.99), x, 0, 1e-6)').ref!)).toBeCloseTo(100 * 1e-6 ** 0.01, 10);
    // F has an infinite limit: still divergent
    expect(run1('Integral(x^(-1.02), x, 0, 1)').errCode).toBe('diverges');
    expect(run1('Integral(1/x, x, 0, 1)').errCode).toBe('diverges');
  });
  it('does not call Integral(sin(1/x)/x, x, 0, 1) divergent', () => {
    expect(run1('Integral(sin(1/x)/x, x, 0, 1)').errCode).toBe('integralUnknown');
  });
  it('checks integrals with an infinite bound', () => {
    expect(run1('Integral(1/x, x, 1, infinity)').errCode).toBe('diverges');
    expect(run1('Integral(1/x, x, 1, ∞)').errCode).toBe('diverges');
    expect(run1('Integral(x, x, 0, infinity)').errCode).toBe('diverges');
    // a pole inside the finite part (was −1)
    expect(run1('Integral(1/x^2, x, -1, infinity)').errCode).toBe('diverges');
    // no limit at infinity (or none that the engine can find): not a number
    expect(run1('Integral(sin(x), x, 0, infinity)').errCode).toBe('integralUnknown');
    expect(run1('Integral(e^(-x), x, 0, infinity)')).toMatchObject({ kind: 'value', ref: '1' });
    expect(run1('Integral(1/x^2, x, 1, infinity)')).toMatchObject({ kind: 'value', ref: '1' });
    expect(run1('Integral(1/(x^2+1), x, -infinity, infinity)').text).toBe('π');
  });
  it('gives Integral(x, x, 0, 1e6) without noise', () => {
    expect(run1('Integral(x, x, 0, 1e6)')).toMatchObject({ kind: 'value', ref: '500000000000' });
  });
  it('keeps symbolic bounds and parameters', () => {
    expect(run1('Integral(x^2, x, 0, t)').ref).toBe('(1/3)*t^3');
    expect(run1('Integral(a x, x, 0, 1)').ref).toBe('(1/2)*a');
  });
});

describe('Limit and Sum', () => {
  it('finds limits', () => {
    close(ev(run1('Limit((1 - cos(x))/x^2, x, 0)').ref!, {}), 0.5);
    close(ev(run1('Limit((3x^2 + 1)/(x^2 - 2), x, ∞)').ref!, {}), 3);
    close(ev(run1('Limit((1 + 1/n)^n, n, ∞)').ref!, {}), Math.E);
    close(ev(run1('Limit((x^2 - 4)/(x - 2), 2)').ref!, {}), 4);
    expect(run1('Limit(1/x, x, 0)').errCode).toBe('noLimit');
  });
  it.each(['abs(x)/x', 'sign(x)', 'floor(x)', '1/x'])('does not return a value for a jump or pole in %s', (expr) => {
    const result = run1(`Limit(${expr}, x, 0)`);
    expect(result).toMatchObject({ kind: 'error', errCode: 'noLimit' });
    expect(result.ref).toBeUndefined();
  });
  it.each([
    ['floor(x)', '0.5', '0'], ['ceil(x)', '0.5', '1'], ['round(x)', '1', '1'],
    ['trunc(x)', '0', '0'], ['floor(x^2)', '0', '0'],
  ])('keeps the existing limit of %s at %s', (expr, at, ref) => {
    expect(run1(`Limit(${expr}, x, ${at})`)).toMatchObject({ kind: 'value', ref });
  });
  it.each([['ceil(x)', '0'], ['round(x)', '-0.5'], ['trunc(x)', '-1']])('detects the jump of %s at %s', (expr, at) => {
    expect(run1(`Limit(${expr}, x, ${at})`).errCode).toBe('noLimit');
  });
  it('accepts matching infinite one-sided limits', () => {
    expect(run1('Limit(1/x^2, x, 0)')).toMatchObject({ kind: 'value', ref: 'Infinity', text: '∞' });
  });
  it.each(['(floor(x))', '1+(floor(x))', 'floor((x-2)^3+1)'])('detects jumps inside %s', expr => {
    const at = expr.includes('x-2') ? 2 : 0;
    expect(run1(`Limit(${expr},x,${at})`).errCode).toBe('noLimit');
  });
  it.each([
    ['floor(-x^2)', '-1'], ['floor(1+x^2)', '1'], ['floor(x)-floor(x)', '0'],
    ['floor(ceil(-x^2))', '0'], ['ceil(x^2)', '1'], ['round(1/2-x^2)', '0'],
  ])('evaluates each side of %s', (expr, ref) => {
    expect(run1(`Limit(${expr},x,0)`).ref).toBe(ref);
  });
  it.each([
    ['floor(pi)+x,x,0', '3'], ['floor(x),x,infinity', 'Infinity'],
    ['floor(sin(x)),x,0.5', '0'], ['floor(x),x,pi', '3'],
  ])('preserves the limit of %s', (input, ref) => {
    expect(run1(`Limit(${input})`).ref).toBe(ref);
  });
  it('distinguishes unresolved limits from proven jumps', () => {
    for (const expr of ['floor(sin(1/x))', 'floor(a*x)', 'a/x']) {
      expect(run1(`Limit(${expr},x,0)`)).toMatchObject({ kind: 'error', errCode: 'limitUnknown' });
    }
    for (const a of [0, 2, -2]) {
      const result = evaluateRows([`a := ${a}`, 'Limit(a/x,x,0)'])[1];
      expect(result).toMatchObject(a === 0 ? { ref: '0' } : { errCode: 'noLimit' });
    }
    expect(run1('Limit((x^2-a^2)/(x-a),x,a)').ref).toBe('2*a');
  });
  it('sums', () => {
    const r = run1('Sum(k^2, k, 1, n)');
    expect(r.text).toBe('n(n + 1)(2n + 1)/6');
    for (let n = 1; n <= 8; n++) close(ev(r.ref!, { n }), (n * (n + 1) * (2 * n + 1)) / 6);
    const g = run1('Sum(k, k, 1, n)');
    for (let n = 1; n <= 8; n++) close(ev(g.ref!, { n }), (n * (n + 1)) / 2);
    expect(run1('Sum(1/2^k, k, 0, ∞)').text).toBe('2');
    expect(run1('Sum(k^2, k, 1, 10)').text).toBe('385');
  });
});

describe('Substitute, Numeric, Numerator, Denominator, PartialFractions', () => {
  it('substitutes', () => {
    const r = run1('Substitute(x^2 + y, x = a + 1)');
    for (const a of points()) close(ev(r.ref!, { a, y: 0.7 }), (a + 1) ** 2 + 0.7);
    expect(run1('Substitute(x^2 + 1, x, 3)').text).toBe('10');
    expect(run1('Substitute(x + y, {x = 1, y = 2})').text).toBe('3');
  });
  it('gives decimals to any number of digits', () => {
    expect(run1('Numeric(sqrt(2), 30)').text).toBe('1.41421356237309504880168872421');
    expect(run1('Numeric(pi, 5)').text).toBe('3.1416');
  });
  it('splits fractions', () => {
    const n = run1('Numerator((x + 1)/(x - 2) + 1/x)'), d = run1('Denominator((x + 1)/(x - 2) + 1/x)');
    for (const x of points()) close(ev(n.ref!, { x }) / ev(d.ref!, { x }), (x + 1) / (x - 2) + 1 / x);
    const p = same('PartialFractions((x^2 + 1)/(x^3 - x))', '(x^2 + 1)/(x^3 - x)');
    expect(p.text).toBe('1/(x + 1) + 1/(x − 1) − 1/x');
    same('PartialFractions(1/((x + 1)(x + 2)))', '1/((x + 1)(x + 2))');
  });
});

describe('number theory', () => {
  it('GCD, LCM', () => {
    expect(run1('GCD(12, 18)').text).toBe('6');
    expect(run1('LCM(4, 6, 10)').text).toBe('60');
    expect(run1('GCD({24, 36, 60})').text).toBe('12');
    same('GCD(x^2 - 1, x^2 + 2x + 1)', 'x + 1');
  });
  it('Divisors and IsPrime', () => {
    expect(run1('Divisors(36)').text).toBe('{1, 2, 3, 4, 6, 9, 12, 18, 36}');
    expect(divisors(97n)).toEqual([1n, 97n]);
    expect(run1('IsPrime(97)').bool).toBe(true);
    expect(run1('IsPrime(91)').bool).toBe(false);
    expect(isPrime(1000000007n)).toBe(true);
    expect(isPrime(1000000007n * 998244353n)).toBe(false);
    expect(run1('IsPrime(2.5)').errCode).toBe('notInt');
  });
});

describe('rows', () => {
  it('refers to earlier rows with $n and $', () => {
    const rs = evaluateRows(['x^2 - 1', 'Factor($1)', 'Expand($)', '$1 + 1', '$9']);
    expect(rs[1].text).toBe('(x − 1)(x + 1)');
    expect(rs[2].text).toBe('x² − 1');
    expect(rs[3].text).toBe('x²');
    expect(rs[4]).toMatchObject({ kind: 'error', errCode: 'ref' });
    expect(evaluateRows(['$'])[0].errCode).toBe('ref');
    expect(evaluateRows(['1/0 +', '$1'])[1].errCode).toBe('ref');
  });
  it('defines names and functions with :=', () => {
    const rs = evaluateRows(['f(x) := x^2 + 1', 'f(3)', 'a := 5', 'a x', 'Derivative(f(x))']);
    expect(rs[0]).toMatchObject({ kind: 'define', text: 'f(x) := x² + 1', graph: 'f(x) = 1 + x ^ 2' });
    expect(rs[1].text).toBe('10');
    expect(rs[3].text).toBe('5x');
    expect(rs[4].text).toBe('2x');
  });
  it('evaluates plain input exactly, with a numeric value', () => {
    const r = run1('1/3 + 1/6');
    expect(r).toMatchObject({ text: '1/2', approxText: '0.5' });
    expect(run1('sqrt(8)')).toMatchObject({ text: '2√2', approxText: '2.828427' });
    expect(run1('50!').text).toBe('30414093201713378043612608166064768844377641568960512000000000000');
  });
  it('marks what can be drawn', () => {
    expect(run1('x^2 + y^2 = 25').graph).toBe('x ^ 2 + y ^ 2 = 25');
    expect(run1('Expand((x + 1)^2)').graph).toBeTruthy();
    expect(run1('Solve(x^2 = 4)').graph).toBeUndefined();
    expect(run1('a + b').graph).toBeUndefined();
  });
  it('reports errors', () => {
    expect(run1('Foo(x)')).toMatchObject({ kind: 'error', errCode: 'unknownCmd', arg: 'Foo' });
    expect(run1('Solve()')).toMatchObject({ kind: 'error' });
    expect(run1('2 +* 3').kind).toBe('error');
    expect(run1('Factor(x, y, z)')).toMatchObject({ errCode: 'args', arg: 'Factor' });
  });
  it('implements every command the help line lists', () => {
    for (const c of CAS_COMMANDS) expect(run1(`${c}(x)`).errCode, c).not.toBe('unknownCmd');
  });
  it('accepts lower-case command names and pretty symbols', () => {
    expect(run1('factor(x^2 - 1)').text).toBe('(x − 1)(x + 1)');
    expect(run1('√(9) + π − π').text).toBe('3');
  });
  it('points the phase-1 steps at the row', () => {
    expect(run1('Solve(x^2 - 2x = 3)').steps).toEqual({ kind: 'solve', lhs: 'x ^ 2 - 2 x', rhs: '3', v: 'x' });
    expect(run1('Factor(x^2 - 1)').steps?.kind).toBe('factor');
    expect(run1('Derivative(x^3)').steps?.kind).toBe('derivative');
  });
});

describe('the Graphing syntaxes in the CAS', () => {
  it('Integral(f, a, b) integrates over the expression\'s own variable', () => {
    expect(run1('Integral(1/(x^2 + 1), 0, 1)').text).toBe('π/4');
    expect(run1('Integral(t^2, 0, 3)').text).toBe('9');
    // the same answers as the explicit variable gives, divergence included
    for (const [f, a, b] of [['1/x^2', '-1', '1'], ['1/sqrt(x)', '0', '1'], ['e^(-x)', '0', '∞']]) {
      const three = run1(`Integral(${f}, ${a}, ${b})`), four = run1(`Integral(${f}, x, ${a}, ${b})`);
      expect(three, f).toEqual(four);
    }
  });
  it('Solve(eq1, eq2, …) without braces solves the system', () => {
    expect(run1('Solve(x + y = 3, x - y = 1)').text).toBe('{x = 2, y = 1}');
    expect(run1('Solve(x + y + z = 6, x - y = 0, z = 2)').text).toBe('{x = 2, y = 2, z = 2}');
    expect(run1('Solve(a + b = 3, a - b = 1, a, b)').text).toBe('{a = 2, b = 1}');
    // the variables come after the equations
    expect(run1('Solve(x = 1, y, y = 2)').errCode).toBe('args');
    // one equation and its variable is still one equation
    expect(run1('Solve(a x = 2, x)').text).toBe('x = 2/a');
  });
  it('Derivative(f, n) takes the n-th derivative', () => {
    expect(run1('Derivative(x^5, 3)').text).toBe('60x²');
    expect(run1('Derivative(x^5, 3)')).toEqual(run1('Derivative(x^5, x, 3)'));
    expect(run1('Derivative(x^2, 0)').errCode).toBe('notInt');
    // a letter in second place is still the variable
    expect(run1('Derivative(x^2 t, t)').text).toBe('x²');
  });
});

describe('Compute more precisely (integrals cut off by the time limit)', () => {
  // ∫₀¹⁰ |sin 100x| dx needs some 271,000 evaluations: a 1 ms limit always cuts it off
  const I = 'Integral(abs(sin(100x)), x, 0, 10)';
  it('says the integral stopped at the time limit (not that convergence is unknown)', () => {
    const old = setIntegralTimeLimit(1);
    try {
      expect(evaluateRow(newSession(), I)).toEqual({ kind: 'error', errCode: 'integralTimeLimit' });
      expect(evaluateRow(newSession(), 'Integral(abs(sin(100x)), 0, 10)').errCode).toBe('integralTimeLimit');
    } finally { setIntegralTimeLimit(old); }
    // an unknown convergence keeps its own message
    expect(run1('Integral(sin(1/x)/x, x, 0, 1)').errCode).toBe('integralUnknown');
  });
  it('computes the row with the longer limit when asked, and puts the limit back', () => {
    const old = setIntegralTimeLimit(1);
    try {
      const r = evaluateRow(newSession(), I, { precise: true });
      expect(r.kind).toBe('value');
      close(Number(r.ref), (636 + 1 - Math.cos(1000 - 318 * Math.PI)) / 100, 1e-9);
      // the next row is back on the short limit
      expect(evaluateRow(newSession(), I).errCode).toBe('integralTimeLimit');
    } finally { setIntegralTimeLimit(old); }
  });
});
