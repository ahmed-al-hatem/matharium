import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { call, connect } from './helpers';

// a limit shorter than starting the worker thread: every computation runs out of time
let client: Client;
beforeAll(async () => { client = await connect({ MATHARIUM_TIMEOUT_MS: '1' }); }, 30_000);
afterAll(async () => { await client?.close(); });

describe('time limit', () => {
  it('stops a computation at the limit and says so, in the requested language', async () => {
    const en = await call(client, 'cas', { input: 'Factor(x^2 - 1)' });
    expect(en.isError).toBe(true);
    expect(en.content[0].text).toBe('This took too long and was stopped');
    const ar = await call(client, 'evaluate', { expressions: ['1 + 1'], lang: 'ar' });
    expect(ar.content[0].text).toBe('استغرق هذا وقتًا طويلًا فأُوقف');
  });

  it('keeps answering after a stopped computation', async () => {
    await call(client, 'plot', { objects: ['y = x'] });
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
  });
});
