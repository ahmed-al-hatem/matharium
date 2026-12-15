/**
 * The live preview under an input: how Matharium reads what is being typed, as LaTeX for KaTeX and as plain text
 * for screen readers. It only parses (nothing is evaluated, no object is looked up), so it is cheap enough to run
 * while typing, and an undefined name still previews. Input that cannot be read yet gives an engine error code
 * (src/math/errors.ts), shown as a gentle hint in the UI language; unclosed brackets are closed for the preview.
 */
import { parseExpr, texName, toTex, toText } from './compile';
import { describeError, MathError, type EngineErr } from './errors';
import { asCommand, asList, asPolar, asTuple, normalize, splitDefinition, splitRelation } from './parser';

export type Preview =
  | { kind: 'empty' }
  /** Read as `tex` (plain text `text`). */
  | { kind: 'ok'; tex: string; text: string }
  /** Not readable yet: `err` says why; `tex`/`text` when it reads once the missing brackets are closed. */
  | { kind: 'incomplete'; err: EngineErr; tex?: string; text?: string };

/** Longer input gets no preview (a pasted wall of text should not be typeset on every keystroke). */
export const PREVIEW_MAX_LENGTH = 600;

const REL_TEX = { '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge' } as const;
const REL_TEXT = { '=': '=', '<': '<', '>': '>', '<=': '≤', '>=': '≥' } as const;
const STRING = /^"((?:[^"\\]|\\.)*)"$/;

const TEXT_ESCAPES: Record<string, string> = { '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' };
/** Text for \\text{…}: the characters TeX would read as commands are escaped. */
const texEscape = (s: string) => s.replace(/[\\^~#$%&_{}]/g, (c) => TEXT_ESCAPES[c] ?? `\\${c}`);

/** f'(x) is parsed as f_d1(x) (compile.ts); show it as f′(x). Degrees (30° → 30·π/180) show as 30°. */
function prettyTex(tex: string): string {
  return tex
    .replace(/\\mathrm\{([A-Za-z]\w*?)_d(\d)\}/g, (_m, n: string, d: string) => `${texName(n)}${"'".repeat(+d)}`)
    .replace(/\s*\\cdot\s*(?:\\left\(\\frac\{\\pi\}\{180\}\\right\)|\\frac\{\\pi\}\{180\})/g, '{}^{\\circ}');
}
function prettyText(text: string): string {
  return text
    .replace(/\b([A-Za-z]\w*?)_d(\d)\(/g, (_m, n: string, d: string) => `${n}${"'".repeat(+d)}(`)
    .replace(/\s*\*\s*(?:\(pi \/ 180\)|pi \/ 180)/g, '°');
}

interface Read { tex: string; text: string }

/** One part of the input (already normalized), read the way the engine reads it; throws where it cannot be read. */
function read(src: string): Read {
  const s = src.trim();
  if (!s) throw new MathError('syntaxEnd');
  const str = STRING.exec(s);
  if (str) return { tex: `\\text{“${texEscape(str[1])}”}`, text: s };
  const rel = splitRelation(s);
  if (rel) {
    const l = read(rel.lhs), r = read(rel.rhs);
    return { tex: `${l.tex} ${REL_TEX[rel.op]} ${r.tex}`, text: `${l.text} ${REL_TEXT[rel.op]} ${r.text}` };
  }
  const tup = asTuple(s);
  if (tup) return group(tup.map(read), '\\left(', '\\right)', '(', ')', ', ');
  const pol = asPolar(s);
  if (pol) return group(pol.map(read), '\\left(', '\\right)', '(', ')', ';\\ ', '; ');
  const list = asList(s);
  if (list) return group(list.map(read), '\\left\\{', '\\right\\}', '{', '}', ', ');
  const cmd = asCommand(s);
  if (cmd) {
    const g = group(cmd.args.map(read), '\\left(', '\\right)', '(', ')', ', ');
    return { tex: `\\mathrm{${cmd.name}}${g.tex}`, text: `${cmd.name}${g.text}` };
  }
  const node = parseExpr(s);
  return { tex: prettyTex(toTex(node)), text: prettyText(toText(node, { parenthesis: 'auto', implicit: 'show' })) };
}

function group(parts: Read[], open: string, close: string, openText: string, closeText: string, sep: string, sepText = sep): Read {
  return {
    tex: `${open}${parts.map((p) => p.tex).join(sep)}${close}`,
    text: `${openText}${parts.map((p) => p.text).join(sepText)}${closeText}`,
  };
}

/** The whole input: "name = …", "f(x) = …", "f(x) := …", "eq1: …", or an expression, relation, point, list or command. */
function readInput(input: string): Read {
  const def = splitDefinition(input);
  if (!def.name) return read(def.body);
  const body = read(def.body);
  const head = def.params ? `${texName(def.name)}(${def.params.join(', ')})` : texName(def.name);
  const headText = def.params ? `${def.name}(${def.params.join(', ')})` : def.name;
  const op = /:=/.test(input) ? ':=' : splitRelation(def.body) ? ':' : '=';
  return { tex: `${head} ${op} ${body.tex}`, text: `${headText} ${op} ${body.text}` };
}

/** The brackets (and quote) left open at the end of `s`, as the text that closes them. */
export function closers(s: string): string {
  const stack: string[] = [];
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '(') stack.push(')');
    else if (ch === '[') stack.push(']');
    else if (ch === '{') stack.push('}');
    else if (')]}'.includes(ch)) {
      // a stray closing bracket: nothing to add, the parser reports it
      if (stack.pop() !== ch) return '';
    }
  }
  return (inStr ? '"' : '') + stack.reverse().join('');
}

/** How `input` (as typed: Arabic digits, س ص ع, حل(…), √, π … included) reads, for the preview under the input. */
export function previewOf(input: string): Preview {
  if (!input.trim() || input.length > PREVIEW_MAX_LENGTH) return { kind: 'empty' };
  try {
    return { kind: 'ok', ...readInput(input) };
  } catch (e) {
    const err = describeError(e, input);
    const close = closers(normalize(input));
    if (close) {
      try {
        const missing = close[0] === '"' ? { code: 'syntaxQuote' as const, args: [] } : { code: 'syntaxParen' as const, args: [close[0]] };
        return { kind: 'incomplete', err: missing, ...readInput(input + close) };
      } catch { /* still not readable: report the first problem */ }
    }
    return { kind: 'incomplete', err };
  }
}
