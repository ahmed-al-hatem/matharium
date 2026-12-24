import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { call, connect } from './helpers';

let client: Client;
beforeAll(async () => { client = await connect(); }, 30_000);
afterAll(async () => { await client?.close(); });

interface ProbOut {
  mean: number | null; variance: number | null; sd: number | null; params: Record<string, number>; error?: string;
  probability?: { event: string; value: number }; inverse?: { bound: number }; density?: { x: number; value: number }[];
}
const prob = async (args: Record<string, unknown>) => {
  const r = await call(client, 'probability', args);
  return { r, out: r.structuredContent as unknown as ProbOut };
};

describe('probability', () => {
  it('gives normal probabilities and the inverse (hand-checked: Φ(1.96) = 0.9750021, Φ⁻¹(0.975) = 1.959964)', async () => {
    const { out } = await prob({ distribution: 'normal', mode: 'left', b: 1.96, inverse: { side: 'left', p: 0.975 } });
    expect(out.params).toEqual({ mean: 0, sd: 1 });
    expect(out.probability?.value).toBeCloseTo(0.9750021, 6);
    expect(out.inverse?.bound).toBeCloseTo(1.959964, 5);
  });

  it('adds up a binomial interval with inclusive bounds (P(2 ≤ X ≤ 4), n = 10, p = 0.3: 0.7004233)', async () => {
    const { r, out } = await prob({ distribution: 'binomial', params: { n: 10, p: 0.3 }, mode: 'interval', a: 2, b: 4 });
    expect(out.probability).toMatchObject({ event: 'P(2 ≤ X ≤ 4)' });
    expect(out.probability?.value).toBeCloseTo(0.7004233, 6);
    expect(out.mean).toBeCloseTo(3, 12);
    expect(out.variance).toBeCloseTo(2.1, 12);
    expect(r.content[0].text).toContain('P(2 ≤ X ≤ 4) = 0.70042');
  });

  it('gives P(X = x) for a discrete distribution', async () => {
    const { out } = await prob({ distribution: 'poisson', params: { mean: 2 }, at: [0, 3] });
    expect(out.density?.[0].value).toBeCloseTo(Math.exp(-2), 12);
    expect(out.density?.[1].value).toBeCloseTo((8 / 6) * Math.exp(-2), 12);
  });

  it('says why a parameter is not accepted, in Arabic too', async () => {
    expect((await prob({ distribution: 'normal', params: { sd: -1 } })).out.error).toBe('sd (σ) must be greater than 0');
    expect((await prob({ distribution: 'binomial', params: { n: 2.5 }, lang: 'ar' })).out.error).toMatch(/^n \(n\) [\u0600-\u06FF]/);
  });

  it('names an unknown parameter', async () => {
    const { r } = await prob({ distribution: 'normal', params: { mu: 1 } });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/Unknown parameter mu .*mean, sd/);
  });

  it('runs the example in its description', async () => {
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'probability')!.description).toContain('binomial with params {n: 10, p: 0.3}, mode "interval", a 2, b 4');
  });
});

describe('resources and prompts', () => {
  it('lists the command reference and the file schema', async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri).sort()).toEqual(['matharium://commands', 'matharium://schema/mth-v7']);
  });

  it('gives every command with its Arabic names and syntaxes', async () => {
    const { contents } = await client.readResource({ uri: 'matharium://commands' });
    const text = (contents[0] as { text: string }).text;
    expect(text).toContain('- **Solve** (حل): `Solve( ');
    expect(text).toContain('- **PartialFractions**');
    expect(text).toContain('- **binomial**: n (n, default 10), p (p, default 0.5)');
  });

  it('gives the project file schema as JSON', async () => {
    const { contents } = await client.readResource({ uri: 'matharium://schema/mth-v7' });
    expect(JSON.parse((contents[0] as { text: string }).text).$id).toBe('https://matharium.ahmadhatem.dev/schema/mth-v7.schema.json');
  });

  it('writes the step-by-step prompt in the problem\'s language', async () => {
    const ar = await client.getPrompt({ name: 'explain_step_by_step', arguments: { problem: 'حل المعادلة 2x + 3 = 7' } });
    expect((ar.messages[0].content as { text: string }).text).toMatch(/^حل هذه المسألة خطوة بخطوة/);
    const en = await client.getPrompt({ name: 'explain_step_by_step', arguments: { problem: 'Solve x^2 = 4' } });
    expect((en.messages[0].content as { text: string }).text).toMatch(/^Solve this problem step by step/);
  });
});
