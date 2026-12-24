/**
 * Install links for the Matharium MCP server (mcp/), one per AI app, for the "Connect to your AI assistant" dialog and the README.
 * Each app documents its own link format; the sources are in mcp/README.md.
 */

/** The npm package that runs the server locally (stdio). */
export const MCP_PACKAGE = 'matharium-mcp';
export const MCP_NAME = 'matharium';

/** How an app starts the local server. */
export const LOCAL_SERVER = { command: 'npx', args: ['-y', MCP_PACKAGE] } as const;

/** The JSON most apps accept in their MCP settings (Claude Desktop, Cursor, Windsurf, and others). */
export const MCP_CONFIG = `{
  "mcpServers": {
    "${MCP_NAME}": { "command": "npx", "args": ["-y", "${MCP_PACKAGE}"] }
  }
}`;

export const MCP_GUIDE_URL = 'https://github.com/ahmed-al-hatem/matharium/tree/main/mcp#readme';

/** The Claude Desktop bundle that the release workflow attaches to every mcp-v* release. */
export const MCPB_URL = 'https://github.com/ahmed-al-hatem/matharium/releases/latest/download/matharium-mcp.mcpb';

/**
 * The address of the hosted server (mcp/remote), for apps that only accept a remote server: Claude on the web and phone, and ChatGPT.
 * Empty until it is deployed; set VITE_MCP_REMOTE_URL at build time, or change the default here once it is live.
 */
export const REMOTE_MCP_URL: string = (import.meta.env?.VITE_MCP_REMOTE_URL as string | undefined)?.trim() || '';

/** btoa for text that is plain ASCII, as these configs are. */
const base64 = (s: string) => btoa(s);

/** Cursor: https://cursor.com/install-mcp?name=…&config=<base64 JSON>, which opens Cursor and asks to confirm. */
export function cursorLink(): string {
  return `https://cursor.com/install-mcp?name=${MCP_NAME}&config=${encodeURIComponent(base64(JSON.stringify(LOCAL_SERVER)))}`;
}

/** VS Code: vscode:mcp/install?<URL-encoded JSON>, behind vscode.dev/redirect so that it works from a web page. */
export function vscodeLink(insiders = false): string {
  const inner = `${insiders ? 'vscode-insiders' : 'vscode'}:mcp/install?${encodeURIComponent(JSON.stringify({ name: MCP_NAME, type: 'stdio', ...LOCAL_SERVER }))}`;
  return `https://vscode.dev/redirect?url=${encodeURIComponent(inner)}`;
}

/** LM Studio: lmstudio://add_mcp?name=…&config=<base64 JSON>. */
export function lmStudioLink(): string {
  return `lmstudio://add_mcp?name=${MCP_NAME}&config=${encodeURIComponent(base64(JSON.stringify(LOCAL_SERVER)))}`;
}

/** Claude Code, in a terminal. */
export function claudeCodeCommand(remote = ''): string {
  return remote ? `claude mcp add --transport http ${MCP_NAME} ${remote}` : `claude mcp add ${MCP_NAME} -- npx -y ${MCP_PACKAGE}`;
}

/** One way to connect an app: a link the app opens, or text the person copies. */
export type ConnectItem =
  | { id: string; name: string; kind: 'link'; href: string; action: 'install' | 'download' }
  | { id: string; name: string; kind: 'copy'; text: string; block?: boolean };

/** The apps that run the server on the person's own computer (npx matharium-mcp). */
export function localItems(): ConnectItem[] {
  return [
    { id: 'claudeDesktop', name: 'Claude Desktop', kind: 'link', href: MCPB_URL, action: 'download' },
    { id: 'claudeCode', name: 'Claude Code', kind: 'copy', text: claudeCodeCommand() },
    { id: 'cursor', name: 'Cursor', kind: 'link', href: cursorLink(), action: 'install' },
    { id: 'vscode', name: 'VS Code', kind: 'link', href: vscodeLink(), action: 'install' },
    { id: 'lmstudio', name: 'LM Studio', kind: 'link', href: lmStudioLink(), action: 'install' },
    { id: 'other', name: 'Windsurf', kind: 'copy', text: MCP_CONFIG, block: true },
  ];
}

/** The apps that only reach a hosted server: none until it is live. */
export function remoteItems(url = REMOTE_MCP_URL): ConnectItem[] {
  if (!url) return [];
  return [
    { id: 'claudeWeb', name: 'Claude', kind: 'copy', text: url },
    { id: 'chatgpt', name: 'ChatGPT', kind: 'copy', text: url },
  ];
}
