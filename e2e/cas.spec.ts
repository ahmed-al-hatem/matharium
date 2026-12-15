import type { Page } from '@playwright/test';
import { expect, open, setMode, state, test, waitForAutosave } from './helpers';

const rowInput = (page: Page, i: number) => page.locator('.cas-row').nth(i).locator('input');
/** The result line of row i (its text is kept in data-text; the value is drawn with KaTeX). */
const result = (page: Page, i: number) => page.locator('.cas-row').nth(i).locator('.cas-result');

async function openCas(page: Page) {
  await open(page);
  await setMode(page, 'CAS');
  await expect(page.locator('.cas-rows')).toBeVisible();
}

/** Type into row i and press Enter (which moves on to the next row, adding one at the end). */
async function enterRow(page: Page, i: number, text: string) {
  const input = rowInput(page, i);
  await input.fill(text);
  await input.press('Enter');
}

const expectResult = (page: Page, i: number, text: string) => expect(result(page, i)).toHaveAttribute('data-text', text, { timeout: 15_000 });
const setSettings = (page: Page, s: Record<string, unknown>) =>
  page.evaluate((patch) => (window as any).__matharium.getState().setSettings(patch), s);

test('acceptance examples give exact symbolic results', async ({ page }) => {
  await openCas(page);
  const rows = ['Integral(x e^x)', 'Solve(x^2 - 2 = 0)', 'Limit(sin(x)/x, x, 0)', 'Factor(x^4 - 1)', 'Solve(a x^2 + b x + c = 0, x)'];
  for (const [i, r] of rows.entries()) await enterRow(page, i, r);
  await expect(page.locator('.cas-num')).toHaveText(['1', '2', '3', '4', '5', '6']);
  await expectResult(page, 0, '(x − 1)e^x');
  await expectResult(page, 1, 'x = ±√2');
  await expectResult(page, 2, '1');
  await expectResult(page, 3, '(x − 1)(x + 1)(x² + 1)');
  await expectResult(page, 4, 'x = (−b ± √(b² − 4ac))/(2a)');
  // KaTeX draws the value
  await expect(result(page, 1).locator('.katex')).toBeVisible();
  // the phase-1 steps for the quadratic
  await page.locator('.cas-row').nth(1).getByRole('button', { name: 'Steps' }).click();
  await expect(page.locator('.cas-row').nth(1).locator('.steps-list li').first()).toBeVisible();

  // the rows are the app's own data and survive a reload (autosave)
  await waitForAutosave(page);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__matharium);
  await expect(page.locator('.cas-rows')).toBeVisible();
  await expectResult(page, 3, '(x − 1)(x + 1)(x² + 1)');
  expect((await state(page)).mode).toBe('cas');
});

test('$ references follow edits of earlier rows', async ({ page }) => {
  await openCas(page);
  await enterRow(page, 0, 'x^2 - 1');
  await enterRow(page, 1, 'Factor($1)');
  await enterRow(page, 2, 'Expand($)');
  await expectResult(page, 1, '(x − 1)(x + 1)');
  await expectResult(page, 2, 'x² − 1');
  await rowInput(page, 0).fill('x^2 - 4');
  await expectResult(page, 1, '(x − 2)(x + 2)');
  await expectResult(page, 2, 'x² − 4');
  await enterRow(page, 3, '$7');
  await expect(page.locator('.cas-row').nth(3).locator('.cas-error')).toHaveText('$7 does not refer to an earlier row with a result');
  // read out once, on Enter; the error element itself is not a live region (it would speak while typing)
  await expect(page.locator('#mth-live')).toHaveText('Row 4: $7 does not refer to an earlier row with a result');
  await expect(page.locator('.cas-error')).not.toHaveAttribute('role', /./);
});

test('≈ toggle and the quick buttons', async ({ page }) => {
  await openCas(page);
  await enterRow(page, 0, 'sqrt(8)');
  await expectResult(page, 0, '2√2');
  await result(page, 0).getByRole('button', { name: 'Show decimal value' }).click();
  await expectResult(page, 0, '2.8284');
  await result(page, 0).getByRole('button', { name: 'Show exact value' }).click();
  await expectResult(page, 0, '2√2');

  // the quick buttons act on the row being edited
  await rowInput(page, 1).fill('x^2 - 5x + 6');
  await page.getByRole('button', { name: 'Factor', exact: true }).click();
  await expect(rowInput(page, 1)).toHaveValue('Factor(x^2 - 5x + 6)');
  await expectResult(page, 1, '(x − 2)(x − 3)');
  await rowInput(page, 1).fill('x^2 - 5x + 6');
  await page.getByRole('button', { name: 'Solve', exact: true }).click();
  await expectResult(page, 1, '{x = 2, x = 3}');
  await rowInput(page, 1).fill('(x + 1)^2');
  await page.getByRole('button', { name: 'Expand', exact: true }).click();
  await expectResult(page, 1, 'x² + 2x + 1');
  await rowInput(page, 1).fill('1/3 + 1/6');
  await page.getByRole('button', { name: 'Numeric result' }).click();
  await expectResult(page, 1, '0.5');
  await page.getByRole('button', { name: 'Exact result' }).click();
  await expectResult(page, 1, '1/2');
});

test('the Graphing syntaxes work in the CAS, and the help lists every syntax', async ({ page }) => {
  await openCas(page);
  await enterRow(page, 0, 'Integral(1/(x^2 + 1), 0, 1)');
  await enterRow(page, 1, 'Solve(x + y = 3, x - y = 1)');
  await enterRow(page, 2, 'Derivative(x^5, 3)');
  await expectResult(page, 0, 'π/4');
  await expectResult(page, 1, '{x = 2, y = 1}');
  await expectResult(page, 2, '60x²');
  // the commands line opens into the syntaxes of each command
  const help = page.locator('details.cas-sigs');
  await expect(help.locator('summary')).toContainText('IsPrime');
  await expect(help.getByText('Integral( <Function>, <Start>, <End> )', { exact: true })).toBeHidden();
  await help.locator('summary').click();
  await expect(help.getByText('Integral( <Function>, <Start>, <End> )', { exact: true })).toBeVisible();
  await expect(help.getByText('Integral( <Function>, <Variable>, <Start>, <End> )', { exact: true })).toBeVisible();
  await expect(help.getByText('Solve( <Equation>, <Equation 2>, … )', { exact: true })).toBeVisible();
});

test('the coloured dot shows a row in the graph beside the rows', async ({ page }) => {
  await openCas(page);
  await enterRow(page, 0, 'Expand((x - 1)^2)');
  await enterRow(page, 1, 'Solve(x^2 = 4)');
  await expectResult(page, 0, 'x² − 2x + 1');
  await expectResult(page, 1, '{x = −2, x = 2}');
  await expect(page.locator('.cas-graph')).toHaveCount(0);
  // a list of solutions cannot be drawn
  await expect(page.getByRole('button', { name: 'Show row 2 in the graph' })).toBeDisabled();
  await page.getByRole('button', { name: 'Show row 1 in the graph' }).click();
  await expect(page.locator('.cas-graph .canvas-wrap canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide row 1 from the graph' })).toHaveAttribute('aria-pressed', 'true');
  const objs = (await state(page)).objects;
  expect(objs).toHaveLength(1);
  expect(objs[0].input).toMatch(/^y = /);
  // side by side on a wide screen
  const side = (await page.locator('.cas-side').boundingBox())!, graph = (await page.locator('.cas-graph').boundingBox())!;
  expect(side.x + side.width).toBeLessThanOrEqual(graph.x + 1);
  // the graph follows edits of the row
  await rowInput(page, 0).fill('Expand((x - 2)^2)');
  await expect.poll(async () => (await state(page)).objects[0]?.input).toMatch(/4/);
  await page.getByRole('button', { name: 'Hide row 1 from the graph' }).click();
  await expect(page.locator('.cas-graph')).toHaveCount(0);
  expect((await state(page)).objects).toEqual([]);
});

test('Arabic: texts, and result lines stay left to right', async ({ page }) => {
  await openCas(page);
  await setSettings(page, { lang: 'ar' });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'تحليل', exact: true })).toBeVisible();
  await enterRow(page, 0, 'Factor(x^2 - 1)');
  await expectResult(page, 0, '(x − 1)(x + 1)');
  // the result line is ltr as a whole: the arrow comes before the value, not after it
  const line = result(page, 0);
  await expect(line).toHaveAttribute('dir', 'ltr');
  const arrow = (await line.locator('.cas-arrow').boundingBox())!, value = (await line.locator('.cas-tex').boundingBox())!;
  expect(arrow.x).toBeLessThan(value.x);
  await enterRow(page, 1, 'Foo(x)');
  await expect(page.locator('.cas-row').nth(1).locator('.cas-error')).toHaveText('أمر غير معروف: Foo');
  await enterRow(page, 2, 'IsPrime(97)');
  await expectResult(page, 2, 'صحيح');
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 375, height: 760 }, hasTouch: true });

  test('rows fit the screen, and the graph stacks above them', async ({ page }) => {
    await openCas(page);
    await enterRow(page, 0, 'Derivative(x^3)');
    await expectResult(page, 0, '3x²');
    await page.getByRole('button', { name: 'Show row 1 in the graph' }).click();
    await expect(page.locator('.cas-graph canvas')).toBeVisible();
    const graph = (await page.locator('.cas-graph').boundingBox())!, side = (await page.locator('.cas-side').boundingBox())!;
    expect(graph.y + graph.height).toBeLessThanOrEqual(side.y + 1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test('a two-sided jump has no numeric result while a nearby limit exists', async ({ page }) => {
  await openCas(page);
  await enterRow(page, 0, 'Limit(abs(x)/x,x,0)');
  const jump = page.locator('.cas-row').first();
  await expect(jump.locator('.cas-error')).toHaveText('The two-sided limit does not exist');
  await expect(jump.locator('.cas-result[data-text="0"]')).toHaveCount(0);
  await enterRow(page, 1, 'Limit(abs(x)/x,x,1)');
  await expectResult(page, 1, '1');
});
