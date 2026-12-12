import { test, expect } from '@playwright/test';
import { addInput, open, setMode, state } from './helpers';

test.use({ launchOptions: { args: ['--disable-webgl'] } });

test('3D explains a missing WebGL context and keeps the algebra panel usable', async ({ page }) => {
  await open(page);
  await setMode(page, '3D Graphing');
  await expect(page.getByRole('alert')).toContainText('The 3D view needs WebGL 2');
  await addInput(page, 'Sphere((0,0,0),2)');
  expect((await state(page)).objects.map(o => o.input)).toContain('Sphere((0,0,0),2)');
  await setMode(page, 'Graphing');
  await expect(page.locator('.canvas-wrap canvas')).toBeVisible();
});
