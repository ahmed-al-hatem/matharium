import { expect, setMode, test, waitForAutosave } from './helpers';
import type { Page } from '@playwright/test';

/** Switch the language from Settings → General (the app's own tabs come first on the page, so not the shared helper). */
async function setLanguage(page: Page, lang: 'en' | 'ar') {
  await page.locator('.stage-gear button').click();
  await page.locator('#spanel-general select').first().selectOption(lang);
  await page.keyboard.press('Escape');
}

async function openProb(page: Page) {
  await page.goto('/app/#/probability');
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expect(page.locator('.prob-app .pp-plot svg')).toBeVisible();
}
const prob = (page: Page) => page.locator('.pp-result .pp-prob');
const bound = (page: Page, k: 'a' | 'b') => page.locator(`[data-bound=${k}]`);

/** Drag a bound handle on the plot by dx pixels (to the right on screen, in both languages). */
async function dragHandle(page: Page, k: 'a' | 'b', dx: number) {
  const box = (await page.locator(`[data-handle=${k}] circle`).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(x + (dx * i) / 5, y);
  await page.mouse.up();
}

test('dragging a bound on the plot changes the probability', async ({ page }) => {
  await openProb(page);
  // standard normal, P(X ≤ 1)
  await expect(prob(page)).toHaveValue('0.8413');
  await dragHandle(page, 'b', 90);
  await expect(prob(page)).not.toHaveValue('0.8413');
  const b = Number(await bound(page, 'b').inputValue());
  expect(b).toBeGreaterThan(1);
  expect(Number(await prob(page).inputValue())).toBeGreaterThan(0.8413);
  // and to the left, below 1
  await dragHandle(page, 'b', -200);
  expect(Number(await bound(page, 'b').inputValue())).toBeLessThan(1);

  // keyboard: the handle is a slider
  const before = await bound(page, 'b').inputValue();
  await page.locator('[data-handle=b]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(bound(page, 'b')).not.toHaveValue(before);

  // interval mode has two handles; dragging a changes P(a ≤ X ≤ b)
  await page.getByRole('radio', { name: 'Interval: P(a ≤ X ≤ b)' }).click();
  await expect(page.locator('[data-handle]')).toHaveCount(2);
  const p0 = await page.locator('output.pp-prob').textContent();
  await dragHandle(page, 'a', -60);
  await expect(page.locator('output.pp-prob')).not.toHaveText(p0!);
});

test('switching distributions, the table, the inverse and the acceptance values', async ({ page }) => {
  await openProb(page);
  // inverse: a probability gives the bound, Φ⁻¹(0.975) ≈ 1.96
  await prob(page).fill('0.975');
  await expect(bound(page, 'b')).toHaveValue('1.96'); // shown at 4 decimal places
  expect(await page.evaluate(() => (window as any).__matharium.getState().data.dist.b)).toBeCloseTo(1.959964, 6);

  await page.locator('.pp-select').selectOption('binomial');
  await expect(page.locator('[data-param=n]')).toHaveValue('10');
  await expect(page.locator('[data-param=p]')).toHaveValue('0.5');
  await expect(page.locator('.pp-bar')).toHaveCount(11);
  await page.locator('.pp-digits select').selectOption('6');
  await bound(page, 'b').fill('3');
  await expect(prob(page)).toHaveValue('0.171875');
  // the P(X = k) table, with the region highlighted
  const rows = page.locator('.pp-table tbody tr');
  await expect(rows).toHaveCount(11);
  await expect(rows.nth(3)).toContainText('0.11718'); // P(X = 3) = 0.1171875
  await expect(page.locator('.pp-table tbody tr.on')).toHaveCount(4);
  // normal approximation overlay
  await page.getByLabel('Normal approximation', { exact: true }).check();
  await expect(page.locator('.pp-overlay')).toHaveCount(1);
  // cumulative view
  await page.getByLabel('Cumulative', { exact: true }).check();
  await expect(page.locator('.pp-dot')).toHaveCount(11);
  await page.getByLabel('Cumulative', { exact: true }).uncheck();

  // a parameter change updates the value; a bad one shows an error
  await page.locator('[data-param=n]').fill('20');
  await expect(prob(page)).toHaveValue('0.001288');
  await page.locator('[data-param=p]').fill('1.5');
  await expect(page.locator('.pp-error')).toContainText('success probability');
  await page.locator('[data-param=p]').fill('0.5');

  await page.locator('.pp-select').selectOption('t');
  await expect(page.locator('.pp-table')).toHaveCount(0);
  await expect(page.locator('[data-param=df]')).toHaveValue('10');
  await prob(page).fill('0.975');
  await expect(bound(page, 'b')).toHaveValue(/^2\.228139/);

  // the state is saved with the app's workspace: it survives switching apps and reloading
  await setMode(page, 'Graphing');
  await setMode(page, 'Probability');
  await expect(page.locator('.pp-select')).toHaveValue('t');
  await waitForAutosave(page);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expect(page.locator('.pp-select')).toHaveValue('t');
  await expect(page.locator('[data-param=df]')).toHaveValue('10');
});

test('statistics: a one-mean T test with its interval and critical region', async ({ page }) => {
  await openProb(page);
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await page.locator('.pp-select').selectOption('tMean1');
  await expect(page.locator('[data-out=stat]')).toHaveText('t = 0.8131');
  await expect(page.locator('[data-out=p]')).toHaveText('0.4262');
  await expect(page.locator('[data-out=ci]')).toHaveText('[4.6852, 5.7148]');
  await expect(page.locator('[data-out=decision]')).toHaveText('Do not reject H₀');
  await expect(page.locator('.pp-fill')).toHaveCount(2); // two-sided: both tails
  await page.locator('[data-field=mean]').fill('6');
  await expect(page.locator('[data-out=decision]')).toHaveText('Reject H₀');

  await page.locator('.pp-select').selectOption('chi2Ind');
  await expect(page.locator('[data-out=stat]')).toHaveText('χ² = 10.7458');
  await expect(page.locator('[data-out=df]')).toHaveText('2');
  await page.getByRole('button', { name: 'Rows +' }).click();
  await expect(page.locator('.pp-input tbody tr')).toHaveCount(3);
  await expect(page.locator('.pp-error')).toBeVisible(); // the new row is all zeros
});

test('the probability calculator works in Arabic and at phone width', async ({ page }) => {
  await openProb(page);
  await setLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('tab', { name: 'التوزيع' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'الإحصاء' })).toBeVisible();
  await expect(page.locator('.pp-select option:checked')).toHaveText('الطبيعي');
  // the plot stays left-to-right: dragging right raises b
  await dragHandle(page, 'b', 90);
  expect(Number(await bound(page, 'b').inputValue())).toBeGreaterThan(1);
  await page.locator('.pp-select').selectOption('poisson');
  await expect(page.getByRole('table', { name: 'جدول الاحتمالات' })).toBeVisible();
  await page.getByRole('tab', { name: 'الإحصاء' }).click();
  await expect(page.locator('[data-out=decision]')).toHaveText('لا نرفض H₀');

  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole('tab', { name: 'التوزيع' }).click();
  await expect(page.locator('.pp-plot svg')).toBeVisible();
  const overflow = await page.evaluate(() => {
    const el = document.querySelector('.prob-app')!;
    return [el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - window.innerWidth];
  });
  expect(overflow).toEqual([0, 0]);
  // the handle can be dragged at phone width too
  const before = await bound(page, 'b').inputValue();
  await dragHandle(page, 'b', 40);
  await expect(bound(page, 'b')).not.toHaveValue(before);
});
