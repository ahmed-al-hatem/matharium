import { addInput, expect, open, setLanguage, test } from './helpers';

test('Arabic graph table shows 1/x as undefined only at zero on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page);
  await setLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await addInput(page, 'f(x) = 1/x');
  await page.getByRole('button', { name: 'الجدول', exact: true }).click();

  const table = page.getByRole('table');
  await expect(table.locator('thead th')).toHaveText(['x', 'f(x)']);
  const resultAt = (x: string) => table.locator('tbody tr')
    .filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^${x}$`) }) })
    .getByRole('cell').nth(1);
  await expect(resultAt('−1')).toHaveText('−1');
  await expect(resultAt('1')).toHaveText('1');
  const zero = resultAt('0');
  await zero.scrollIntoViewIfNeeded();
  await expect(zero).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(zero).toHaveText('ليس عددًا حقيقيًا');
});
