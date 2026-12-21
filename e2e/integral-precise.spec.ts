import { addInput, expect, open, setLanguage, test } from './helpers';
import type { Page } from '@playwright/test';

// An integral that the time limit cuts off offers "Compute more precisely", which computes it again with a 2 s limit.
// ∫₀¹⁰ |sin 100x| dx needs some 271,000 evaluations: the test lowers the default limit (150 ms) to 1 ms through the
// dev-only hook in src/main.tsx so the cut-off happens on any machine, while the longer run has plenty of time.

async function cutOffIntegrals(page: Page) {
  await open(page);
  await page.evaluate(() => (window as any).__mathariumTest.setIntegralTimeLimit(1));
}

test('an integral cut off by the time limit can be computed more precisely', async ({ page }) => {
  await cutOffIntegrals(page);
  await addInput(page, 'Integral(abs(sin(100x)), 0, 10)');
  const row = page.locator('.alg-item').last();
  await expect(row.locator('.alg-value')).toHaveText('This integral needs too much computation to evaluate here');
  const button = row.getByRole('button', { name: 'Compute more precisely' });
  await expect(button).toBeEnabled();
  await button.click();
  // the longer run replaces the cut-off result and the button goes away
  await expect(row.locator('.alg-value')).toHaveText('= 6.3644');
  await expect(row.locator('.precise-btn')).toHaveCount(0);
  // the result is kept: another row makes everything evaluate again (still with the 1 ms limit)
  await addInput(page, 'g(x) = x');
  await expect(page.locator('.alg-item').first().locator('.alg-value')).toHaveText('= 6.3644');
  await expect(page.locator('.precise-btn')).toHaveCount(0);
});

test('Arabic: the button reads "احسب بدقة أكبر"', async ({ page }) => {
  await cutOffIntegrals(page);
  await setLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await addInput(page, 'Integral(abs(sin(100x)), 0, 10)');
  const row = page.locator('.alg-item').last();
  await row.getByRole('button', { name: 'احسب بدقة أكبر' }).click();
  await expect(row.locator('.alg-value')).toHaveText('= 6.3644');
});
