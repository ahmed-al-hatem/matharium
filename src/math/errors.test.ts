import { describe, expect, it } from 'vitest';
import { evaluateAll } from './engine';
import { ENGINE_ERR_CODES, ENGINE_HINT_CODES, type EngineErr } from './errors';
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
  it('√x and 2√x: undefined name, with a hint to use brackets', () => {
    for (const input of ['y = √x', 'y = 2√x']) {
      const r = run1(input);
      expect(r.error).toBe('Undefined variable: sqrtx');
      expect(r.err).toMatchObject({ code: 'undefinedVar', args: ['√x'], hint: { code: 'fnBrackets', args: ['√(x)'] } });
      expect(text(r, 'en')).toEqual({ message: 'Undefined variable: √x', hint: 'Did you mean √(x)? Put brackets around what the function acts on' });
      expect(text(r, 'ar')).toEqual({ message: 'متغير غير معرَّف: √x', hint: 'هل تقصد √(x)؟ ضع ما تعمل عليه الدالة بين قوسين' });
    }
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

  it('a parse error is localized with its place in the input', () => {
    const r = run1('y = ٢x + ٣');
    expect(r.err).toMatchObject({ code: 'syntaxPart', args: ['٢x + ٣', '5'], hint: { code: 'latinInput' } });
    expect(text(r, 'en').message).toBe('Cannot read “٢x + ٣” (character 5)');
    expect(text(r, 'ar').message).toBe('تعذّرت قراءة «٢x + ٣» (الحرف 5)');
    expect(text(run1('y = 3 * * 2'), 'en').message).toBe('A number or variable is missing at character 9');
    expect(text(run1('y = 3 * * 2'), 'ar').message).toBe('ينقص عدد أو متغير عند الحرف 9');
    expect(text(run1('y = (x+1'), 'ar').message).toBe('ينقص قوس الإغلاق )');
    expect(text(run1('y = 2+'), 'en').message).toBe('The input is incomplete: something is missing at the end');
    expect(run1('y = "hi').err?.code).toBe('syntaxQuote');
  });

  it('1,5x: a comma between digits suggests a decimal point', () => {
    const r = run1('y = 1,5x');
    expect(r.err).toMatchObject({ code: 'syntaxOp', args: [',', '6'] });
    expect(text(r, 'en')).toEqual({ message: 'Unexpected , at character 6', hint: 'For decimals use a point: 1.5' });
    expect(text(r, 'ar').hint).toBe('للكسور العشرية استخدم النقطة: 1.5');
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
  ])('%s: English text equals the engine message', (input) => {
    const r = run1(input);
    expect(r.err, input).toBeDefined();
    expect(r.err!.code).not.toBe('other');
    expect(engineErrorText(r.err!, 'en').message).toBe(r.error);
    expect(text(r, 'ar').message).toMatch(/[؀-ۿ]/);
  });
});
