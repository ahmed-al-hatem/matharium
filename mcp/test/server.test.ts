import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { call, connect } from './helpers';

let client: Client;
beforeAll(async () => { client = await connect(); }, 30_000);
afterAll(async () => { await client?.close(); });

const cas = async (input: string, extra: Record<string, unknown> = {}) => call(client, 'cas', { input, ...extra });

describe('server', () => {
  it('lists its tools as read-only', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(['cas', 'cas_session', 'evaluate', 'plot', 'probability', 'solve_steps']);
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.outputSchema).toBeDefined();
    }
  });

  it('says who it is and how to use it', () => {
    expect(client.getServerVersion()?.name).toBe('matharium');
    expect(client.getInstructions()).toMatch(/log\(x\) is base 10/);
  });
});

describe('cas', () => {
  it('factors, solves and differentiates exactly', async () => {
    expect((await cas('Factor(x^4 - 1)')).structuredContent?.result).toBe('(x − 1)(x + 1)(x² + 1)');
    const solve = await cas('Solve(x^2 - 5x + 6 = 0)');
    expect(solve.structuredContent).toMatchObject({ kind: 'solutions', roots: ['2', '3'] });
    expect((await cas('Derivative(sin(x)^2)')).structuredContent?.result).toBe('2cos(x)sin(x)');
    expect((await cas('Limit(sin(x)/x, 0)')).structuredContent?.result).toBe('1');
  });

  it('gives the exact value and the numeric one', async () => {
    const r = await cas('Solve(x^2 = 2)');
    expect(r.structuredContent).toMatchObject({ result: 'x = ±√2' });
    expect(r.structuredContent?.approx).toMatch(/1\.414214/);
    expect(r.content[0].text).toContain('≈');
  });

  it('runs every example in its own description without an error', async () => {
    const { tools } = await client.listTools();
    const desc = tools.find((t) => t.name === 'cas')!.description!;
    const examples = desc.split('Examples: ')[1].split('\n')[0].replace(/\.$/, '').split(/, (?=[A-Z])/);
    expect(examples.length).toBeGreaterThanOrEqual(8);
    for (const ex of examples) {
      const r = await cas(ex);
      expect(r.isError, ex).toBeFalsy();
      expect(r.structuredContent?.kind, `${ex}: ${r.content[0].text}`).not.toBe('error');
    }
  });

  it('answers an improper integral', async () => {
    expect((await cas('Integral(1/x^2, x, 1, infinity)')).structuredContent?.result).toBe('1');
  });

  it('reports a divergent integral in English or Arabic', async () => {
    expect((await cas('Integral(1/x, 0, 1)')).structuredContent).toMatchObject({ kind: 'error', errorCode: 'diverges', error: 'The integral diverges' });
    expect((await cas('Integral(1/x, 0, 1)', { lang: 'ar' })).structuredContent?.error).toBe('التكامل متباعد');
  });

  it('accepts Arabic command names', async () => {
    expect((await cas('حل(x^2 = 2)')).structuredContent?.result).toBe('x = ±√2');
  });

  it('names an unknown command', async () => {
    expect((await cas('Foo(x)')).structuredContent).toMatchObject({ kind: 'error', errorCode: 'unknownCmd', error: 'Unknown command: Foo' });
  });

  it('follows log = base 10 and ln = natural', async () => {
    expect((await cas('Derivative(log(x))')).structuredContent?.result).toMatch(/ln\(10\)/);
    expect((await cas('Derivative(ln(x))')).structuredContent?.result).toBe('1/x');
  });
});

describe('evaluate', () => {
  it('evaluates rows in order, with names and ans', async () => {
    const r = await call(client, 'evaluate', { expressions: ['a = 5', 'a^2', 'ans + 1', 'log(1000)', 'sqrt(2) + 1/3'] });
    const rows = r.structuredContent?.rows as { value?: number; exact?: string }[];
    expect(rows.map((x) => x.value)).toEqual([5, 25, 26, 3, expect.closeTo(1.7475, 4)]);
    expect(rows[4].exact).toBe('(1 + 3√2)/3');
    expect(r.content[0].text!.split('\n')[0]).toBe('a = 5');
  });

  it('uses degrees when asked', async () => {
    const rows = (await call(client, 'evaluate', { expressions: ['sin(30)'], angle: 'deg' })).structuredContent?.rows as { value: number }[];
    expect(rows[0].value).toBeCloseTo(0.5, 12);
  });

  it('gives statistics with labels in the requested language', async () => {
    const rows = (await call(client, 'evaluate', { expressions: ['stats({1, 2, 3, 4})'], lang: 'ar' })).structuredContent?.rows as { stats: { label: string; value: string }[] }[];
    expect(rows[0].stats).toContainEqual({ label: 'الوسيط', value: '5/2' });
  });

  it('names an undefined variable', async () => {
    const rows = (await call(client, 'evaluate', { expressions: ['q + 1'] })).structuredContent?.rows as { error: string }[];
    expect(rows[0].error).toBe('Undefined variable: q');
  });
});

describe('cas_session', () => {
  it('lets rows use earlier results and definitions', async () => {
    const r = await call(client, 'cas_session', { rows: ['f(x) := x^3 - 3x', 'Derivative(f(x))', 'Solve($2 = 0)', 'f(2)'] });
    const rows = r.structuredContent?.rows as { kind: string; result?: string; roots?: string[] }[];
    expect(rows[1].result).toBe('3x² − 3');
    expect(rows[2].roots?.slice().sort()).toEqual(['-1', '1']);
    expect(rows[3].result).toBe('2');
    expect(r.content[0].text).toMatch(/^1\. /);
  });

  it('runs the example in its description', async () => {
    const { tools } = await client.listTools();
    const desc = tools.find((t) => t.name === 'cas_session')!.description!;
    const rows = JSON.parse(desc.split('Example rows: ')[1].replace(/\.$/, '')) as string[];
    const out = (await call(client, 'cas_session', { rows })).structuredContent?.rows as { kind: string }[];
    expect(out.map((x) => x.kind)).not.toContain('error');
  });
});

describe('solve_steps', () => {
  it('shows the steps of a linear equation', async () => {
    const r = await call(client, 'solve_steps', { input: 'Solve(2x + 3 = 7)' });
    const out = r.structuredContent as { available: boolean; steps: { note: string; tex: string }[]; row: { roots: string[] } };
    expect(out.available).toBe(true);
    expect(out.row.roots).toEqual(['2']);
    expect(out.steps.length).toBeGreaterThan(1);
    expect(out.steps.at(-1)!.tex).toMatch(/x\s*=\s*2/);
    for (const st of out.steps) expect(st.note).not.toMatch(/^steps\.|\{\w+\}/);
  });

  it('writes the notes in Arabic when asked', async () => {
    const out = (await call(client, 'solve_steps', { input: 'Factor(x^2 - 5x + 6)', lang: 'ar' })).structuredContent as { steps: { note: string }[] };
    expect(out.steps.length).toBeGreaterThan(0);
    expect(out.steps[0].note).toMatch(/[\u0600-\u06FF]/);
  });

  it('runs every example in its description', async () => {
    const { tools } = await client.listTools();
    const desc = tools.find((t) => t.name === 'solve_steps')!.description!;
    const examples = desc.split('Examples: ')[1].replace(/\.$/, '').split(/, (?=[A-Z])/);
    for (const ex of examples) {
      const out = (await call(client, 'solve_steps', { input: ex })).structuredContent as { available: boolean };
      expect(out.available, ex).toBe(true);
    }
  });

  it('says when there are no steps', async () => {
    const r = await call(client, 'solve_steps', { input: 'Integral(x e^x)' });
    expect(r.structuredContent).toMatchObject({ available: false, steps: [] });
    expect(r.content[0].text).toMatch(/No worked steps/);
  });
});
