import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { AR_COMMA, AR_DECIMAL, AR_EXP, AR_GROUP, latinNumerals, localizeHtml, localizeNumerals, LRM, numeralsOf } from './numerals';
import { fmt } from '../math/solve';
import { parseNum } from '../apps/probability/NumField';
import { draw } from '../graph2d/renderer';
import { SvgCtx } from '../graph2d/svgctx';
import { DEFAULT_SETTINGS, DEFAULT_VIEW, migrateSettings, useStore, type Settings } from '../store/project';

const ar = (s: string) => localizeNumerals(s, 'arabic');
/** The expected text without the invisible left-to-right marks, which are checked on their own. */
const plain = (s: string) => s.replace(/‎/g, '');

describe('localizeNumerals', () => {
  it('leaves the text as it is with Western digits (the default)', () => {
    for (const s of ['= 1.5', '(0, 1)', '1.2e−5', 'x = 2, x = −3', '']) expect(localizeNumerals(s, 'latin')).toBe(s);
  });

  it('writes the digits ٠-٩ and the decimal separator ٫', () => {
    expect(plain(ar('= 0123456789'))).toBe('= ٠١٢٣٤٥٦٧٨٩');
    expect(plain(ar('= 1.5'))).toBe('= ١٫٥');
    expect(plain(ar('= .25'))).toBe('= ٫٢٥');
    expect(AR_DECIMAL).toBe('٫');
  });

  it('keeps the minus sign (- and −) in front of negatives', () => {
    expect(plain(ar('−3.25'))).toBe('−٣٫٢٥');
    expect(plain(ar('= -7'))).toBe('= -٧');
    expect(plain(ar(fmt(-0.5)))).toBe('−٠٫٥');
  });

  it('separates list items and coordinates with the Arabic comma ،', () => {
    expect(plain(ar('(0, 1)'))).toBe(`(٠${AR_COMMA} ١)`);
    expect(plain(ar('x = 2, x = −3'))).toBe('x = ٢، x = −٣');
    expect(plain(ar('{x = 1, y = 2}'))).toBe('{x = ١، y = ٢}');
  });

  it('never groups thousands (Matharium does not), so ٬ is not written', () => {
    expect(plain(ar('1234567.5'))).toBe('١٢٣٤٥٦٧٫٥');
    expect(ar('1234567.5')).not.toContain(AR_GROUP);
  });

  it('writes scientific notation with أس, as ICU does for Arabic', () => {
    expect(plain(ar('1.2e-5'))).toBe(`١٫٢${AR_EXP}-٥`);
    expect(plain(ar('1.2e−5'))).toBe('١٫٢أس−٥');
    expect(plain(ar('1e+18'))).toBe('١أس١٨');
    // fmt's own output for a huge number
    expect(plain(ar(fmt(2 ** 60)))).toBe('١٫١٥٢٩٢١٥٠٤٦٠٦٨٥أس١٨');
    // Euler's e is a name, not an exponent
    expect(plain(ar('= 2e^x'))).toBe('= ٢e^x');
    expect(plain(ar('= e'))).toBe('= e');
  });

  it('shows fractions, roots and powers', () => {
    expect(plain(ar('= 3/4'))).toBe('= ٣/٤');
    expect(plain(ar('= −√2/2'))).toBe('= −√٢/٢');
    expect(plain(ar('= 2π/3'))).toBe('= ٢π/٣');
    expect(plain(ar('= x^2 + 10x'))).toBe('= x^٢ + ١٠x');
  });

  it('keeps names that end in digits (x2, P1, atan2) as they are', () => {
    expect(plain(ar('P1 = (1, 2)'))).toBe('P1 = (١، ٢)');
    expect(plain(ar('atan2(1, 2) + x_1'))).toBe('atan2(١، ٢) + x_1');
  });

  it('writes the percent sign ٪', () => {
    expect(plain(ar('(95%)'))).toBe('(٩٥٪)');
  });

  it('marks the end of each number left-to-right, so "(١، ٢)" and "١ + ٢" keep their order', () => {
    expect(ar('(0, 1)')).toBe(`(٠${LRM}، ١${LRM})`);
    expect(ar('1 + 2')).toBe(`١${LRM} + ٢${LRM}`);
    expect(ar('1.2e-5')).toBe(`١٫٢أس-٥${LRM}`);
  });
});

describe('latinNumerals (text leaving the app)', () => {
  it('turns a shown result back into 0-9', () => {
    for (const s of ['= 1.5', '(0, 1)', 'x = 2, x = −3', '1.2e−5', '= −√2/2', 'P1 = (1, 2)', '(95%)', '{x = 1, y = 2}']) {
      expect(latinNumerals(ar(s))).toBe(s);
    }
    expect(latinNumerals(ar('1e+18'))).toBe('1e18');
  });
  it('reads Eastern Arabic-Indic digits and the thousands separator too', () => {
    expect(latinNumerals('١٬٢٣٤٫٥')).toBe('1234.5');
    expect(latinNumerals('۱۲')).toBe('12');
  });
  it('leaves Arabic sentences alone', () => {
    expect(latinNumerals('هذا، وذاك')).toBe('هذا، وذاك');
  });
  it('lets the probability fields read what they show', () => {
    for (const v of [1.5, -0.25, 1.2e-5, 3e21]) expect(parseNum(ar(String(v)))).toBe(v);
    expect(parseNum('١٬٢٣٤٫٥')).toBe(1234.5);
  });
});

describe('localizeHtml (KaTeX)', () => {
  const render = (tex: string) => katex.renderToString(tex, { throwOnError: false, strict: false });
  const visible = (html: string) => html.slice(html.indexOf('katex-html'));
  const mathml = (html: string) => html.slice(0, html.indexOf('katex-html'));
  const textOf = (html: string) => html.replace(/<[^>]*>/g, '');
  const tagsOf = (html: string) => html.match(/<[^>]*>/g)!.join('');

  it('changes the visible digits only: tags, sizes and the MathML keep 0-9', () => {
    for (const tex of ['\\frac{1}{2} + 0.5', 'x^{2} - 3x + 1.25', '\\sqrt{12}', '\\left\\{x = 1, y = -2\\right\\}', 'f(x) = 2^{-10}']) {
      const html = render(tex);
      const out = localizeHtml(html, 'arabic');
      expect(tagsOf(out)).toBe(tagsOf(html));
      expect(mathml(out)).toBe(mathml(html));
      expect(textOf(visible(out))).not.toMatch(/[0-9]/);
      expect(textOf(visible(out))).toMatch(/[٠-٩]/);
    }
  });

  it('uses ٫ and ، in typeset math', () => {
    const out = textOf(visible(localizeHtml(render('(0.5, 1)'), 'arabic')));
    expect(out).toContain('٠٫٥');
    expect(out).toContain('،');
  });

  it('keeps entities and leaves Western output unchanged', () => {
    expect(localizeHtml('<span class="katex-html">&#x27;1&amp;2</span>', 'arabic')).toBe(`<span class="katex-html">&#x27;١${LRM}&amp;٢${LRM}</span>`);
    const html = render('\\frac{1}{2}');
    expect(localizeHtml(html, 'latin')).toBe(html);
  });
});

describe('digit style setting', () => {
  it('shows Arabic-Indic digits only in the Arabic interface', () => {
    expect(numeralsOf({ lang: 'ar', numerals: 'arabic' })).toBe('arabic');
    expect(numeralsOf({ lang: 'en', numerals: 'arabic' })).toBe('latin');
    expect(numeralsOf({ lang: 'ar', numerals: 'latin' })).toBe('latin');
    expect(numeralsOf({ lang: 'ar' })).toBe('latin');
    expect(DEFAULT_SETTINGS.numerals).toBe('latin');
  });

  it('is a device preference: never saved in a file, kept when a file is opened', () => {
    const st = useStore.getState();
    st.setSettings({ lang: 'ar', numerals: 'arabic' });
    const file = st.toFile();
    expect('numerals' in file.settings).toBe(false);
    expect('numerals' in migrateSettings({ numerals: 'arabic' })).toBe(false);
    useStore.getState().load({ ...file, settings: { ...file.settings, numerals: 'latin' } as typeof file.settings });
    expect(useStore.getState().settings.numerals).toBe('arabic');
    useStore.getState().setSettings({ lang: 'en', numerals: 'latin' });
  });

  it('draws the axis tick labels of the graph in the chosen digits', () => {
    const svg = (settings: Settings) => {
      const c = new SvgCtx(400, 300);
      draw(c, [], { W: 400, H: 300, view: DEFAULT_VIEW, settings, selectedId: null });
      return [...c.toString().matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
    };
    const western = svg({ ...DEFAULT_SETTINGS, lang: 'ar' });
    expect(western).toContain('2');
    const arabic = svg({ ...DEFAULT_SETTINGS, lang: 'ar', numerals: 'arabic' }).map(plain);
    expect(arabic).toContain('٢');
    expect(arabic).toContain('−٢');
    expect(arabic.some((s) => /[0-9]/.test(s))).toBe(false);
  });
});
