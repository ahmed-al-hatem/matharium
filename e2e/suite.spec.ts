import { fileURLToPath } from 'node:url';
import { addInput, drawerAction, expect, open, setMode, showPanel, state, test, type AppLabel } from './helpers';
import type { Page } from '@playwright/test';

const APPS: { id: string; label: AppLabel; title: string; ready: boolean; input?: string }[] = [
  { id: 'graphing', label: 'Graphing', title: 'Graphing Calculator', ready: true, input: 'f(x) = x^2' },
  { id: 'geometry', label: 'Geometry', title: 'Geometry', ready: true, input: 'A = (1, 2)' },
  { id: '3d', label: '3D Graphing', title: '3D Calculator', ready: true, input: 'z = x y' },
  { id: 'cas', label: 'CAS', title: 'CAS Calculator', ready: false },
  { id: 'probability', label: 'Probability', title: 'Probability Calculator', ready: true },
  { id: 'scientific', label: 'Scientific', title: 'Scientific Calculator', ready: true },
];

const hash = (page: Page) => page.evaluate(() => location.hash);

async function expectApp(page: Page, app: (typeof APPS)[number]) {
  await expect(page.locator('.app-title')).toHaveText(app.title);
  await expect.poll(() => hash(page)).toBe(`#/${app.id}`);
  expect((await state(page)).mode).toBe(app.id);
  if (app.id === 'scientific') await expect(page.locator('.sci-rows')).toBeVisible();
  else if (app.id === 'probability') await expect(page.locator('.prob-app .pp-plot svg')).toBeVisible();
  else if (app.ready) await expect(page.locator(app.id === '3d' ? '.canvas-3d canvas' : '.canvas-wrap canvas')).toBeVisible();
  else {
    await expect(page.getByRole('heading', { name: app.title })).toBeVisible();
    await expect(page.locator('.coming-soon')).toContainText('Coming soon');
  }
}

test('the switcher lists six apps, and each app keeps its own work', async ({ page }) => {
  await open(page);
  await page.locator('.mode-pill').click();
  const items = page.getByRole('menuitemradio');
  await expect(items).toHaveCount(6);
  await expect(items.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(items.nth(3)).toContainText('Simplify, factor, solve and differentiate symbolically');
  // only CAS is still coming soon
  await expect(items.nth(3)).toContainText('Soon');
  await expect(items.nth(4)).not.toContainText('Soon');
  await expect(items.nth(5)).not.toContainText('Soon');
  await page.keyboard.press('Escape');

  for (const app of APPS) {
    await setMode(page, app.label);
    await expectApp(page, app);
    if (app.input) { await showPanel(page, 'Algebra'); await addInput(page, app.input); }
  }
  // back to each app: the work is still there
  for (const app of APPS) {
    await setMode(page, app.label);
    await expectApp(page, app);
    expect((await state(page)).objects.map((o) => o.input)).toEqual(app.input ? [app.input] : []);
  }
  // the coming-soon screen links to the apps that work today
  await setMode(page, 'CAS');
  await page.locator('.soon-app', { hasText: 'Geometry' }).click();
  await expectApp(page, APPS[1]);

  // reload: the open app and every app's work survive (autosave + hash)
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expectApp(page, APPS[1]);
  await setMode(page, '3D Graphing');
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['z = x y']);
});

test('deep links open an app, and Back / Forward move between apps', async ({ page }) => {
  await page.goto('/#/cas');
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expectApp(page, APPS[3]);

  await page.goto('/#/geometry');
  await expectApp(page, APPS[1]);
  await page.goto('/#/3d');
  await expectApp(page, APPS[2]);
  // an unknown app shows the open one again
  await page.goto('/#/nope');
  await expect.poll(() => hash(page)).toBe('#/3d');

  await setMode(page, 'Graphing');
  await setMode(page, 'Scientific');
  await setMode(page, 'Probability');
  await expectApp(page, APPS[4]);
  await page.goBack();
  await expectApp(page, APPS[5]);
  await page.goBack();
  await expectApp(page, APPS[0]);
  await page.goForward();
  await expectApp(page, APPS[5]);
});

test('the app switcher works from the keyboard', async ({ page }) => {
  await open(page);
  const pill = page.locator('.mode-pill');
  await pill.focus();
  await page.keyboard.press('Enter');
  const current = page.getByRole('menuitemradio', { name: 'Graphing', exact: true });
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Geometry', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitemradio', { name: 'Scientific', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown'); // wraps around
  await expect(current).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(pill).toBeFocused();
  await page.keyboard.press('ArrowDown'); // opens on the current app
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowUp'); // wraps to the last app
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitemradio', { name: 'Probability', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectApp(page, APPS[4]);
  await expect(pill).toBeFocused();
});

test('a phase-1 project file opens with all its workspaces', async ({ page }) => {
  await page.addInitScript(() => { delete (window as any).showOpenFilePicker; });
  page.on('dialog', (d) => d.accept());
  await open(page);
  const file = fileURLToPath(new URL('./fixtures/phase1.mth', import.meta.url));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drawerAction(page, 'Open…')]);
  await chooser.setFiles(file);
  await expect(page.locator('.toast')).toHaveText('Project opened');
  await expectApp(page, APPS[1]);
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['A = (0, 0)', 'B = (3, 0)', 'C = (0, 4)', 't1 = Polygon(A, B, C)']);
  await expect(page.locator('.alg-error')).toHaveCount(0);
  await setMode(page, 'Graphing');
  const g = await state(page);
  expect(g.objects.map((o) => o.input)).toEqual(['f(x) = x^2 - 2', 'a = 2']);
  expect(g.sheet).toEqual({ A1: '1', B1: '=A1*2' });
  await setMode(page, '3D Graphing');
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['z = sin(x) cos(y)']);
  await expect(page.locator('.alg-error')).toHaveCount(0);
});
