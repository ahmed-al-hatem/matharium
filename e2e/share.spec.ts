import { test as plain } from '@playwright/test';
import { test, expect, open, state } from './helpers';

const SITE = 'https://matharium.ahmadhatem.dev';
const meta = (page: import('@playwright/test').Page, attr: 'property' | 'name', key: string) =>
  page.locator(`head meta[${attr}="${key}"]`).getAttribute('content');

test('the calculator carries the link-preview and search tags, with absolute addresses', async ({ page }) => {
  await open(page);
  expect(await page.content()).not.toContain('%SITE_URL%');
  expect(await page.locator('head link[rel=canonical]').getAttribute('href')).toBe(`${SITE}/app/`);
  expect(await meta(page, 'property', 'og:url')).toBe(`${SITE}/app/`);
  expect(await meta(page, 'property', 'og:title')).toMatch(/^Matharium/);
  expect(await meta(page, 'property', 'og:description')).toBeTruthy();
  // the card's address carries a hash of its files, so chat apps fetch a changed card instead of a cached one
  const image = (await meta(page, 'property', 'og:image'))!;
  expect(image).toMatch(new RegExp(`^${SITE}/og/card\\.png\\?v=[0-9a-f]{8}$`));
  const version = image.split('?v=')[1];
  expect(await meta(page, 'property', 'og:video')).toBe(`${SITE}/og/card.mp4?v=${version}`);
  expect(await meta(page, 'property', 'og:video:secure_url')).toBe(`${SITE}/og/card.mp4?v=${version}`);
  expect(await meta(page, 'property', 'og:video:type')).toBe('video/mp4');
  expect(await meta(page, 'property', 'og:video:width')).toBe('1200');
  expect(await meta(page, 'property', 'og:video:height')).toBe('630');
  expect(await meta(page, 'property', 'og:image:width')).toBe('1200');
  expect(await meta(page, 'property', 'og:image:height')).toBe('630');
  expect(await meta(page, 'property', 'og:image:alt')).toBeTruthy();
  expect(await meta(page, 'name', 'twitter:card')).toBe('summary_large_image');
  expect(await meta(page, 'name', 'twitter:image')).toBe(image);
  expect(await page.locator('head meta[name=robots]').count()).toBe(0); // the official site is indexed
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld).toMatchObject({ '@type': 'WebApplication', name: 'Matharium', url: `${SITE}/app/`, isAccessibleForFree: true });
});

test('the tab title names the open app, in the interface language', async ({ page }) => {
  await open(page);
  expect((await state(page)).mode).toBe('graphing');
  await expect(page).toHaveTitle('Graphing Calculator — Matharium');
  await page.goto('/app/#/cas');
  await expect(page).toHaveTitle('CAS Calculator — Matharium');
  await page.evaluate(() => (window as any).__matharium.getState().setSettings({ lang: 'ar' }));
  await expect(page).toHaveTitle('حاسبة الجبر الرمزي — Matharium');
});

// the plain test: the app's script is blocked on purpose, so the helpers' console check would fail on that
plain('a saved Arabic choice turns the page right-to-left before the app loads', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('matharium.lang', 'ar'));
  await page.route('**/src/main.tsx', (r) => r.abort());
  await page.goto('/app/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
});

plain.describe('in an Arabic browser', () => {
  plain.use({ locale: 'ar-SY' });
  plain('a first visit stays English and left-to-right', async ({ page }) => {
    expect(await page.evaluate(() => navigator.language)).toBe('ar-SY');
    await page.route('**/src/main.tsx', (r) => r.abort());
    await page.goto('/app/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
