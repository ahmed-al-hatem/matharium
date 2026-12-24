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

  const gif = await page.request.get('og/card.gif');
  expect(gif.ok()).toBe(true);
  const gifBody = await gif.body();
  expect(gifBody.subarray(0, 6).toString('latin1')).toBe('GIF89a');
  expect([gifBody.readUInt16LE(6), gifBody.readUInt16LE(8)]).toEqual([1200, 630]);
  expect(gifBody.length).toBeLessThan(2 * 1024 * 1024); // well under Telegram's 5 MB limit

  expect(await (await page.request.get('robots.txt')).text()).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  expect(await (await page.request.get('sitemap.xml')).text()).toContain(`<loc>${SITE}/</loc>`);

  if (base === '/') {
    // the copy that vercel.json serves to Telegram's and Discord's preview bots: the same page with the moving card
    const animated = await (await page.request.get('share/animated.html')).text();
    expect(animated).toContain(`<meta property="og:image" content="${SITE}/og/card.gif" />`);
    expect(animated).toContain('<meta property="og:image:type" content="image/gif" />');
    expect(animated).not.toContain(`${SITE}/og/card.png`);
  } else {
    // the GitHub Pages mirror stays out of search results and points to the official site
    await page.goto('./');
    await expect(page.locator('head meta[name=robots]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', `${SITE}/`);
  }
});
