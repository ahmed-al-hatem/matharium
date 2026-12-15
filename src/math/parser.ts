import type { RelOp } from './types';
import { COMMAND_BY_ARABIC, COMMAND_TABLE, commandCategory } from './commands';
import { AR_LETTER, arabicMathTracked } from './arabic';
import { concat, replace, slice, track, trim, type Tracked } from './tracked';

/** Convert keyboard / pretty symbols into parser-friendly ASCII. Quoted strings are left as typed. */
export function normalize(s: string): string {
  return normalizeTracked(s).text;
}

/** normalize, remembering where each character came from in `s` (so errors can point at what was typed). */
export function normalizeTracked(s: string): Tracked {
  const t = track(s), parts: Tracked[] = [];
  let last = 0;
  for (const m of s.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
    parts.push(normalizeExpr(slice(t, last, m.index)), slice(t, m.index!, m.index! + m[0].length));
    last = m.index! + m[0].length;
  }
  parts.push(normalizeExpr(slice(t, last)));
  return trim(concat(parts, s.length));
}

/** An Arabic command name used as a command: a whole word followed by "(", e.g. حل( → Solve(. */
const ALIAS_RE = new RegExp(
  `(^|[^${AR_LETTER}])(${[...COMMAND_BY_ARABIC.keys()].sort((a, b) => b.length - a.length).join('|')})(?=\\s*\\()`, 'g');

/**
 * √16, √x, √f(x) and 2√x mean √(16), √(x), √(f(x)) and 2√(x): a bare √ takes the one number, name or
 * call that follows it (√2x is √(2)·x). √(…) is left as typed. The Scientific app reads √ the same way.
 */
export function rootOperands(s: string): string {
  return rootOperandsTracked(track(s)).text;
}

function rootOperandsTracked(t: Tracked): Tracked {
  const s = t.text, parts: Tracked[] = [];
  let last = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '√') continue;
    let j = i + 1;
    while (s[j] === ' ') j++;
    if (s[j] === '(' || j >= s.length) continue;
    const m = /^(?:\d+\.?\d*|\.\d+|[A-Za-zπθ]\w*)/.exec(s.slice(j));
    if (!m) continue;
    let end = j + m[0].length;
    if (/[A-Za-z]/.test(m[0][0]) && s[end] === '(') {
      for (let depth = 0; end < s.length; end++) {
        if (s[end] === '(') depth++;
        else if (s[end] === ')' && --depth === 0) { end++; break; }
      }
    }
    // the spaces after √ are dropped; the added brackets point at the operand and at what follows it
    parts.push(slice(t, last, i + 1), { text: '(', at: [t.at[j]], end: t.end }, slice(t, j, end),
      { text: ')', at: [end < s.length ? t.at[end] : t.end], end: t.end });
    last = end;
    i = end - 1;
  }
  if (!parts.length) return t;
  parts.push(slice(t, last));
  return concat(parts, t.end);
}

/** Keyboard and pretty symbols → what mathjs reads. */
const SYMBOLS: [RegExp, string][] = [
  [/π/g, 'pi'],
  [/[×·⋅∙]/g, '*'],
  [/÷/g, '/'],
  [/[−–]/g, '-'],
  [/²/g, '^2'],
  [/³/g, '^3'],
  [/√/g, 'sqrt'],
  [/≤/g, '<='],
  [/≥/g, '>='],
  [/≠/g, '!='],
  [/θ/g, 'theta'],
  [/∞/g, 'Infinity'],
  [/°/g, '*(pi/180)'],
  [/\barcsin\b/g, 'asin'],
  [/\barccos\b/g, 'acos'],
  [/\barctan\b/g, 'atan'],
];

function normalizeExpr(t: Tracked): Tracked {
  t = arabicMathTracked(replace(t, /[⁦-⁩]/g, ''));
  t = rootOperandsTracked(replace(t, ALIAS_RE, (_m, pre: string, a: string) => pre + COMMAND_BY_ARABIC.get(a)));
  for (const [re, rep] of SYMBOLS) t = replace(t, re, rep);
  return trim(t);
}

const OPEN = '([{';
const CLOSE = ')]}';

/** Walk `s` calling `fn(ch, i, depth)` for every character outside string literals. */
function scan(s: string, fn: (ch: string, i: number, depth: number) => boolean | void) {
  let depth = 0, inStr = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (OPEN.includes(ch)) depth++;
    else if (CLOSE.includes(ch)) depth--;
    if (fn(ch, i, depth)) return;
  }
}

/** Split on top-level commas (outside any brackets). */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let start = 0;
  scan(s, (ch, i, depth) => { if (ch === ',' && depth === 0) { out.push(s.slice(start, i).trim()); start = i + 1; } });
  const last = s.slice(start).trim();
  if (last || out.length) out.push(last);
  return out;
}

/** True when the bracket opened at index 0 closes at the last character. */
function wrapped(s: string, open: string, close: string): boolean {
  if (s[0] !== open || s[s.length - 1] !== close) return false;
  let ok = true;
  scan(s, (_ch, i, depth) => { if (depth === 0 && i < s.length - 1) return !(ok = false); });
  return ok;
}

/** "(a, b)" or "(a, b, c)" → coordinate strings. */
export function asTuple(s: string): string[] | null {
  s = s.trim();
  if (!wrapped(s, '(', ')')) return null;
  const parts = splitArgs(s.slice(1, -1));
  return parts.length === 2 || parts.length === 3 ? parts : null;
}

/** Polar point "(r; θ)" → [r, θ] strings. */
export function asPolar(s: string): [string, string] | null {
  s = s.trim();
  if (!wrapped(s, '(', ')')) return null;
  const inner = s.slice(1, -1);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    if (OPEN.includes(inner[i])) depth++;
    else if (CLOSE.includes(inner[i])) depth--;
    else if (inner[i] === ';' && depth === 0) {
      const r = inner.slice(0, i).trim(), th = inner.slice(i + 1).trim();
      return r && th && !th.includes(';') ? [r, th] : null;
    }
  }
  return null;
}

/** "r = f(θ)" (θ is normalized to theta) → the right-hand side. */
export function asPolarCurve(s: string): string | null {
  const m = /^r\s*=(?!=)\s*([\s\S]+)$/.exec(s.trim());
  return m && /(^|[^A-Za-z_])theta(?![A-Za-z_0-9])/.test(m[1]) && !/[<>]|[^<>!=]=[^=]/.test(m[1]) ? m[1].trim() : null;
}

export function asList(s: string): string[] | null {
  s = s.trim();
  if (!wrapped(s, '{', '}')) return null;
  const inner = s.slice(1, -1).trim();
  return inner ? splitArgs(inner) : [];
}

export function asCommand(s: string): { name: string; args: string[] } | null {
  s = s.trim();
  const m = /^([A-Z][A-Za-z]*)\s*\(/.exec(s);
  if (!m) return null;
  const rest = s.slice(m[0].length - 1);
  if (!wrapped(rest, '(', ')')) return null;
  return { name: m[1], args: splitArgs(rest.slice(1, -1)) };
}

/** Find a top-level relational operator. */
export function splitRelation(s: string): { lhs: string; op: RelOp; rhs: string } | null {
  let out: { lhs: string; op: RelOp; rhs: string } | null = null;
  let skip = -1;
  scan(s, (ch, i, depth) => {
    if (depth !== 0 || i <= skip) return;
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=') { out = { lhs: s.slice(0, i).trim(), op: two, rhs: s.slice(i + 2).trim() }; return true; }
    if (two === '==' || two === '!=') { skip = i + 1; return; }
    if (ch === '<' || ch === '>' || ch === '=') {
      if (s[i - 1] === '!' || s[i - 1] === '=') return;
      out = { lhs: s.slice(0, i).trim(), op: ch as RelOp, rhs: s.slice(i + 1).trim() };
      return true;
    }
  });
  return out;
}

export interface Definition { name?: string; params?: string[]; body: string }

const DEF_RE = /^([A-Za-z][A-Za-z0-9_]*)\s*(?:\(\s*([A-Za-z](?:\s*,\s*[A-Za-z])*)\s*\))?\s*(?::=|:|=(?!=))\s*([\s\S]+)$/;

/** Split "name = body", "f(x) = body", "eq1: body". "y = …"/"x = …"/"z = …" stay equations. */
export function splitDefinition(input: string): Definition {
  const s = normalize(input);
  const m = DEF_RE.exec(s);
  if (!m) return { body: s };
  const [, name, params, body] = m;
  if (!params && ['x', 'y', 'z'].includes(name)) return { body: s };
  if (!params && asPolarCurve(s)) return { body: s };
  // `a(x+1)=3`-style equations would also match – only accept param lists of single letters.
  return { name, params: params ? params.split(',').map((p) => p.trim()) : undefined, body: body.trim() };
}

export type Category = 'point' | 'function' | 'number' | 'equation' | 'list' | 'path' | 'surface' | 'text' | 'label' | 'stroke' | 'arrow';

export const COMMANDS = COMMAND_TABLE.map((c) => c.name);

/** Rough category used for auto-naming before evaluation. */
export function categorize(input: string): Category {
  const d = splitDefinition(input);
  const body = d.body;
  if (d.params) return d.params.length === 1 ? 'function' : 'surface';
  const cmd = asCommand(body);
  if (cmd) {
    return commandCategory(cmd.name, cmd.args) ?? 'text';
  }
  const tup = asTuple(body);
  if (tup) return tup.length === 3 ? 'surface' : 'point';
  if (asPolar(body)) return 'point';
  if (asPolarCurve(body)) return 'path';
  if (asList(body)) return 'list';
  const rel = splitRelation(body);
  if (rel) {
    if (rel.lhs === 'y' && !/\by\b/.test(rel.rhs)) return 'function';
    if (rel.lhs === 'z' || /\bz\b/.test(body)) return 'surface';
    return 'equation';
  }
  const hasX = /(^|[^A-Za-z_])x([^A-Za-z_(]|$)/.test(body) || /\b[xyz]{2,}\b/.test(body);
  const hasY = /(^|[^A-Za-z_])y([^A-Za-z_(]|$)/.test(body);
  if (hasX && hasY) return 'surface';
  if (hasX || /(^|[^A-Za-z_])t([^A-Za-z_(]|$)/.test(body)) return 'function';
  return 'number';
}
