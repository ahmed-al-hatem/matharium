import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { closers, previewOf, PREVIEW_MAX_LENGTH, type Preview } from './preview';

const ok = (p: Preview) => {
  if (p.kind !== 'ok') throw new Error(`expected a reading, got ${JSON.stringify(p)}`);
  return p;
};
/** KaTeX can typeset it without an error (the preview renders with throwOnError: false, so an error would show as red source). */
const typesets = (tex: string) => expect(() => katex.renderToString(tex, { throwOnError: true, strict: false })).not.toThrow();

describe('live preview: how an input reads', () => {
  it('is empty for blank or very long input', () => {
    expect(previewOf('')).toEqual({ kind: 'empty' });
    expect(previewOf('   ')).toEqual({ kind: 'empty' });
    expect(previewOf('x+'.repeat(PREVIEW_MAX_LENGTH))).toEqual({ kind: 'empty' });
  });

  it('shows how an ambiguous product is read', () => {
    // the reason for the preview: 1/2x is (1/2)·x, not 1/(2x)
    expect(ok(previewOf('1/2x'))).toEqual({ kind: 'ok', tex: '\\frac{1}{2}~x', text: '1 / 2 * x' });
    expect(ok(previewOf('1/(2x)')).tex).toBe('\\frac{1}{2~x}');
    expect(ok(previewOf('1/(2x)')).text).toBe('1 / (2 * x)');
    // letters written together are one name (the engine then suggests a x)
    expect(ok(previewOf('ax^2')).tex).toBe('{\\mathit{ax}}^{2}');
  });

  it('reads definitions, equations, points, lists and commands as the engine does', () => {
    expect(ok(previewOf('f(x) = x^2')).tex).toBe('f(x) = {x}^{2}');
    expect(ok(previewOf('f(x) := x^2')).text).toBe('f(x) := x ^ 2');
    expect(ok(previewOf('a = 5')).tex).toBe('a = 5');
    expect(ok(previewOf('eq1: x + y = 2')).tex).toBe('\\mathit{eq1} : x+y = 2');
    expect(ok(previewOf('y = 2x + 1')).tex).toBe('y = 2~x+1');
    expect(ok(previewOf('x^2 + y^2 <= 9')).tex).toBe('{x}^{2}+{y}^{2} \\le 9');
    expect(ok(previewOf('1 < x < 3')).text).toBe('1 < x < 3');
    expect(ok(previewOf('A = (1, 2)')).tex).toBe('A = \\left(1, 2\\right)');
    expect(ok(previewOf('(2; 30°)')).tex).toBe('\\left(2;\\ 30{}^{\\circ}\\right)');
    expect(ok(previewOf('{1, 2, 3}')).tex).toBe('\\left\\{1, 2, 3\\right\\}');
    expect(ok(previewOf('Segment(A, B)')).tex).toBe('\\mathrm{Segment}\\left(A, B\\right)');
    expect(ok(previewOf('Text("a_b", (1, 2))')).tex).toBe('\\mathrm{Text}\\left(\\text{“a\\_b”}, \\left(1, 2\\right)\\right)');
  });

  it('previews names that are not defined yet (nothing is evaluated)', () => {
    expect(ok(previewOf('a x^2 + b')).tex).toBe('a~{x}^{2}+b');
    expect(ok(previewOf('g(x) + h(2)')).kind).toBe('ok');
  });

  it('shows typed symbols the way they are meant', () => {
    expect(ok(previewOf('2√x')).tex).toBe('2~\\sqrt{x}');
    expect(ok(previewOf('sin(30°)'))).toEqual({ kind: 'ok', tex: '\\sin\\left(30{}^{\\circ}\\right)', text: 'sin(30°)' });
    expect(ok(previewOf('x^2°')).tex).toBe('{x}^{2}{}^{\\circ}');
    expect(ok(previewOf("f'(x)"))).toEqual({ kind: 'ok', tex: "f'\\left(x\\right)", text: "f'(x)" });
    expect(ok(previewOf("f''(2)")).tex).toBe("f''\\left(2\\right)");
    // log is base 10 in Matharium (compile.ts userLogs)
    expect(ok(previewOf('log(x)')).tex).toBe('\\log_{10}\\left(x\\right)');
    expect(ok(previewOf('3 × 2 ÷ π')).text).toBe('3 * 2 / pi');
  });

  it('previews Arabic input as the normalized math', () => {
    expect(ok(previewOf('٢س + ١'))).toEqual({ kind: 'ok', tex: '2~x+1', text: '2 * x + 1' });
    expect(ok(previewOf('ص = ٣٫٥س'))).toEqual({ kind: 'ok', tex: 'y = 3.5~x', text: 'y = 3.5 * x' });
    expect(ok(previewOf('حل(س^2 = 4)')).tex).toBe('\\mathrm{Solve}\\left({x}^{2} = 4\\right)');
    expect(ok(previewOf('(١، ٢)')).tex).toBe('\\left(1, 2\\right)');
    // quoted text is kept as typed
    expect(ok(previewOf('نص("س ص", (1, 2))')).tex).toBe('\\mathrm{Text}\\left(\\text{“س ص”}, \\left(1, 2\\right)\\right)');
  });

  it('closes open brackets for the preview and says which one is missing', () => {
    expect(previewOf('sin(x')).toEqual({ kind: 'incomplete', err: { code: 'syntaxParen', args: [')'] }, tex: '\\sin\\left(x\\right)', text: 'sin(x)' });
    expect(previewOf('f(x) = sqrt(x^2 + [1')).toMatchObject({ kind: 'incomplete', err: { code: 'syntaxParen', args: [']'] } });
    expect(previewOf('(١، ٢')).toMatchObject({ kind: 'incomplete', tex: '\\left(1, 2\\right)' });
    expect(previewOf('"hi')).toMatchObject({ kind: 'incomplete', err: { code: 'syntaxQuote', args: [] }, tex: '\\text{“hi”}' });
  });

  it('gives the engine error code (with its place in what was typed) for input that cannot be read yet', () => {
    expect(previewOf('x^2 +')).toEqual({ kind: 'incomplete', err: { code: 'syntaxEnd', args: [] } });
    expect(previewOf('y =')).toEqual({ kind: 'incomplete', err: { code: 'syntaxEnd', args: [] } });
    expect(previewOf('Solve(x^2,')).toEqual({ kind: 'incomplete', err: { code: 'syntaxEnd', args: [] } });
    expect(previewOf('3 +* 2')).toEqual({ kind: 'incomplete', err: { code: 'syntaxValue', args: ['4'] } });
    // the place counts the Arabic digits as typed
    expect(previewOf('٣ +* ٢')).toEqual({ kind: 'incomplete', err: { code: 'syntaxValue', args: ['4'] } });
    expect(previewOf('a)')).toMatchObject({ kind: 'incomplete', err: { code: 'syntaxOp', args: [')', '2'] } });
  });

  it('never throws, whatever is typed', () => {
    for (const s of ['(', ')', '((', '=', '==', ',', ';', '"', '\\', '√', '°', '[1, 2', 'f(', 'Solve(', '{', '؛', 'x^', '1e', '..', '$1', '$', 'Intersect(f، g']) {
      expect(() => previewOf(s), s).not.toThrow();
    }
  });

  it('produces LaTeX KaTeX can typeset', () => {
    for (const s of ['1/2x', 'f(x) = x^2', 'sin(30°)', 'x^2°', "f'(x)", 'eq1: x + y = 2', '(2; 30°)', 'Text("50% & #1 {x}_^~\\\\", (1, 2))', 'Text("a\\\\b")',
      '[1, 2; 3, 4]', 'r = 2θ', '٢س + ١', 'sin(x', '$1', 'x != 2', 'abs(x) >= 1']) {
      const p = previewOf(s);
      if (p.kind !== 'empty' && p.tex) typesets(p.tex);
    }
  });
});

describe('closers', () => {
  it('lists the brackets left open, innermost first', () => {
    expect(closers('f(x')).toBe(')');
    expect(closers('{(1, [2')).toBe('])}');
    expect(closers('(1, 2)')).toBe('');
  });
  it('ignores brackets inside text and closes an open quote', () => {
    expect(closers('Text("(", (1')).toBe('))');
    expect(closers('Text("a')).toBe('")');
  });
  it('adds nothing after a stray closing bracket (the parser reports it)', () => {
    expect(closers('a) + (b')).toBe('');
    expect(closers('(a]')).toBe('');
  });
});
