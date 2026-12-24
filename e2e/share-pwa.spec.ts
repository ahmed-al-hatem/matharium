import { test, expect } from '@playwright/test';

// Runs against the production build (see playwright.config.ts), "/" like the official site unless PWA_BASE_PATH is set.
const SITE = 'https://matharium.ahmadhatem.dev';

/** Width and height from a PNG's header. */
const pngSize = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];

test('the build serves the share card, robots.txt and the sitemap', async ({ page }) => {
  const { pathname: base } = new URL(test.info().project.use.baseURL!);

  const png = await page.request.get('og/card.png');
  expect(png.ok()).toBe(true);
  expect(png.headers()['content-type']).toContain('image/png');
  const pngBody = await png.body();
  expect(pngSize(pngBody)).toEqual([1200, 630]);
  expect(pngBody.length).toBeLessThan(300 * 1024); // WhatsApp drops larger preview images

  const mp4 = await page.request.get('og/card.mp4');
  expect(mp4.ok()).toBe(true);
  expect(mp4.headers()['content-type']).toContain('video/mp4');
  const mp4Body = await mp4.body();
  expect(mp4Body.subarray(4, 8).toString('latin1')).toBe('ftyp'); // an MP4 file
  expect(mp4Body.length).toBeLessThan(1024 * 1024); // small enough for every preview bot to fetch quickly

  expect(await (await page.request.get('robots.txt')).text()).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  expect(await (await page.request.get('sitemap.xml')).text()).toContain(`<loc>${SITE}/</loc>`);

  if (base !== '/') {
    // the GitHub Pages mirror stays out of search results and points to the official site
    await page.goto('./');
    await expect(page.locator('head meta[name=robots]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', `${SITE}/`);
  }
});
