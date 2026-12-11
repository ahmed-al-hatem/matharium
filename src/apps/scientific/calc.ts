import type { MathNode } from 'mathjs';
import { compileFn, freeSymbols, math, parseExpr, setAngleUnit, UndefinedSymbolError, type AngleUnit, type Scope } from '../../math/compile';
import { asList, normalize, splitArgs } from '../../math/parser';
import { fmt } from '../../math/solve';
import { toExact } from '../../math/exact';
import { STAT_COMMANDS, stats1, stats2, type StatLine } from './stats2';

/**
 * The scientific calculator's evaluator. Rows run top to bottom with one scope, so a variable may be
 * redefined further down and `ans` is the result of the row above. Editing a row re-runs every row.
 */

export interface RowInput { input: string; rnd?: number[] }
export interface EvalOpts { angle?: AngleUnit; digits?: number; sigFigs?: boolean }

/** Error codes the UI translates (`sci.err.<code>`); anything else is shown as the engine's message. */
export type ErrCode = 'empty' | 'noAns' | 'nan' | 'list' | 'reserved' | 'args' | 'undef' | 'unknownFn';

export interface RowResult {
  kind: 'empty' | 'number' | 'list' | 'function' | 'stats' | 'error';
  /** Name the row defines (a = 5, f(x) = …). */
  name?: string;
  value?: number;
  values?: number[];
  /** Decimal text. */
  display?: string;
  /** Exact text (fractions, √, π), only when it differs from display. */
  exact?: string;
  lines?: StatLine[];
  error?: string;
  errCode?: ErrCode;
  /** The unknown name of an 'undef' / 'unknownFn' error. */
  symbol?: string;
  /** The random numbers this row drew (kept with the row so other edits do not reshuffle it). */
  rnd?: number[];
}

class CalcError extends Error {
  constructor(public code: ErrCode, msg: string = code) { super(msg); }
}

const RESERVED = new Set(['ans', 'pi', 'e', 'E', 'PI', 'tau', 'phi', 'Infinity', 'infinity', 'true', 'false']);
const DEF = /^([A-Za-z][A-Za-z0-9_]*)\s*(?:\(\s*([A-Za-z](?:\s*,\s*[A-Za-z])*)\s*\))?\s*=(?!=)\s*([\s\S]+)$/;

/** Integer factorial (exact up to 170!), gamma elsewhere through mathjs. */
function factorial(n: number): number {
  if (Number.isInteger(n) && n >= 0) {
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  return math.gamma(n + 1) as number;
}

function nPr(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) return NaN;
  let out = 1;
  for (let i = 0; i < r; i++) out *= n - i;
  return out;
}

function nCr(n: number, r: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) return NaN;
  r = Math.min(r, n - r);
  let out = 1;
  for (let i = 1; i <= r; i++) out = (out * (n - r + i)) / i;
  return Math.round(out);
}

/** √16, √x and √sin(90) mean √(16), √(x) and √(sin(90)): wrap the operand that follows a bare √. */
function rootOperands(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    out += s[i];
    if (s[i] !== '√') continue;
    let j = i + 1;
    while (s[j] === ' ') j++;
    if (s[j] === '(' || j >= s.length) continue;
    const m = /^(?:\d+\.?\d*|\.\d+|[A-Za-zπ]\w*)/.exec(s.slice(j));
    if (!m) continue;
    let end = j + m[0].length;
    if (/[A-Za-z]/.test(m[0][0]) && s[end] === '(') {
      for (let depth = 0; end < s.length; end++) {
        if (s[end] === '(') depth++;
        else if (s[end] === ')' && --depth === 0) { end++; break; }
      }
    }
    out += `(${s.slice(j, end)})`;
    i = end - 1;
  }
  return out;
}

/** Calculator spellings that the shared normalize() does not know. */
export function preNormalize(src: string, angle: AngleUnit): string {
  let s = src
    .replace(/log₁₀/g, 'log10')
    .replace(/⁻¹/g, '^(-1)')
    .replace(/\|([^|]+)\|/g, 'abs($1)');
  s = rootOperands(s);
  // in degrees a number already is in degrees: 30° means 30, not 30·π/180 degrees
  if (angle === 'deg') s = s.replace(/°/g, '');
  return normalize(s);
}

/** `5!` → fact(5), so factorials of whole numbers are exact (the shared compiler uses gamma). */
function exactFactorials(node: MathNode): MathNode {
  return node.transform((n: any) => {
    if (n.isOperatorNode && n.op === '!' && n.args.length === 1) {
      return new math.FunctionNode(new math.SymbolNode('fact'), [exactFactorials(n.args[0])]) as MathNode;
    }
    return n;
  });
}

interface Ctx {
  scope: Scope;
  lists: Map<string, number[]>;
  opts: Required<EvalOpts>;
  /** Random numbers for the current row: replayed from `rnd`, new ones appended. */
  rnd: number[];
  rndAt: number;
}

function baseScope(ctx: Ctx): Scope {
  const random = () => {
    if (ctx.rndAt >= ctx.rnd.length) ctx.rnd.push(Math.random());
    return ctx.rnd[ctx.rndAt++];
  };
  return {
    fact: factorial,
    factorial,
    nCr, nPr, C: nCr, P: nPr,
    random, rand: random,
    randInt: (a: number, b: number) => { const lo = Math.ceil(Math.min(a, b)), hi = Math.floor(Math.max(a, b)); return lo + Math.floor(random() * (hi - lo + 1)); },
    cbrt: Math.cbrt,
    log10: Math.log10,
    log2: Math.log2,
    exp: Math.exp,
  };
}

const fmtOf = (o: Required<EvalOpts>) => (v: number) => fmt(v, o.digits, o.sigFigs);

function numberResult(value: number, o: Required<EvalOpts>, name?: string): RowResult {
  if (Number.isNaN(value)) throw new CalcError('nan', 'Not a real number');
  const display = fmtOf(o)(value);
  const ex = toExact(value)?.text;
  return { kind: 'number', name, value, display, exact: ex && ex !== display ? ex : undefined };
}

const listText = (xs: number[], f: (v: number) => string) => `{${xs.map(f).join(', ')}}`;

function listResult(values: number[], o: Required<EvalOpts>, name?: string): RowResult {
  const f = fmtOf(o);
  const display = listText(values, f);
  const ex = listText(values, (v) => toExact(v)?.text ?? f(v));
  return { kind: 'list', name, values, display, exact: ex !== display ? ex : undefined };
}

/** A number from an expression in the current scope (no free variables). */
function evalNumber(src: string, ctx: Ctx): number {
  const node = exactFactorials(parseExpr(src, ctx.scope));
  const free = [...freeSymbols(node)].filter((s) => !(s in ctx.scope));
  if (free.length) {
    if (free[0] === 'ans') throw new CalcError('noAns', 'No previous result');
    if (ctx.lists.has(free[0])) throw new CalcError('list', `${free[0]} is a list`);
    throw new UndefinedSymbolError(free[0]);
  }
  return compileFn(node, [], ctx.scope)();
}

/** Numbers of a list argument: {1, 2, 3}, a list variable, or ans holding a list. */
function evalList(src: string, ctx: Ctx): number[] {
  const s = src.trim();
  const items = asList(s);
  if (items) return items.map((i) => evalNumber(i, ctx));
  const named = ctx.lists.get(s);
  if (named) return named;
  if (/^[A-Za-z]\w*$/.test(s)) throw s === 'ans' ? new CalcError('noAns', 'No previous result') : new UndefinedSymbolError(s);
  throw new CalcError('args', `Expected a list: ${s}`);
}

/** Stats commands (any capitalisation): Mean({…}), Stats1(L), Stats2({…}, {…}), … */
function statCommand(body: string, ctx: Ctx): RowResult | null {
  const m = /^([A-Za-z]\w*)\s*\(/.exec(body);
  if (!m) return null;
  const key = m[1].toLowerCase();
  const def = STAT_COMMANDS[key];
  if (!def) return null;
  // the opening bracket must close at the very end: Mean(L) + 1 is an expression, not a command
  let depth = 0, close = -1;
  for (let i = m[0].length - 1; i < body.length; i++) {
    if ('([{'.includes(body[i])) depth++;
    else if (')]}'.includes(body[i]) && --depth === 0) { close = i; break; }
  }
  if (close !== body.length - 1) return null;
  const inner = body.slice(m[0].length, -1).trim();
  const A = inner ? splitArgs(inner) : [];
  if (def === 'stats1') {
    if (A.length !== 1) throw new CalcError('args', 'Stats1 needs one list');
    return { kind: 'stats', lines: stats1(evalList(A[0], ctx)) };
  }
  if (def === 'stats2') {
    if (A.length !== 2) throw new CalcError('args', 'Stats2 needs two lists');
    return { kind: 'stats', lines: stats2(evalList(A[0], ctx), evalList(A[1], ctx)) };
  }
  if (!A.length) throw new CalcError('args', `${m[1]} needs a list`);
  const xs = A.length > 1 ? A.map((a) => evalNumber(a, ctx)) : evalList(A[0], ctx);
  return numberResult(def(xs), ctx.opts);
}

function evalRow(raw: string, ctx: Ctx): RowResult {
  const src = preNormalize(raw, ctx.opts.angle);
  if (!src) return { kind: 'empty' };
  const def = DEF.exec(src);
  const name = def?.[1];
  const params = def?.[2]?.split(',').map((p) => p.trim());
  const body = def ? def[3].trim() : src;
  if (name && RESERVED.has(name)) throw new CalcError('reserved', `${name} cannot be redefined`);
  if (name) { delete ctx.scope[name]; ctx.lists.delete(name); }

  if (params) {
    const node = exactFactorials(parseExpr(body, ctx.scope, params));
    const extra = [...freeSymbols(node)].filter((s) => !params.includes(s) && !(s in ctx.scope));
    if (extra.length) throw new UndefinedSymbolError(extra[0]);
    ctx.scope[name!] = compileFn(node, params, ctx.scope);
    return { kind: 'function', name, display: `${name}(${params.join(', ')})` };
  }

  const stat = statCommand(body, ctx);
  if (stat) {
    if (name && stat.kind === 'number') ctx.scope[name] = stat.value;
    return { ...stat, name: stat.kind === 'number' ? name : undefined };
  }

  const items = asList(body);
  if (items) {
    const values = items.map((i) => evalNumber(i, ctx));
    if (name) ctx.lists.set(name, values);
    return listResult(values, ctx.opts, name);
  }

  if (/^[A-Za-z]\w*$/.test(body) && ctx.lists.has(body)) {
    const values = ctx.lists.get(body)!;
    if (name) ctx.lists.set(name, values);
    return listResult(values, ctx.opts, name);
  }

  const value = evalNumber(body, ctx);
  const out = numberResult(value, ctx.opts, name);
  if (name) ctx.scope[name] = value;
  return out;
}

function errorResult(e: unknown): RowResult {
  if (e instanceof CalcError) return { kind: 'error', error: e.message, errCode: e.code };
  if (e instanceof UndefinedSymbolError) return { kind: 'error', error: e.message, errCode: e.isFunction ? 'unknownFn' : 'undef', symbol: e.symbol };
  return { kind: 'error', error: (e as Error).message || 'Invalid input' };
}

export interface Evaluation { results: RowResult[]; scope: Scope }

/** Evaluate every row in order. */
export function evaluateRows(rows: RowInput[], opts: EvalOpts = {}): Evaluation {
  const o: Required<EvalOpts> = { angle: opts.angle ?? 'rad', digits: opts.digits ?? 4, sigFigs: opts.sigFigs ?? false };
  setAngleUnit(o.angle);
  const ctx: Ctx = { scope: {}, lists: new Map(), opts: o, rnd: [], rndAt: 0 };
  Object.assign(ctx.scope, baseScope(ctx));
  const results = rows.map((row) => {
    ctx.rnd = [...(row.rnd ?? [])];
    ctx.rndAt = 0;
    let r: RowResult;
    try {
      r = evalRow(row.input, ctx);
    } catch (e) {
      r = errorResult(e);
    }
    if (ctx.rndAt) r.rnd = ctx.rnd.slice(0, ctx.rndAt);
    // ans follows the last row that gave a number or a list
    if (r.kind === 'number') { ctx.scope.ans = r.value; ctx.lists.delete('ans'); }
    else if (r.kind === 'list') { ctx.lists.set('ans', r.values!); delete ctx.scope.ans; }
    return r;
  });
  return { results, scope: ctx.scope };
}

export interface TableRow { x: number; y: number }

/**
 * Values of a function for x = start, start + step, … (count rows). `src` is an expression in x or the
 * name of a function defined in the calculator rows (scope).
 */
export function tableValues(src: string, start: number, step: number, count: number, scope: Scope = {}, angle: AngleUnit = 'rad'): TableRow[] {
  if (!Number.isFinite(start) || !Number.isFinite(step) || step === 0) throw new CalcError('args', 'Step must be a non-zero number');
  const n = Math.max(1, Math.min(200, Math.floor(count) || 1));
  setAngleUnit(angle);
  const s = preNormalize(src, angle).replace(/^\s*(?:y|[A-Za-z]\w*\(x\))\s*=\s*/, '');
  if (!s) throw new CalcError('empty', 'Empty input');
  let f: (x: number) => number;
  if (/^[A-Za-z]\w*$/.test(s) && typeof scope[s] === 'function') f = scope[s] as (x: number) => number;
  else {
    const local: Scope = { ...scope };
    delete local.x;
    const node = exactFactorials(parseExpr(s, local));
    const extra = [...freeSymbols(node)].filter((v) => v !== 'x' && !(v in local));
    if (extra.length) throw new UndefinedSymbolError(extra[0]);
    f = compileFn(node, ['x'], local);
  }
  return Array.from({ length: n }, (_, i) => {
    const x = Number((start + i * step).toPrecision(12));
    return { x, y: f(x) };
  });
}

// ---------- export ----------

export interface ExportRow { input: string; result: string }

/** "1) input = result" lines. */
export function exportText(rows: ExportRow[]): string {
  return rows.map((r, i) => `${i + 1}) ${r.input}${r.result ? `  →  ${r.result}` : ''}`).join('\n') + '\n';
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function exportCsv(rows: ExportRow[]): string {
  return ['#,input,result', ...rows.map((r, i) => [String(i + 1), r.input, r.result].map(csvCell).join(','))].join('\r\n') + '\r\n';
}
