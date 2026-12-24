// Serves the built hosted server (dist-remote/worker.js) over HTTP for the tests. Run it as
// `node --disallow-code-generation-from-strings test/remote-host.mjs`: like Cloudflare Workers, it then refuses
// eval() and new Function(), so the tests catch engine code that needs them. It prints the port when ready.
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import worker from '../dist-remote/worker.js';

const limited = process.env.RATE_LIMIT ? Number(process.env.RATE_LIMIT) : 0;
let calls = 0;
const env = limited ? { RATE_LIMITER: { limit: async () => ({ success: ++calls <= limited }) } } : {};

const server = createServer(async (req, res) => {
  const url = `http://${req.headers.host}${req.url}`;
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req);
  const response = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, body, duplex: 'half' }), env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) for await (const chunk of response.body) res.write(chunk);
  res.end();
});
server.listen(0, '127.0.0.1', () => console.log(`PORT ${server.address().port}`));
