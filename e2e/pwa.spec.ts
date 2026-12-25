import { test, expect } from '@playwright/test';

// Runs against the production build served under the deployed base path, "/" by default (see playwright.config.ts).
test('is installable and keeps working offline', async ({ page, context }) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const { origin, pathname: base } = new URL(test.info().project.use.baseURL!); // http://localhost:4173/ (see playwright.config.ts)
  page.on('request', (r) => { if (!r.url().startsWith(`${origin}/`)) external.push(r.url()); });

  await page.goto('./app/');
  await expect(page.locator('.topbar')).toBeVisible();

  // manifest
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifestUrl = new URL(href!, page.url()).href;
  expect(manifestUrl).toBe(`${origin}${base}manifest.webmanifest`);
  const manifest = await (await page.request.get(manifestUrl)).json();
  expect(manifest).toMatchObject({ name: 'Matharium', display: 'standalone', start_url: 'app/', scope: '.' });
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  // one shortcut per app of the suite, opening it by deep link
  expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toEqual(
    ['graphing', 'geometry', '3d', 'cas', 'probability', 'scientific'].map((id) => `app/#/${id}`));
  for (const icon of manifest.icons) {
    expect((await page.request.get(new URL(icon.src, manifestUrl).href)).ok(), icon.src).toBe(true);
  }

  // service worker installs and takes control after a reload
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(`${origin}${base}`);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  // offline: the app, KaTeX, fonts and the lazy 3D view all come from the cache
  await context.setOffline(true);
  await page.reload();
  const input = page.locator('.alg-input-row input');
  await input.fill('f(x) = sin(x)');
  await input.press('Enter');
  await expect(page.locator('.alg-item .katex')).toBeVisible();
  await expect.poll(() => page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')),
  )).toEqual(expect.arrayContaining(['STIX Two Text', 'Space Grotesk', 'JetBrains Mono', 'Caveat']));

  await page.locator('.mode-pill').click();
  await page.getByRole('menuitemradio', { name: '3D Graphing', exact: true }).click();
  await expect(page.locator('.canvas-3d canvas')).toBeVisible();

  expect(external, 'requests leaving the app origin').toEqual([]);
  expect(errors).toEqual([]);
});

test('first CAS use computes a derivative offline after caching Graphing', async ({ page, context }) => {
  await page.goto('./app/#/graphing');
  await expect(page.locator('.app-title')).toHaveText('Graphing Calculator');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.locator('.mode-pill').click();
  await page.getByRole('menuitemradio', { name: 'CAS', exact: true }).click();
  const row = page.locator('.cas-row').first();
  await row.locator('input').fill('Derivative(x^3)');
  await row.locator('input').press('Enter');
  await expect(row.locator('.cas-result')).toHaveAttribute('data-text', '3x²', { timeout: 15_000 });
});

test('Arabic CAS distinguishes jumps, unknown parameters and values offline at 360px', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => localStorage.setItem('matharium.lang', 'ar'));
  await page.goto('./app/#/graphing');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.locator('.mode-pill').click();
  await page.getByRole('menuitemradio', { name: 'الجبر الرمزي', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const cases = [
    ['Limit((floor(x)),x,0)', 'النهاية الثنائية غير موجودة'],
    ['Limit(1+(floor(x)),x,0)', 'النهاية الثنائية غير موجودة'],
    ['Limit(floor(-x^2),x,0)', '−1'],
    ['Limit(a/x,x,0)', 'لم يتمكن المحرك من تحديد النهاية'],
    ['Limit((x^2-a^2)/(x-a),x,a)', '2a'],
  ];
  for (const [index, [command, expected]] of cases.entries()) {
    const row = page.locator('.cas-row').nth(index);
    await row.locator('input').fill(command);
    await row.locator('input').press('Enter');
    if (expected === '−1' || expected === '2a') {
      await expect(row.locator('.cas-result')).toHaveAttribute('data-text', expected);
    } else {
      await expect(row.locator('.cas-error')).toHaveText(expected);
    }
  }
});
