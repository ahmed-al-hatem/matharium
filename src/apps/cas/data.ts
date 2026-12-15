/** The CAS app's own state, saved as `data` in its workspace (see Workspace.data). */
export interface CasRow {
  id: string;
  input: string;
  /** true: show the numeric value (≈); unset follows Settings.exact. */
  approx?: boolean;
  /** The row's result is drawn in the graph beside the rows. */
  show?: boolean;
  /** Colour of the row's dot and graph ("#rrggbb"). */
  color?: string;
}

export interface CasData { rows: CasRow[] }

/** The command names as typed (help line); engine.ts implements each of them. */
export const CAS_COMMANDS = ['Simplify', 'Expand', 'Factor', 'Solve', 'Substitute', 'Derivative', 'Integral', 'Limit', 'Sum', 'Numeric',
  'Numerator', 'Denominator', 'PartialFractions', 'GCD', 'LCM', 'Divisors', 'IsPrime'];

/**
 * The syntaxes of each CAS command, as argument lists (an argument ending in "…" may repeat). The golden answers
 * (src/math/golden) need a case for each of them.
 */
export const CAS_SIGNATURES: Record<string, string[][]> = {
  Simplify: [['expression']],
  Expand: [['expression'], ['equation']],
  Factor: [['expression']],
  Solve: [['equation'], ['equation', 'variable'], ['{equations}'], ['{equations}', '{variables}']],
  Substitute: [['expression', 'variable', 'value'], ['expression', 'variable = value…'], ['expression', '{variable = value, …}']],
  Derivative: [['function'], ['function', 'variable'], ['function', 'variable', 'order']],
  Integral: [['function'], ['function', 'variable'], ['function', 'variable', 'start', 'end']],
  Limit: [['function', 'point'], ['function', 'variable', 'point']],
  Sum: [['expression', 'variable', 'start', 'end']],
  Numeric: [['expression'], ['expression', 'digits']],
  Numerator: [['expression']],
  Denominator: [['expression']],
  PartialFractions: [['function'], ['function', 'variable']],
  GCD: [['a', 'b…'], ['{list}']],
  LCM: [['a', 'b…'], ['{list}']],
  Divisors: [['integer']],
  IsPrime: [['integer']],
};

let seq = 0;
export const rowId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;

export const emptyCasData = (): CasData => ({ rows: [{ id: rowId(), input: '' }] });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const COLOR = /^#[0-9a-fA-F]{6}$/;

/** Saved data from any file: unknown or malformed parts are dropped; undefined when nothing usable is left. */
export function migrateCasData(raw: unknown): CasData | undefined {
  if (!isObj(raw) || !Array.isArray(raw.rows)) return undefined;
  const ids = new Set<string>();
  const rows: CasRow[] = [];
  for (const r of raw.rows) {
    if (!isObj(r) || typeof r.input !== 'string') continue;
    let id = typeof r.id === 'string' && r.id ? r.id : rowId();
    if (ids.has(id)) id = rowId();
    ids.add(id);
    const row: CasRow = { id, input: r.input };
    if (typeof r.approx === 'boolean') row.approx = r.approx;
    if (r.show === true) row.show = true;
    if (typeof r.color === 'string' && COLOR.test(r.color)) row.color = r.color;
    rows.push(row);
  }
  return { rows: rows.length ? rows : [{ id: rowId(), input: '' }] };
}
