import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// The page for addresses that have no page (404.html, docs/LANDING.md). Runs against the production build, which
// `vite preview` serves like Vercel and GitHub Pages: an unknown address gets 404.html with status 404.

const noSideways = async (page: Page) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(r.sw).toBeLessThanOrEqual(r.cw);
};

test('an unknown address answers 404 with the English page, and opens the calculator', async ({ page }) => {
  const res = await page.goto('./no/such/page');
  expect(res!.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('h1:visible')).toHaveText('This page is undefined.');
  await expect(page.getByRole('img', { name: 'f(404) is undefined' }).first()).toBeVisible();
  await expect(page).toHaveTitle('Page not found · Matharium');
  await noSideways(page);
  const base = new URL(test.info().project.use.baseURL!).pathname;
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('href', base);
  await page.getByRole('link', { name: 'Open calculator' }).click();
  await expect(page.locator('.topbar')).toBeVisible(); // the calculator (its test hook exists only in dev builds)
  expect(new URL(page.url()).pathname).toBe(`${base}app/`);
});

test('an unknown address under ar/ answers 404 in Arabic, right to left', async ({ page }) => {
  const res = await page.goto('./ar/no-such-page');
  expect(res!.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('h1:visible')).toHaveText('هذه الصفحة غير معرّفة.');
  await expect(page.getByRole('link', { name: 'الرئيسية' })).toHaveAttribute('href', /\/ar\/$/);
  await expect(page.getByRole('link', { name: 'افتح الحاسبة' })).toHaveAttribute('href', /\/app\/$/);
  await noSideways(page);
});

test('the language switch shows the page in Arabic and keeps the choice for the calculator', async ({ page }) => {
  await page.goto('./missing');
  await page.getByRole('button', { name: 'عربي' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('h1:visible')).toHaveText('هذه الصفحة غير معرّفة.');
  expect(await page.evaluate(() => localStorage.getItem('matharium.lang'))).toBe('ar');
  await page.getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('h1:visible')).toHaveText('This page is undefined.');
});

test('the real pages and old links still answer 200', async ({ page }) => {
  for (const p of ['./', './ar/', './app/', './privacy/', './ar/privacy/']) {
    expect((await page.goto(p))!.status(), p).toBe(200);
  }
  await page.goto('./#/cas');
  await expect(page.locator('.topbar')).toBeVisible(); // the calculator (its test hook exists only in dev builds)
  expect(new URL(page.url()).pathname).toMatch(/\/app\/$/);
});

for (const [lang, path] of [['en', './gone'], ['ar', './ar/gone']] as const) {
  test(`on a phone the ${lang} page zooms in on 404 and fits the screen`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.locator(`.nf-${lang} .nf-sm`)).toBeVisible();
    await expect(page.locator(`.nf-${lang} .nf-lg`)).toBeHidden();
    await expect(page.locator('h1:visible')).toBeInViewport();
    await noSideways(page);
  });

  test(`the ${lang} page passes an accessibility check`, async ({ page }) => {
    await page.goto(path);
    await page.waitForTimeout(3600); // the curve has finished drawing
    const r = await new AxeBuilder({ page }).include(`.nf-${lang}`).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}

test('with reduced motion the graph shows its last frame at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./gone');
  const r = await page.evaluate(() => [...document.querySelectorAll('.nf-en .nf-lg .nf-a, .nf-en .nf-lg .nf-b, .nf-en .nf-lg .nf-c')]
    .map((el) => ({ anim: getComputedStyle(el).animationName, opacity: getComputedStyle(el).opacity })));
  expect(r.length).toBe(4);
  for (const x of r) expect(x).toEqual({ anim: 'none', opacity: '1' });
});

test('at 1920 and 1280 px the page fits without sideways scrolling', async ({ page }) => {
  for (const width of [1920, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('./gone');
    await expect(page.locator('h1:visible')).toBeInViewport();
    await noSideways(page);
  }
});
