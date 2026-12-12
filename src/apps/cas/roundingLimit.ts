import type { MathNode } from 'mathjs';
import { math } from '../../math/compile';

// Coefficients of P(h) in ascending powers, with a common positive denominator.
// For a polynomial argument evaluate at x = point + h, keeping every coefficient exact.
type Poly = { c: bigint[]; d: bigint };
const scalar = (n: bigint): Poly => ({ c: [n], d: 1n });

function product(a: Poly, b: Poly): Poly | undefined {
  if (a.c.length + b.c.length > 66) return;
  const c = Array<bigint>(a.c.length + b.c.length - 1).fill(0n);
  for (const [i, x] of a.c.entries()) for (const [j, y] of b.c.entries()) c[i + j] += x * y;
  return bounded(c, a.d * b.d);
}

function bounded(c: bigint[], d: bigint): Poly | undefined {
  while (c.length > 1 && c[c.length - 1] === 0n) c.pop();
  if (d === 0n || d.toString().length > 512 || c.some(n => n.toString().length > 512)) return;
  return d < 0n ? { c: c.map(n => -n), d: -d } : { c, d };
}

function polynomial(node: MathNode, variable: string, x?: Poly): Poly | undefined {
  if (math.isParenthesisNode(node)) return polynomial(node.content, variable, x);
  if (math.isSymbolNode(node)) return node.name === variable ? x : undefined;
  if (math.isConstantNode(node)) {
    const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(node.value));
    if (!m || !Number.isFinite(Number(node.value))) return;
    const digits = m[2] ?? '';
    const scale = digits.length - Number(m[3] ?? 0);
    const n = BigInt(m[1] + digits);
    return scale < 0 ? scalar(n * 10n ** BigInt(-scale)) : { c: [n], d: 10n ** BigInt(scale) };
  }
  if (!math.isOperatorNode(node)) return;
  const a = polynomial(node.args[0], variable, x);
  if (!a) return;
  if (node.args.length === 1) {
    if (node.op === '-') return { c: a.c.map(n => -n), d: a.d };
    return node.op === '+' ? a : undefined;
  }
  const b = polynomial(node.args[1], variable, x);
  if (!b) return;
  switch (node.op) {
    case '+':
    case '-': {
      const sign = node.op === '+' ? 1n : -1n;
      const c = Array.from({ length: Math.max(a.c.length, b.c.length) }, (_, i) =>
        (a.c[i] ?? 0n) * b.d + sign * (b.c[i] ?? 0n) * a.d);
      return bounded(c, a.d * b.d);
    }
    case '*': return product(a, b);
    case '/': return b.c.length === 1 ? bounded(a.c.map(n => n * b.d), a.d * b.c[0]) : undefined;
    case '^': {
      if (b.c.length !== 1 || b.c[0] % b.d !== 0n) return;
      const power = b.c[0] / b.d;
      if (power < 0n || power > 64n) return;
      let p: Poly | undefined = scalar(1n);
      for (let i = 0n; i < power && p; i++) p = product(p, a);
      return p;
    }
  }
}

export const roundingNames = new Set(['floor', 'ceil', 'round', 'trunc']);

export function roundedSide(name: string, arg: MathNode, variable: string, point: MathNode, left: boolean): number | undefined {
  const at = polynomial(point, variable);
  if (!at) return;
  const p = polynomial(arg, variable, { c: [at.c[0], at.d], d: at.d });
  if (!p) return;
  const degree = p.c.findIndex((c, i) => i > 0 && c !== 0n);
  let direction = degree < 0 ? 0n : p.c[degree] > 0n ? 1n : -1n;
  if (left && degree % 2 === 1) direction = -direction;

  // Move within the same rounding interval as the one-sided germ. The nearest
  // distinct integer or half-integer is at least 1/(2d) from c[0]/d.
  const n = 4n * p.c[0] + direction;
  const d = 4n * p.d;
  let q = n / d;
  const rem = n % d;
  if (name === 'floor' && rem < 0n) q--;
  if (name === 'ceil' && rem > 0n) q++;
  if (name === 'round' && 2n * (rem < 0n ? -rem : rem) >= d) q += n < 0n ? -1n : 1n;
  return Number.isSafeInteger(Number(q)) ? Number(q) : undefined;
}
