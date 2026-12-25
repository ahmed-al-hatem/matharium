import { test, expect, state } from './helpers';

// The landing page is at the root and the calculator in app/ (docs/LANDING.md). Links made before the move still work.

test('links from before the move open the calculator in app/', async ({ page }) => {
  await page.goto('/#/cas');
  await page.waitForFunction(() => !!(window as any).__matharium);
  expect(new URL(page.url()).pathname).toBe('/app/');
  expect(await page.evaluate(() => location.hash)).toBe('#/cas');
  expect((await state(page)).mode).toBe('cas');
});

test('the landing page opens the calculator, and each app by its link', async ({ page }) => {
  await page.goto('/');
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.locator('h1')).toContainText('Write an equation.');
  await expect(page.locator('#mh-graphing-en a')).toHaveAttribute('href', 'app/#/graphing');
  await page.locator('#mh-intro-en [data-open-app]').click();
  await page.waitForFunction(() => !!(window as any).__matharium);
  expect(new URL(page.url()).pathname).toBe('/app/');
});

test('an app dot glides to its step, and the background follows', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'CAS', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CAS', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#mh-cas-en h2')).toBeInViewport();
});

test('/#connect from the README lands on the AI section, with the same install links as the app', async ({ page }) => {
  await page.goto('/#connect');
  await expect(page.locator('#connect h2')).toBeInViewport();
  await expect(page.locator('#connect a[data-mcp="cursor"]')).toHaveAttribute('href', /^https:\/\/cursor\.com\/install-mcp\?name=matharium&config=/);
  await expect(page.locator('#connect')).toContainText('Codex');
  // the ready request for an agent, as in the app's Connect dialog
  await expect(page.locator('#connect [data-click="copyCodePrompt"]')).toHaveText('Copy prompt');
  await expect(page.locator('#connect [data-click="copyCodexPrompt"]')).toHaveText('Copy prompt');
});

test('the questions open one at a time', async ({ page }) => {
  await page.goto('/');
  const q = (n: number) => page.locator(`#faq-b${n}-en`);
  await expect(q(0)).toHaveAttribute('aria-expanded', 'true');
  await q(2).click();
  await expect(q(2)).toHaveAttribute('aria-expanded', 'true');
  await expect(q(0)).toHaveAttribute('aria-expanded', 'false');
});

test('the Arabic landing page is right to left, and opens the calculator in Arabic', async ({ page }) => {
  await page.goto('/ar/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('h1')).toContainText('اكتب معادلة،');
  await page.locator('#mh-intro-ar [data-open-app]').click();
  await page.waitForFunction(() => !!(window as any).__matharium);
  expect(new URL(page.url()).pathname).toBe('/app/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('the privacy pages exist in both languages and link to each other', async ({ page }) => {
  await page.goto('/privacy/');
  await expect(page.locator('h1')).toHaveText('Privacy');
  await page.locator('a.mh-lang').click();
  await expect(page).toHaveURL(/\/ar\/privacy\/$/);
  await expect(page.locator('h1')).toHaveText('الخصوصية');
  // the page starts at its title; the way back is the logo in the header
  for (const path of ['/privacy/', '/ar/privacy/']) {
    await page.goto(path);
    await expect(page.locator('.pv-head > :first-child')).toHaveJSProperty('tagName', 'H1');
    await expect(page.locator('header a[href="../"], header a[href="../../"]').first()).toBeVisible();
  }
});

test('the landing page carries its own canonical address and the English preview', async ({ page }) => {
  const SITE = 'https://matharium.ahmadhatem.dev';
  await page.goto('/ar/');
  await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', `${SITE}/ar/`);
  await expect(page.locator('head link[rel=alternate][hreflang=en]')).toHaveAttribute('href', `${SITE}/`);
  await expect(page.locator('head meta[property="og:title"]')).toHaveAttribute('content', /^Matharium: graphing/);
});

// The steps grow past the window as they pass the camera, and the screenshots keep their own shape
for (const path of ['/', '/ar/']) {
  for (const width of [1920, 1280, 390]) {
    test(`${path} never scrolls sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
      await page.goto(path);
      const total = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < total; y += 400) {
        const r = await page.evaluate(async (top) => {
          window.scrollTo(0, top);
          await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
          const d = document.documentElement;
          return { sw: d.scrollWidth, cw: d.clientWidth, x: window.scrollX };
        }, y);
        expect(r.sw, `page width at y=${y}`).toBeLessThanOrEqual(r.cw);
        expect(r.x).toBe(0);
      }
    });
  }

  test(`${path}#connect lands on the AI section without moving the page sideways`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    await page.goto(`${path}#connect`);
    await expect(page.locator('#connect h2')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    for (const link of await page.locator('header a[href^="#"]').all()) {
      await link.click();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollX)).toBe(0);
    }
  });

  test(`${path} shows the screenshots in their own proportions`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    await page.goto(path);
    for (const img of await page.locator('img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
      const r = await img.evaluate((el: HTMLImageElement) => ({ shown: el.clientWidth / el.clientHeight, own: el.naturalWidth / el.naturalHeight }));
      expect(Math.abs(r.shown / r.own - 1)).toBeLessThan(0.02);
    }
  });
}

// A link to a part of the page lands with that part composed: in focus, under the header, readable
async function settled(page: import('@playwright/test').Page) {
  await expect.poll(async () => {
    const a = await page.evaluate(() => scrollY);
    await page.waitForTimeout(250);
    return (await page.evaluate(() => scrollY)) === a;
  }, { timeout: 6000 }).toBe(true);
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
}
async function composed(page: import('@playwright/test').Page, href: string) {
  const r = await page.evaluate((h) => {
    const step = document.getElementById(h.slice(1))!.closest('[data-mh-step]')!;
    const head = step.querySelector('h1, h2')!.getBoundingClientRect();
    const col = step.querySelector<HTMLElement>('[data-mh-col]')!;
    const d = document.documentElement;
    return {
      top: head.top, bottom: head.bottom, header: document.querySelector('header')!.getBoundingClientRect().bottom, vh: innerHeight,
      opacity: parseFloat(getComputedStyle(col).opacity), filter: getComputedStyle(col).filter, sw: d.scrollWidth, cw: d.clientWidth, x: scrollX,
    };
  }, href);
  expect(r.top, `${href}: heading under the header`).toBeGreaterThanOrEqual(r.header - 1);
  expect(r.bottom, `${href}: heading on screen`).toBeLessThanOrEqual(r.vh);
  expect(r.opacity, `${href}: in focus`).toBeGreaterThan(0.95);
  expect(r.filter, `${href}: not blurred`).toBe('none');
  expect(r.sw).toBeLessThanOrEqual(r.cw);
  expect(r.x).toBe(0);
}
for (const path of ['/', '/ar/']) {
  for (const [width, motion] of [[1920, 'no-preference'], [1280, 'no-preference'], [390, 'no-preference'], [1280, 'reduce']] as const) {
    test(`${path} header links land on their part composed at ${width}px, motion ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
      await page.goto(path);
      const links = page.locator('header a[href^="#"], footer a[href^="#"]');
      for (let i = 0; i < await links.count(); i++) {
        const link = links.nth(i);
        if (!(await link.isVisible())) continue;
        const href = (await link.getAttribute('href'))!;
        await link.click();
        await settled(page);
        await composed(page, href);
        expect(await page.evaluate(() => location.hash)).toBe(href);
      }
    });
  }
  test(`${path}#connect opened directly lands on the AI part composed, its background faint`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1000 });
    await page.goto(`${path}#connect`);
    await settled(page);
    await composed(page, '#connect');
    // no app drawing at full strength behind the list of tools
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<SVGGElement>('svg g[style*="scale("]')]
      .filter((g) => parseFloat(getComputedStyle(g).opacity) > 0.5).length)).toBe(0);
  });
}
