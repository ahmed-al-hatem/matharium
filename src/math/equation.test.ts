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
  it('fast oscillation outside ±100 is not sampled into fake roots', () => {
    const r = one('Solve(sin(x) = 0.5)');
    const inRange = roots((x) => Math.sin(x) - 0.5, -100, 100);
    expect(r.display!.split(',').length).toBe(inRange.length);
    expect(r.display).toContain('x = 0.5236');
  });
  it('an equation true on whole intervals is not listed point by point', () => {
    const r = one('Solve(abs(x) = x)');
    expect(r.display).toBe('infinitely many solutions, e.g. every x in [0, 100]');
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
    expect(formatNote(s[2], ar)).toBe('نرفض x = 0 لأنه خارج مجموعة التعريف');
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
  const keys = ['solve.none', 'solve.noneFound', 'solve.all', 'solve.allExcept', 'solve.allDefined', 'solve.allExceptDefined',
    'solve.intervals', 'solve.unknown', 'steps.domain', 'steps.cancel', 'steps.reject', 'steps.identityExcept'];
  it.each(keys)('%s has English and Arabic text', (k) => {
    expect(translate('en', k)).not.toBe(k);
    expect(ar(k)).not.toBe(translate('en', k));
  });
  it('the English display matches the English translation', () => {
    for (const src of ['Solve(x = x)', 'Solve(x/x = 1)', 'Solve(x^2/x = 0)', 'Solve(sin(x)/x = 1)', 'Solve(abs(x) = x)', 'Solve(tan(x)/tan(x) = 1)']) {
      const r = one(src);
      expect(displayIn(r, (k) => translate('en', k)), src).toBe(r.display);
    }
  });
  it('Arabic', () => {
    expect(displayIn(one('Solve(x = x)'), ar)).toBe('كل الأعداد الحقيقية (x ∈ ℝ)');
    expect(displayIn(one('Solve(x/x = 1)'), ar)).toBe('كل الأعداد الحقيقية التي تحقق x ≠ 0');
    expect(displayIn(one('Solve(x^2/x = 0)'), ar)).toBe('لا يوجد حل حقيقي');
  });
  it('rows with roots show their own text', () => {
    const r = one('Solve(x^2 = 4)');
    expect(r.displayKey).toBeUndefined();
    expect(displayIn(r, ar)).toBe('x = −2, x = 2');
  });
});
