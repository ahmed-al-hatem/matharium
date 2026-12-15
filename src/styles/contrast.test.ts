import { describe, expect, it } from 'vitest';

// WCAG 2.1 contrast of the colours in app.css, read from the file itself so a later edit cannot quietly break AA.
// Read with node's fs: Vitest turns CSS imports (also ?raw) into empty strings. The project has no node types, hence the untyped import.
const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':'));
const read = (rel: string): string => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('./app.css');
const appCss = ['../apps/cas/cas.css', '../apps/scientific/scientific.css', '../apps/probability/probability.css'].map(read);

type RGBA = [number, number, number, number];

const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const vars = new Map([...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

function color(v: string): RGBA {
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) return color(vars.get(ref[1]) ?? '');
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as RGBA;
  const rgba = /^rgba\(([^)]+)\)$/.exec(v);
  if (rgba) return rgba[1].split(',').map(Number) as RGBA;
  throw new Error(`not a colour: ${v}`);
}
/** A translucent colour laid over an opaque one. */
const over = (top: RGBA, bottom: RGBA): RGBA => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1) as RGBA;
const lum = (c: RGBA) => {
  const [r, g, b] = c.slice(0, 3).map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function ratio(fg: RGBA, bg: RGBA) {
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}
/** CSS `filter: brightness(k)` on an opaque colour. */
const bright = (c: RGBA, k: number): RGBA => [...c.slice(0, 3).map((x) => Math.min(255, x * k)), 1] as RGBA;

const WHITE: RGBA = [255, 255, 255, 1];
const BGS = ['--bg-canvas', '--bg-pure-black', '--bg-panel', '--bg-raised', '--bg-hover'].map((v) => [v, color(`var(${v})`)] as const);

describe('colour contrast (WCAG 2.1 AA)', () => {
  it('reads the palette from app.css', () => {
    expect(vars.get('--text-muted-axes')).toMatch(/^#/);
    expect(vars.get('--accent-blue-fill')).toMatch(/^#/);
    expect(vars.get('--line-field')).toMatch(/^#/);
  });

  it.each(BGS)('muted text is at least 4.5:1 on %s', (_, bg) => {
    expect(ratio(color('var(--text-muted-axes)'), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('muted text is at least 4.5:1 on the key hover, the selected row and the active menu row', () => {
    const muted = color('var(--text-muted-axes)');
    expect(ratio(muted, color('#222322'))).toBeGreaterThanOrEqual(4.5); // .key:hover (the space key)
    expect(ratio(muted, over([50, 130, 246, 0.06], color('var(--bg-panel)')))).toBeGreaterThanOrEqual(4.5); // .alg-item.selected
    expect(ratio(muted, over(color('var(--accent-soft)'), color('var(--bg-raised)')))).toBeGreaterThanOrEqual(4.5); // .app-menu button.active
  });

  it('white text on filled blue buttons is at least 4.5:1, also brightened on hover', () => {
    const fill = color('var(--accent-blue-fill)');
    expect(ratio(WHITE, fill)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(WHITE, bright(fill, 1.1))).toBeGreaterThanOrEqual(4.5); // .pill-btn:hover
  });

  it('no rule puts white text on the line blue', () => {
    for (const src of [css, ...appCss]) {
      for (const rule of src.match(/[^{}]+\{[^}]*\}/g) ?? []) {
        if (/background:\s*var\(--accent-blue\)/.test(rule)) expect(rule).not.toMatch(/color:\s*#fff\b/);
      }
    }
  });

  it.each(BGS)('blue text and links are at least 4.5:1 on %s', (_, bg) => {
    expect(ratio(color('var(--accent-blue)'), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('form field borders are at least 3:1 against the field and the panel around it', () => {
    const border = color('var(--line-field)');
    for (const bg of ['--bg-canvas', '--bg-panel', '--bg-raised']) expect(ratio(border, color(`var(${bg})`)), bg).toBeGreaterThanOrEqual(3);
    for (const sel of ['.range-edit select', '.range-edit input, .field', '.color-field']) {
      const rule = css.slice(css.indexOf(`${sel} {`)).split('}')[0];
      expect(rule, sel).toMatch(/border: 1px solid var\(--line-field\)/);
    }
  });

  it('the old values failed (the test measures what it says)', () => {
    expect(ratio(color('#787978'), color('var(--bg-raised)'))).toBeLessThan(4.5);
    expect(ratio(WHITE, color('var(--accent-blue)'))).toBeLessThan(4.5);
    expect(ratio(over(color('var(--line-strong)'), color('var(--bg-canvas)')), color('var(--bg-canvas)'))).toBeLessThan(3);
  });
});
