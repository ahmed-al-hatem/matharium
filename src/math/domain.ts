import type { MathNode } from 'mathjs';
import { compileFn, H, texName, toTex, type Scope } from './compile';
import { exactRoots, polyCoefficients, ratExact, rat } from './exact';

/**
 * Where an equation is defined (شروط الحل / مجموعة التعريف): denominators ≠ 0, logarithm arguments > 0,
 * square-root arguments ≥ 0. Cancelling x in x²/x = 0 must not bring x = 0 back as a solution.
 */
export interface Cond { kind: 'ne0' | 'gt0' | 'ge0'; node: MathNode }

/** A condition written out: x ≠ 0, x > 2, x² + 1 ≥ 0. */
export interface CondText { text: string; tex: string }

const LOGS = new Set(['ln', 'log', 'log10', 'lg', 'log2']);

type N = MathNode & Record<string, any>;
const unwrap = (n: N): N => (n.isParenthesisNode ? unwrap(n.content) : n);

export function dependsOn(n: MathNode, v: string): boolean {
  let hit = false;
  n.traverse((c: any, path: string) => { if (c.isSymbolNode && path !== 'fn' && c.name === v) hit = true; });
  return hit;
}

/** The value of a node without the variable, or null (unknown names, not a real number). */
export function constValue(n: MathNode, scope: Scope = {}): number | null {
  try {
    const x = compileFn(n, [], scope)();
    return typeof x === 'number' && Number.isFinite(x) ? x : null;
  } catch { return null; }
}

/** The conditions that every solution of `node` = 0 (or of node itself being defined) must meet. */
export function domainConds(node: MathNode, v: string, scope: Scope = {}): Cond[] {
  const out: Cond[] = [];
  const add = (kind: Cond['kind'], raw: MathNode) => {
    const n = unwrap(raw as N);
    if (!dependsOn(n, v)) return;
    const key = `${kind}|${n.toString()}`;
    if (!out.some((c) => `${c.kind}|${c.node.toString()}` === key)) out.push({ kind, node: n });
  };
  node.traverse((raw: any) => {
    const n = raw as N;
    if (n.isOperatorNode && n.fn === 'divide') add('ne0', n.args[1]);
    if (n.isOperatorNode && n.fn === 'pow') {
      const e = constValue(n.args[1], scope);
      if (e !== null && !Number.isInteger(e) && Number.isNaN(H.pow(-1, e))) add(e < 0 ? 'gt0' : 'ge0', n.args[0]);
      else if (e !== null && e < 0) add('ne0', n.args[0]);
    }
    if (n.isFunctionNode) {
      const name = n.fn.name as string;
      if (name === 'sqrt') add('ge0', n.args[0]);
      if (LOGS.has(name)) n.args.forEach((a: MathNode) => add('gt0', a));
      if (name === 'nthRoot') {
        const k = n.args[1] ? constValue(n.args[1], scope) : 2;
        if (k !== null && Number.isNaN(H.pow(-1, 1 / k))) add('ge0', n.args[0]);
      }
    }
  });
  return out;
}

/**
 * Does x meet every condition? `tol` widens "≠ 0" (rounding: 3·(1/3) − 1 is not always exactly 0). Numeric
 * roots are only accurate to ~1e-9, so a root found right next to a zero of a denominator is that point.
 */
export function domainCheck(conds: Cond[], v: string, scope: Scope = {}): (x: number, tol?: number) => boolean {
  const fs = conds.map((c) => {
    try { return { kind: c.kind, f: compileFn(c.node, [v], scope) as (x: number) => number }; } catch { return null; }
  });
  return (x, tol = 1e-12) => fs.every((c) => {
    if (!c) return true;
    const y = c.f(x);
    if (!Number.isFinite(y)) return false;
    if (c.kind === 'ne0') return Math.abs(y) > tol * Math.max(1, Math.abs(x));
    if (c.kind === 'gt0') return y > 0;
    return y >= -1e-12 * Math.max(1, Math.abs(x));
  });
}

const SYM = { ne0: ['≠', '\\neq'], gt0: ['>', '>'], ge0: ['≥', '\\ge'] } as const;
const FLIP = { ne0: 'ne0', gt0: 'lt', ge0: 'le' } as const;
const SYM_FLIP = { lt: ['<', '<'], le: ['≤', '\\le'] } as const;

/** Plain text of a node: x^2 - 1 → x^2 − 1. */
const nodeText = (n: MathNode) => n.toString({ implicit: 'hide' } as never).replace(/\s*\^\s*/g, '^').replace(/ - /g, ' − ').replace(/^-/, '−');

/**
 * The conditions in readable form. Polynomial denominators become the excluded values (x ≠ 0, x ≠ 1);
 * linear arguments become bounds (x > 2); anything else is shown as written (sin(x) ≠ 0).
 */
export function condTexts(conds: Cond[], v: string, scope: Scope = {}): CondText[] {
  const out: CondText[] = [];
  const vt = texName(v);
  const push = (c: CondText) => { if (!out.some((o) => o.text === c.text)) out.push(c); };
  for (const c of conds) {
    const p = polyCoefficients(c.node, v, scope);
    if (c.kind === 'ne0' && p && p.length > 1) {
      const r = exactRoots(p);
      if (r.complete) {
        for (const e of r.roots) push({ text: `${v} ≠ ${e.text}`, tex: `${vt} \\neq ${e.tex}` });
        continue;
      }
    }
    if (c.kind !== 'ne0' && p && p.length === 2) {
      // a·x + b > 0  →  x > −b/a (the sign flips when a < 0)
      const a = p[1], b = p[0];
      const bound = rat(-(b.valueOf() as number) / (a.valueOf() as number));
      if (bound) {
        const e = ratExact(bound.s * bound.n, bound.d);
        const [t, tx] = (a.valueOf() as number) > 0 ? SYM[c.kind] : SYM_FLIP[FLIP[c.kind] as 'lt' | 'le'];
        push({ text: `${v} ${t} ${e.text}`, tex: `${vt} ${tx} ${e.tex}` });
        continue;
      }
    }
    push({ text: `${nodeText(c.node)} ${SYM[c.kind][0]} 0`, tex: `${toTex(c.node)} ${SYM[c.kind][1]} 0` });
  }
  return out;
}
