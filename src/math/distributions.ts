/**
 * Probability distributions for the probability calculator: density / mass, cumulative and inverse cumulative
 * functions, built on accurate special functions (log-gamma, regularized incomplete gamma and beta).
 * Plain numbers, no dependencies; errors are thrown with a key the UI translates (`prob.err.*`).
 */

// ---------- special functions ----------

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];
const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);

/** ln Γ(x) for x > 0 (Lanczos, g = 7; relative error ≈ 1e-15). */
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  x -= 1;
  let a = LANCZOS[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return LOG_SQRT_2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

export const logBeta = (a: number, b: number) => logGamma(a) + logGamma(b) - logGamma(a + b);

/** ln C(n, k) for real n ≥ k ≥ 0. */
export const logChoose = (n: number, k: number) => logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);

const EPS = 1e-16;
const TINY = 1e-300;
const MAX_IT = 100000;

/** Series for P(a, x), good for x < a + 1. */
function gammaSeries(a: number, x: number) {
  let sum = 1 / a, del = sum, ap = a;
  for (let n = 0; n < MAX_IT; n++) {
    ap += 1;
    del *= x / ap;
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * EPS) break;
  }
  return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
}

/** Continued fraction (modified Lentz) for Q(a, x), good for x ≥ a + 1. */
function gammaCF(a: number, x: number) {
  let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d;
  for (let i = 1; i < MAX_IT; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

/** Regularized lower incomplete gamma P(a, x) = γ(a, x) / Γ(a). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x === Infinity) return 1;
  return x < a + 1 ? gammaSeries(a, x) : 1 - gammaCF(a, x);
}

/** Regularized upper incomplete gamma Q(a, x) = 1 − P(a, x), accurate in the upper tail. */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x === Infinity) return 0;
  return x < a + 1 ? 1 - gammaSeries(a, x) : gammaCF(a, x);
}

/** Continued fraction for the incomplete beta function (Numerical Recipes betacf, modified Lentz). */
function betaCF(a: number, b: number, x: number) {
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m < MAX_IT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function betaI(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbt = a * Math.log(x) + b * Math.log1p(-x) - logBeta(a, b);
  if (x < (a + 1) / (a + b + 2)) return (Math.exp(lbt) * betaCF(a, b, x)) / a;
  return 1 - (Math.exp(lbt) * betaCF(b, a, 1 - x)) / b;
}

/** 1 − I_x(a, b), accurate when I_x(a, b) is close to 1. */
export const betaIc = (a: number, b: number, x: number) => betaI(b, a, 1 - x);

/** Complementary error function, through Q(½, x²) (full double precision, also in the tails). */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN;
  return x >= 0 ? gammaQ(0.5, x * x) : 1 + gammaP(0.5, x * x);
}
export const erf = (x: number) => 1 - erfc(x);

/** Standard normal cumulative Φ(z). */
export const phi = (z: number) => 0.5 * erfc(-z / Math.SQRT2);

/** Standard normal quantile Φ⁻¹(p) (Wichura AS241, PPND16, then one Newton step on the accurate Φ). */
export function phiInv(p: number): number {
  if (!(p >= 0 && p <= 1)) return NaN;
  if (p === 0) return -Infinity;
  if (p === 1) return Infinity;
  const q = p - 0.5;
  let val: number;
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    val = (q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r +
      13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)) /
      (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r +
        5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
  } else {
    let r = Math.sqrt(-Math.log(q < 0 ? p : 1 - p));
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r +
        3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r +
          0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r +
        0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r +
          0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    if (q < 0) val = -val;
  }
  // one Newton step against the accurate Φ (no-op when AS241 is already exact)
  const dens = Math.exp(-0.5 * val * val) / Math.sqrt(2 * Math.PI);
  if (dens > 1e-300) {
    const step = (phi(val) - p) / dens;
    if (Math.abs(step) < 1e-6 * (1 + Math.abs(val))) val -= step;
  }
  return val;
}

/**
 * Smallest x with cdf(x) ≥ p for a continuous, increasing cdf: bracket, then Newton with bisection as a safeguard.
 * `guess` starts the bracket search when the support is unbounded.
 */
export function invertCdf(cdf: (x: number) => number, pdf: (x: number) => number, p: number, lo: number, hi: number, guess = 0): number {
  if (!(p >= 0 && p <= 1)) return NaN;
  if (p === 0) return lo;
  if (p === 1) return hi;
  let a = lo, b = hi;
  // find a finite bracket
  let span = 1;
  if (!Number.isFinite(a)) { a = Number.isFinite(b) ? Math.min(b, guess) - span : guess - span; while (cdf(a) > p) { span *= 2; a -= span; if (span > 1e300) return -Infinity; } }
  span = 1;
  if (!Number.isFinite(b)) { b = Math.max(a, guess) + span; while (cdf(b) < p) { span *= 2; b += span; if (span > 1e300) return Infinity; } }
  let x = Math.min(Math.max(guess, a), b);
  if (x === a || x === b) x = (a + b) / 2;
  for (let i = 0; i < 400; i++) {
    const f = cdf(x) - p;
    if (f === 0) return x;
    if (f < 0) a = x; else b = x;
    const d = pdf(x);
    let nx = d > 0 && Number.isFinite(d) ? x - f / d : NaN;
    if (!(nx > a && nx < b)) nx = (a + b) / 2;
    if (Math.abs(nx - x) <= 1e-15 * Math.max(1, Math.abs(x)) || b - a <= 1e-15 * Math.max(1, Math.abs(a), Math.abs(b))) return nx;
    x = nx;
  }
  return x;
}

// ---------- distributions ----------

export const CONTINUOUS = ['normal', 't', 'chi2', 'f', 'exponential', 'uniform', 'cauchy', 'weibull', 'gamma', 'beta', 'lognormal', 'logistic'] as const;
export const DISCRETE = ['binomial', 'pascal', 'poisson', 'hypergeometric'] as const;
export type DistId = (typeof CONTINUOUS)[number] | (typeof DISCRETE)[number];
export const DIST_IDS: readonly DistId[] = [...CONTINUOUS, ...DISCRETE];
export const isDistId = (x: unknown): x is DistId => typeof x === 'string' && (DIST_IDS as readonly string[]).includes(x);

export interface ParamDef {
  /** i18n key suffix and the name in saved data */
  key: string;
  /** shown before the field */
  symbol: string;
  def: number;
  integer?: boolean;
  /** smallest allowed value; `open` excludes it */
  min?: number;
  open?: boolean;
  max?: number;
}

const pos = (key: string, symbol: string, def: number): ParamDef => ({ key, symbol, def, min: 0, open: true });
const real = (key: string, symbol: string, def: number): ParamDef => ({ key, symbol, def });
const prob = (key: string, symbol: string, def: number): ParamDef => ({ key, symbol, def, min: 0, max: 1 });
const count = (key: string, symbol: string, def: number, min = 0): ParamDef => ({ key, symbol, def, integer: true, min });

export const PARAMS: Record<DistId, ParamDef[]> = {
  normal: [real('mean', 'μ', 0), pos('sd', 'σ', 1)],
  t: [pos('df', 'ν', 10)],
  chi2: [pos('df', 'k', 4)],
  f: [pos('df1', 'd₁', 5), pos('df2', 'd₂', 10)],
  exponential: [pos('rate', 'λ', 1)],
  uniform: [real('lower', 'a', 0), real('upper', 'b', 1)],
  cauchy: [real('location', 'x₀', 0), pos('scale', 'γ', 1)],
  weibull: [pos('shape', 'k', 1.5), pos('scale', 'λ', 1)],
  gamma: [pos('shape', 'k', 2), pos('scale', 'θ', 2)],
  beta: [pos('alpha', 'α', 2), pos('beta', 'β', 5)],
  lognormal: [real('mean', 'μ', 0), pos('sd', 'σ', 0.5)],
  logistic: [real('mean', 'μ', 0), pos('scale', 's', 1)],
  binomial: [count('n', 'n', 10), prob('p', 'p', 0.5)],
  pascal: [count('r', 'r', 5, 1), { ...prob('p', 'p', 0.5), min: 0, open: true }],
  poisson: [pos('mean', 'λ', 4)],
  hypergeometric: [count('population', 'N', 50), count('successes', 'K', 20), count('sample', 'n', 10)],
};

/** Largest population / trial count the calculator accepts (keeps tables and summations fast). */
export const MAX_COUNT = 1_000_000;

export interface Dist {
  id: DistId;
  discrete: boolean;
  /** density (continuous) or P(X = x) (discrete; 0 off the integers) */
  pdf(x: number): number;
  /** P(X ≤ x) */
  cdf(x: number): number;
  /** P(X > x), accurate in the upper tail */
  sf(x: number): number;
  /** smallest x with P(X ≤ x) ≥ p */
  quantile(p: number): number;
  /** where the distribution lives (inclusive) */
  support: [number, number];
  mean: number;
  variance: number;
}

/** Thrown for a parameter the distribution does not accept; `key` is an i18n key. */
export class ParamError extends Error {
  constructor(public key: string, public param?: string) { super(key); }
}

export function checkParams(id: DistId, values: number[]): number[] {
  const defs = PARAMS[id];
  return defs.map((d, i) => {
    const v = values[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new ParamError('prob.err.number', d.key);
    if (d.integer && !Number.isInteger(v)) throw new ParamError('prob.err.integer', d.key);
    if (d.min !== undefined && (d.open ? v <= d.min : v < d.min)) throw new ParamError(d.open ? 'prob.err.positive' : 'prob.err.min', d.key);
    if (d.max !== undefined && v > d.max) throw new ParamError('prob.err.max', d.key);
    if (d.integer && v > MAX_COUNT) throw new ParamError('prob.err.tooLarge', d.key);
    return v;
  });
}

function continuous(id: DistId, o: { pdf(x: number): number; cdf(x: number): number; sf?(x: number): number; quantile?(p: number): number;
  support: [number, number]; mean: number; variance: number; guess: number }): Dist {
  const [lo, hi] = o.support;
  const pdf = (x: number) => (x < lo || x > hi ? 0 : o.pdf(x));
  const cdf = (x: number) => (x <= lo ? 0 : x >= hi ? 1 : o.cdf(x));
  const sf = (x: number) => (x <= lo ? 1 : x >= hi ? 0 : o.sf ? o.sf(x) : 1 - o.cdf(x));
  const quantile = o.quantile ?? ((p: number) => {
    // invert the upper tail for p near 1, so quantiles there keep their precision
    if (p > 0.5 && p < 1) return invertCdf((x) => 1 - sf(x), pdf, p, lo, hi, o.guess);
    return invertCdf(cdf, pdf, p, lo, hi, o.guess);
  });
  return { id, discrete: false, pdf, cdf, sf, quantile, support: o.support, mean: o.mean, variance: o.variance };
}

function discrete(id: DistId, o: { logPmf(k: number): number; cdf(k: number): number; sf?(k: number): number; support: [number, number];
  mean: number; variance: number }): Dist {
  const [lo, hi] = o.support;
  const pdf = (x: number) => (Number.isInteger(x) && x >= lo && x <= hi ? Math.exp(o.logPmf(x)) : 0);
  const cdf = (x: number) => { const k = Math.floor(x + 1e-9); return k < lo ? 0 : k >= hi ? 1 : Math.min(1, Math.max(0, o.cdf(k))); };
  const sf = (x: number) => { const k = Math.floor(x + 1e-9); return k < lo ? 1 : k >= hi ? 0 : Math.min(1, Math.max(0, o.sf ? o.sf(k) : 1 - o.cdf(k))); };
  const quantile = (p: number) => {
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return lo;
    if (p === 1) return hi;
    // start near the normal approximation, then walk to the exact step
    const sd = Math.sqrt(o.variance);
    let k = Math.round(o.mean + sd * phiInv(p));
    k = Math.min(Math.max(Number.isFinite(k) ? k : lo, lo), Number.isFinite(hi) ? hi : Math.max(lo, k));
    const tol = 1e-12;
    while (k > lo && cdf(k - 1) >= p - tol) k--;
    while (cdf(k) < p - tol && k < hi) k++;
    return k;
  };
  return { id, discrete: true, pdf, cdf, sf, quantile, support: o.support, mean: o.mean, variance: o.variance };
}

/** The distribution `id` with these parameters (in PARAMS order); throws ParamError for invalid ones. */
export function makeDist(id: DistId, values: number[]): Dist {
  const v = checkParams(id, values);
  switch (id) {
    case 'normal': {
      const [mu, s] = v;
      return continuous(id, {
        pdf: (x) => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * Math.sqrt(2 * Math.PI)),
        cdf: (x) => phi((x - mu) / s), sf: (x) => phi(-(x - mu) / s), quantile: (p) => mu + s * phiInv(p),
        support: [-Infinity, Infinity], mean: mu, variance: s * s, guess: mu,
      });
    }
    case 't': {
      const [n] = v;
      const c = logGamma((n + 1) / 2) - logGamma(n / 2) - 0.5 * Math.log(n * Math.PI);
      const tail = (x: number) => 0.5 * betaI(n / 2, 0.5, n / (n + x * x)); // P(T > |x|)
      return continuous(id, {
        pdf: (x) => Math.exp(c - ((n + 1) / 2) * Math.log1p((x * x) / n)),
        cdf: (x) => (x >= 0 ? 1 - tail(x) : tail(x)), sf: (x) => (x >= 0 ? tail(x) : 1 - tail(x)),
        support: [-Infinity, Infinity], mean: n > 1 ? 0 : NaN, variance: n > 2 ? n / (n - 2) : n > 1 ? Infinity : NaN, guess: 0,
      });
    }
    case 'chi2': return gammaDist(id, v[0] / 2, 2);
    case 'gamma': return gammaDist(id, v[0], v[1]);
    case 'f': {
      const [d1, d2] = v;
      const lb = logBeta(d1 / 2, d2 / 2);
      return continuous(id, {
        pdf: (x) => x === 0 ? (d1 < 2 ? Infinity : d1 === 2 ? 1 : 0)
          : Math.exp(0.5 * (d1 * Math.log(d1 * x) + d2 * Math.log(d2) - (d1 + d2) * Math.log(d1 * x + d2)) - Math.log(x) - lb),
        cdf: (x) => betaI(d1 / 2, d2 / 2, (d1 * x) / (d1 * x + d2)),
        sf: (x) => betaI(d2 / 2, d1 / 2, d2 / (d1 * x + d2)),
        support: [0, Infinity], mean: d2 > 2 ? d2 / (d2 - 2) : NaN,
        variance: d2 > 4 ? (2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) ** 2 * (d2 - 4)) : NaN, guess: 1,
      });
    }
    case 'exponential': {
      const [l] = v;
      return continuous(id, {
        pdf: (x) => l * Math.exp(-l * x), cdf: (x) => -Math.expm1(-l * x), sf: (x) => Math.exp(-l * x),
        quantile: (p) => -Math.log1p(-p) / l, support: [0, Infinity], mean: 1 / l, variance: 1 / (l * l), guess: 1 / l,
      });
    }
    case 'uniform': {
      const [a, b] = v;
      if (!(b > a)) throw new ParamError('prob.err.order', 'upper');
      return continuous(id, {
        pdf: () => 1 / (b - a), cdf: (x) => (x - a) / (b - a), sf: (x) => (b - x) / (b - a), quantile: (p) => a + p * (b - a),
        support: [a, b], mean: (a + b) / 2, variance: (b - a) ** 2 / 12, guess: (a + b) / 2,
      });
    }
    case 'cauchy': {
      const [x0, g] = v;
      return continuous(id, {
        pdf: (x) => 1 / (Math.PI * g * (1 + ((x - x0) / g) ** 2)),
        cdf: (x) => 0.5 + Math.atan((x - x0) / g) / Math.PI, sf: (x) => 0.5 - Math.atan((x - x0) / g) / Math.PI,
        quantile: (p) => (p === 0 ? -Infinity : p === 1 ? Infinity : x0 + g * Math.tan(Math.PI * (p - 0.5))),
        support: [-Infinity, Infinity], mean: NaN, variance: NaN, guess: x0,
      });
    }
    case 'weibull': {
      const [k, l] = v;
      return continuous(id, {
        pdf: (x) => x === 0 ? (k < 1 ? Infinity : k === 1 ? 1 / l : 0) : (k / l) * (x / l) ** (k - 1) * Math.exp(-((x / l) ** k)),
        cdf: (x) => -Math.expm1(-((x / l) ** k)), sf: (x) => Math.exp(-((x / l) ** k)),
        quantile: (p) => l * (-Math.log1p(-p)) ** (1 / k), support: [0, Infinity],
        mean: l * Math.exp(logGamma(1 + 1 / k)),
        variance: l * l * (Math.exp(logGamma(1 + 2 / k)) - Math.exp(2 * logGamma(1 + 1 / k))), guess: l,
      });
    }
    case 'beta': {
      const [a, b] = v;
      const lb = logBeta(a, b);
      return continuous(id, {
        pdf: (x) => {
          if (x === 0) return a < 1 ? Infinity : a === 1 ? b : 0;
          if (x === 1) return b < 1 ? Infinity : b === 1 ? a : 0;
          return Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log1p(-x) - lb);
        },
        cdf: (x) => betaI(a, b, x), sf: (x) => betaIc(a, b, x),
        support: [0, 1], mean: a / (a + b), variance: (a * b) / ((a + b) ** 2 * (a + b + 1)), guess: a / (a + b),
      });
    }
    case 'lognormal': {
      const [mu, s] = v;
      return continuous(id, {
        pdf: (x) => (x <= 0 ? 0 : Math.exp(-0.5 * ((Math.log(x) - mu) / s) ** 2) / (x * s * Math.sqrt(2 * Math.PI))),
        cdf: (x) => phi((Math.log(x) - mu) / s), sf: (x) => phi(-(Math.log(x) - mu) / s),
        quantile: (p) => Math.exp(mu + s * phiInv(p)), support: [0, Infinity],
        mean: Math.exp(mu + (s * s) / 2), variance: Math.expm1(s * s) * Math.exp(2 * mu + s * s), guess: Math.exp(mu),
      });
    }
    case 'logistic': {
      const [mu, s] = v;
      return continuous(id, {
        pdf: (x) => { const e = Math.exp(-Math.abs(x - mu) / s); return e / (s * (1 + e) ** 2); },
        cdf: (x) => 1 / (1 + Math.exp(-(x - mu) / s)), sf: (x) => 1 / (1 + Math.exp((x - mu) / s)),
        quantile: (p) => mu + s * Math.log(p / (1 - p)), support: [-Infinity, Infinity],
        mean: mu, variance: (s * s * Math.PI * Math.PI) / 3, guess: mu,
      });
    }
    case 'binomial': {
      const [n, p] = v;
      return discrete(id, {
        logPmf: (k) => p === 0 ? (k === 0 ? 0 : -Infinity) : p === 1 ? (k === n ? 0 : -Infinity)
          : logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p),
        cdf: (k) => (p === 0 ? 1 : p === 1 ? 0 : betaI(n - k, k + 1, 1 - p)),
        sf: (k) => (p === 0 ? 0 : p === 1 ? 1 : betaI(k + 1, n - k, p)),
        support: [0, n], mean: n * p, variance: n * p * (1 - p),
      });
    }
    case 'pascal': {
      const [r, p] = v;
      return discrete(id, {
        logPmf: (k) => (p === 1 ? (k === 0 ? 0 : -Infinity) : logChoose(k + r - 1, k) + r * Math.log(p) + k * Math.log1p(-p)),
        cdf: (k) => (p === 1 ? 1 : betaI(r, k + 1, p)), sf: (k) => (p === 1 ? 0 : betaIc(r, k + 1, p)),
        support: [0, Infinity], mean: (r * (1 - p)) / p, variance: (r * (1 - p)) / (p * p),
      });
    }
    case 'poisson': {
      const [l] = v;
      return discrete(id, {
        logPmf: (k) => k * Math.log(l) - l - logGamma(k + 1),
        cdf: (k) => gammaQ(k + 1, l), sf: (k) => gammaP(k + 1, l),
        support: [0, Infinity], mean: l, variance: l,
      });
    }
    case 'hypergeometric': {
      const [N, K, n] = v;
      if (K > N) throw new ParamError('prob.err.notAbove', 'successes');
      if (n > N) throw new ParamError('prob.err.notAbove', 'sample');
      const lo = Math.max(0, n + K - N), hi = Math.min(n, K);
      const lt = logChoose(N, n);
      const logPmf = (k: number) => logChoose(K, k) + logChoose(N - K, n - k) - lt;
      // cumulative sums from whichever end is shorter, so both tails keep their precision
      const sumRange = (a: number, b: number) => { let s = 0; for (let j = a; j <= b; j++) s += Math.exp(logPmf(j)); return s; };
      const mode = Math.floor(((n + 1) * (K + 1)) / (N + 2));
      const cdf = (k: number) => (k < mode ? sumRange(lo, k) : 1 - sumRange(k + 1, hi));
      const sf = (k: number) => (k < mode ? 1 - sumRange(lo, k) : sumRange(k + 1, hi));
      return discrete(id, {
        logPmf, cdf, sf, support: [lo, hi], mean: (n * K) / N,
        variance: N > 1 ? (n * K * (N - K) * (N - n)) / (N * N * (N - 1)) : 0,
      });
    }
  }
}

function gammaDist(id: DistId, k: number, theta: number): Dist {
  return continuous(id, {
    pdf: (x) => x === 0 ? (k < 1 ? Infinity : k === 1 ? 1 / theta : 0) : Math.exp((k - 1) * Math.log(x) - x / theta - logGamma(k) - k * Math.log(theta)),
    cdf: (x) => gammaP(k, x / theta), sf: (x) => gammaQ(k, x / theta),
    support: [0, Infinity], mean: k * theta, variance: k * theta * theta, guess: k * theta,
  });
}

// ---------- probabilities for the calculator's three modes ----------

export type ProbMode = 'left' | 'interval' | 'right';

/** P(X ≤ b), P(a ≤ X ≤ b) or P(X ≥ a). For discrete distributions the bounds are inclusive integers. */
export function probability(d: Dist, mode: ProbMode, a: number, b: number): number {
  if (mode === 'left') return d.cdf(b);
  if (mode === 'right') return d.discrete ? d.sf(Math.ceil(a - 1e-9) - 1) : d.sf(a);
  if (b < a) return 0;
  if (d.discrete) {
    const lo = Math.ceil(a - 1e-9), hi = Math.floor(b + 1e-9);
    if (hi < lo) return 0;
    // the smaller of the two differences, from the tail that is not near 1
    return Math.max(0, lo > d.mean ? d.sf(lo - 1) - d.sf(hi) : d.cdf(hi) - d.cdf(lo - 1));
  }
  return Math.max(0, a > (Number.isFinite(d.mean) ? d.mean : d.quantile(0.5)) ? d.sf(a) - d.sf(b) : d.cdf(b) - d.cdf(a));
}

/**
 * The bound that gives probability p in a one-sided mode (the inverse): b with P(X ≤ b) = p, or a with P(X ≥ a) = p.
 * Discrete: the smallest b with P(X ≤ b) ≥ p, or the smallest a with P(X ≥ a) ≤ p.
 */
export function inverse(d: Dist, mode: 'left' | 'right', p: number): number {
  if (!(p >= 0 && p <= 1)) return NaN;
  if (mode === 'left') return d.quantile(p);
  if (!d.discrete) return d.quantile(1 - p);
  // P(X ≥ a) = sf(a − 1) decreases in a
  let a = d.quantile(Math.min(1, Math.max(0, 1 - p)));
  const [lo, hi] = d.support;
  while (a > lo && d.sf(a - 2) <= p + 1e-12) a--;
  while (a <= hi && d.sf(a - 1) > p + 1e-12) a++;
  return a;
}

/** A range of x that shows the distribution well: almost all of its probability, inside its support. */
export function plotRange(d: Dist): [number, number] {
  const [lo, hi] = d.support;
  if (d.discrete) {
    const a = Math.max(lo, Math.floor(d.quantile(0.0005)));
    let b = Math.ceil(d.quantile(0.9995));
    if (!Number.isFinite(b)) b = a + 20;
    b = Math.max(b, a + 4);
    return [a, Number.isFinite(hi) ? Math.min(b, hi) : b];
  }
  if (d.id === 'cauchy') { const m = d.quantile(0.5), w = d.quantile(0.75) - m; return [m - 8 * w, m + 8 * w]; }
  let a = Number.isFinite(lo) ? lo : d.quantile(0.0005);
  let b = Number.isFinite(hi) ? hi : d.quantile(0.9995);
  if (Number.isFinite(lo) && Number.isFinite(hi)) { const pad = (hi - lo) * 0.1; a -= pad; b += pad; }
  else if (Number.isFinite(lo)) b = Math.max(b, lo + 1e-9);
  if (!(b > a)) b = a + 1;
  return [a, b];
}
