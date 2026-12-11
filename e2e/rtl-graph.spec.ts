import { test, expect, open, addInput, setLanguage, downloadText } from './helpers';

// In Arabic the page is dir="rtl"; graph numbers must still read "−2", not "2−".
test('Arabic UI: graph tick labels read left to right, Arabic texts right to left', async ({ page }) => {
  await open(page);
  await setLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await addInput(page, 'Text("مرحبا", (1, 1))');

  // the live canvas draws with an explicit LTR direction instead of inheriting the page's RTL
  expect(await page.evaluate(() => document.querySelector<HTMLCanvasElement>('.canvas-wrap canvas')!.getContext('2d')!.direction)).toBe('ltr');

  await page.getByRole('button', { name: 'القائمة' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.drawer button', { hasText: 'تصدير متجه (SVG)' }).first().click()]);
  const svg = await downloadText(dl);
  expect(svg).toContain('direction="ltr"');
  expect(svg).toContain('>−2</text>');

  // place the exported SVG inside an RTL block (as an Arabic page would) and compare glyph positions
  const pos = await page.evaluate((markup) => {
    const host = document.createElement('div');
    host.dir = 'rtl';
    host.innerHTML = markup;
    document.body.appendChild(host);
    const texts = [...host.querySelectorAll('text')] as SVGTextContentElement[];
    const tick = texts.find((t) => t.textContent === '−2')!;
    const ar = texts.find((t) => t.textContent === 'مرحبا')!;
    const out = {
      minus: tick.getStartPositionOfChar(0).x, two: tick.getStartPositionOfChar(1).x,
      arFirst: ar.getStartPositionOfChar(0).x, arLast: ar.getStartPositionOfChar(4).x, arDir: ar.getAttribute('direction'),
    };
    host.remove();
    return out;
  }, svg);
  expect(pos.minus).toBeLessThan(pos.two);
  expect(pos.arDir).toBe('rtl');
  expect(pos.arFirst).toBeGreaterThan(pos.arLast);
});
