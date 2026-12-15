import { addInput, expect, open, setLanguage, setMode, state, test } from './helpers';

test.beforeEach(async ({ page }) => open(page));

const input = (page: import('@playwright/test').Page) => page.locator('.alg-input-row input');
const preview = (page: import('@playwright/test').Page) => page.locator('.alg-input-row .live-preview');

test('shows how the input reads while typing, and is what the input is described by', async ({ page }) => {
  const field = input(page);
  await field.click();
  await expect(preview(page)).toHaveCount(0); // nothing typed yet
  await field.pressSequentially('1/2x');
  await expect(preview(page).locator('.katex')).toBeVisible();
  // 1/2x is read as (1/2)·x: the plain reading is what a screen reader gets, the drawing is hidden from it
  await expect(preview(page).locator('.sr-only')).toHaveText('Read as: 1 / 2 * x');
  await expect(preview(page).locator('.katex').locator('xpath=ancestor::*[@aria-hidden="true"]')).toHaveCount(1);
  await expect(field).toHaveAttribute('aria-describedby', (await preview(page).getAttribute('id'))!);
  // nothing is announced while typing
  await expect(page.locator('#mth-live')).toHaveText('');

  await field.fill('1/(2x)');
  await expect(preview(page).locator('.sr-only')).toHaveText('Read as: 1 / (2 * x)');

  // Enter adds the row and the empty input shows no preview
  await field.press('Enter');
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['1/(2x)']);
  await expect(preview(page)).toHaveCount(0);
  await expect(field).not.toHaveAttribute('aria-describedby', /./);
});

test('input that cannot be read yet gets a gentle hint, not an error, and typing goes on', async ({ page }) => {
  const field = input(page);
  await field.click();
  await field.pressSequentially('x^2 +');
  await expect(preview(page).locator('.live-preview-hint')).toHaveText('The input is incomplete: something is missing at the end');
  await expect(page.locator('.alg-input-row .alg-error')).toHaveCount(0);
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await expect(field).toBeFocused();
  await field.pressSequentially(' 1');
  await expect(field).toHaveValue('x^2 + 1');
  await expect(preview(page).locator('.live-preview-hint')).toHaveCount(0);
  await expect(preview(page).locator('.sr-only')).toHaveText('Read as: x ^ 2 + 1');
  expect((await state(page)).objects).toHaveLength(0);
});

test('an unclosed bracket is closed in the preview and named in the hint', async ({ page }) => {
  await input(page).fill('f(x) = sin(x');
  await expect(preview(page).locator('.katex')).toBeVisible();
  await expect(preview(page).locator('.sr-only')).toHaveText('Read as: f(x) = sin(x)');
  await expect(preview(page).locator('.live-preview-hint')).toHaveText('A closing bracket ) is missing');
});

test('the preview shows only while the input has the focus; a click on it keeps the focus', async ({ page }) => {
  const field = input(page);
  await field.fill('y = 2x + 1');
  await expect(preview(page).locator('.katex')).toBeVisible();
  await preview(page).click();
  await expect(field).toBeFocused();
  await field.evaluate((el: HTMLInputElement) => el.blur());
  await expect(preview(page)).toHaveCount(0);
  await field.focus();
  await expect(preview(page).locator('.katex')).toBeVisible();
});

test('after Enter shows an error, the input is described by the error, then by the preview again', async ({ page }) => {
  await addInput(page, 'Segment(A)');
  const field = input(page);
  const errId = await field.getAttribute('aria-describedby');
  await expect(page.locator(`[id="${errId}"] .alg-error`)).toContainText('Segment needs 2 arguments');
  await field.fill('Segment(A, B)');
  await expect(field).toHaveAttribute('aria-describedby', (await preview(page).getAttribute('id'))!);
});

test('Arabic: the input previews as the normalized math, left to right; the hint reads right to left', async ({ page }) => {
  await setLanguage(page, 'ar');
  const field = input(page);
  await field.fill('ص = ٢س + ١');
  await expect(preview(page)).toHaveAttribute('dir', 'ltr');
  await expect(preview(page).locator('.katex')).toBeVisible();
  await expect(preview(page).locator('.sr-only')).toHaveText('تُقرأ هكذا: ⁦y = 2 * x + 1⁩');
  await field.fill('حل(س^2 = ٤');
  await expect(preview(page).locator('.sr-only')).toHaveText('تُقرأ هكذا: ⁦Solve(x ^ 2 = 4)⁩');
  const hint = preview(page).locator('.live-preview-hint');
  await expect(hint).toHaveAttribute('dir', 'rtl');
  await expect(hint).toContainText('ينقص قوس الإغلاق');
  // the formula sits at the left of the input even in the right-to-left layout
  const tex = (await preview(page).locator('.katex').boundingBox())!;
  const box = (await field.boundingBox())!;
  expect(tex.x - box.x).toBeLessThan(box.width / 2);
});

test('the edit of an existing row previews too', async ({ page }) => {
  await addInput(page, 'f(x) = x^2');
  await page.locator('.alg-item').first().locator('.alg-body').click();
  const edit = page.locator('.alg-item').first().locator('input');
  await edit.fill('f(x) = √x');
  await expect(page.locator('.alg-item').first().locator('.live-preview .sr-only')).toHaveText('Read as: f(x) = sqrt(x)');
});

test('CAS rows preview while typing', async ({ page }) => {
  await setMode(page, 'CAS');
  const row = page.locator('.cas-row').first();
  await row.locator('input').fill('Solve(x^2 = 2');
  await expect(row.locator('.live-preview .sr-only')).toHaveText('Read as: Solve(x ^ 2 = 2)');
  await expect(row.locator('.live-preview-hint')).toHaveText('A closing bracket ) is missing');
});

test('reduced motion: the preview does not fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await input(page).fill('x^2');
  const tex = preview(page).locator('.live-preview-tex');
  await expect(tex).toBeVisible();
  expect(await tex.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
});
