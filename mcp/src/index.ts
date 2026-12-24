/**
 * matharium-mcp: Matharium's math engine as an MCP server over stdio.
 * Run it with `npx matharium-mcp`; an MCP client (Claude Desktop, Claude Code, Cursor, VS Code…) starts it.
 */
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { Runner } from './runner';
import { createServer, VERSION } from './server';

const arg = process.argv[2];
if (arg === '--version' || arg === '-v') {
  console.log(VERSION);
  process.exit(0);
}
if (arg === '--help' || arg === '-h') {
  console.log(`matharium-mcp ${VERSION}\nMatharium's math engine as an MCP server over stdio.\nAdd it to an MCP client with the command: npx -y matharium-mcp\nhttps://matharium.ahmadhatem.dev`);
  process.exit(0);
}

const runner = new Runner(fileURLToPath(new URL('./worker.js', import.meta.url)));
const server = createServer({ runner });
await server.connect(new StdioServerTransport());

const stop = async () => { await runner.close(); await server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
