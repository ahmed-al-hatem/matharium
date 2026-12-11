/** The scientific calculator's own state, saved as `data` in its workspace (see Workspace.data). */
export interface SciRow {
  id: string;
  input: string;
  /** true: show the decimal value; unset follows Settings.exact. */
  approx?: boolean;
  /** Random numbers the row drew, so they stay the same until the row itself is edited. */
  rnd?: number[];
}

export interface SciTable { fn: string; start: number; step: number; count: number }
export interface SciStats { xs: string; ys: string }

export interface SciData { rows: SciRow[]; table: SciTable; stats: SciStats }

export const DEFAULT_TABLE: SciTable = { fn: '', start: 0, step: 1, count: 10 };
export const DEFAULT_STATS: SciStats = { xs: '', ys: '' };

let seq = 0;
export const rowId = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;

export const emptyData = (): SciData => ({ rows: [{ id: rowId(), input: '' }], table: { ...DEFAULT_TABLE }, stats: { ...DEFAULT_STATS } });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Saved data from any file: unknown or malformed parts are dropped; undefined when nothing usable is left. */
export function migrateSciData(raw: unknown): SciData | undefined {
  if (!isObj(raw) || !Array.isArray(raw.rows)) return undefined;
  const ids = new Set<string>();
  const rows: SciRow[] = [];
  for (const r of raw.rows) {
    if (!isObj(r) || typeof r.input !== 'string') continue;
    let id = typeof r.id === 'string' && r.id ? r.id : rowId();
    if (ids.has(id)) id = rowId();
    ids.add(id);
    const row: SciRow = { id, input: r.input };
    if (typeof r.approx === 'boolean') row.approx = r.approx;
    if (Array.isArray(r.rnd) && r.rnd.length && r.rnd.every((x) => typeof x === 'number' && x >= 0 && x < 1)) row.rnd = r.rnd as number[];
    rows.push(row);
  }
  const t = isObj(raw.table) ? raw.table : {};
  const s = isObj(raw.stats) ? raw.stats : {};
  const step = num(t.step, DEFAULT_TABLE.step);
  return {
    rows: rows.length ? rows : [{ id: rowId(), input: '' }],
    table: {
      fn: str(t.fn),
      start: num(t.start, DEFAULT_TABLE.start),
      step: step === 0 ? DEFAULT_TABLE.step : step,
      count: Math.max(1, Math.min(200, Math.round(num(t.count, DEFAULT_TABLE.count)))),
    },
    stats: { xs: str(s.xs), ys: str(s.ys) },
  };
}
