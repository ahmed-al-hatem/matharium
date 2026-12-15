import type { Page } from '@playwright/test';
import { addInput, expect, open, setLanguage, setMode, state, test } from './helpers';

/** Shown text without the invisible left-to-right marks written after each Arabic-Indic number (src/i18n/numerals.ts). */
const noMarks = (s: string | null) => (s ?? '').replace(/‎/g, '');
const shown = (page: Page, selector: string, i = 0) => async () => noMarks(await page.locator(selector).nth(i).textContent());

/** Settings → General → Digits (shown in the Arabic interface only). */
async function setDigits(page: Page, numerals: 'latin' | 'arabic') {
  await page.locator('.stage-gear button').click();
  await page.getByRole('tab').first().click();
  await page.locator('#spanel-general label', { hasText: 'شكل الأرقام' }).locator('select').selectOption(numerals);
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => open(page));

test('Arabic-Indic digits for results in the Arabic interface; input, files and English stay 0-9', async ({ page }) => {
  // an option of the Arabic interface only
  const option = page.locator('#spanel-general option[value="arabic"]');
  await page.locator('.stage-gear button').click();
  // the gear opens Settings on the Graphics tab
  await page.getByRole('tab').first().click();
  await expect(page.locator('#spanel-general')).toBeVisible();
  await expect(option).toHaveCount(0);
  await page.keyboard.press('Escape');

  await setLanguage(page, 'ar');
  await addInput(page, 'Integral(x^2, 0, 1)');
  await addInput(page, 'Solve(x^2 - 5x + 6 = 0)');
  // the default is unchanged: 0-9
  await expect(page.locator('.alg-value span').nth(0)).toHaveText('= 1/3');
  await expect(page.locator('.alg-value span').nth(1)).toHaveText('x = 2, x = 3');

  await page.locator('.stage-gear button').click();
  await page.getByRole('tab').first().click();
  await expect(option).toHaveCount(1);
  await page.keyboard.press('Escape');
  await setDigits(page, 'arabic');
  await expect(page.locator('html')).toHaveAttribute('data-numerals', 'arabic');
  await expect.poll(shown(page, '.alg-value span', 0)).toBe('= ١/٣');
  await expect.poll(shown(page, '.alg-value span', 1)).toBe('x = ٢، x = ٣');
  // ≈ shows the decimal with the Arabic decimal separator
  await page.locator('.alg-value').nth(0).getByRole('button', { name: 'عرض القيمة العشرية' }).click();
  await expect.poll(shown(page, '.alg-value span', 0)).toBe('= ٠٫٣٣٣٣');
  // the typeset row (KaTeX) shows ٥ and ٦; its MathML, read by screen readers and copied, keeps 5 and 6
  const tex = page.locator('.alg-item').nth(1).locator('.alg-tex');
  await expect(tex.locator('.katex-html')).toContainText('٥');
  expect(await tex.locator('.katex-html').textContent()).not.toMatch(/[0-9]/);
  expect(await tex.locator('.katex-mathml').textContent()).toContain('5');

  // what was typed, and what is saved, stays in 0-9
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['Integral(x^2, 0, 1)', 'Solve(x^2 - 5x + 6 = 0)']);
  const file = await page.evaluate(() => (window as any).__matharium.getState().toFile());
  expect(JSON.stringify(file)).not.toMatch(/[٠-٩]/);
  expect('numerals' in file.settings).toBe(false);

  // remembered on this device
  expect(await page.evaluate(() => localStorage.getItem('matharium.numerals'))).toBe('arabic');
  await page.waitForTimeout(800); // autosave
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expect.poll(shown(page, '.alg-value span', 1)).toBe('x = ٢، x = ٣');

  // English shows 0-9 and hides the option; back in Arabic the choice returns
  await setLanguage(page, 'en');
  await expect(page.locator('.alg-value span').nth(1)).toHaveText('x = 2, x = 3');
  await setLanguage(page, 'ar');
  await expect.poll(shown(page, '.alg-value span', 1)).toBe('x = ٢، x = ٣');
  await setDigits(page, 'latin');
  await expect(page.locator('.alg-value span').nth(1)).toHaveText('x = 2, x = 3');
  await expect(page.locator('html')).toHaveAttribute('data-numerals', 'latin');
});

const setSettings = (page: Page, s: Record<string, unknown>) =>
  page.evaluate((patch) => (window as any).__matharium.getState().setSettings(patch), s);

test('Scientific and Probability show their results in Arabic-Indic digits', async ({ page }) => {
  await setMode(page, 'Scientific');
  await expect(page.locator('.sci-rows')).toBeVisible();
  const row = (i: number) => page.locator('.sci-row').nth(i).locator('input');
  await row(0).fill('2^10');
  await row(0).press('Enter');
  await row(1).fill('1/2');
  await row(1).press('Enter');
  await expect(page.locator('.sci-row .sci-value')).toHaveText(['1024', '1/2']);

  // (the Settings dialog path is covered above)
  await setSettings(page, { lang: 'ar', numerals: 'arabic' });
  await expect.poll(shown(page, '.sci-row .sci-value', 0)).toBe('١٠٢٤');
  await expect.poll(shown(page, '.sci-row .sci-value', 1)).toBe('١/٢');
  // the rows keep what was typed
  await expect(row(0)).toHaveValue('2^10');

  // the mean and standard deviation of the distribution
  await setSettings(page, { lang: 'en' });
  await setMode(page, 'Probability');
  await expect(page.locator('.prob-app .pp-plot svg')).toBeVisible();
  await setSettings(page, { lang: 'ar' });
  const moments = page.locator('.pp-moments');
  await expect(moments).toContainText(/[٠-٩]/);
  expect(noMarks(await moments.textContent())).not.toMatch(/[0-9]/);
});
