import { evaluateAll } from '../engine';
import { math } from '../compile';
import { asCommand, splitDefinition } from '../parser';
import { evaluateRows, type CasResult } from '../../apps/cas/engine';
import type { MObj, Resolved } from '../types';
import type { GoldenCase, GoldenExpect } from './types';

/**
 * Runs golden cases through the real engines and lists what does not match. Used by golden.test.ts; nothing in
 * the app imports it.
 */

const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

/**
 * Text as compared: no spaces, an ASCII minus, x² as x^2, and no multiplication signs (2·x, 2 * x and 2x are the
 * same answer); everything else, including the order of terms, must match.
 */
export function normalizeText(s: string): string {
  return s
    .replace(/\s+/g, '')
    .replace(/[−–]/g, '-')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${[...m].map((d) => SUP[d]).join('')}`)
    .replace(/[*·⋅]/g, '');
}

const DEFAULT_AT = [-1.7, -0.6, 0.3, 1.1, 2.4];

/** The input's argument count, for checking it against the syntax a case claims to cover. */
export function argCount(input: string): number | null {
  const cmd = asCommand(input.trim());
  return cmd ? cmd.args.length : null;
}

/** What a case produced, in a form both apps share. */
interface Outcome {
  error?: string;
  display?: string;
  exact?: string;
  approx?: string;
  tex?: string;
  steps?: boolean;
  /** Graphing: the value object; CAS: the whole result. */
  obj?: Record<string, any>;
  /** The result as a function of the case's variables, when it is one. */
  fn?: (...xs: number[]) => number;
  fxy?: (x: number, y: number) => number;
  pts?: number[][];
}

let seq = 0;

function runGraphing(k: GoldenCase): Outcome {
  const objs: MObj[] = [...(k.setup ?? []), k.input].map((input, i, all) => {
    const name = splitDefinition(input).name ?? (i === all.length - 1 ? 'r' : `s${i}`);
    return { id: `g${seq++}`, name, input, color: '#000', visible: true };
  });
  const r: Resolved = evaluateAll(objs, k.opts?.digits ?? 4, {}, { angle: k.opts?.angle ?? 'rad' }).slice(-1)[0];
  if (r.err || r.error) return { error: r.err?.code ?? r.error };
  const v = r.value as Record<string, any>;
  const out: Outcome = { display: r.display, exact: r.exact, tex: r.tex, steps: !!r.steps?.()?.length, obj: v };
  if (typeof v.f === 'function' && v.type !== 'surface') out.fn = v.f;
  if (v.type === 'slopefield') out.fxy = v.F;
  out.pts = samplePoints(v);
  return out;
}

/** Points of a value: its points, or samples along a curve or surface (for `implicit` and `pts`). */
function samplePoints(v: Record<string, any>): number[][] | undefined {
  const xy = (p: Record<string, number>) => (p.z === undefined ? [p.x, p.y] : [p.x, p.y, p.z]);
  if (Array.isArray(v.pts)) return v.pts.map(xy);
  if (v.p && typeof v.p.x === 'number') return [xy(v.p)];
  const ts = (a: number, b: number) => Array.from({ length: 13 }, (_, i) => a + ((b - a) * i) / 12);
  if (v.type === 'curve') return ts(v.t0, v.t1).map((t) => [v.fx(t), v.fy(t)]);
  if (v.type === 'curve3d') return ts(v.t0, v.t1).map((t) => [v.fx(t), v.fy(t), v.fz(t)]);
  if (v.type === 'psurface') return ts(v.u0, v.u1).flatMap((u) => ts(v.v0, v.v1).map((w) => [v.fx(u, w), v.fy(u, w), v.fz(u, w)]));
  return undefined;
}

function runCas(k: GoldenCase): Outcome {
  const rows = evaluateRows([...(k.setup ?? []), k.input], { digits: k.opts?.digits ?? 6 });
  const r: CasResult = rows[rows.length - 1];
  if (r.kind === 'error') return { error: r.errCode };
  const vars = k.expect.vars ?? ['x'];
  const out: Outcome = { display: r.text, approx: r.approxText, tex: r.tex, steps: !!r.steps, obj: r as unknown as Record<string, any> };
  if (r.ref !== undefined) {
    const code = math.compile(r.ref);
    out.fn = (...xs: number[]) => {
      try { const y = code.evaluate(Object.fromEntries(vars.map((n, i) => [n, xs[i]]))); return typeof y === 'number' ? y : NaN; } catch { return NaN; }
    };
  }
  return out;
}

const oneOf = (want: string | string[]) => (Array.isArray(want) ? want : [want]);
const close = (a: number, b: number, tol: number) =>
  (!Number.isFinite(b) ? !Number.isFinite(a) : Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));

/** a matches the partial description b (numbers within tol). */
function matches(a: unknown, b: unknown, tol: number): boolean {
  if (typeof b === 'number') return typeof a === 'number' && close(a, b, tol);
  if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length && b.every((x, i) => matches(a[i], x, tol));
  if (b && typeof b === 'object') {
    return !!a && typeof a === 'object' && Object.entries(b).every(([key, x]) => matches((a as Record<string, unknown>)[key], x, tol));
  }
  return a === b;
}

function evalExpr(src: string, scope: Record<string, number>): number {
  const y = math.evaluate(src, scope);
  return typeof y === 'number' ? y : NaN;
}

/** Everything about the outcome that does not match the case; empty when it is right. */
export function check(k: GoldenCase): string[] {
  let o: Outcome;
  try { o = k.app === 'cas' ? runCas(k) : runGraphing(k); } catch (e) { return [`threw: ${(e as Error).message}`]; }
  const x: GoldenExpect = k.expect;
  const bad: string[] = [];
  const tol = x.tol ?? 1e-9;
  if (x.error !== undefined) {
    if (o.error !== x.error) bad.push(`error: want ${x.error}, got ${o.error ?? `no error (${o.display})`}`);
    return bad;
  }
  if (o.error) return [`error ${o.error}`];
  const n = (s: string | undefined) => (s === undefined ? undefined : normalizeText(s));
  if (x.display !== undefined && !oneOf(x.display).some((w) => n(w) === n(o.display))) bad.push(`display: want ${oneOf(x.display).join(' | ')}, got ${o.display}`);
  for (const piece of x.displayHas ?? []) if (!n(o.display)?.includes(n(piece)!)) bad.push(`display lacks "${piece}": ${o.display?.slice(0, 200)}`);
  for (const piece of x.displayLacks ?? []) if (n(o.display)?.includes(n(piece)!)) bad.push(`display has "${piece}": ${o.display?.slice(0, 200)}`);
  if (x.exact === null) {
    if (o.exact !== undefined && o.exact !== o.display) bad.push(`exact: want none, got ${o.exact}`);
  } else if (x.exact !== undefined && !oneOf(x.exact).some((w) => n(w) === n(o.exact ?? o.display))) {
    bad.push(`exact: want ${oneOf(x.exact).join(' | ')}, got ${o.exact ?? o.display}`);
  }
  if (x.approx !== undefined && !oneOf(x.approx).some((w) => n(w) === n(o.approx))) bad.push(`approx: want ${oneOf(x.approx).join(' | ')}, got ${o.approx}`);
  if (x.value !== undefined) {
    const v = o.obj?.value;
    if (typeof v !== 'number' || !close(v, x.value, tol)) bad.push(`value: want ${x.value}, got ${v}`);
  }
  const at = x.at ?? DEFAULT_AT;
  const vars = x.vars ?? ['x'];
  if (x.fn !== undefined) {
    if (!o.fn) bad.push('fn: the result is not a function');
    else for (const t of at) {
      const want = evalExpr(x.fn, Object.fromEntries(vars.map((v) => [v, t]))), got = o.fn(...vars.map(() => t));
      if (!close(got, want, tol)) { bad.push(`fn at ${t}: want ${want}, got ${got}`); break; }
    }
  }
  if (x.deriv !== undefined) {
    if (!o.fn) bad.push('deriv: the result is not a function');
    else for (const t of at) {
      const h = 1e-4;
      const d = (o.fn(...vars.map(() => t + h)) - o.fn(...vars.map(() => t - h))) / (2 * h);
      const want = evalExpr(x.deriv, Object.fromEntries(vars.map((v) => [v, t])));
      if (!close(d, want, Math.max(tol, 1e-6))) { bad.push(`deriv at ${t}: want ${want}, got ${d}`); break; }
    }
  }
  if (x.fxy !== undefined) {
    if (!o.fxy) bad.push('fxy: the result is not a function of x and y');
    else for (const [p, q] of [[0.5, -1], [2, 1.5], [-1.2, 0.7]]) {
      if (!close(o.fxy(p, q), evalExpr(x.fxy, { x: p, y: q }), tol)) { bad.push(`fxy at (${p}, ${q})`); break; }
    }
  }
  if (x.pts !== undefined) {
    const got = o.pts ?? [];
    if (got.length !== x.pts.length || !x.pts.every((p, i) => p.every((c, j) => close(got[i][j], c, Math.max(tol, 1e-7))))) {
      bad.push(`pts: want ${JSON.stringify(x.pts)}, got ${JSON.stringify(got.slice(0, 12))}`);
    }
  }
  if (x.implicit !== undefined) {
    const got = (o.pts ?? []).filter((p) => p.every(Number.isFinite));
    if (got.length < 3) bad.push('implicit: fewer than 3 points to check');
    const off = got.find((p) => Math.abs(evalExpr(x.implicit!, { x: p[0], y: p[1], z: p[2] ?? 0 })) > Math.max(tol, 1e-6));
    if (off) bad.push(`implicit: ${JSON.stringify(off)} is not on ${x.implicit} = 0`);
  }
  if (x.match !== undefined && !matches(o.obj, x.match, tol)) bad.push(`match: want ${JSON.stringify(x.match)}`);
  if (x.steps && !o.steps) bad.push('steps: none offered');
  for (const piece of x.texHas ?? []) if (!o.tex?.includes(piece)) bad.push(`tex lacks ${piece}: ${o.tex}`);
  for (const piece of x.texLacks ?? []) if (o.tex?.includes(piece)) bad.push(`tex has ${piece}: ${o.tex}`);
  return bad;
}
