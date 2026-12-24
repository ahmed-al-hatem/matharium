/**
 * matharium-mcp: Matharium's math engine as an MCP server over stdio.
 * Run it with `npx matharium-mcp`; an MCP client (Claude Desktop, Claude Code, Cursor, VS Code…) starts it.
 */
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { DEFAULT_TIMEOUT_MS, Runner } from './runner';
import { createServer, VERSION } from './server';
import { serveHttp } from './http';

const arg = process.argv[2];
if (arg === '--version' || arg === '-v') {
  console.log(VERSION);
  process.exit(0);
}
if (arg === '--help' || arg === '-h') {
  console.log(`matharium-mcp ${VERSION}\nMatharium's math engine as an MCP server over stdio.\nAdd it to an MCP client with the command: npx -y matharium-mcp\n--http serves it over Streamable HTTP at /mcp instead (PORT sets the port, 8787 by default; see mcp/HOSTING.md).\nMATHARIUM_TIMEOUT_MS sets the time limit of one computation (default ${DEFAULT_TIMEOUT_MS} ms).\nhttps://matharium.ahmadhatem.dev`);
  process.exit(0);
}

// MATHARIUM_TIMEOUT_MS: a longer limit for a slow machine (and a short one for the tests)
const limit = Number(process.env.MATHARIUM_TIMEOUT_MS);
const timeoutMs = Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_TIMEOUT_MS;
const runner = new Runner(fileURLToPath(new URL('./worker.js', import.meta.url)), timeoutMs);

let stop: () => Promise<void>;
if (arg === '--http') {
  const port = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 8787;
  const perMinute = Number(process.env.MATHARIUM_RATE_PER_MINUTE) || 60;
  const http = serveHttp(runner, port, perMinute);
  stop = async () => { http.close(); await runner.close(); process.exit(0); };
} else {
  const server = createServer({ runner });
  await server.connect(new StdioServerTransport());
  stop = async () => { await runner.close(); await server.close(); process.exit(0); };
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
