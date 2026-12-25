import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { addInput, downloadBytes, downloadText, drawerAction, expect, open, setLanguage, showPanel, state, test, waitForAutosave } from './helpers';

test.beforeEach(async ({ page }) => {
  // force the download / <input type=file> fallbacks so automation can drive them
  await page.addInitScript(() => {
    delete (window as any).showSaveFilePicker;
    delete (window as any).showOpenFilePicker;
  });
  page.on('dialog', (d) => d.accept());
  await open(page);
});

test('save downloads a project file that opens again', async ({ page }) => {
  await addInput(page, 'f(x) = x^2');
  await addInput(page, 'A = (1, 2)');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save', exact: true }).click()]);
  expect(dl.suggestedFilename()).toBe('Untitled.mth');
  const project = JSON.parse(await downloadText(dl));
  expect(project.app).toBe('matharium');
  expect(project.objects.map((o: { input: string }) => o.input)).toEqual(['f(x) = x^2', 'A = (1, 2)']);
  expect((await state(page)).dirty).toBe(false);
  await expect(page.locator('.file-name')).toHaveText('Untitled.mth');

  // change something, then open the saved file (confirm dialog is accepted)
  await addInput(page, 'g(x) = 3');
  const file = join(tmpdir(), `matharium-${Date.now()}.mth`);
  await writeFile(file, JSON.stringify(project));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drawerAction(page, 'Open…')]);
  await chooser.setFiles(file);
  await expect.poll(async () => (await state(page)).objects.map((o) => o.input)).toEqual(['f(x) = x^2', 'A = (1, 2)']);
  await expect(page.locator('.toast')).toHaveText('Project opened');
});

test('rejects a file that is not a project', async ({ page }) => {
  const file = join(tmpdir(), `bad-${Date.now()}.json`);
  await writeFile(file, '{"hello": 1}');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drawerAction(page, 'Open…')]);
  await chooser.setFiles(file);
  await expect(page.locator('.toast')).toHaveText('Not a valid Matharium file');
});

test('a broken project file says what is wrong in it, and the work stays open', async ({ page }) => {
  await addInput(page, 'f(x) = x^2');
  const file = join(tmpdir(), `broken-${Date.now()}.mth`);
  await writeFile(file, JSON.stringify({
    app: 'matharium', version: 7, mode: 'graphing',
    objects: [
      { id: 'a', name: 'A', input: 'A = (1, 2)', color: '#3282F6', visible: 'yes' },
      { id: 'b', name: 'B', input: 'B = (0, 0)', visible: true },
    ],
    sheet: { A1: 5 },
  }));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drawerAction(page, 'Open…')]);
  await chooser.setFiles(file);
  await expect(page.locator('.toast')).toHaveText('Not a valid Matharium file');
  const dialog = page.getByRole('dialog', { name: 'Could not open the file' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.file-error-intro')).toHaveText(`Matharium cannot open “${basename(file)}”:`);
  await expect(dialog.locator('.file-error-list li')).toHaveText([
    'objects[0].visible (object A): should be true or false, but it is "yes"',
    'objects[1] (object B): “color” is missing',
    'sheet.A1: should be text, but it is 5',
  ]);
  expect((await state(page)).objects.map((o) => o.input)).toEqual(['f(x) = x^2']);
  await dialog.locator('.modal-actions button').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.file-name')).not.toHaveText(basename(file));
});

test('in Arabic, a file from a newer Matharium is refused with its version', async ({ page }) => {
  await setLanguage(page, 'ar');
  const file = join(tmpdir(), `newer-${Date.now()}.mth`);
  await writeFile(file, JSON.stringify({ app: 'matharium', version: 99, objects: [] }));
  await page.getByRole('button', { name: 'القائمة', exact: true }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.drawer button', { hasText: 'فتح…' }).first().click()]);
  await chooser.setFiles(file);
  await expect(page.locator('.toast')).toHaveText('ليس ملف Matharium صالحًا');
  const dialog = page.getByRole('dialog', { name: 'تعذّر فتح الملف' });
  await expect(dialog.locator('.file-error-list li')).toHaveCount(1);
  await expect(dialog.locator('.file-error-list li')).toContainText('حُفظ هذا الملف بإصدار أحدث من Matharium (إصدار الملف 99');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('a broken share link says what is wrong instead of opening', async ({ page }) => {
  const data = Buffer.from(JSON.stringify({ app: 'matharium', version: 7, objects: 5 })).toString('base64');
  await page.goto(`/app/?shared#p=${data}`); // a new path or query loads the page again; a hash alone would not
  await page.waitForFunction(() => !!(window as any).__matharium);
  const dialog = page.getByRole('dialog', { name: 'Could not open the file' });
  await expect(dialog.locator('.file-error-intro')).toHaveText('Matharium cannot open the shared link:');
  await expect(dialog.locator('.file-error-list li')).toHaveText(['objects: should be a list [ … ], but it is 5']);
  expect(await page.evaluate(() => location.hash)).toBe('#/graphing'); // the broken data leaves the URL
  expect((await state(page)).objects).toEqual([]);
});

test('imports CSV into the spreadsheet', async ({ page }) => {
  const file = join(tmpdir(), `data-${Date.now()}.csv`);
  await writeFile(file, 'x,y\n1,2\n3,"4"\n');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), drawerAction(page, 'Import CSV…')]);
  await chooser.setFiles(file);
  await expect.poll(async () => (await state(page)).sheet).toEqual({ A1: 'x', B1: 'y', A2: '1', B2: '2', A3: '3', B3: '4' });
  await expect(page.locator('.sheet-wrap')).toBeVisible();
});

test('exports PNG, SVG and CSV', async ({ page }) => {
  await addInput(page, 'f(x) = x^2');
  await addInput(page, 'x^2 + y^2 = 4');

  const [png] = await Promise.all([page.waitForEvent('download'), drawerAction(page, 'Export image (PNG)')]);
  const bytes = await downloadBytes(png);
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect(bytes.length).toBeGreaterThan(10_000);

  const [svg] = await Promise.all([page.waitForEvent('download'), drawerAction(page, 'Export vector (SVG)')]);
  const svgText = await downloadText(svg);
  expect(svgText.startsWith('<svg')).toBe(true);
  expect(svgText).toContain('#E45B45');
  expect(svgText).not.toMatch(/NaN|Infinity/);

  await showPanel(page, 'Table');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('.panel-footer button', { hasText: 'CSV' }).click()]);
  const rows = (await downloadText(csv)).split('\n');
  expect(rows[0]).toBe('x,f(x)');
  expect(rows).toContain('0,0');
  expect(rows).toContain('-3,9');

  await page.evaluate(() => { const s = (window as any).__matharium.getState(); s.setCell('A1', '1'); s.setCell('B2', '=A1*2'); });
  const [sheet] = await Promise.all([page.waitForEvent('download'), drawerAction(page, 'Export spreadsheet (CSV)')]);
  expect(await downloadText(sheet)).toBe('1,\n,=A1*2');
});

test('share link restores the project in a fresh browser', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await addInput(page, 'f(x) = sin(x)');
  await addInput(page, 'A = (2, 3)');
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await expect(page.locator('.toast')).toHaveText('Share link copied');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/#p=/);

  const other = await (await browser.newContext()).newPage();
  await other.goto(url);
  await other.waitForFunction(() => !!(window as any).__matharium);
  expect(await other.evaluate(() => (window as any).__matharium.getState().objects.map((o: { input: string }) => o.input))).toEqual(['f(x) = sin(x)', 'A = (2, 3)']);
  expect(await other.evaluate(() => location.hash)).toBe('#/graphing'); // the project data leaves the URL; the app stays in it
});

test('autosave restores the work after a reload', async ({ page }) => {
  await addInput(page, 'f(x) = x^3');
  await waitForAutosave(page);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expect(page.locator('.alg-item')).toHaveCount(1);
  expect((await state(page)).objects[0].input).toBe('f(x) = x^3');
});
