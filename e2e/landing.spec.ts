import { test, expect, state } from './helpers';

// The landing page is at the root and the calculator in app/ (docs/LANDING.md). Links made before the move still work.

test('links from before the move open the calculator in app/', async ({ page }) => {
  await page.goto('/#/cas');
  await page.waitForFunction(() => !!(window as any).__matharium);
  expect(new URL(page.url()).pathname).toBe('/app/');
  expect(await page.evaluate(() => location.hash)).toBe('#/cas');
  expect((await state(page)).mode).toBe('cas');
});

test('the root opens the landing page, which links to the calculator', async ({ page }) => {
  await page.goto('/');
  expect(new URL(page.url()).pathname).toBe('/');
  await page.getByRole('link', { name: 'Open calculator' }).first().click();
  await page.waitForFunction(() => !!(window as any).__matharium);
  expect(new URL(page.url()).pathname).toBe('/app/');
});
