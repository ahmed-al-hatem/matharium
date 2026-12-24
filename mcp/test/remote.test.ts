import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { call, connectRemote, startRemote } from './helpers';

/** The hosted server (src/remote.ts) as Cloudflare Workers would run it: over HTTP, with eval refused. */
let client: Client & { stopHost(): void };
beforeAll(async () => { client = await connectRemote(); }, 30_000);
afterAll(async () => { await client?.close(); client?.stopHost(); });

describe('hosted server', () => {
  it('lists the same six tools and answers over Streamable HTTP', async () => {
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(['cas', 'cas_session', 'evaluate', 'plot', 'probability', 'solve_steps']);
    const r = await call(client, 'cas', { input: 'Integral(x e^x)' });
    expect(r.structuredContent?.result).toBe('(x − 1)e^x');
  });

  it('evaluates and graphs without new Function, which Workers refuses', async () => {
    const r = await call(client, 'evaluate', { expressions: ['2 + 3', 'sin(pi/6)'] });
    expect((r.structuredContent?.rows as { display: string }[]).map((x) => x.display)).toEqual(['5', '0.5']);
    const p = await call(client, 'plot', { objects: ['f(x) = x^2 - 1', 'Roots(f)'] });
    expect(p.isError).toBeFalsy();
    expect(p.content.some((c) => c.type === 'resource')).toBe(true);
  });

  it('answers a plain GET with what it is, and other paths with 404', async () => {
    const host = await startRemote();
    try {
      const about = await fetch(`${host.url}/`);
      expect(about.status).toBe(200);
      expect(await about.text()).toContain('MCP endpoint (Streamable HTTP): POST /mcp');
      expect((await fetch(`${host.url}/nope`)).status).toBe(404);
      const pre = await fetch(`${host.url}/mcp`, { method: 'OPTIONS' });
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-origin')).toBe('*');
      const big = await fetch(`${host.url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(70_000) } }) });
      expect(big.status).toBe(413);
    } finally { host.stop(); }
  });

  it('turns clients away with 429 once the rate limiter says no', async () => {
    const host = await startRemote({ RATE_LIMIT: '1' });
    try {
      const post = () => fetch(`${host.url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
      expect((await post()).status).not.toBe(429);
      const second = await post();
      expect(second.status).toBe(429);
      expect(second.headers.get('retry-after')).toBe('60');
    } finally { host.stop(); }
  });
});

describe('hosted server on Cloudflare Workers (no eval): the CAS golden cases', () => {
  it('gives the same CAS answers as the local server', async () => {
    const { GOLDEN } = await import('../../src/math/golden/answers');
    const { evaluateRows } = await import('../../src/apps/cas/engine');
    for (const k of GOLDEN.filter((g) => g.app === 'cas')) {
      const inputs = [...(k.setup ?? []), k.input];
      const digits = k.opts?.digits ?? 6;
      const app = evaluateRows(inputs, { digits }).at(-1)!;
      const got = ((await call(client, 'cas_session', { rows: inputs, digits })).structuredContent?.rows as Record<string, unknown>[]).at(-1)!;
      expect(got.kind, k.input).toBe(app.kind);
      if (app.kind !== 'error') expect(got.result, k.input).toBe(app.text);
    }
  }, 120_000);

  it('tells the assistant what to do when a call is too heavy for it', async () => {
    expect(client.getInstructions()).toContain('https://matharium.ahmadhatem.dev/#connect');
  });
});

describe('hosted server on Node (--http)', () => {
  it('stops a computation at the time limit with a clear message, and keeps serving', async () => {
    const { connectHttp } = await import('./helpers');
    const c = await connectHttp({ MATHARIUM_TIMEOUT_MS: '1' });
    try {
      const r = await call(c, 'cas', { input: 'Expand((x + 1)^60)' });
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toBe('This took too long and was stopped');
      expect(c.getInstructions()).not.toContain('#connect');
    } finally { await c.close(); c.stopHost(); }
  });
});
