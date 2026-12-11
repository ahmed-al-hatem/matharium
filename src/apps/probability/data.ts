/**
 * The probability calculator's saved state (`data` in its workspace). This file must not import the store or React:
 * the app registry imports `migrateProbData` from here.
 */
import { isDistId, PARAMS, type DistId, type ProbMode } from '../../math/distributions';
import { PROCEDURES, type Alt, type ProcId } from '../../math/inference';

export type ProbTab = 'dist' | 'stats';

export interface DistState {
  id: DistId;
  /** the parameters last used for each distribution, in PARAMS order */
  params: Partial<Record<DistId, number[]>>;
  mode: ProbMode;
  a: number;
  b: number;
  cumulative: boolean;
  /** discrete only: draw the normal approximation over the bars */
  overlay: boolean;
}

export interface StatsState {
  proc: ProcId;
  alt: Alt;
  level: number;
  pooled: boolean;
  /** summary statistics by field name (mean, sd, n, mu0, x, p0, mean1 …) */
  values: Record<string, number>;
  /** χ² independence: observed counts */
  table: number[][];
  /** χ² goodness of fit: observed counts and expected counts or proportions */
  observed: number[];
  expected: number[];
}

export interface ProbData {
  /** this structure's own version, for later changes without a file-version bump */
  v: 1;
  tab: ProbTab;
  /** decimal places of probabilities */
  digits: number;
  dist: DistState;
  stats: StatsState;
}

export const STAT_DEFAULTS: Record<string, number> = {
  mean: 5.2, sd: 1.1, n: 20, mu0: 5,
  mean1: 10.5, sd1: 2.1, n1: 15, mean2: 9.2, sd2: 3.4, n2: 12,
  x: 58, p0: 0.5, x1: 45, x2: 30,
};

export const defaultParams = (id: DistId) => PARAMS[id].map((p) => p.def);

export const DEFAULT_DATA: ProbData = {
  v: 1, tab: 'dist', digits: 4,
  dist: { id: 'normal', params: {}, mode: 'left', a: -1, b: 1, cumulative: false, overlay: false },
  stats: {
    proc: 'zMean1', alt: 'ne', level: 0.95, pooled: false, values: { ...STAT_DEFAULTS },
    table: [[20, 15, 25], [30, 25, 10]], observed: [18, 22, 30, 30], expected: [25, 25, 25, 25],
  },
};

const MODES: ProbMode[] = ['left', 'interval', 'right'];
const ALTS: Alt[] = ['ne', 'lt', 'gt'];
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
const bool = (x: unknown, fallback: boolean) => (typeof x === 'boolean' ? x : fallback);
const nums = (x: unknown, len?: number): number[] | undefined =>
  Array.isArray(x) && x.length > 0 && x.length <= 50 && (len === undefined || x.length === len) && x.every((v) => typeof v === 'number' && Number.isFinite(v))
    ? (x as number[]) : undefined;

/** Saved data from any version of the app: unknown or broken fields fall back to the defaults. */
export function migrateProbData(raw: unknown): ProbData {
  const r = isObj(raw) ? raw : {};
  const d = isObj(r.dist) ? r.dist : {};
  const s = isObj(r.stats) ? r.stats : {};
  const def = DEFAULT_DATA;

  const params: DistState['params'] = {};
  if (isObj(d.params)) for (const [k, v] of Object.entries(d.params)) {
    if (!isDistId(k)) continue;
    const p = nums(v, PARAMS[k].length);
    if (p) params[k] = p;
  }
  const values: Record<string, number> = { ...STAT_DEFAULTS };
  if (isObj(s.values)) for (const [k, v] of Object.entries(s.values)) if (k in STAT_DEFAULTS && typeof v === 'number' && Number.isFinite(v)) values[k] = v;
  const rows = Array.isArray(s.table) ? s.table.map((row) => nums(row)) : [];
  const table = rows.length >= 2 && rows.length <= 20 && rows.every((row) => row && row.length === rows[0]!.length && row.length >= 2)
    ? (rows as number[][]) : def.stats.table;
  const observed = nums(s.observed);
  const expected = nums(s.expected, observed?.length);

  return {
    v: 1,
    tab: r.tab === 'stats' ? 'stats' : 'dist',
    digits: Math.round(Math.min(12, Math.max(1, num(r.digits, def.digits)))),
    dist: {
      id: isDistId(d.id) ? d.id : def.dist.id,
      params,
      mode: MODES.includes(d.mode as ProbMode) ? (d.mode as ProbMode) : def.dist.mode,
      a: num(d.a, def.dist.a),
      b: num(d.b, def.dist.b),
      cumulative: bool(d.cumulative, false),
      overlay: bool(d.overlay, false),
    },
    stats: {
      proc: (PROCEDURES as readonly string[]).includes(s.proc as string) ? (s.proc as ProcId) : def.stats.proc,
      alt: ALTS.includes(s.alt as Alt) ? (s.alt as Alt) : def.stats.alt,
      level: num(s.level, 0) > 0 && num(s.level, 0) < 1 ? (s.level as number) : def.stats.level,
      pooled: bool(s.pooled, false),
      values,
      table,
      observed: observed && expected ? observed : def.stats.observed,
      expected: observed && expected ? expected : def.stats.expected,
    },
  };
}
