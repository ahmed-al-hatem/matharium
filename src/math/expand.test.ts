import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluateRows } from '../apps/cas/engine';
import { prettyNode } from '../apps/cas/format';
import { bigConstant, math, toTex, toText } from './compile';
import { evaluateAll } from './engine';
import { EXPAND_MAX_TERMS, expandExact, ExpansionTooBig, expansionTooBig } from './expand';
import type { MObj } from './types';

const parse = (s: string) => math.parse(s);

const graphing = (input: string) => {
  const objs: MObj[] = [{ id: 'e1', name: 'r', input, color: '#000', visible: true }];
  return evaluateAll(objs, 4, {}, { angle: 'rad' })[0];
};

/** C(n, k) as a BigInt. */
function binom(n: number, k: number): bigint {
  let r = 1n;
  for (let i = 1; i <= k; i++) r = (r * BigInt(n - k + i)) / BigInt(i);
  return r;
}

describe('expansionTooBig', () => {
  it('counts the terms an expansion can have, without expanding', () => {
    expect(expansionTooBig(parse('(x + 1)^499'))).toBe(false); // 500 terms
    expect(expansionTooBig(parse('(x + 1)^500'))).toBe(true); // 501
    expect(expansionTooBig(parse('(x + y + z)^30'))).toBe(false); // C(32, 2) = 496
    expect(expansionTooBig(parse('(x + y + z)^31'))).toBe(true); // C(33, 2) = 528
    expect(expansionTooBig(parse('(x + 1)^300 / (x - 1)^300'))).toBe(false); // 301 terms above, 301 below
  });

  it('counts terms of one letter by their powers, not by combinations', () => {
    // 1 + 20·10 = 201 powers of x at most, though C(29, 9) ≈ 10^7 products of the 10 terms
    expect(expansionTooBig(parse('(x + x^2 + x^3 + x^4 + x^5 + x^6 + x^7 + x^8 + x^9 + x^10)^20'))).toBe(false);
    expect(expansionTooBig(parse('(x + sqrt(2))^400'))).toBe(false); // √2 only ever has the power 0 or 1
  });

  it('stops huge powers, but not a single letter raised to one', () => {
    expect(expansionTooBig(parse('x^5000'))).toBe(false);
    expect(expansionTooBig(parse('(2x)^5000'))).toBe(true);
    expect(expansionTooBig(parse('(2x)^1000'))).toBe(false);
  });
});

describe('expandExact with high powers', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('gives every coefficient of (x + 1)^60 exactly, past 2^53', () => {
    const r = expandExact(parse('(x + 1)^60'))!;
    const sup = (k: number) => [...String(k)].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('');
    const want = Array.from({ length: 61 }, (_, i) => {
      const k = 60 - i, c = binom(60, k);
      const pow = k === 0 ? '' : k === 1 ? 'x' : `x${sup(k)}`;
      return c === 1n ? (pow || '1') : `${c}${pow}`;
    }).join(' + ');
    expect(prettyNode(r).text).toBe(want);
    expect(binom(60, 30)).toBeGreaterThan(BigInt(Number.MAX_SAFE_INTEGER));
  });

  it('does not use mathjs rationalize, which slowed down exponentially with the power', () => {
    const spy = vi.spyOn(math, 'rationalize');
    const r = graphing('Expand((x + 1)^40)');
    expect(r.err).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });

  it('expands big cases quickly', () => {
    // a generous bound: it takes a few ms, and CI runs with coverage, which is slower
    const t = performance.now();
    expect(expandExact(parse('(x + 1)^400'))).not.toBeNull();
    expect(expandExact(parse('(x + y + z)^30'))).not.toBeNull();
    expect(expandExact(parse('(2x - 3/7)^200'))).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(2000);
  });

  it('throws ExpansionTooBig rather than working on a result too big to show', () => {
    expect(() => expandExact(parse('(x + 1)^5000'))).toThrow(ExpansionTooBig);
    expect(() => expandExact(parse(`(x + 1)^${EXPAND_MAX_TERMS}`))).toThrow(ExpansionTooBig);
  });

  it('still falls back for what is not a polynomial, without hanging on a high power', () => {
    expect(expandExact(parse('(sin(x) + 1)^40'))).toBeNull();
    const r = graphing('Expand((sin(x) + 1)^40)');
    expect(r.err).toBeUndefined();
  });
});

describe('Expand reports a result too big to show', () => {
  it('in Graphing, with the limits in the message', () => {
    const r = graphing('Expand((x + 1)^5000)');
    expect(r.err?.code).toBe('expandTooBig');
    expect(r.err?.args).toEqual(['500', '1000']);
  });

  it('in the CAS, before the engine starts', () => {
    const t = performance.now();
    const [r] = evaluateRows(['Expand((x + 1)^5000)']);
    expect(r).toMatchObject({ kind: 'error', errCode: 'expandTooBig' });
    expect(performance.now() - t).toBeLessThan(2000);
    expect(evaluateRows(['Expand((x + 1)^100 = (x - 1)^600)'])[0]).toMatchObject({ kind: 'error', errCode: 'expandTooBig' });
  });
});

describe('big whole numbers in the printers', () => {
  const big = 118264581564861424n;

  it('print with all their digits in text, TeX and the pretty printer', () => {
    const node = math.parse('c * x^30').transform((n: any) => (n.isSymbolNode && n.name === 'c' ? bigConstant(big) : n));
    expect(toText(node)).toBe('118264581564861424 * x ^ 30');
    expect(toTex(node)).toContain('118264581564861424');
    expect(prettyNode(node).text).toBe('118264581564861424x³⁰');
    expect(prettyNode(node).tex).toBe('118264581564861424 {x}^{30}');
  });

  it('still evaluate as the nearest float', () => {
    expect(bigConstant(big).evaluate()).toBe(Number(big));
  });

  it('keep exact fractions in the pretty printer: x/3^40', () => {
    const node = math.parse('x / d').transform((n: any) => (n.isSymbolNode && n.name === 'd' ? bigConstant(3n ** 40n) : n));
    expect(prettyNode(node).text).toBe('x/12157665459056928801');
    expect(prettyNode(math.parse('-x / 3')).text).toBe('−x/3');
  });

  it('come out of the CAS engine exactly, with no ≈ line that rounds them', () => {
    const [r] = evaluateRows(['Expand((x - 3)^35)']);
    expect(r.text).toContain('50031545098999707'); // 3^35
    expect(r.approxText).toBeUndefined();
  });
});
