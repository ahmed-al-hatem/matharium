import { describe, expect, it } from 'vitest';
import { evaluateAll } from './engine';
import { describeError, ENGINE_ERR_CODES, ENGINE_HINT_CODES, type EngineErr } from './errors';
import { normalize, normalizeTracked } from './parser';
import { translate } from '../i18n/i18n';
import { engineErrorText } from '../i18n/engineErrors';
import type { MObj } from './types';

const o = (input: string, name = 'f1'): MObj => ({ id: name, name, input, color: '#000', visible: true });
const run1 = (input: string) => evaluateAll([o(input)])[0];
/** Arabic text without the left-to-right isolates around code. */
const plain = (s = '') => s.replace(/[⁦-⁩]/g, '');
const text = (r: { err?: EngineErr }, lang: 'en' | 'ar') => { const t = engineErrorText(r.err!, lang); return { message: plain(t.message), hint: plain(t.hint) }; };
const placeholders = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();

describe('engine error texts', () => {
  const keys = [...ENGINE_ERR_CODES.map((c) => `graph.err.${c}`), 'graph.err.needArg', ...ENGINE_HINT_CODES.map((h) => `graph.hint.${h}`)];

  it.each(keys)('%s has English and Arabic text with the same placeholders', (k) => {
    const en = translate('en', k), ar = translate('ar', k);
    expect(en, k).not.toBe(k);
    expect(ar, k).toMatch(/[؀-ۿ]/);
    expect(placeholders(ar), k).toEqual(placeholders(en));
  });
});

describe('engine errors are structured and translated', () => {
  it('√x and 2√x are read as √(x) (Arabic input, #25): no error', () => {
    for (const input of ['y = √x', 'y = 2√x']) expect(run1(input).error, input).toBeUndefined();
  });

  it('sqrtx: undefined name, with a hint to use brackets', () => {
    const r = run1('y = sqrtx');
    expect(r.error).toBe('Undefined variable: sqrtx');
    expect(r.err).toMatchObject({ code: 'undefinedVar', args: ['sqrtx'], hint: { code: 'fnBrackets', args: ['sqrt(x)'] } });
    expect(text(r, 'en')).toEqual({ message: 'Undefined variable: sqrtx', hint: 'Did you mean sqrt(x)? Put brackets around what the function acts on' });
    expect(text(r, 'ar')).toEqual({ message: 'متغير غير معرَّف: sqrtx', hint: 'هل تقصد sqrt(x)؟ ضع ما تعمل عليه الدالة بين قوسين' });
  });

  it('sinx and sqrt x suggest brackets', () => {
    expect(run1('y = sinx').err?.hint).toEqual({ code: 'fnBrackets', args: ['sin(x)'] });
    expect(run1('y = lnx').err?.hint).toEqual({ code: 'fnBrackets', args: ['ln(x)'] });
    expect(run1('y = sqrt x').err?.hint).toEqual({ code: 'fnBrackets', args: ['sqrt(x)'] });
  });

  it('ax: letters written together, with a hint to multiply', () => {
    const r = run1('y = ax^2');
    expect(r.error).toBe('Undefined variable: ax');
    expect(text(r, 'en')).toEqual({ message: 'Undefined variable: ax', hint: 'To multiply, write a*x or a x' });
    expect(text(r, 'ar')).toEqual({ message: 'متغير غير معرَّف: ax', hint: 'للضرب اكتب a*x أو a x' });
  });

  it('Arabic digits are accepted (#25): no error', () => {
    expect(run1('y = ٢x + ٣').error).toBeUndefined();
  });

  it('a parse error is localized with its place in the input', () => {
    const r = run1('y = جيب(x)');
    expect(r.err).toMatchObject({ code: 'syntaxPart', args: ['جيب(x)', '5'], hint: { code: 'arabicVars' } });
    expect(text(r, 'en').message).toBe('Cannot read “جيب(x)” (character 5)');
    expect(text(r, 'ar')).toEqual({
      message: 'تعذّرت قراءة «جيب(x)» (الموضع 5)',
      hint: 'اكتب المتغيرات x وy (أو س وص) والأرقام 0–9 أو ٠–٩، وضع مسافة أو * بين الرموز المضروبة',
    });
    expect(text(run1('y = 3 * * 2'), 'en').message).toBe('A number or variable is missing at character 9');
    expect(text(run1('y = 3 * * 2'), 'ar').message).toBe('ينقص عدد أو متغير عند الموضع 9');
    expect(text(run1('y = (x+1'), 'ar').message).toBe('ينقص قوس الإغلاق )');
    expect(text(run1('y = 2+'), 'en').message).toBe('The input is incomplete: something is missing at the end');
    expect(run1('y = "hi').err?.code).toBe('syntaxQuote');
  });

  it('1,5x: a comma between digits suggests a decimal point', () => {
    const r = run1('y = 1,5x');
    expect(r.err).toMatchObject({ code: 'syntaxOp', args: [',', '6'] });
    expect(text(r, 'en')).toEqual({ message: 'Unexpected “,” at character 6', hint: 'For decimals use a point (or ٫): 1.5' });
    expect(text(r, 'ar').hint).toBe('للأعداد العشرية استخدم النقطة (أو الفاصلة العشرية ٫): 1.5');
  });

  // review of #24: the place was counted in the rewritten text (π → pi, ² → ^2, ٢ → 2, √x → sqrt(x) …)
  it.each([
    ['y = π +* 2', '8'], ['y = x² +* 2', '9'], ['y = 2 × x +* 2', '12'], ['y = √(x) +* 2', '11'], ['y = √x +* 2', '9'],
    ['y = ٢x +* ٣', '9'], ['حل(س +* ٢)', '7'], ["f'(x) +* 2", '8'], ['y = sin(30°) +* 2', '15'], ['   y = π +* 2', '11'],
    ['x^2 + y^2 = 1 +* 2', '16'], ['Text("π +*", (1, 2 +* 3))', '21'], ['y = (1,5)*x', '7'],
  ])('%s: the error points at character %s of what was typed', (input, at) => {
    const r = run1(input);
    expect(r.err?.args[r.err.args.length - 1], input).toBe(at);
    expect(text(r, 'en').message).toMatch(new RegExp(`at character ${at}$`));
  });

  it('when the place is not certain, no number is given', () => {
    const r = run1('x +* 2 = x +* 2');
    expect(r.err).toEqual({ code: 'syntaxValueHere', args: [] });
    expect(text(r, 'en').message).toBe('A number or variable is missing');
    expect(text(r, 'ar').message).toBe('ينقص عدد أو متغير');
  });

  it('(1, 2, 3, 4): too many coordinates, not a missing bracket', () => {
    const r = run1('A = (1, 2, 3, 4)');
    expect(r.err).toEqual({ code: 'pointCoords', args: [] });
    expect(text(r, 'en').message).toBe('A point has 2 or 3 coordinates');
    expect(text(r, 'ar').message).toBe('النقطة لها إحداثيان أو ثلاثة إحداثيات فقط');
    expect(run1('A = (1,5, 2,5, 3)').err).toMatchObject({ code: 'pointCoords', hint: { code: 'decimalPoint', args: ['1.5'] } });
    // a bracket that really is missing is still reported as one
    expect(run1('y = (x+1').err?.code).toBe('syntaxParen');
  });

  it('a long run of digits is described in linear time', () => {
    const input = `y = ${'1'.repeat(100000)}x ,5`;
    const e = Object.assign(new SyntaxError('Unexpected operator , (char 3)'), { char: 3 });
    const t = performance.now();
    expect(describeError(e, input)).toMatchObject({ code: 'syntaxOpHere', args: [','] });
    // the old /(\d+),(\d+)/ took seconds here
    expect(performance.now() - t).toBeLessThan(500);
    expect(describeError(e, 'y = 12,5x')).toMatchObject({ hint: { code: 'decimalPoint', args: ['12.5'] } });
  });

  it('normalize remembers where each character came from', () => {
    const input = 'y = ٢√x + π²';
    const t = normalizeTracked(input);
    expect(t.text).toBe(normalize(input));
    expect(t.text).toBe('y = 2sqrt(x) + pi^2');
    // sqrt comes from √; the added brackets point at the operand x and at the space after it
    expect([...t.text].map((_c, i) => input[t.at[i]]).join('')).toBe('y = ٢√√√√xx  + ππ²²');
  });

  it('missing arguments show the command signature', () => {
    const r = run1('Segment(A)');
    expect(r.error).toBe('Segment needs 2 arguments');
    expect(text(r, 'en')).toEqual({ message: 'Segment needs 2 arguments', hint: 'Write it like this: Segment( <Point>, <Point 2> )' });
    expect(text(r, 'ar')).toEqual({ message: 'عدد مُدخلات الأمر Segment أقل من المطلوب (2)', hint: 'اكتبه هكذا: Segment( <نقطة>, <النقطة 2> )' });
  });

  it('unknown commands and functions suggest the right name', () => {
    expect(text(run1('Solv(x = 1)'), 'en')).toEqual({ message: 'Unknown command: Solv', hint: 'Did you mean Solve(…)?' });
    expect(text(run1('integral(x)'), 'ar')).toEqual({ message: 'دالة غير معروفة: integral', hint: 'هل تقصد الأمر Integral(…)؟ أسماء الأوامر تبدأ بحرف كبير' });
    expect(text(run1('Derivative(f)'), 'en')).toEqual({ message: 'Unknown function: f', hint: 'Define it first, e.g. f(x) = x^2' });
    expect(run1('Foo(x)').err?.hint).toBeUndefined();
  });

  it('dependency and condition errors are translated', () => {
    const r = evaluateAll([o('a = b + 1', 'a'), o('b = a + 1', 'b')]);
    expect(r[0].err?.code).toBe('circular');
    expect(text(r[0], 'ar').message).toBe('يعتمد على كائن غير موجود أو على نفسه');
    const shown = evaluateAll([{ ...o('y = x'), showIf: 'qq > 1' }])[0];
    expect(shown.showIfErr?.code).toBe('undefinedVar');
    expect(text({ err: shown.showIfErr }, 'ar').message).toBe('متغير غير معرَّف: qq');
  });

  it('Arabic texts isolate code so it keeps its left-to-right order', () => {
    expect(engineErrorText(run1('y = ax^2').err!, 'ar').hint).toBe('للضرب اكتب ⁦a*x⁩ أو ⁦a x⁩');
  });

  // the English template of an engine error is the engine's own message, so the two cannot drift apart
  it.each([
    'Segment(A)', 'Intersect(f)', 'Mean({})', 'FitLog({(0, 1), (1, 2)})', 'FitPoly({(1, 2), (2, 3)}, 2)', 'Text(hello, (1, 2))',
    'Stroke({(0, 0)})', 'RiemannSum(x^2, 0, 1, 4, "middle")', 'Solve(a x = 1)', 'Steps(Circle((0, 0), 1))', 'Factor(sin(x))',
    'Foo(x)', 'Derivative(f)', 'y = ax', 'Circle((0, 0), (1, 1), (2, 2))', 'Normal(0, -1)', 'Area((1, 2))', 'Length(5)',
    'f(x, y, z) = x', 'x^2 + z', 'Midpoint((1, 2))', 'TaylorPolynomial(x, 0, 30)', 'Binomial(10, 2)',
    'TaylorPolynomial(floor(x), 0.5, 6)', 'TaylorPolynomial(abs(x), 0, 2)',
  ])('%s: English text equals the engine message', (input) => {
    const r = run1(input);
    expect(r.err, input).toBeDefined();
    expect(r.err!.code).not.toBe('other');
    expect(engineErrorText(r.err!, 'en').message).toBe(r.error);
    expect(text(r, 'ar').message).toMatch(/[؀-ۿ]/);
  });
});

describe('errors from the calculus and Solve code merged with #24 (#19, #20, #18)', () => {
  const inMode = (input: string, angle: 'rad' | 'deg') => evaluateAll([o(input)], 4, {}, { angle })[0];

  it.each(['rad', 'deg'] as const)('TaylorPolynomial errors are coded in %s mode (degree range, cannot differentiate, not differentiable)', (angle) => {
    const deg = inMode('TaylorPolynomial(sin(x), 0, 21)', angle);
    expect(deg.err).toEqual({ code: 'taylorDegree', args: [] });
    expect(text(deg, 'ar').message).toBe('الدرجة يجب أن تكون بين 0 و20');
    // floor has no symbolic derivative, and above degree 4 numeric derivatives are not trusted
    const cant = inMode('TaylorPolynomial(floor(x), 0.5, 6)', angle);
    expect(cant.err).toEqual({ code: 'cantDiff', args: [] });
    expect(cant.error).toBe('Cannot differentiate this function symbolically');
    expect(text(cant, 'ar').message).toBe('تعذّر اشتقاق هذه الدالة رمزيًا');
    const at = inMode('TaylorPolynomial(abs(x), 0, 2)', angle);
    expect(at.err).toEqual({ code: 'notDiffAt', args: [] });
    expect(text(at, 'ar').message).toBe('الدالة غير قابلة للاشتقاق عند هذه النقطة');
  });

  it('Solve with an unknown letter keeps the coded error with #20 solver', () => {
    expect(run1('Solve(a x = 1)').err).toMatchObject({ code: 'unknownVars', args: ['a'] });
  });

  it('a divergent integral or an identity is a translated value line, not an error', () => {
    for (const input of ['Integral(1/x, -1, 1)', 'Solve(x + 1 = x + 1)']) {
      const r = run1(input);
      expect(r.error, input).toBeUndefined();
      expect(r.displayKey, input).toBeDefined();
    }
  });
});
