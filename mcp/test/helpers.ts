import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

/** The built server (npm test builds it first), so the tests run what gets published. */
export const SERVER = fileURLToPath(new URL('../dist/index.js', import.meta.url));
export const WORKER = fileURLToPath(new URL('../dist/worker.js', import.meta.url));

export async function connect(): Promise<Client> {
  const client = new Client({ name: 'matharium-mcp-tests', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER] }));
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
