import { addInput, downloadBytes, drawerAction, expect, open, setLanguage, setMode, state, test } from './helpers';

test('3D view renders surfaces, implicit surfaces and curves, and exports PNG', async ({ page }) => {
  await open(page);
  await setMode(page, '3D Graphing');
  await expect(page.locator('.app-title')).toHaveText('3D Calculator');
  for (const s of ['z = sin(x) cos(y)', 'x^2 + y^2 + z^2 = 9', 'Curve(cos(t), sin(t), t/4, t, 0, 4pi)', 'P = (1, 2, 3)']) await addInput(page, s);
  await expect(page.locator('.alg-error')).toHaveCount(0);
  await expect(page.locator('.canvas-3d canvas')).toBeVisible();

  const [png] = await Promise.all([page.waitForEvent('download'), drawerAction(page, 'Export image (PNG)')]);
  expect((await downloadBytes(png)).subarray(1, 4).toString()).toBe('PNG');

  // SVG is 2D only
  await drawerAction(page, 'Export vector (SVG)');
  await expect(page.locator('.toast')).toHaveText('SVG export is available in 2D views');

  // each mode keeps its own objects
  await setMode(page, 'Graphing');
  await expect(page.locator('.canvas-wrap canvas')).toBeVisible();
  expect((await state(page)).objects).toHaveLength(0);
  await addInput(page, 'y = x^2');
  await setMode(page, 'Geometry');
  expect((await state(page)).objects).toHaveLength(0);
  await setMode(page, '3D Graphing');
  expect((await state(page)).objects.map((o) => o.input)).toContain('P = (1, 2, 3)');
  await setMode(page, 'Graphing');
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['y = x^2']);
});

test('help dialog inserts examples', async ({ page }) => {
  await open(page);
  await page.locator('.rail button', { hasText: 'Help' }).click();
  await page.locator('.help-grid code', { hasText: 'Derivative(f)' }).click();
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['Derivative(f)']);
  await expect(page.locator('.alg-error .err-msg')).toHaveText('Unknown function: f');
  await expect(page.locator('.alg-error .err-hint')).toHaveText('Define it first, e.g. f(x) = x^2');
  // in Arabic the row error is an RTL sentence inside the LTR row body
  await setLanguage(page, 'ar');
  const err = page.locator('.alg-body .alg-error');
  await expect(err).toHaveAttribute('dir', 'rtl');
  await expect(err.locator('.err-msg')).toContainText('دالة غير معروفة');
  expect(await err.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
  expect(await err.evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/^(start|right)$/);
});

test('help dialog shows how to use Matharium with AI assistants (MCP), in both languages', async ({ page }) => {
  await open(page);
  await page.locator('.rail button', { hasText: 'Help' }).click();
  const ai = page.locator('.help-ai');
  await expect(ai.locator('h3')).toHaveText('Use with AI assistants');
  await expect(ai.locator('pre')).toContainText('"args": ["-y", "matharium-mcp"]');
  await expect(ai.locator('pre')).toHaveAttribute('dir', 'ltr');
  await expect(ai.locator('a')).toHaveAttribute('href', 'https://github.com/ahmed-al-hatem/matharium/tree/main/mcp#readme');
  await expect(ai.locator('a')).toHaveAttribute('rel', 'noopener noreferrer');
  await page.keyboard.press('Escape');
  await setLanguage(page, 'ar');
  await page.locator('.rail button').filter({ hasText: /مساعدة|Help/ }).first().click();
  await expect(ai.locator('h3')).toHaveText('الاستخدام مع مساعدات الذكاء الاصطناعي');
  // the configuration stays left-to-right inside the Arabic dialog
  await expect(ai.locator('pre')).toHaveCSS('direction', 'ltr');
});

test('the Connect button and a #connect link open the AI install dialog, with an install link per app', async ({ page }) => {
  await open(page);
  await page.locator('.topbar .connect-btn').click();
  const dialog = page.getByRole('dialog', { name: 'Connect Matharium to your AI assistant' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Install Cursor' })).toHaveAttribute('href', /^https:\/\/cursor\.com\/install-mcp\?name=matharium&config=/);
  await expect(dialog.getByRole('link', { name: 'Install VS Code' })).toHaveAttribute('href', /^https:\/\/vscode\.dev\/redirect\?url=vscode%3Amcp%2Finstall/);
  await expect(dialog.getByRole('link', { name: 'Download Claude Desktop' })).toHaveAttribute('href', /matharium-mcp\.mcpb$/);
  await expect(dialog).toContainText('claude mcp add matharium -- npx -y matharium-mcp');
  await expect(dialog).toContainText('codex mcp add matharium -- npx -y matharium-mcp');
  await expect(dialog.getByRole('button', { name: 'Copy prompt Claude Code' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy prompt Codex' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.goto('/app/#connect');
  await expect(page.getByRole('dialog', { name: 'Connect Matharium to your AI assistant' })).toBeVisible();
});
