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

/** The server's name in the official MCP Registry (mcp/server.json, and mcpName in mcp/package.json). */
export const MCP_REGISTRY_NAME = 'io.github.ahmed-al-hatem/matharium';

/**
 * VS Code: vscode:mcp/install?<URL-encoded JSON>, behind vscode.dev/redirect so that it works from a web page.
 * With "gallery": true and the registry name, VS Code looks the server up in its MCP gallery and opens the full page
 * (logo, description, README); where the gallery is off or does not list it, it installs from this same config instead.
 */
export function vscodeLink(insiders = false): string {
  const payload = { name: MCP_REGISTRY_NAME, gallery: true, type: 'stdio', ...LOCAL_SERVER };
  const inner = `${insiders ? 'vscode-insiders' : 'vscode'}:mcp/install?${encodeURIComponent(JSON.stringify(payload))}`;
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

/** OpenAI Codex, in a terminal. The Codex CLI, its IDE extension and the ChatGPT desktop app share this setting. */
export function codexCommand(): string {
  return `codex mcp add ${MCP_NAME} -- npx -y ${MCP_PACKAGE}`;
}

/** A coding agent that can install the server itself when it is asked to. */
export type AgentApp = 'claudeCode' | 'codex';

const AGENT = {
  claudeCode: { name: 'Claude Code', add: claudeCodeCommand, list: 'claude mcp list', session: { en: 'start a new Claude Code session', ar: 'أبدأ جلسة Claude Code جديدة' } },
  codex: { name: 'Codex', add: codexCommand, list: 'codex mcp list', session: { en: 'start a new Codex session', ar: 'أبدأ جلسة Codex جديدة' } },
} as const;

/**
 * A request to paste into the agent, which then installs the server, checks it and says how to try it.
 * The commands sit on lines of their own so that they stay readable in Arabic text.
 */
export function agentPrompt(app: AgentApp, lang: 'en' | 'ar' = 'en'): string {
  const a = AGENT[app];
  if (lang === 'ar') {
    return `ثبّت لي خادم MCP الخاص بـMatharium (رياضيات: جبر وتفاضل وتكامل ورسم واحتمالات) في ${a.name}:
1. تأكد أن Node.js 20 أو أحدث مثبّت بالأمر node --version. إذا لم يكن مثبّتًا فتوقف وأخبرني.
2. إذا لم يكن هناك خادم باسم ${MCP_NAME}، شغّل:
${a.add()}
3. شغّل الأمر التالي وتأكد أن ${MCP_NAME} متصل:
${a.list}
4. أخبرني أن ${a.session.ar} لتظهر أدواته، ثم أجرّب: حلّل x^4 - 1 باستخدام Matharium.`;
  }
  return `Install Matharium's MCP server (math: algebra, calculus, graphs and probability) in ${a.name} for me:
1. Check that Node.js 20 or later is installed with node --version. If it isn't, stop and tell me.
2. If there is no server named ${MCP_NAME} yet, run:
${a.add()}
3. Run this and check that ${MCP_NAME} is connected:
${a.list}
4. Tell me to ${a.session.en} so its tools load, then to try: Factor x^4 - 1 with Matharium.`;
}

/** One way to connect an app: a link the app opens, or text the person copies, with a ready request for an agent where it can install the server itself. */
export type ConnectItem =
  | { id: string; name: string; kind: 'link'; href: string; action: 'install' | 'download' }
  | { id: string; name: string; kind: 'copy'; text: string; block?: boolean; prompt?: string };

/** The apps that run the server on the person's own computer (npx matharium-mcp). */
export function localItems(lang: 'en' | 'ar' = 'en'): ConnectItem[] {
  return [
    { id: 'claudeDesktop', name: 'Claude Desktop', kind: 'link', href: MCPB_URL, action: 'download' },
    { id: 'claudeCode', name: 'Claude Code', kind: 'copy', text: claudeCodeCommand(), prompt: agentPrompt('claudeCode', lang) },
    { id: 'codex', name: 'Codex', kind: 'copy', text: codexCommand(), prompt: agentPrompt('codex', lang) },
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
