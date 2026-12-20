import { expect, open, setLanguage, test } from './helpers';
import type { Page } from '@playwright/test';

// Narrow phones: every graph view button (home, grid, zoom in, zoom out, full screen) lies wholly inside the graph and
// on screen, with a 40px touch target, and the graph keeps a usable height (rules in src/styles/app.css, max-width
// 500px): at least 45% of the screen height while the math keyboard is closed; with it open at least 31% of the screen
// height (120px on screens up to 700px tall), and never pushed up under the top bar.

const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 844 }];
const LANGS = ['en', 'ar'] as const;

async function expectButtonsInside(page: Page, label: string) {
  const ih = page.viewportSize()!.height, iw = page.viewportSize()!.width;
  const wrap = (await page.locator('.stage .canvas-wrap').boundingBox())!;
  // the whole graph is visible: below the top bar, above the bottom of the screen
  const bar = (await page.locator('.topbar').boundingBox())!;
  expect(wrap.y, `${label} graph top`).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  expect(wrap.y + wrap.height, `${label} graph bottom`).toBeLessThanOrEqual(ih + 1);
  const buttons = page.locator('.stage .view-ctrls .fab');
  await expect(buttons).toHaveCount(5);
  for (let i = 0; i < 5; i++) {
    const b = buttons.nth(i);
    await expect(b, `${label} button ${i}`).toBeInViewport({ ratio: 1 });
    const box = (await b.boundingBox())!;
    const name = `${label} ${await b.getAttribute('aria-label')}`;
    // inside the graph
    expect(box.x, name).toBeGreaterThanOrEqual(wrap.x - 0.5);
    expect(box.y, name).toBeGreaterThanOrEqual(wrap.y - 0.5);
    expect(box.x + box.width, name).toBeLessThanOrEqual(wrap.x + wrap.width + 0.5);
    expect(box.y + box.height, name).toBeLessThanOrEqual(wrap.y + wrap.height + 0.5);
    // inside the screen
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.y, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(iw);
    expect(box.y + box.height, name).toBeLessThanOrEqual(ih);
    // a finger-sized target
    expect(box.width, name).toBeGreaterThanOrEqual(40);
    expect(box.height, name).toBeGreaterThanOrEqual(40);
  }
}

for (const size of SIZES) {
  for (const lang of LANGS) {
    test(`phone ${size.width}x${size.height} (${lang}): graph buttons inside the graph, graph at least 45% high`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page);
      if (lang === 'ar') {
        await setLanguage(page, 'ar');
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await page.locator('.stage .canvas-wrap canvas').waitFor();

      // keyboard closed
      await page.evaluate(() => (window as any).__matharium.getState().setKeyboard(false));
      await expect(page.locator('.keyboard')).toHaveCount(0);
      await expect.poll(async () => (await page.locator('.stage').boundingBox())!.height, 'graph height')
        .toBeGreaterThanOrEqual(size.height * 0.45 - 1);
      await expectButtonsInside(page, `${lang} keyboard closed`);

      // keyboard open: the graph is shorter, the buttons still fit
      await page.locator('.stage .kb-toggle').tap();
      await expect(page.locator('.keyboard')).toBeVisible();
      const minOpen = size.height <= 700 ? 120 : size.height * 0.31;
      await expect.poll(async () => (await page.locator('.stage').boundingBox())!.height, 'graph height, keyboard open')
        .toBeGreaterThanOrEqual(minOpen - 1);
      await expectButtonsInside(page, `${lang} keyboard open`);
      // the keyboard itself is wholly on screen
      const kb = (await page.locator('.keyboard').boundingBox())!;
      expect(kb.y + kb.height).toBeLessThanOrEqual(size.height + 1);
    });
  }
}
