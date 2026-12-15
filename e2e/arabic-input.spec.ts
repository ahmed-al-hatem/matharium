import { addInput, expect, open, setLanguage, state, test } from './helpers';

test.beforeEach(async ({ page }) => open(page));

test('accepts input written the Arabic way: digits, ٫ ، √x, س and command names', async ({ page }) => {
  for (const s of ['f(x) = ٢x + ٣', 'g(x) = 1٫5x', 'h(x) = 2√x', 'k(x) = 2س + 1', 'Intersect(f، g)', 'حل(x^2-5x+6=0)', 'نص("س ص", (1, 2))']) await addInput(page, s);
  await expect(page.locator('.alg-item')).toHaveCount(7);
  await expect(page.locator('.alg-error')).toHaveCount(0);
  await expect(page.locator('.alg-value').last()).toHaveText('x = 2, x = 3');
  // the label keeps its Arabic text as typed
  const objects = (await state(page)).objects;
  expect(objects[objects.length - 1].input).toBe('نص("س ص", (1, 2))');
});

test('Arabic command names appear in autocomplete and Help', async ({ page }) => {
  await setLanguage(page, 'ar');
  const input = page.locator('.alg-input-row input');
  await input.click();
  await input.pressSequentially('تقا');
  const first = page.locator('.ac-list li').first();
  await expect(first).toContainText('Intersect(');
  await expect(first).toContainText('تقاطع');
  await input.fill('');
  await page.locator('.rail button', { hasText: 'مساعدة' }).click();
  await expect(page.getByRole('dialog').getByText('حل(…)')).toBeVisible();
});
