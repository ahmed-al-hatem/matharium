/**
 * The hosted server: the same tools as the local one, over Streamable HTTP, for apps that only reach a server on the
 * internet (Claude on the web and phone, ChatGPT). It is stateless (a fresh server per request) and needs no sign-in
 * (it only computes; it reads no user data). Two ways to run it, both free (mcp/HOSTING.md):
 * - `matharium-mcp --http` on Node (http.ts), with every computation in a worker thread under a time limit;
 * - Cloudflare Workers (remote-worker.ts), which runs it in place under the platform's CPU limit.
 */
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Exec } from './exec';
import { createServer, VERSION } from './server';

/** The path MCP clients post to; the address people paste is https://<host>/mcp. */
export const MCP_PATH = '/mcp';
/** A tool call is a few hundred bytes; anything far bigger is not a real client. */
export const MAX_BODY_BYTES = 64 * 1024;

/** A per-address request budget: the Workers rate-limiting binding (wrangler.toml), or http.ts's own. */
export interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }
export interface RemoteEnv { RATE_LIMITER?: RateLimiter }

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'mcp-protocol-version, mcp-session-id',
  'access-control-max-age': '86400',
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const text = (body: string, status = 200, extra: Record<string, string> = {}) =>
  withCors(new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...extra } }));

const ABOUT = `Matharium MCP server ${VERSION}
Matharium's math engine for AI assistants: exact algebra and calculus, solving with steps, numeric evaluation, graphs and probability.
MCP endpoint (Streamable HTTP): POST ${MCP_PATH}. No sign-in.
Set-up for each app: https://matharium.ahmadhatem.dev/#connect
Source: https://github.com/ahmed-al-hatem/matharium/tree/main/mcp
`;

/**
 * The fetch handler. There is no Origin check: the server holds no cookies, sessions or user data, every tool only
 * computes, so a request from any page can do nothing a direct request could not.
 */
export function createRemoteHandler(exec: Exec, hosted: 'limited' | 'full') {
  const mcp = createMcpHandler(() => createServer({ runner: exec, hosted }), { responseMode: 'json', maxRequestBodySize: MAX_BODY_BYTES });

  return async function fetch(request: Request, env: RemoteEnv = {}): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
    if (pathname === '/' && request.method === 'GET') return text(ABOUT);
    if (pathname !== MCP_PATH) return text('Not found. The MCP endpoint is /mcp.\n', 404);

    if (env.RATE_LIMITER) {
      const key = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
      const { success } = await env.RATE_LIMITER.limit({ key });
      if (!success) return text('Too many requests: wait a minute and try again.\n', 429, { 'retry-after': '60' });
    }
    return withCors(await mcp.fetch(request));
  };
}
