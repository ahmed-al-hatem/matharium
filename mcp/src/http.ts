/**
 * `matharium-mcp --http`: the hosted server on Node, for a free host with a real CPU (a small virtual machine, or a
 * free web service). Each computation runs in the worker thread under the time limit, as in the local server, so a
 * heavy one ends with a clear message instead of a crash. PORT sets the port (8787 by default; 0 picks a free one).
 */
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { createRemoteHandler, type RateLimiter } from './remote';
import type { Runner } from './runner';

/** At most `perMinute` requests a minute from one address; enough for a person, not for a script. */
export function memoryRateLimiter(perMinute: number): RateLimiter {
  const seen = new Map<string, { start: number; count: number }>();
  return {
    async limit({ key }) {
      const now = Date.now();
      const e = seen.get(key);
      if (!e || now - e.start >= 60_000) { seen.set(key, { start: now, count: 1 }); return { success: true }; }
      if (seen.size > 10_000) seen.clear();
      e.count++;
      return { success: e.count <= perMinute };
    },
  };
}

export function serveHttp(runner: Runner, port: number, perMinute = 60) {
  const handle = createRemoteHandler(runner, 'full');
  const env = { RATE_LIMITER: memoryRateLimiter(perMinute) };
  const server = createHttpServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = `http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream);
      const response = await handle(new Request(url, { method: req.method, headers, body, duplex: 'half' } as RequestInit), env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) res.write(chunk);
      res.end();
    } catch {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('Internal error\n');
    }
  });
  server.listen(port, () => {
    const a = server.address();
    console.error(`matharium-mcp listening on http://0.0.0.0:${typeof a === 'object' && a ? a.port : port}/mcp`);
  });
  return server;
}
