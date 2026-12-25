import { test, expect, open, setLanguage } from './helpers';

// Visual checks of the Arabic (RTL) interface, from a review of the live site on Dec 15, 2026.

async function arabic(page: import('@playwright/test').Page) {
  await open(page);
  await setLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
}

for (const route of ['graphing', 'cas', 'probability', 'scientific']) {
  for (const width of [1400, 412]) {
    test(`Arabic ${route} at ${width}px has no sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await arabic(page);
      await page.goto(`/app/#/${route}`);
      await page.waitForFunction(() => !!(window as any).__matharium);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
}

test('Arabic CAS hint reads right to left, typed math left to right', async ({ page }) => {
  await arabic(page);
  await page.goto('/app/#/cas');
  const row = page.getByRole('textbox', { name: 'الصف 1' });
  await expect(row).toBeVisible();
  // the example command is isolated, so "Factor(x^4 - 1)" keeps its brackets in the Arabic sentence
  expect(await row.getAttribute('placeholder')).toContain('⁦Factor(x^4 - 1)⁩');
  expect(await row.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
  await row.fill('x^2');
  expect(await row.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
});

test('Arabic algebra input starts on the right while empty', async ({ page }) => {
  await arabic(page);
  const input = page.locator('.alg-input-row input');
  expect(await input.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
  await input.fill('y = 2x');
  expect(await input.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
});

test('Arabic file name uses an Arabic font, font sizes read "14 px"', async ({ page }) => {
  await arabic(page);
  // the monospace font has no Arabic letters; without a fallback the letters of "بدون عنوان" came apart
  expect(await page.locator('.file-name').evaluate((el) => getComputedStyle(el).fontFamily)).toContain('IBM Plex Sans Arabic');
  await page.locator('.stage-gear button').click();
  await page.getByRole('tab').first().click();
  const label = await page.getByLabel('حجم الخط').locator('option').first().textContent();
  expect(label).toBe('⁦12 px⁩');
});
