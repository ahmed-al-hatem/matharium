import { test, expect } from '@playwright/test';
import { addInput, open, setMode, state } from './helpers';

// Take WebGL away on purpose: every canvas refuses WebGL contexts, as in a browser without WebGL 2 or with graphics
// acceleration turned off. (Launch flags like --disable-webgl are not reliable: recent headless Chromium has WebGL anyway.)
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    const refused = new Set(['webgl2', 'webgl', 'experimental-webgl']);
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (refused.has(type)) return null;
      return (getContext as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
});

test('3D explains a missing WebGL context and keeps the algebra panel usable', async ({ page }) => {
  await open(page);
  await setMode(page, '3D Graphing');
  await expect(page.getByRole('alert')).toContainText('The 3D view needs WebGL 2');
  await addInput(page, 'Sphere((0,0,0),2)');
  expect((await state(page)).objects.map(o => o.input)).toContain('Sphere((0,0,0),2)');
  await setMode(page, 'Graphing');
  await expect(page.locator('.canvas-wrap canvas')).toBeVisible();
});
