import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { spawn } from 'node:child_process';

/** The built server (npm test builds it first), so the tests run what gets published. */
export const SERVER = fileURLToPath(new URL('../dist/index.js', import.meta.url));
export const WORKER = fileURLToPath(new URL('../dist/worker.js', import.meta.url));

export async function connect(env: Record<string, string> = {}): Promise<Client> {
  const client = new Client({ name: 'matharium-mcp-tests', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env as Record<string, string>, ...env } }));
  return client;
}

export interface ToolResult {
  content: { type: string; text?: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export async function call(client: Client, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  return (await client.callTool({ name, arguments: args })) as ToolResult;
}

/** The hosted server's test host (remote-host.mjs), run with eval and new Function refused, as on Cloudflare Workers. */
export const REMOTE_HOST = fileURLToPath(new URL('./remote-host.mjs', import.meta.url));

/** Starts the built hosted server over HTTP; `stop` ends it. */
export async function startRemote(env: Record<string, string> = {}): Promise<{ url: string; stop(): void }> {
  const child = spawn(process.execPath, ['--disallow-code-generation-from-strings', REMOTE_HOST], { env: { ...process.env as Record<string, string>, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise<string>((resolve, reject) => {
    let out = '';
    child.stdout!.on('data', (d: Buffer) => { out += d; const m = /PORT (\d+)/.exec(out); if (m) resolve(m[1]); });
    child.on('exit', (code) => reject(new Error(`remote host exited with ${code}`)));
  });
  return { url: `http://127.0.0.1:${port}`, stop: () => { child.kill(); } };
}

/** A client of the hosted server, over Streamable HTTP. */
export async function connectRemote(): Promise<Client & { stopHost(): void }> {
  const host = await startRemote();
  const client = new Client({ name: 'matharium-mcp-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${host.url}/mcp`)));
  return Object.assign(client, { stopHost: host.stop });
}

/** The Node HTTP server (`matharium-mcp --http`) on a free port, and a client of it. */
export async function connectHttp(env: Record<string, string> = {}): Promise<Client & { stopHost(): void }> {
  const child = spawn(process.execPath, [SERVER, '--http'], { env: { ...process.env as Record<string, string>, PORT: '0', ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise<string>((resolve, reject) => {
    let out = '';
    child.stderr!.on('data', (d: Buffer) => { out += d; const m = /listening on http:\/\/0\.0\.0\.0:(\d+)/.exec(out); if (m) resolve(m[1]); });
    child.on('exit', (code) => reject(new Error(`http server exited with ${code}: ${out}`)));
  });
  const client = new Client({ name: 'matharium-mcp-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  return Object.assign(client, { stopHost: () => { child.kill(); } });
}
