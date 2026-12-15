import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, open, setMode, state, test, waitForAutosave } from './helpers';

const rowInput = (page: Page, i: number) => page.locator('.sci-row').nth(i).locator('input');
const results = (page: Page) => page.locator('.sci-row .sci-value');

async function openScientific(page: Page) {
  await open(page);
  await setMode(page, 'Scientific');
  await expect(page.locator('.sci-rows')).toBeVisible();
}

/** Type into row i and press Enter (which moves on to the next row, adding one at the end). */
async function enterRow(page: Page, i: number, text: string) {
  const input = rowInput(page, i);
  await input.fill(text);
  await input.press('Enter');
}

/** The keyboard starts open on wide screens and opens on touch focus; otherwise press its toggle. */
async function openKeyboard(page: Page) {
  const kb = page.getByRole('group', { name: 'Keyboard' });
  if (!(await kb.isVisible())) await page.locator('.kb-toggle').click();
  await expect(kb).toBeVisible();
  return kb;
}

const setSettings = (page: Page, s: Record<string, unknown>) =>
  page.evaluate((patch) => (window as any).__matharium.getState().setSettings(patch), s);

test('editing an earlier row updates the rows after it (ans and variables)', async ({ page }) => {
  await openScientific(page);
  await enterRow(page, 0, 'a = 5');
  await expect(rowInput(page, 1)).toBeFocused();
  await enterRow(page, 1, 'a * 2');
  await enterRow(page, 2, 'ans + 1');
  await expect(page.locator('.sci-num')).toHaveText(['1)', '2)', '3)', '4)']);
  await expect(results(page)).toHaveText(['5', '10', '11']);

  await rowInput(page, 0).fill('a = 7');
  await expect(results(page)).toHaveText(['7', '14', '15']);

  // the history is the app's own data and survives a reload (autosave)
  await waitForAutosave(page);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expect(page.locator('.sci-rows')).toBeVisible();
  await expect(results(page)).toHaveText(['7', '14', '15']);
  expect((await state(page)).mode).toBe('scientific');
});

test('acceptance values, exact / ≈ toggle and the angle unit', async ({ page }) => {
  await openScientific(page);
  const rows = ['2^10', '1/3 + 1/6', '5!', 'nCr(5, 2)', 'ans * 2', 'sin(30)'];
  for (const [i, r] of rows.entries()) await enterRow(page, i, r);
  await expect(page.locator('.sci-angle')).toHaveText('RAD');
  await expect(results(page).nth(0)).toHaveText('1024');
  await expect(results(page).nth(1)).toHaveText('1/2');
  await expect(results(page).nth(2)).toHaveText('120');
  await expect(results(page).nth(3)).toHaveText('10');
  await expect(results(page).nth(4)).toHaveText('20');

  // ≈ shows the decimal value of that row only
  const approx = page.locator('.sci-row').nth(1).locator('.approx-btn');
  await approx.click();
  await expect(results(page).nth(1)).toHaveText('0.5');
  await expect(approx).toHaveAttribute('aria-pressed', 'true');

  // degrees from Settings: the bar shows it and sin(30) is exactly 1/2
  await page.locator('.sci-angle').click();
  await page.locator('select.field').filter({ has: page.locator('option[value="deg"]') }).selectOption('deg');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sci-angle')).toHaveText('DEG');
  await expect(results(page).nth(5)).toHaveText('1/2');
});

test('scientific keyboard: 123, f(x) and ABC tabs type into the row', async ({ page }) => {
  await openScientific(page);
  await rowInput(page, 0).click();
  const kb = await openKeyboard(page);
  await expect(kb.locator('.kb-tabs button')).toHaveText(['123', 'f(x)', 'ABC']);
  await kb.getByRole('button', { name: '2', exact: true }).click();
  await kb.getByRole('button', { name: 'x²' }).click();
  await kb.getByRole('button', { name: 'Enter' }).click();
  await expect(results(page).nth(0)).toHaveText('4');

  await kb.getByRole('button', { name: 'f(x)' }).click();
  await kb.getByRole('button', { name: 'nCr' }).click();
  await kb.getByRole('button', { name: '123' }).click();
  await kb.getByRole('button', { name: '6', exact: true }).click();
  await kb.getByRole('button', { name: 'Move right' }).click();
  await kb.getByRole('button', { name: '2', exact: true }).click();
  await expect(rowInput(page, 1)).toHaveValue('nCr(6,2)');
  await expect(results(page).nth(1)).toHaveText('15');

  await kb.getByRole('button', { name: 'ABC' }).click();
  await expect(kb.getByRole('button', { name: 'Shift' })).toBeVisible();
  await expect(kb.getByRole('button', { name: 'Space', exact: true })).toBeVisible();
});

test('table and statistics sections', async ({ page }) => {
  await openScientific(page);
  await enterRow(page, 0, 'f(x) = x^2 + 1');
  await expect(page.locator('.sci-note').first()).toHaveText('Defined f(x)');

  await page.getByRole('tab', { name: 'Table' }).click();
  await page.getByLabel('Function to tabulate').fill('f');
  const table = page.locator('.sci-values tbody tr');
  await expect(table).toHaveCount(10);
  await expect(table.nth(2)).toHaveText('25');
  await page.getByLabel('Step').fill('0.5');
  await expect(table.nth(1).locator('td')).toHaveText(['0.5', '1.25']);

  await page.getByRole('tab', { name: 'Statistics' }).click();
  await page.getByLabel('x values (list)').fill('2, 4, 4, 4, 5, 5, 7, 9');
  const stats = page.locator('.sci-stats');
  await expect(stats.getByRole('row', { name: /Mean x̄/ }).locator('td')).toHaveText('5');
  await expect(stats.getByRole('row', { name: /σx/ }).locator('td')).toHaveText('2');
  await page.getByLabel(/^y values/).fill('1, 2, 3, 4, 5, 6, 7, 8');
  await expect(page.getByRole('heading', { name: 'Two-variable statistics' })).toBeVisible();
  await expect(stats.getByRole('row', { name: /Correlation r/ })).toBeVisible();
});

test('exports the history as CSV and text', async ({ page }) => {
  await openScientific(page);
  await enterRow(page, 0, '1/3 + 1/6');
  await enterRow(page, 1, 'ans * 4');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  expect(await readFile((await csv.path())!, 'utf8')).toBe('#,input,result\r\n1,1/3 + 1/6,1/2\r\n2,ans * 4,2\r\n');
  const [txt] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Text' }).click()]);
  expect(await readFile((await txt.path())!, 'utf8')).toContain('1) 1/3 + 1/6  →  1/2');
});

test('Arabic: texts, right-to-left layout and errors', async ({ page }) => {
  await openScientific(page);
  await setSettings(page, { lang: 'ar' });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('tab', { name: 'الحاسبة' })).toHaveAttribute('aria-selected', 'true');
  await enterRow(page, 0, 'b + 1');
  await expect(page.locator('.sci-error')).toHaveText('متغير غير معرَّف: b');
  await expect(page.locator('.sci-error')).not.toHaveAttribute('role', /./);
  await expect(page.locator('#mth-live')).toHaveText('الصف 1: متغير غير معرَّف: b');
  await enterRow(page, 1, '1/4');
  await expect(results(page).nth(0)).toHaveText('1/4');
  // the result line stays left to right, so it reads "= 1/4" and not "1/4 ="
  const line = page.locator('.sci-result').first();
  const eq = (await line.locator('.eq').boundingBox())!, value = (await line.locator('.sci-value').boundingBox())!;
  expect(eq.x).toBeLessThan(value.x);
  await page.getByRole('tab', { name: 'الإحصاء' }).click();
  await expect(page.getByLabel('قيم x (قائمة)')).toBeVisible();
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 375, height: 760 }, hasTouch: true });

  test('rows fit the screen and the keyboard opens', async ({ page }) => {
    await openScientific(page);
    await enterRow(page, 0, '2^10');
    await expect(results(page).nth(0)).toHaveText('1024');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.locator('.sci-row').nth(0)).toBeInViewport();
    await page.getByRole('group', { name: 'Keyboard' }).getByRole('button', { name: 'Close' }).click().catch(() => {});
    await expect(page.locator('.kb-toggle')).toBeVisible();
    await page.locator('.kb-toggle').tap();
    await expect(page.getByRole('group', { name: 'Keyboard' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Space', exact: true })).toBeVisible();
  });
});
