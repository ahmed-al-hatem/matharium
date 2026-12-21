import type { GoldenCase } from './types';

/**
 * Golden reference answers: at least one case for every command and every syntax in the command registry
 * (src/math/commands/index.ts: Graphing and CAS). Each answer was worked out by
 * hand; `note` says how where it is not obvious. Text is compared after normalizeText (run.ts).
 * Graphing rounds to 4 decimal places and the CAS to 6, unless `opts` says otherwise.
 */

const g = (command: string, input: string, expect: GoldenCase['expect'], more: Partial<GoldenCase> = {}): GoldenCase =>
  ({ app: 'graphing', command, input, expect, ...more });
const c = (command: string, input: string, expect: GoldenCase['expect'], more: Partial<GoldenCase> = {}): GoldenCase =>
  ({ app: 'cas', command, input, expect, ...more });

/** The nine confidently wrong results of the sprint-0 math review (math-professor.md, findings 1–9). */
const PROFESSOR: GoldenCase[] = [
  // 1. CAS definite integrals across a pole diverge
  c('Integral', 'Integral(1/x^2, x, -1, 1)', { error: 'diverges' }, { sig: 2, note: 'professor #1: 1/x² has a non-integrable pole at 0' }),
  c('Integral', 'Integral(1/x, x, -1, 1)', { error: 'diverges' }, { sig: 2, note: 'professor #1: the principal value 0 is not the integral' }),
  c('Integral', 'Integral(1/(x-2), x, 0, 3)', { error: 'diverges' }, { sig: 2, note: 'professor #1: pole at x = 2' }),
  c('Integral', 'Integral(tan(x), x, 0, 3)', { error: 'diverges' }, { sig: 2, note: 'professor #1: pole at π/2' }),
  // 2. Graphing definite integrals with end singularities, poles and jumps
  g('Integral', 'Integral(1/sqrt(x), 0, 1)', { value: 2, display: '= 2' }, { sig: 1, note: 'professor #2: [2√x] from 0 to 1' }),
  g('Integral', 'Integral(ln(x), 0, 1)', { value: -1, display: '= −1' }, { sig: 1, note: 'professor #2: [x ln x − x] from 0⁺ to 1' }),
  g('Integral', 'Integral(tan(x), 0, 3)', { display: 'The integral diverges' }, { sig: 1, note: 'professor #2: pole at π/2' }),
  g('Integral', 'Integral(floor(x), 0, 2.5)', { value: 2, tol: 1e-9, display: '= 2' }, { sig: 1, note: 'professor #2: 0·1 + 1·1 + 2·0.5' }),
  // 3. roots far outside [−100, 100]
  g('Solve', 'Solve(ln(x) = 6)', { display: 'x = 403.4288' }, { note: 'professor #3: x = e⁶ = 403.42879…' }),
  g('Solve', 'Solve(sqrt(x) = 20)', { display: 'x = 400' }, { note: 'professor #3' }),
  // 4. identities
  g('Solve', 'Solve(x = x)', { display: 'all real numbers (x ∈ ℝ)' }, { note: 'professor #4' }),
  g('Solve', 'Solve(2(x + 1) = 2x + 2)', { display: 'all real numbers (x ∈ ℝ)' }, { note: 'professor #4' }),
  g('Solve', 'Solve(x/x = 1)', { display: 'all real numbers with x ≠ 0' }, { note: 'professor #4: x/x is undefined at 0' }),
  // 5. domain: x = 0 is excluded
  g('Solve', 'Solve(x^2/x = 0)', { display: 'no real solution' }, { note: 'professor #5' }),
  c('Solve', 'Solve(x^2/x = 0)', { display: '{ }' }, { sig: 0, note: 'professor #5: the empty set' }),
  // 6. degree mode: d/dx sin x° = (π/180) cos x°
  g('Derivative', "f'(30)", { value: (Math.PI / 180) * Math.cos(Math.PI / 6), tol: 1e-9 }, { setup: ['f(x) = sin(x)'], opts: { angle: 'deg' }, note: "professor #6: f'(x) = (π/180)·cos x° (prime notation is Derivative)" }),
  g('Derivative', 'Derivative(f)', { fn: 'pi/180*cos(x*pi/180)', at: [0, 30, 45, 120, -60] }, { setup: ['f(x) = sin(x)'], opts: { angle: 'deg' }, note: 'professor #6' }),
  // 7. Taylor polynomial in degree mode
  g('TaylorPolynomial', 'TaylorPolynomial(sin(x), 0, 3)', { fn: '(pi/180)*x - ((pi/180)*x)^3/6', at: [0, 1, 10, -20, 45] }, { opts: { angle: 'deg' }, note: 'professor #7: sin x° = (π/180)x − ((π/180)x)³/6 + …' }),
  // 8. Taylor polynomial of ln about 1
  g('TaylorPolynomial', 'TaylorPolynomial(ln(x), 1, 4)', { fn: '(x-1) - (x-1)^2/2 + (x-1)^3/3 - (x-1)^4/4', at: [0.5, 1, 1.5, 2, 3] }, { note: 'professor #8: coefficients 1, −1/2, 1/3, −1/4' }),
  // 9. x⁴ + 4 is reducible (Sophie Germain)
  g('Factor', 'Factor(x^4 + 4)', { display: ['= (x² − 2x + 2)(x² + 2x + 2)', '= (x² + 2x + 2)(x² − 2x + 2)'] }, { note: 'professor #9' }),
  g('Steps', 'Steps(Factor(x^4 + 4))', { display: ['= (x² − 2x + 2)(x² + 2x + 2)', '= (x² + 2x + 2)(x² − 2x + 2)'], steps: true }, { sig: 2, note: 'professor #9: the steps must not call x⁴ + 4 irreducible' }),
];

const GRAPHING: GoldenCase[] = [
  // ---- algebra ----
  g('Solve', 'Solve(x^2 - 2x = 3)', { display: 'x = −1, x = 3' }, { sig: 0, note: '(x − 3)(x + 1) = 0' }),
  g('Solve', 'Solve(2x^2 - 3x - 1 = 0)', { exact: 'x = (3 − √17)/4, x = (3 + √17)/4' }, { sig: 0, note: 'quadratic formula: (3 ± √(9 + 8))/4' }),
  g('Solve', 'Solve(t^2 = 9, t)', { display: 't = −3, t = 3' }, { sig: 1 }),
  g('Solve', 'Solve(x + y = 3, x - y = 1)', { display: '{x = 2, y = 1}' }, { sig: 2, note: 'adding: 2x = 4' }),
  g('Solve', 'Solve(sin(x) = 0.5)', { displayHas: ['x = 0.5236', 'x = 2.618', 'not a complete list'] }, { note: 'π/6 + 2kπ and 5π/6 + 2kπ: infinitely many, so the list must say it is not complete' }),
  g('Solve', 'Solve(floor(x) = x)', { displayHas: ['x = 0', 'x = 1', 'x = −1', 'not a complete list'], displayLacks: ['x = 100'] }, {
    note: 'every integer solves it: a finite list must not be shown as complete (here: no list of all 201 integers in [−100, 100])',
  }),
  g('Solve', 'Solve(ln(x) = 20)', { display: 'x = 485165195.4098', exact: null }, {
    note: 'x = e²⁰ is irrational: no fraction may be shown as its exact value',
  }),
  g('Solve', 'Solve(e^(x/10000) = 3)', { display: 'x = 10986.1229', exact: null }, {
    note: 'x = 10000 ln 3, irrational',
  }),
  g('NSolve', 'NSolve(x^3 - 2 = 0)', { display: 'x = 1.2599' }, { sig: 0, note: 'the real cube root of 2' }),
  g('NSolve', 'NSolve(cos(t) = t, t)', { display: 't = 0.7391' }, { sig: 1, note: 'the Dottie number 0.739085…' }),
  g('Roots', 'Roots(x^2 - 5x + 6)', { pts: [[2, 0], [3, 0]], display: '(2, 0), (3, 0)' }, { sig: 0 }),
  g('Roots', 'Roots(sin(x), 1, 7)', { pts: [[Math.PI, 0], [2 * Math.PI, 0]], exact: '(π, 0), (2π, 0)' }, { sig: 1 }),
  g('Extremum', 'Extremum(x^3 - 3x)', { pts: [[-1, 2], [1, -2]], display: '(−1, 2), (1, −2)' }, { sig: 0, note: "f'(x) = 3x² − 3 = 0 at ±1" }),
  g('Extremum', 'Extremum(sin(x), 0, 4)', { pts: [[Math.PI / 2, 1]], exact: '(π/2, 1)' }, { sig: 1 }),
  g('Intersect', 'Intersect(x^2, x + 2)', { pts: [[-1, 1], [2, 4]], display: '(−1, 1), (2, 4)' }, { note: 'x² − x − 2 = (x − 2)(x + 1)' }),
  g('Intersect', 'Intersect(l, c)', { pts: [[-1, -1], [1, 1]] }, { setup: ['l = Line((0, 0), (1, 1))', 'c = Circle((0, 0), sqrt(2))'], note: 'y = x on x² + y² = 2: x = ±1' }),
  g('Simplify', 'Simplify(x(x + 1) - x)', { display: '= x^2', fn: 'x^2' }),
  g('Simplify', 'Simplify(2 + 3)', { display: '= 5', value: 5 }),
  g('Simplify', 'Simplify((x^2 - 1)/(x - 1))', { display: '= x + 1, x ≠ 1' }, { note: 'x + 1 for every x except 1, where the quotient is undefined' }),
  g('Expand', 'Expand((x + 1)^3)', { display: '= x^3 + 3x^2 + 3x + 1', fn: '(x+1)^3' }),
  g('Expand', 'Expand(1/(sqrt(3) - 1))', { exact: '= (1 + √3)/2', value: (1 + Math.sqrt(3)) / 2 }, { note: 'rationalized: (√3 + 1)/((√3 − 1)(√3 + 1)) = (√3 + 1)/2' }),
  g('Expand', 'Expand((x + sqrt(2))^2)', { display: ['= x^2 + 2√2x + 2', '= x^2 + 2√2 x + 2'], fn: '(x+sqrt(2))^2' }),
  g('Expand', 'Expand((x + 1)/sqrt(2))', { display: ['= √2/2 x + √2/2', '= (√2x + √2)/2', '= √2x/2 + √2/2'], fn: '(x+1)/sqrt(2)' }, {
    note: 'the denominator is rationalized: 1/√2 = √2/2',
  }),
  // high powers: exact whole coefficients past 2^53, fast, and a clear error when the result is too big to show
  g('Expand', 'Expand((x + 1)^40)', { displayHas: ['= x^40 + 40x^39 + 780x^38 + 9880x^37', '+ 137846528820x^20 +', '+ 780x^2 + 40x + 1'], fn: '(x+1)^40' }, {
    note: 'binomial coefficients C(40, k): C(40, 20) = 137846528820, C(40, 2) = 780',
  }),
  g('Expand', 'Expand((x + 1)^60)', { displayHas: ['+ 118264581564861424x^30 +', '+ 1770x^2 + 60x + 1'], displayLacks: ['e+', '118264581564861440'], fn: '(x+1)^60' }, {
    note: 'C(60, 30) = 118264581564861424, above 2^53 ≈ 9.007e15, so a float would round it',
  }),
  g('Expand', 'Expand((2x - 3)^35)', { displayHas: ['= 34359738368x^35', '- 84702742261530624x^30 +', '+ 363736074436925718528x^25 -', '- 50031545098999707'] }, {
    note: 'x^35: 2^35; x^30: C(35, 5)·2^30·(−3)^5; x^25: C(35, 10)·2^25·3^10; constant: (−3)^35 = −3^35',
  }),
  g('Expand', 'Expand((x/3 + 1)^40)', { displayHas: ['= x^40/12157665459056928801 +', '+ 40x/3 + 1'] }, { note: 'x^40 has 1/3^40, and 3^40 = 12157665459056928801' }),
  g('Expand', 'Expand((x + y)^25)', { displayHas: ['= x^25 + 25x^24y + 300x^23y^2', '+ 5200300x^13y^12 + 5200300x^12y^13 +', '+ 25xy^24 + y^25'] }, {
    note: 'C(25, 12) = C(25, 13) = 5200300',
  }),
  g('Expand', 'Expand((x + 0.123456789123)^10)', { displayHas: ['= x^10 + 1.23456789123x^9 +'], fn: '(x+0.123456789123)^10' }, {
    note: 'a decimal gives decimal coefficients: 10·0.123456789123 = 1.23456789123',
  }),
  g('Expand', 'Expand((x + 1)^5000)', { error: 'expandTooBig' }, { note: '5001 terms: more than the 500 that are shown' }),
  g('Factor', 'Factor(x^3 - 6x^2 + 11x - 6)', { display: '= (x − 1)(x − 2)(x − 3)' }, { note: 'rational roots 1, 2, 3' }),
  g('Factor', 'Factor(2x^2 - 8)', { display: '= 2(x − 2)(x + 2)' }),
  g('Factor', 'Factor(x^4 - 5x^2 + 6)', { display: ['= (x² − 2)(x² − 3)', '= (x² − 3)(x² − 2)'] }, { note: 'over the rationals; √2 and √3 are irrational' }),
  g('Steps', 'Steps(3(x - 2) = x + 4)', { display: 'x = 5', steps: true }, { sig: 0, note: '3x − 6 = x + 4, 2x = 10' }),
  g('Steps', 'Steps(x + y = 3, x - y = 1)', { display: '{x = 2, y = 1}', steps: true }, { sig: 1 }),
  g('Steps', 'Steps(Derivative(sin(x^2)))', { fn: '2x*cos(x^2)', steps: true }, { sig: 2, note: 'chain rule' }),

  // ---- regression ----
  g('FitLine', 'FitLine({(0, 1), (1, 3), (2, 4), (3, 7)})', { fn: '0.9 + 1.9x', display: 'R² = 0.9626' }, {
    note: 'x̄ = 1.5, ȳ = 3.75, Sxy = 9.5, Sxx = 5: b = 1.9, a = 0.9; R² = 1 − 0.7/18.75 = 0.96267, shown rounded down',
  }),
  g('FitPoly', 'FitPoly({(0, 1), (1, 0), (2, 3), (3, 10)}, 2)', { fn: '2x^2 - 3x + 1', display: 'R² = 1' }, { note: 'the points lie on 2x² − 3x + 1' }),
  g('FitExp', 'FitExp({(0, 3), (1, 6), (2, 12), (3, 24)})', { fn: '3*2^x', display: 'R² = 1', tol: 1e-6 }, { note: 'y = 3·e^(x ln 2)' }),
  g('FitLog', 'FitLog({(1, 2), (e, 5), (e^2, 8)})', { fn: '2 + 3*log(x)', at: [0.5, 1, 2, 5], display: 'R² = 1', tol: 1e-6 }),
  g('FitPow', 'FitPow({(1, 3), (2, 12), (3, 27), (4, 48)})', { fn: '3x^2', at: [0.5, 1, 2, 5], display: 'R² = 1', tol: 1e-6 }),
  g('FitSin', 'FitSin({(0, 1), (0.5, 1.9589), (1, 2.6829), (1.5, 2.995), (2, 2.8186), (2.5, 2.1969), (3, 1.2822), (3.5, 0.2984), (4, -0.5136), (4.5, -0.9551), (5, -0.9178), (5.5, -0.4111), (6, 0.4412)})',
    { fn: '2sin(x) + 1', at: [0, 1, 2, 3, 4, 5, 6], tol: 2e-3 }, { note: 'the points are 2 sin x + 1 rounded to 4 decimals' }),

  // ---- calculus ----
  g('Derivative', 'Derivative(f)', { fn: '3x^2 - 3' }, { sig: 0, setup: ['f(x) = x^3 - 3x'] }),
  g('Derivative', 'Derivative(x^4, 2)', { fn: '12x^2' }, { sig: 1 }),
  g('Derivative', 'Derivative(ln(x))', { fn: '1/x', at: [0.5, 1, 2, 7] }, { sig: 0 }),
  // log is base 10: its derivative keeps ln 10 exact, 1/(ln(10)·x), not 0.4343/x
  g('Derivative', 'Derivative(log(x))', { fn: '1/(x*log(10))', at: [0.5, 1, 2, 7], texHas: ['\\frac{1}{\\ln\\left(10\\right)\\cdot x}'], texLacks: ['0.434'] }, {
    sig: 0, note: 'log x = ln x / ln 10, so (log x)′ = 1/(x ln 10)',
  }),
  g('Derivative', 'Derivative(log(x^2 + 1))', { fn: '2x/((x^2 + 1)*log(10))', texHas: ['\\ln\\left(10\\right)'], texLacks: ['0.434', '0.868'] }, {
    sig: 0, note: 'chain rule: 2x/((x² + 1) ln 10)',
  }),
  g('Derivative', 'Derivative(ln(x))', { texHas: ['\\frac{1}{x}'], texLacks: ['\\ln\\left(10'] }, { sig: 0, note: 'the natural log is unchanged: 1/x' }),
  g('Derivative', "f'(2)", { value: 1 / (2 * Math.LN10), display: '= 0.2171', tol: 1e-12 }, { setup: ['f(x) = log(x)'], note: '1/(2 ln 10) = 0.217147…' }),
  g('Derivative', 'Derivative(log(x, 2))', { fn: '1/(x*log(2))', at: [0.5, 1, 2, 7], texHas: ['\\ln\\left(2\\right)'], texLacks: ['1.4426'] }, {
    sig: 0, note: 'log base 2: 1/(x ln 2), not 1.4426950408889634/x',
  }),
  g('Derivative', 'Derivative(2^x)', { fn: '2^x*log(2)', texHas: ['\\ln\\left(2\\right)'], texLacks: ['0.693'] }, { sig: 0, note: '(2^x)′ = 2^x ln 2' }),
  g('Integral', 'Integral(x^2)', { deriv: 'x^2', display: 'numeric antiderivative, F(0) = 0', fn: 'x^3/3', tol: 1e-6 }, { sig: 0 }),
  g('Integral', 'Integral(x^2, 0, 2)', { value: 8 / 3, display: '= 2.6667', exact: '= 8/3' }, { sig: 1 }),
  g('Integral', 'Integral(1/x^2, -1, 1)', { display: 'The integral diverges (to +∞)' }, { sig: 1, note: '1/x² > 0 with a non-integrable pole at 0' }),
  g('IntegralBetween', 'IntegralBetween(x, x^2, 0, 1)', { value: 1 / 6, display: '= 0.1667' }, { note: '1/2 − 1/3' }),
  g('RiemannSum', 'RiemannSum(x^2, 0, 2, 8, "mid")', { value: 2.65625, display: ['= 2.6563', '= 2.6562'] }, {
    note: 'h = 1/4, midpoints (2k − 1)/8: (1/4)·(1/64)·Σ(2k − 1)² = (1/256)·680 = 2.65625',
  }),
  g('Tangent', 'Tangent(1, x^2)', { display: 'y = 2x − 1' }, { sig: 0, note: 'slope 2 at (1, 1)' }),
  g('Tangent', 'Tangent(A, x^2)', { display: 'y = 4x − 4' }, { sig: 1, setup: ['A = (2, 4)'], note: 'slope 4 at (2, 4)' }),
  g('TaylorPolynomial', 'TaylorPolynomial(sin(x), 0, 5)', { fn: 'x - x^3/6 + x^5/120', at: [-2, -1, 0, 0.5, 2] }),
  g('SlopeField', 'SlopeField(x - y)', { match: { type: 'slopefield' }, fxy: 'x - y' }),
  g('SolveODE', 'SolveODE(x - y, (0, 1))', { fn: 'x - 1 + 2e^(-x)', at: [0, 0.5, 1, 2], tol: 1e-4, display: 'y(0) = 1' }, {
    note: "y' + y = x: y = x − 1 + Ce^(−x), y(0) = 1 gives C = 2",
  }),

  // ---- statistics ----
  g('Mean', 'Mean({2, 4, 4, 5, 7})', { value: 4.4, display: '= 4.4' }),
  g('Median', 'Median({2, 4, 4, 5, 7})', { value: 4, display: '= 4' }),
  g('Median', 'Median({1, 3, 8, 9})', { value: 5.5, display: '= 5.5' }, { note: 'even count: the mean of 3 and 8' }),
  g('SD', 'SD({2, 4, 4, 5, 7})', { value: Math.sqrt(2.64), display: '= 1.6248' }, { note: 'population σ: Σ(x − 4.4)² = 13.2, /5 = 2.64' }),
  g('SD', 'SD({2, 4, 4, 4, 5, 5, 7, 9})', { value: 2, display: '= 2' }, { note: 'population σ (professor #19: the sample s would be 2.138)' }),
  g('Histogram', 'Histogram({1, 2, 2, 3, 3, 3, 4}, 1)', {
    display: 'n = 7',
    match: { type: 'bars', bars: [{ x0: 1, x1: 2, h: 1 }, { x0: 2, x1: 3, h: 2 }, { x0: 3, x1: 4, h: 3 }, { x0: 4, x1: 5, h: 1 }] },
  }),
  g('BoxPlot', 'BoxPlot({1, 3, 4, 6, 9, 12})', { display: '1, 3, 5, 9, 12' }, { sig: 0, note: 'quartiles as medians of the lower and upper halves' }),
  g('BoxPlot', 'BoxPlot({1, 3, 4, 6, 9, 12}, 2)', { display: '1, 3, 5, 9, 12', match: { type: 'boxplot', y: 2 } }, { sig: 1 }),
  g('Normal', 'Normal(0, 1)', { display: 'μ = 0, σ = 1', fn: 'e^(-x^2/2)/sqrt(2pi)' }, { sig: 0 }),
  g('Normal', 'Normal(0, 1, 1.96)', { display: 'P(X ≤ 1.96) = 0.975', value: 0.9750021, tol: 1e-6 }, { sig: 1 }),
  g('Normal', 'Normal(0, 1, -1, 1)', { display: 'P(−1 ≤ X ≤ 1) = 0.6827', value: 0.6826895, tol: 1e-6 }, { sig: 2 }),
  g('Normal', 'Normal(100, 15, 85, 115)', { value: 0.6826895, tol: 1e-6 }, { sig: 2, note: 'one σ either side of μ' }),
  g('Binomial', 'Binomial(10, 0.5)', { display: 'μ = 5, σ = 1.5811' }, { sig: 0, note: 'σ = √(np(1 − p)) = √2.5' }),
  g('Binomial', 'Binomial(10, 0.5, 3, 6)', { display: 'P(3 ≤ X ≤ 6) = 0.7734', value: 792 / 1024 }, { sig: 1, note: '(120 + 210 + 252 + 210)/1024' }),

  // ---- geometry ----
  g('Point', 'Point(Circle((0, 0), 2))', { pts: [[2, 0]] }, { sig: 0 }),
  g('Point', 'Point(Circle((0, 0), 2), 0.25)', { pts: [[0, 2]] }, { sig: 1, note: 'the parameter runs once round the circle from 0 to 1' }),
  g('Segment', 'Segment(A, B)', { display: '= 5' }, { setup: ['A = (0, 0)', 'B = (3, 4)'] }),
  g('Line', 'Line((0, 1), (2, 5))', { display: 'y = 2x + 1' }, { sig: 0 }),
  g('Line', 'Line((0, 3), l)', { display: 'y = x + 3' }, { sig: 1, setup: ['l = Line((0, 0), (1, 1))'] }),
  g('Ray', 'Ray((0, 0), (1, 1))', { match: { type: 'ray', a: { x: 0, y: 0 }, b: { x: 1, y: 1 } } }),
  g('Vector', 'Vector((3, 4))', { display: '(3, 4)' }, { sig: 0 }),
  g('Vector', 'Vector((1, 1), (4, 5))', { display: '(3, 4)' }, { sig: 1 }),
  g('Circle', 'Circle((1, -2), 3)', { display: '(x − 1)² + (y + 2)² = 9' }, { sig: 0 }),
  g('Circle', 'Circle((0, 0), (3, 4))', { display: 'x² + y² = 25' }, { sig: 1 }),
  g('Circle', 'Circle((0, 0), (2, 0), (0, 2))', { display: '(x − 1)² + (y − 1)² = 2' }, { sig: 2, note: 'centre (1, 1) is equidistant from the three points' }),
  g('Polygon', 'Polygon((0, 0), (4, 0), (4, 3))', { display: 'area = 6' }),
  g('Midpoint', 'Midpoint((0, 0), (4, 6))', { pts: [[2, 3]], display: '(2, 3)' }, { sig: 0 }),
  g('Midpoint', 'Midpoint(s)', { pts: [[2, 3]] }, { sig: 1, setup: ['s = Segment((0, 0), (4, 6))'] }),
  g('Reflect', 'Reflect((3, 1), l)', { pts: [[1, 3]] }, { sig: 0, setup: ['l = Line((0, 0), (1, 1))'], note: 'reflection in y = x swaps the coordinates' }),
  g('Reflect', 'Reflect((3, 1), (0, 0))', { pts: [[-3, -1]] }, { sig: 1 }),
  g('Rotate', 'Rotate((1, 0), pi/2)', { pts: [[0, 1]] }, { sig: 0 }),
  g('Rotate', 'Rotate((2, 1), 90°, (1, 1))', { pts: [[1, 2]] }, { sig: 1 }),
  g('Rotate', 'Rotate((1, 0), 90)', { pts: [[0, 1]] }, { sig: 0, opts: { angle: 'deg' } }),
  g('Rotate', 'Rotate((1, 0), 90°)', { pts: [[0, 1]] }, {
    sig: 0, opts: { angle: 'deg' }, note: '90° is 90 degrees in either angle mode',
  }),
  g('Translate', 'Translate((1, 2), (3, 4))', { pts: [[4, 6]] }),
  g('Translate', 'Translate((1, 2), v)', { pts: [[4, 6]] }, { setup: ['v = Vector((1, 1), (4, 5))'] }),
  g('Perpendicular', 'Perpendicular((0, 2), l)', { display: 'y = −x + 2' }, { setup: ['l = Line((0, 0), (1, 1))'] }),
  g('Parallel', 'Parallel((0, 2), l)', { display: 'y = x + 2' }, { setup: ['l = Line((0, 0), (1, 1))'] }),
  g('PerpendicularBisector', 'PerpendicularBisector((0, 0), (4, 0))', { display: 'x = 2' }),
  g('Distance', 'Distance((0, 0), (3, 4))', { value: 5, display: '= 5' }, { sig: 0 }),
  g('Distance', 'Distance((0, 0), l)', { value: Math.SQRT2, exact: '= √2' }, { sig: 1, setup: ['l = Line((0, 2), (2, 0))'], note: 'x + y = 2: |0 + 0 − 2|/√2' }),
  g('Angle', 'Angle((1, 0), (0, 0), (0, 1))', { display: '= 1.5708 rad', exact: '= π/2' }),
  g('Angle', 'Angle((1, 0), (0, 0), (1, 1))', { display: '= 45°' }, { opts: { angle: 'deg' } }),
  g('Area', 'Area(p)', { value: 6, display: '= 6' }, { sig: 0, setup: ['p = Polygon((0, 0), (4, 0), (4, 3))'] }),
  g('Area', 'Area(Circle((0, 0), 2))', { value: 4 * Math.PI, exact: '= 4π' }, { sig: 1 }),
  g('Length', 'Length(Segment((0, 0), (3, 4)))', { value: 5 }),
  g('Length', 'Length(Circle((0, 0), 1))', { value: 2 * Math.PI, exact: '= 2π' }),
  g('Slope', 'Slope(Line((0, 1), (2, 5)))', { value: 2, display: '= 2' }),
  g('Locus', 'Locus(Q, P)', { implicit: '(x - 2)^2 + y^2 - 1', match: { type: 'polyline' } }, {
    setup: ['c = Circle((0, 0), 2)', 'P = Point(c)', 'Q = Midpoint(P, (4, 0))'],
    note: 'Q = ((4, 0) + P)/2 runs on the circle of centre (2, 0) and radius 1',
  }),

  // ---- 3D ----
  g('Curve', 'Curve(cos(t), sin(t), t, 0, 2pi)', { implicit: 'x^2 + y^2 - 1', match: { type: 'curve' } }, { sig: 0 }),
  g('Curve', 'Curve(cos(t), sin(t), t/4, t, 0, 4pi)', { implicit: 'x^2 + y^2 - 1', match: { type: 'curve3d' } }, { sig: 1 }),
  g('Surface', 'Surface(u, v, u v, u, -2, 2, v, -2, 2)', { implicit: 'z - x*y', match: { type: 'psurface', u0: -2, u1: 2, v0: -2, v1: 2 } }),
  g('Sphere', 'Sphere((0, 0, 0), 2)', { display: 'r = 2', match: { type: 'sphere', c: { x: 0, y: 0, z: 0 }, r: 2 } }),

  // ---- text & drawing ----
  g('Text', 'Text("Hello", (1, 2))', { match: { type: 'label', text: 'Hello', p: { x: 1, y: 2 }, screen: false } }, { sig: 0 }),
  g('Text', 'Text("Title", (20, 20), "screen")', { match: { type: 'label', text: 'Title', screen: true } }, { sig: 1 }),
  g('Arrow', 'Arrow((0, 0), (2, 1))', { match: { type: 'stroke', arrow: true }, pts: [[0, 0], [2, 1]] }),
  g('Stroke', 'Stroke({(0, 0), (1, 1), (2, 0)})', { match: { type: 'stroke', arrow: false }, pts: [[0, 0], [1, 1], [2, 0]] }),
];

/** Rendering checks that belong to a command's output. */
const TEX: GoldenCase[] = [
  g('Simplify', 'Simplify(ln(x))', { display: '= ln(x)' }),
  g('Derivative', 'Derivative(ln(x^2 + 1))', { fn: '2x/(x^2 + 1)', texLacks: ['\\mathrm{ln}'] }, { sig: 0 }),
  g('Integral', 'Integral(ln(x), 1, e)', { value: 1, texHas: ['\\ln'], texLacks: ['\\mathrm{ln}'] }, {
    sig: 1, note: '[x ln x − x] from 1 to e = 1; the natural log is typeset \\ln',
  }),
  g('Integral', 'Integral(floor(x), 0, 3)', { value: 3, texLacks: ['\\lfloorx'] }, {
    sig: 1, note: '0 + 1 + 2; \\lfloorx is not valid LaTeX',
  }),
];

const CAS: GoldenCase[] = [
  c('Simplify', 'Simplify((x^2 - 1)/(x - 1))', { display: 'x + 1', fn: 'x + 1' }, { sig: 0 }),
  c('Simplify', 'Simplify(sin(x)^2 + cos(x)^2)', { display: '1' }, { sig: 0 }),
  c('Expand', 'Expand((x + 1)^5)', { display: 'x⁵ + 5x⁴ + 10x³ + 10x² + 5x + 1', fn: '(x+1)^5' }, { sig: 0 }),
  c('Expand', 'Expand((x + sqrt(2))^2)', { display: ['x² + 2√2·x + 2', 'x² + 2√2x + 2'], fn: '(x+sqrt(2))^2' }, { sig: 0 }),
  c('Expand', 'Expand((x + 1)^2 = 4x)', { display: 'x² + 2x + 1 = 4x' }, { sig: 1 }),
  c('Expand', 'Expand((x + 1)^40)', { displayHas: ['x^40 + 40x^39 + 780x^38', '+ 137846528820x^20 +', '+ 40x + 1'], fn: '(x+1)^40', at: [0.3, 1.1, 2.4] }, {
    sig: 0, note: 'C(40, 20) = 137846528820; checked at x > 0, where adding up the expanded terms in floats does not cancel',
  }),
  c('Expand', 'Expand((2x - 3)^35)', {
    displayHas: ['34359738368x^35', '- 84702742261530624x^30 +', '+ 363736074436925718528x^25 -', '- 50031545098999707'],
    texHas: ['84702742261530624 {x}^{30}'],
  }, { sig: 0, note: 'C(35, 5)·2^30·3^5 = 84702742261530624 and 3^35 = 50031545098999707: past 2^53, so they must not be rounded' }),
  c('Expand', 'Expand((x + 1)^5000)', { error: 'expandTooBig' }, { sig: 0, note: '5001 terms: more than the 500 that are shown' }),
  c('Factor', 'Factor(x^4 - 16)', { fn: 'x^4 - 16', displayHas: ['(x − 2)', '(x + 2)', '(x² + 4)'] }, { sig: 0 }),
  c('Factor', 'Factor(360)', { display: '2³·3²·5' }, { sig: 0, note: '360 = 8·9·5' }),
  c('Solve', 'Solve(x^2 - 5x + 6 = 0)', { display: '{x = 2, x = 3}' }, { sig: 0 }),
  c('Solve', 'Solve(x^2 = 2)', { display: 'x = ±√2' }, { sig: 0 }),
  c('Solve', 'Solve(a x + b = 0, x)', { display: ['x = −b/a', 'x = -b/a'] }, { sig: 1 }),
  c('Solve', 'Solve({x + y = 3, x - y = 1})', { display: '{x = 2, y = 1}' }, { sig: 2 }),
  c('Solve', 'Solve({x + y = 3, x - y = 1}, {x, y})', { display: '{x = 2, y = 1}' }, { sig: 3 }),
  c('Solve', 'Solve(x + y = 3, x - y = 1)', { display: '{x = 2, y = 1}' }, {
    sig: 4, note: 'two equations without braces, as Graphing accepts them (test users: Sara)',
  }),
  c('Solve', 'Solve(x + y + z = 6, x - y = 0, z = 2)', { display: '{x = 2, y = 2, z = 2}' }, { sig: 4 }),
  c('Solve', 'Solve(a + b = 3, a - b = 1, a, b)', { display: '{a = 2, b = 1}' }, { sig: 4, note: 'the variables after the equations' }),
  c('Substitute', 'Substitute(x^2 + 1, x, 3)', { display: '10' }, { sig: 0 }),
  c('Substitute', 'Substitute(x + y, x = 2, y = 5)', { display: '7' }, { sig: 1 }),
  c('Substitute', 'Substitute(x + y, x = y, y = 2)', { display: 'y + 2', fn: 'y + 2', vars: ['y'] }, { sig: 1, note: 'all at once, not one after the other' }),
  c('Substitute', 'Substitute(x y, {x = 2, y = 3})', { display: '6' }, { sig: 2 }),
  c('Derivative', 'Derivative(x^3 sin(x))', { fn: '3x^2 sin(x) + x^3 cos(x)' }, { sig: 0, note: 'product rule' }),
  c('Derivative', 'Derivative(e^(2t), t)', { fn: '2e^(2t)', vars: ['t'] }, { sig: 1 }),
  c('Derivative', 'Derivative(x^5, x, 3)', { fn: '60x^2', display: '60x²' }, { sig: 2 }),
  c('Derivative', 'Derivative(log(x))', { display: '1/(x·ln(10))', fn: '1/(x*log(10))' }, { sig: 0, note: 'log is base 10: 1/(x ln 10)' }),
  c('Derivative', 'Derivative(log(x^2 + 1))', { display: '2x/((x² + 1)ln(10))', fn: '2x/((x^2 + 1)*log(10))' }, { sig: 0, note: 'chain rule' }),
  c('Derivative', 'Derivative(ln(x))', { display: '1/x', fn: '1/x' }, { sig: 0 }),
  c('Derivative', 'Derivative(log2(x))', { display: '1/(x·ln(2))', fn: '1/(x*log(2))' }, { sig: 0, note: 'log2 x = ln x / ln 2 (it was read as a letter: the answer was "log2")' }),
  c('Derivative', 'Derivative(x log(x))', { display: '(ln(x) + 1)/ln(10)', fn: '(log(x) + 1)/log(10)' }, { sig: 0, note: 'product rule; one pair of brackets' }),
  c('Derivative', 'Derivative(x^5, 3)', { fn: '60x^2', display: '60x²' }, { sig: 3, note: 'the Graphing syntax Derivative(f, n)' }),
  c('Integral', 'Integral(x e^x)', { deriv: 'x e^x' }, { sig: 0, note: 'by parts: (x − 1)eˣ + C' }),
  c('Integral', 'Integral(cos(t), t)', { deriv: 'cos(t)', vars: ['t'] }, { sig: 1 }),
  c('Integral', 'Integral(1/(x^2 + 1), x, 0, 1)', { display: 'π/4' }, { sig: 2, note: 'atan 1 − atan 0' }),
  c('Integral', 'Integral(1/(x^2 + 1), 0, 1)', { display: 'π/4' }, { sig: 3, note: 'the Graphing syntax Integral(f, a, b), variable x' }),
  c('Integral', 'Integral(t^2, 0, 3)', { display: '9' }, { sig: 3, note: 'the variable is the expression\'s own: t³/3 from 0 to 3' }),
  c('Integral', 'Integral(abs(x), x, -1, 1)', { display: ['1', '≈ 1'] }, { sig: 2, note: 'professor #17: two triangles of area 1/2 (the numeric value ≈ 1 is acceptable)' }),
  c('Integral', 'Integral(ln(x), x, 0, 1)', { display: '−1' }, { sig: 2, note: 'professor #17' }),
  c('Limit', 'Limit(sin(x)/x, 0)', { display: '1' }, { sig: 0 }),
  c('Limit', 'Limit((1 + 1/n)^n, n, Infinity)', { display: 'e' }, { sig: 1 }),
  c('Limit', 'Limit(x sin(1/x), 0)', { display: '0' }, {
    sig: 0, note: 'professor #17: |x sin(1/x)| ≤ |x| (squeeze)',
  }),
  // a bounded factor that oscillates: squeeze to 0, or no limit at all, never a guess
  c('Limit', 'Limit(x^2 cos(1/x), 0)', { display: '0' }, { sig: 0, note: '|x² cos(1/x)| ≤ x² → 0 (squeeze)' }),
  c('Limit', 'Limit((x - 1) cos(1/(x - 1)), x, 1)', { display: '0' }, { sig: 1, note: '|(x − 1) cos(1/(x − 1))| ≤ |x − 1| → 0 (squeeze)' }),
  c('Limit', 'Limit(sin(x) sin(1/x), 0)', { display: '0' }, { sig: 0, note: '|sin x · sin(1/x)| ≤ |sin x| → 0 (squeeze)' }),
  c('Limit', 'Limit(sin(1/x), 0)', { error: 'limitOscillates' }, {
    sig: 0, note: 'sin(1/x) is 1 at x = 2/((4k + 1)π) and −1 at x = 2/((4k + 3)π), as close to 0 as you like: no limit',
  }),
  c('Limit', 'Limit((1/x) sin(1/x), 0)', { error: 'limitOscillates' }, {
    sig: 0, note: 'unbounded times oscillating: 0 at x = 1/(kπ), ±1/x at the peaks; no limit, and certainly not 0',
  }),
  c('Limit', 'Limit(sin(x), x, Infinity)', { error: 'limitOscillates' }, { sig: 1, note: 'sin x keeps taking the values 1 and −1 as x grows' }),
  c('Sum', 'Sum(k, k, 1, 100)', { display: '5050' }, { sig: 0, note: '100·101/2' }),
  c('Sum', 'Sum(k^2, k, 1, n)', { fn: 'n*(n + 1)*(2n + 1)/6', vars: ['n'], at: [1, 2, 5, 10] }, { sig: 0 }),
  c('Numeric', 'Numeric(pi)', { display: '3.14159265358979' }, { sig: 0, note: '15 significant digits' }),
  c('Numeric', 'Numeric(sqrt(2), 20)', { display: '1.4142135623730950488' }, { sig: 1, note: '√2 = 1.41421356237309504880…' }),
  c('Numerator', 'Numerator((x + 1)/(x - 2))', { display: 'x + 1' }, { sig: 0 }),
  c('Denominator', 'Denominator((x + 1)/(x - 2))', { display: 'x − 2' }, { sig: 0 }),
  c('PartialFractions', 'PartialFractions(1/(x^2 - 1))', { fn: '1/(x^2 - 1)', at: [-3, 0, 0.5, 2, 4] }, { sig: 0, note: '1/(2(x − 1)) − 1/(2(x + 1))' }),
  c('PartialFractions', 'PartialFractions(1/(t^2 - 1), t)', { fn: '1/(t^2 - 1)', vars: ['t'], at: [-3, 0, 0.5, 2, 4] }, { sig: 1 }),
  c('GCD', 'GCD(12, 18)', { display: '6' }, { sig: 0 }),
  c('GCD', 'GCD({12, 18, 30})', { display: '6' }, { sig: 1 }),
  c('GCD', 'GCD(x^2 - 1, x^2 - 2x + 1)', { display: 'x − 1' }, { sig: 0, note: '(x − 1)(x + 1) and (x − 1)²' }),
  c('LCM', 'LCM(4, 6)', { display: '12' }, { sig: 0 }),
  c('LCM', 'LCM({4, 6, 10})', { display: '60' }, { sig: 1 }),
  c('Divisors', 'Divisors(12)', { display: '{1, 2, 3, 4, 6, 12}' }, { sig: 0 }),
  c('IsPrime', 'IsPrime(97)', { match: { kind: 'bool', bool: true } }, { sig: 0 }),
  c('IsPrime', 'IsPrime(91)', { match: { kind: 'bool', bool: false } }, { sig: 0, note: '91 = 7·13' }),
];

export const GOLDEN: GoldenCase[] = [...PROFESSOR, ...GRAPHING, ...TEX, ...CAS];
