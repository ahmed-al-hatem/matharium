import { addInput, expect, open, test } from './helpers';

test('phone layout: no horizontal scroll and the graph stays usable with the keyboard open', async ({ page }) => {
  await open(page);
  await addInput(page, 'f(x) = sin(x)');
  // on touch devices focusing an input opens the math keyboard
  await expect(page.locator('.keyboard')).toBeVisible();
  const { sw, iw, ih } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight }));
  expect(sw).toBeLessThanOrEqual(iw);
  const stage = (await page.locator('.stage').boundingBox())!;
  expect(stage.height).toBeGreaterThanOrEqual(ih * 0.3);
  // the graph is below the top bar, not pushed up under it
  const bar = (await page.locator('.topbar').boundingBox())!;
  expect(stage.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  // everything important is on screen
  for (const sel of ['.topbar', '.keyboard', '.alg-input-row']) {
    const b = (await page.locator(sel).boundingBox())!;
    expect(b.y + b.height, sel).toBeLessThanOrEqual(ih + 1);
  }
  // the views rail steps aside while the keyboard is open, and is back on screen when it closes
  await expect(page.locator('.rail')).toBeHidden();
  await page.evaluate(() => (window as any).__matharium.getState().setKeyboard(false));
  const rail = (await page.locator('.rail').boundingBox())!;
  expect(rail.y + rail.height).toBeLessThanOrEqual(ih + 1);
});

test('phone layout: the worksheet preview fits the screen width', async ({ page }) => {
  await open(page);
  await addInput(page, 'f(x) = x^2');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.locator('.drawer button', { hasText: 'Worksheet' }).click();
  const box = (await page.locator('.ws-graph-box').boundingBox())!;
  const { iw, sw } = await page.evaluate(() => ({ iw: innerWidth, sw: document.querySelector('.ws-root')!.scrollWidth }));
  expect(sw).toBeLessThanOrEqual(iw);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(iw + 1);
  await expect(page.getByRole('button', { name: 'Print / Save as PDF' })).toBeInViewport();
});

test('phone: a long press on the graph opens its menu', async ({ page }) => {
  await open(page);
  const box = (await page.locator('.canvas-wrap canvas').boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  // the menu opens while the finger is still down (a 500 ms timer in ContextMenu.tsx)
  await expect(page.locator('.ctx-menu')).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // lifting the finger does not pick the item under it, and a quick tap right after still works.
  // Kept as a short fixed wait: it gives a stray click from the lift time to land, and nothing visible changes if all is well
  await page.waitForTimeout(50);
  await expect(page.locator('.ctx-menu')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__matharium.getState().settings.axes)).toBe(true);
  await page.getByRole('menuitemcheckbox', { name: 'Show grid' }).tap();
  expect(await page.evaluate(() => (window as any).__matharium.getState().settings.grid)).toBe(false);
});

test('phone keyboard: space on every tab, no arrows outside 123, normal-size Enter and Backspace, shift', async ({ page }) => {
  await open(page);
  const input = page.locator('.alg-input-row input');
  await input.tap();
  const kb = page.locator('.keyboard');
  await expect(kb).toBeVisible();
  const kbWidth = (await kb.boundingBox())!.width;
  const tab = (name: string) => page.locator('.kb-tabs button', { hasText: name }).tap();
  const key = (label: string) => kb.getByRole('button', { name: label, exact: true });

  // 123 keeps its arrows and gains a space bar
  await expect(key('Space')).toHaveCount(1);
  await expect(key('Move left')).toHaveCount(1);

  // Backspace and Enter are ordinary keys now (at most 1.5 of a neighbour, like a phone keyboard), not full-width bars
  for (const [name, normal] of [['f(x)', 'Polygon'], ['ABC', 'q'], ['#&¬', '≤']]) {
    await tab(name);
    await expect(key('Space'), name).toHaveCount(1);
    await expect(key('Move left'), name).toHaveCount(0);
    await expect(key('Move right'), name).toHaveCount(0);
    const ref = (await key(normal).boundingBox())!.width;
    for (const k of ['Backspace', 'Enter']) {
      const w = (await key(k).boundingBox())!.width;
      expect(w, `${name} ${k} width`).toBeLessThanOrEqual(ref * 1.6);
      expect(w, `${name} ${k} width`).toBeLessThan(kbWidth * 0.5);
    }
  }

  // ABC: one shift tap gives one capital, a double tap locks capitals
  await tab('ABC');
  await key('Shift').tap();
  await key('A').tap();
  await key('b').tap();
  await key('Space').tap();
  // two taps inside the 350 ms double-tap window (separate taps can be slower than that on a busy CI machine)
  await key('Shift').dblclick();
  await key('C').tap();
  await key('D').tap();
  await expect(input).toHaveValue('Ab CD');
  await key('Shift').tap();
  await key('e').tap();
  await expect(input).toHaveValue('Ab CDe');
  // Enter submits from the ABC tab too. Wait a frame first: each key places the caret in a
  // requestAnimationFrame, and one landing after fill() would turn its replace into an append
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await input.fill('k = 2');
  await expect(input).toHaveValue('k = 2');
  await key('Enter').tap();
  await expect(page.locator('.alg-item')).toHaveCount(1);
});

test('phone keyboard: a command key inserts its syntax, and Enter moves through the placeholders', async ({ page }) => {
  await open(page);
  const input = page.locator('.alg-input-row input');
  await input.tap();
  const kb = page.locator('.keyboard');
  const key = (label: string) => kb.getByRole('button', { name: label, exact: true });
  const tab = (name: string) => page.locator('.kb-tabs button', { hasText: name }).tap();
  // each key places the caret in a requestAnimationFrame: wait for it before reading the selection
  const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const selected = () => input.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!));

  await tab('f(x)');
  await key('Circle').tap();
  await expect(input).toHaveValue('Circle(<Center>, <Radius>)');
  await frame();
  expect(await selected()).toBe('<Center>');
  // typing replaces the selected placeholder
  await tab('123');
  for (const k of ['(', '0', ',', '0', ')']) await key(k).tap();
  await expect(input).toHaveValue('Circle((0,0), <Radius>)');
  // Enter goes to the next placeholder instead of adding an unfinished command
  await key('Enter').tap();
  await frame();
  expect(await selected()).toBe('<Radius>');
  await expect(page.locator('.alg-item')).toHaveCount(0);
  await key('2').tap();
  await expect(input).toHaveValue('Circle((0,0), 2)');
  await frame();
  await key('Enter').tap();
  await expect(page.locator('.alg-item')).toHaveCount(1);
});

test('phone: a long press on an algebra row opens the object menu and its properties', async ({ page }) => {
  await open(page);
  await addInput(page, 'f(x) = x^2');
  await page.keyboard.press('Escape');
  const row = (await page.locator('.alg-item').first().boundingBox())!;
  const x = row.x + row.width / 2, y = row.y + row.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  // hold until the long press has opened the menu, then lift
  await expect(page.getByRole('menuitem', { name: 'Settings…' })).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.getByRole('menuitem', { name: 'Settings…' }).tap();
  const panel = page.getByRole('dialog', { name: 'Object properties' });
  await expect(panel).toBeVisible();
  // a sheet that fits the phone
  const box = (await panel.boundingBox())!;
  const iw = await page.evaluate(() => innerWidth);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(iw + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(iw);
  await panel.getByRole('tab', { name: 'Style' }).tap();
  await panel.getByRole('radio', { name: 'Dotted' }).tap();
  expect(await page.evaluate(() => (window as any).__matharium.getState().objects[0].lineStyle)).toBe('dotted');
});

test('phone layout: the app switcher fills the width and switches apps by touch', async ({ page }) => {
  await open(page);
  await page.locator('.mode-pill').tap();
  const menu = page.getByRole('menu', { name: 'Apps' });
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  const iw = await page.evaluate(() => innerWidth);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(iw);
  expect(box.width).toBeGreaterThan(iw * 0.8);
  await expect(page.getByRole('menuitemradio')).toHaveCount(6);
  await page.getByRole('menuitemradio', { name: 'CAS', exact: true }).tap();
  await expect(page.locator('.cas-row input').first()).toBeInViewport();
  // no empty rail in an app without one
  await expect(page.locator('.rail')).toBeHidden();
  expect(await page.evaluate(() => location.hash)).toBe('#/cas');
  await page.locator('.mode-pill').tap();
  await page.getByRole('menuitemradio', { name: 'Probability', exact: true }).tap();
  await expect(page.locator('.prob-app')).toBeVisible();
  // no keyboard toggle in an app without a keyboard
  await expect(page.locator('.kb-toggle')).toHaveCount(0);
  await page.locator('.mode-pill').tap();
  await page.getByRole('menuitemradio', { name: 'Graphing', exact: true }).tap();
  await expect(page.locator('.alg-input-row input')).toBeVisible();
});
