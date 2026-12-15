import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HINT_DELAY, LivePreview } from './LivePreview';
import { useStore } from '../store/project';

// Server rendering normally reads Zustand's initial snapshot; read the language set by the test.
vi.mock('../store/project', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/project')>();
  const store = actual.useStore;
  return {
    ...actual,
    useStore: Object.assign((select: (state: ReturnType<typeof store.getState>) => unknown) => select(store.getState()), store),
  };
});

/** The first render; `hintDelay` 0 is the render after typing has paused (no effects run in server rendering). */
function render(input: string, lang: 'en' | 'ar' = 'en', hintDelay = 0) {
  useStore.setState({ settings: { ...useStore.getState().settings, lang } });
  return renderToStaticMarkup(<LivePreview input={input} id="pv" hintDelay={hintDelay} />);
}
const text = (html: string) => html.replace(/<[^>]+>/g, '');
const srText = (html: string) => /<span class="sr-only">([^<]*)<\/span>/.exec(html)?.[1];

describe('LivePreview', () => {
  it('typesets how the input reads, left to right, with a plain-text reading for screen readers', () => {
    const html = render('1/2x');
    expect(html).toMatch(/^<div class="live-preview ok" id="pv" dir="ltr" data-state="ok">/);
    expect(html).toContain('class="katex"');
    // the drawn formula is hidden from screen readers; the description is the plain reading
    expect(html).toContain('<div aria-hidden="true"><div class="live-preview-tex">');
    expect(srText(html)).toBe('Read as: 1 / 2 * x');
    expect(html).not.toContain('live-preview-hint');
    expect(html).not.toMatch(/role=|aria-live/);
  });

  it('shows a gentle hint (not an error) when the input cannot be read yet', () => {
    const html = render('x^2 +');
    expect(html).toContain('data-state="incomplete"');
    expect(html).not.toContain('katex');
    expect(html).not.toContain('alg-error');
    expect(text(html)).toBe('The input is incomplete: something is missing at the end');
  });

  it('waits for a pause in typing before the hint', () => {
    const html = render('(', 'en', HINT_DELAY);
    expect(html).toBe('<div class="live-preview pending" id="pv" dir="ltr" data-state="pending"></div>');
    // a readable input previews at once
    expect(render('x^2', 'en', HINT_DELAY)).toContain('class="katex"');
  });

  it('previews with the missing bracket closed, and says it is missing', () => {
    const html = render('sin(x');
    expect(html).toContain('class="katex"');
    expect(srText(html)).toBe('Read as: sin(x)');
    expect(html).toContain('<div class="live-preview-hint" dir="ltr">A closing bracket ) is missing</div>');
  });

  it('speaks Arabic: the hint is right to left, the formula stays left to right and isolated in the reading', () => {
    const html = render('٢س + (١', 'ar');
    expect(html).toContain('dir="ltr" data-state="incomplete"');
    expect(html).toContain('<div class="live-preview-hint" dir="rtl">ينقص قوس الإغلاق \u2066)\u2069</div>');
    expect(srText(html)).toBe('تُقرأ هكذا: \u20662 * x + 1\u2069');
  });

  it('reuses the engine hint on how to fix the input', () => {
    const html = render('3 +* 2', 'ar');
    expect(text(html)).toContain('ينقص عدد أو متغير عند الموضع');
  });
});
