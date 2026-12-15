import { describe, expect, it } from 'vitest';
import { evaluateAll } from './engine';
import { evaluateRows } from '../apps/cas/engine';
import { translate } from '../i18n/i18n';
import { displayIn, type MObj } from './types';
import { formatNote, type Step } from './steps';
import { roots } from './solve';

const o = (input: string): MObj => ({ id: 'a', name: 'a', input, color: '#000', visible: true });
const one = (input: string) => evaluateAll([o(input)])[0];
const notes = (input: string) => (one(input).steps?.() ?? []).map((s) => s.note);
const cas = (input: string) => evaluateRows([input])[0];
const ar = (k: string) => translate('ar', k);

describe('Solve: identities say "all real numbers", not 40,001 sample points', () => {
  it.each(['Solve(x = x)', 'Solve(2(x + 1) = 2x + 2)', 'Solve(sin(x)^2 + cos(x)^2 = 1)'])('%s', (src) => {
    const r = one(src);
    expect(r.display).toBe('all real numbers (x ∈ ℝ)');
    expect(r.displayKey).toEqual({ key: 'solve.all', args: { v: 'x' } });
    expect(r.value).toMatchObject({ type: 'text' });
    expect((r.value as { pts?: unknown }).pts).toBeUndefined();
  });
  it('Solve(x/x = 1): every real x except 0', () => {
    const r = one('Solve(x/x = 1)');
    expect(r.display).toBe('all real numbers with x ≠ 0');
    expect(r.displayKey).toEqual({ key: 'solve.allExcept', args: { v: 'x', cond: 'x ≠ 0' } });
  });
  it('cancelled fractions keep their exclusions', () => {
    expect(one('Solve(x^2/x = x)').display).toBe('all real numbers with x ≠ 0');
    expect(one('Solve((x^2 - 1)/(x - 1) = x + 1)').display).toBe('all real numbers with x ≠ 1');
    expect(one('Solve(sqrt(x)^2 = x)').display).toBe('all real numbers with x ≥ 0');
  });
  it('the step-by-step view agrees', () => {
    expect(notes('Solve(x = x)')).toEqual(['steps.identity']);
    expect(notes('Solve(2(x + 1) = 2x + 2)')).toEqual(['steps.expand', 'steps.identity']);
    const s = one('Solve(x^2/x = x)').steps!()!;
    expect(s.map((x) => x.note)).toEqual(['steps.domain', 'steps.cancel', 'steps.identityExcept']);
    expect(s[0].tex).toBe('x \\neq 0');
    expect(formatNote(s[2], (k) => translate('en', k))).toBe('Always true inside the domain: every x with x ≠ 0 is a solution');
  });
  it('a contradiction is still "no real solution"', () => {
    expect(one('Solve(x = x + 1)').display).toBe('no real solution');
  });
});

describe('Solve: solutions beyond ±100', () => {
  it('Solve(ln(x) = 6) is e⁶ ≈ 403.4288', () => {
    const r = one('Solve(ln(x) = 6)');
    expect(r.display).toBe('x = 403.4288');
    const pts = (r.value as { pts: { x: number }[] }).pts;
    expect(pts).toHaveLength(1);
    expect(pts[0].x).toBeCloseTo(Math.exp(6), 9);
  });
  it('Solve(sqrt(x) = 20) is 400', () => {
    expect(one('Solve(sqrt(x) = 20)').display).toBe('x = 400');
  });
  it('inverts other one-sided equations exactly', () => {
    expect(one('Solve(10^x = 0.001)').display).toBe('x = −3');
    expect(one('Solve(log(x, 2) = 3)').display).toBe('x = 8');
    expect(one('Solve(x^(1/3) = -2)').display).toBe('x = −8');
    expect(one('Solve(abs(2x - 1) = 3)').display).toBe('x = −1, x = 2');
    expect(one('Solve(e^x = 1000)').display).toBe('x = 6.9078');
    expect(one('Solve(ln(x) = -9)').display).toBe('x = 0.0001');
  });
  it('a proven absence of roots says "no real solution"', () => {
    for (const src of ['Solve(sqrt(x) = -1)', 'Solve(e^x = -2)', 'Solve(e^(-x^2) = 0)', 'Solve(1/x = 0)', 'Solve(x^2 + 1 = 0)']) {
      expect(one(src).display, src).toBe('no real solution');
    }
  });
  it('roots on both sides of the dense range are found', () => {
    expect(one('Solve((x - 1)(ln(x) - 6) = 0)').display).toBe('x = 1, x = 403.4288');
    expect(one('Solve(2^x = x^2)').display).toBe('x = −0.7667, x = 2, x = 4');
  });
  it('a numeric search that finds nothing does not claim there is nothing', () => {
    const r = one('Solve(sin(x)/x = 1)');
    expect(r.display).toBe('no real solution found with |x| ≤ 1000000');
    expect(r.displayKey?.key).toBe('solve.noneFound');
  });
  it('fast oscillation outside ±100 is not sampled into fake roots, and the list says it is not complete', () => {
    const r = one('Solve(sin(x) = 0.5)');
    expect(r.displayKey?.key).toBe('solve.partial');
    expect(r.display).toBe('x = −12.0428, x = −9.9484, x = −5.7596, x = −3.6652, x = 0.5236, x = 2.618, x = 6.8068, x = 8.9012, '
      + 'x = 13.09, x = 15.1844 (not a complete list: there may be more solutions)');
    // every root found is a real root (the graph marks them all), at least those of the dense range
    const pts = (r.value as { pts: { x: number }[] }).pts;
    expect(pts.length).toBeGreaterThanOrEqual(roots((x) => Math.sin(x) - 0.5, -100, 100).length);
    for (const p of pts) expect(Math.abs(Math.sin(p.x) - 0.5)).toBeLessThan(1e-9);
  });
  it('an equation true on whole intervals is not listed point by point', () => {
    const r = one('Solve(abs(x) = x)');
    expect(r.display).toBe('infinitely many solutions, e.g. every x in [0, 100]');
  });
});

describe('Solve: review fixes (round 2)', () => {
  it('Solve(sin(x/1000) = 0.5) finds x ≈ 523.6 instead of claiming there is no solution', () => {
    const r = one('Solve(sin(x/1000) = 0.5)');
    expect(r.displayKey?.key).toBe('solve.partial');
    expect(r.display).toContain('x = 523.5988');
    expect(r.display).toContain('x = 2617.9939');
    expect(r.display).toMatch(/not a complete list/);
    const pts = (r.value as { pts: { x: number }[] }).pts;
    expect(pts.some((p) => Math.abs(p.x - 1000 * Math.PI / 6) < 1e-6)).toBe(true);
    for (const p of pts) expect(Math.abs(Math.sin(p.x / 1000) - 0.5)).toBeLessThan(1e-9);
  });
  it('a search stopped by an oscillation without any root says "could not be determined", not "no solution"', () => {
    const r = one('Solve(1/sin(x) = 0.5)');
    expect(r.displayKey).toEqual({ key: 'solve.undetermined', args: { v: 'x', r: '100' } });
    expect(r.display).toBe('the solutions could not be determined: none found with |x| ≤ 100, but the search could not be completed');
  });
  it('a complete search that finds nothing still says how far it looked', () => {
    expect(one('Solve(sin(x)/x = 1)').displayKey).toEqual({ key: 'solve.noneFound', args: { v: 'x', r: '1000000' } });
  });
  it.each([
    ['Solve((x + 1)^5 = 3)', [Math.pow(3, 1 / 5) - 1]],
    ['Solve((x + 1)^12 = 3)', [-Math.pow(3, 1 / 12) - 1, Math.pow(3, 1 / 12) - 1]],
  ])('%s finishes fast with the right roots', (src, want) => {
    const t = performance.now();
    const r = one(src);
    r.steps?.();
    expect(performance.now() - t).toBeLessThan(1000);
    const got = (r.value as { pts: { x: number }[] }).pts.map((p) => p.x);
    expect(got).toHaveLength(want.length);
    got.forEach((x, i) => expect(x).toBeCloseTo(want[i], 9));
  });
  it('Solve((x + 1)^5 = 3) and (x + 1)^12 = 3 display their roots', () => {
    expect(one('Solve((x + 1)^5 = 3)').display).toBe('x = 0.2457');
    expect(one('Solve((x + 1)^12 = 3)').display).toBe('x = −2.0959, x = 0.0959');
  });
  it('Solve(floor(x) = 2) is the half-open interval [2, 3)', () => {
    const r = one('Solve(floor(x) = 2)');
    expect(r.display).toBe('infinitely many solutions, e.g. every x in [2, 3)');
    expect(r.displayKey).toEqual({ key: 'solve.intervals', args: { v: 'x', set: '[2, 3)' } });
  });
  it('interval ends: closed where the end solves the equation, ≈ where it is only known to rounding', () => {
    expect(one('Solve(floor(2x) = 1)').display).toBe('infinitely many solutions, e.g. every x in [0.5, 1)');
    expect(one('Solve(abs(x - 3) + abs(x + 3) = 6)').display).toBe('infinitely many solutions, e.g. every x in [−3, 3]');
    expect(one('Solve(floor(x^2) = 2)').display).toBe('infinitely many solutions, e.g. every x in [≈−1.7321, ≈−1.4142] ∪ [≈1.4142, ≈1.7321]');
  });
  it('Solve(x^2 = 1e-12) is x = ±0.000001, never x = 0', () => {
    for (const src of ['Solve(x^2 = 1e-12)', 'Solve(x^2 = 10^(-12))']) {
      const r = one(src);
      expect(r.display, src).toBe('x = −0.000001, x = 0.000001');
      expect(r.exact ?? r.display, src).not.toMatch(/= 0(,|$)/);
      const pts = (r.value as { pts: { x: number }[] }).pts.map((p) => p.x);
      expect(pts[0]).toBeCloseTo(-1e-6, 15);
      expect(pts[1]).toBeCloseTo(1e-6, 15);
    }
    expect(one('Solve(x^2 = 1e-20)').display).toBe('x = −1e−10, x = 1e−10');
    expect(one('Solve(x^2 + 1e-12 = 0)').display).toBe('no real solution');
    expect(one('Solve(x^2 - 1e-6 x = 0)').display).toBe('x = 0, x = 0.000001');
  });
});

describe('Solve: candidates outside the domain are rejected', () => {
  it('Solve(x^2/x = 0) has no solution (graph)', () => {
    const r = one('Solve(x^2/x = 0)');
    expect(r.display).toBe('no real solution');
    expect((r.value as { pts?: unknown[] }).pts).toEqual([]);
  });
  it('Solve(x^2/x = 0) steps state the domain and reject x = 0', () => {
    const s = one('Solve(x^2/x = 0)').steps!()!;
    expect(s.map((x) => x.note)).toEqual(['steps.domain', 'steps.cancel', 'steps.reject', 'steps.noSolution']);
    expect(s[0].tex).toBe('x \\neq 0');
    expect(s[3].tex).toBe('x \\in \\varnothing');
    expect(s[3].check).toEqual({ kind: 'solutions', sols: [] });
    const en = (k: string) => translate('en', k);
    expect(formatNote(s[2], en)).toBe('x = 0 is rejected: it is outside the domain');
    expect(formatNote(s[2], ar)).toBe('نرفض \u2066x = 0\u2069 لأنه خارج مجموعة التعريف');
  });
  it('one of two roots rejected: x³/x − x = 0 gives x = 1 only', () => {
    expect(one('Solve(x^3/x - x = 0)').display).toBe('x = 1');
    expect(one('Solve(x^2 (x - 1)/x = 0)').display).toBe('x = 1');
    const s = one('Solve(x^3/x - x = 0)').steps!()!;
    expect(s.map((x) => x.note)).toEqual(['steps.domain', 'steps.cancel', 'steps.commonX', 'steps.reject', 'steps.solutions']);
    const last = s[s.length - 1] as Step;
    expect(last.check).toEqual({ kind: 'solutions', sols: [{ x: '1' }] });
    expect(last.tex).toBe('x = 1');
  });
  it('roots inside the domain are kept, with the domain stated', () => {
    expect(one('Solve(x^3/x = 4)').display).toBe('x = −2, x = 2');
    expect(notes('Solve(x^3/x = 4)')).not.toContain('steps.reject');
    expect(notes('Solve(x^3/x = 4)')[0]).toBe('steps.domain');
  });
  it('rational equations: holes are not roots, real roots are exact', () => {
    expect(one('Solve((x^2 - 1)/(x - 1) = 2)').display).toBe('no real solution');
    expect(one('Solve(1/x + 1/(x + 1) = 1)').exact).toBe('x = (1 − √5)/2, x = (1 + √5)/2');
    expect(one('Solve(1/(x - 2) = 0.5)').display).toBe('x = 4');
  });
  it('steps without fractions have no domain line', () => {
    expect(notes('Solve(3(x - 2) = x + 4)')).toEqual(['steps.expand', 'steps.move', 'steps.combine', 'steps.divide']);
  });
});

describe('CAS Solve agrees', () => {
  it('Solve(x^2/x = 0) is the empty set', () => {
    const r = cas('Solve(x^2/x = 0)');
    expect(r.text).toBe('{ }');
    expect(r.roots).toEqual([]);
  });
  it('identities are ℝ, minus the excluded points', () => {
    expect(cas('Solve(x = x)')).toMatchObject({ kind: 'solutions', text: 'x ∈ ℝ', tex: 'x \\in \\mathbb{R}' });
    expect(cas('Solve(2(x + 1) = 2x + 2)').text).toBe('x ∈ ℝ');
    expect(cas('Solve(x/x = 1)')).toMatchObject({ text: 'x ∈ ℝ, x ≠ 0', tex: 'x \\in \\mathbb{R},\\quad x \\neq 0' });
    expect(cas('Solve(x = x)').ref).toBeUndefined();
  });
  it('keeps roots inside the domain', () => {
    expect(cas('Solve(x^2/x = 1)').text).toBe('x = 1');
    expect(cas('Solve((x^2 - 1)/(x - 1) = 2)').text).toBe('{ }');
    expect(cas('Solve(ln(x) = 6)').text).toBe('x = e⁶');
    expect(cas('Solve(sqrt(x) = 20)').text).toBe('x = 400');
    expect(cas('Solve(a x = 1, x)').text).toBe('x = 1/a');
  });
});

describe('Solve messages are bilingual', () => {
  const keys = ['solve.none', 'solve.noneFound', 'solve.undetermined', 'solve.partial', 'solve.all', 'solve.allExcept', 'solve.allDefined', 'solve.allExceptDefined',
    'solve.intervals', 'solve.unknown', 'steps.domain', 'steps.cancel', 'steps.reject', 'steps.identityExcept'];
  it.each(keys)('%s has English and Arabic text', (k) => {
    expect(translate('en', k)).not.toBe(k);
    expect(ar(k)).not.toBe(translate('en', k));
  });
  it('the English display matches the English translation', () => {
    for (const src of ['Solve(x = x)', 'Solve(x/x = 1)', 'Solve(x^2/x = 0)', 'Solve(sin(x)/x = 1)', 'Solve(abs(x) = x)', 'Solve(tan(x)/tan(x) = 1)',
      'Solve(sin(x) = 0.5)', 'Solve(1/sin(x) = 0.5)', 'Solve(floor(x) = 2)']) {
      const r = one(src);
      expect(displayIn(r, (k) => translate('en', k)), src).toBe(r.display);
    }
  });
  it('Arabic, with each formula isolated left-to-right (LRI … PDI) inside the sentence', () => {
    const L = '\u2066', P = '\u2069';
    expect(displayIn(one('Solve(x = x)'), ar)).toBe(`كل الأعداد الحقيقية (${L}x ∈ ℝ${P})`);
    expect(displayIn(one('Solve(x/x = 1)'), ar)).toBe(`كل الأعداد الحقيقية التي تحقق ${L}x ≠ 0${P}`);
    expect(displayIn(one('Solve(x^2/x = 0)'), ar)).toBe('لا يوجد حل حقيقي');
    expect(displayIn(one('Solve(sin(x)/x = 1)'), ar)).toBe(`لم يُعثر على حل حقيقي ضمن ${L}|x| ≤ 1000000${P}`);
    expect(displayIn(one('Solve(floor(x) = 2)'), ar)).toBe(`عدد لا نهائي من الحلول، مثلًا كل قيمة لـ ${L}x${P} من ${L}[2, 3)${P}`);
    expect(displayIn(one('Solve(1/sin(x) = 0.5)'), ar)).toBe(`تعذّر تحديد الحلول: لم يُعثر على حل ضمن ${L}|x| ≤ 100${P}، لكن تعذّر إكمال البحث`);
    expect(displayIn(one('Solve(sin(x/1000) = 0.5)'), ar)).toMatch(new RegExp(`^${L}x = .*x = 523\\.5988.*${P} \\(قائمة غير كاملة: قد توجد حلول أخرى\\)$`));
  });
  it('every math placeholder in the Arabic solve templates is isolated', () => {
    for (const k of keys) {
      const text = ar(k).replace(/\u2066[^\u2069]*\u2069/g, '');
      expect(text, k).not.toMatch(/\{\w+\}/);
    }
  });
  it('rows with roots show their own text', () => {
    const r = one('Solve(x^2 = 4)');
    expect(r.displayKey).toBeUndefined();
    expect(displayIn(r, ar)).toBe('x = −2, x = 2');
  });
});
