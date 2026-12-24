/**
 * The calls the MCP tools make into Matharium's own engine. Everything here is imported from the app's
 * source (src/), so a tool gives exactly the answer the app gives. It runs inside the worker thread
 * (worker.ts), never on the thread that talks to the client, so a slow computation can be stopped.
 */
import { evaluateRows as casRows, type CasOpts, type CasResult } from '../../src/apps/cas/engine';
import { evaluateRows as sciRows } from '../../src/apps/scientific/calc';
import type { AngleUnit } from '../../src/math/compile';
import { toExact } from '../../src/math/exact';
import { fmt } from '../../src/math/solve';
import { translate } from '../../src/i18n/strings';

export type Lang = 'en' | 'ar';

/** One CAS row as the tools return it. */
export interface CasRow {
  input: string;
  kind: CasResult['kind'];
  /** Exact result, as the app shows it. */
  result?: string;
  tex?: string;
  /** Numeric (≈) value, when it differs from the exact one. */
  approx?: string;
  /** Real solutions (Solve), in engine syntax. */
  roots?: string[];
  /** One map per solution of a system. */
  systemRoots?: Record<string, string>[];
  bool?: boolean;
  /** An expression the Graphing app can draw, when the result can be drawn. */
  graph?: string;
  error?: string;
  errorCode?: string;
}

/** The message the app shows for a CAS error, in the requested language. */
function casError(r: CasResult, lang: Lang): string {
  if (r.errCode) {
    const text = translate(lang, `cas.err.${r.errCode}`);
    return text.replace('{0}', r.arg ?? '');
  }
  return r.error ?? translate(lang, 'cas.err.engine');
}

function toRow(input: string, r: CasResult, lang: Lang): CasRow {
  const row: CasRow = { input, kind: r.kind };
  if (r.kind === 'error') {
    row.error = casError(r, lang);
    if (r.errCode) row.errorCode = r.errCode;
    return row;
  }
  if (r.text !== undefined) row.result = r.text;
  if (r.tex !== undefined) row.tex = r.tex;
  if (r.approxText !== undefined && r.approxText !== r.text) row.approx = r.approxText;
  if (r.roots) row.roots = r.roots;
  if (r.systemRoots) row.systemRoots = r.systemRoots;
  if (r.bool !== undefined) row.bool = r.bool;
  if (r.graph !== undefined) row.graph = r.graph;
  return row;
}

export interface CasArgs { inputs: string[]; lang?: Lang; digits?: number; significant?: boolean; precise?: boolean }

/**
 * Evaluate CAS rows top to bottom, as in the app's CAS notebook: `$1` is row 1's result, `$` the row above,
 * and `f(x) := …` defines a function for the rows below.
 */
export function runCas(a: CasArgs): CasRow[] {
  const opts: CasOpts = { digits: a.digits, sig: a.significant, precise: a.precise };
  return casRows(a.inputs, opts).map((r, i) => toRow(a.inputs[i], r, a.lang ?? 'en'));
}

export interface EvalArgs { inputs: string[]; angle?: AngleUnit; digits?: number; significant?: boolean; lang?: Lang }

export interface EvalRow {
  input: string;
  kind: string;
  /** Name the row defines (a = 5, f(x) = …). */
  name?: string;
  value?: number;
  values?: number[];
  display?: string;
  /** Exact form (fractions, √, π) when it differs from the decimal one. */
  exact?: string;
  /** Statistics lines (mean, median, …): the label in the requested language and the value as the app shows it. */
  stats?: { label: string; value: string }[];
  error?: string;
}

/** Numeric evaluation with the Scientific calculator: rows in order, `ans` is the last result. */
export function runEvaluate(a: EvalArgs): EvalRow[] {
  const lang = a.lang ?? 'en';
  const { results } = sciRows(a.inputs.map((input) => ({ input })), { angle: a.angle, digits: a.digits, sigFigs: a.significant });
  return results.map((r, i) => {
    const row: EvalRow = { input: a.inputs[i], kind: r.kind };
    if (r.kind === 'error') {
      const known = r.errCode ? translate(lang, `sci.err.${r.errCode}`) : '';
      row.error = known && known !== `sci.err.${r.errCode}` ? known.replace('{0}', r.symbol ?? '') : r.error;
      return row;
    }
    if (r.name) row.name = r.name;
    if (r.value !== undefined) row.value = r.value;
    if (r.values) row.values = r.values;
    if (r.display !== undefined) row.display = r.display;
    if (r.exact !== undefined) row.exact = r.exact;
    if (r.lines) {
      // shown as in the app's statistics table: exact when the value has a simple exact form, else rounded
      const f = (v: number) => (Number.isNaN(v) ? '—' : toExact(v)?.text ?? fmt(v, a.digits ?? 4, a.significant ?? false));
      row.stats = r.lines.map((l) => ({ label: translate(lang, `sci.stat.${l.id}`), value: f(l.value) }));
    }
    return row;
  });
}
