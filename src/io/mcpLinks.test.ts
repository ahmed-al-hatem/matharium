import { describe, expect, it } from 'vitest';
import { agentPrompt, claudeCodeCommand, codexCommand, cursorLink, lmStudioLink, localItems, MCP_CONFIG, MCP_REGISTRY_NAME, MCPB_URL, vscodeLink } from './mcpLinks';

const config = (b64: string) => JSON.parse(atob(decodeURIComponent(b64)));

describe('MCP install links', () => {
  it('Cursor: name and a base64 JSON config that runs npx matharium-mcp', () => {
    const url = new URL(cursorLink());
    expect(url.origin + url.pathname).toBe('https://cursor.com/install-mcp');
    expect(url.searchParams.get('name')).toBe('matharium');
    expect(JSON.parse(atob(url.searchParams.get('config')!))).toEqual({ command: 'npx', args: ['-y', 'matharium-mcp'] });
  });

  it('VS Code: vscode:mcp/install with the registry name and gallery: true, behind vscode.dev/redirect', () => {
    const url = new URL(vscodeLink());
    expect(url.origin + url.pathname).toBe('https://vscode.dev/redirect');
    const inner = url.searchParams.get('url')!;
    expect(inner.startsWith('vscode:mcp/install?')).toBe(true);
    expect(JSON.parse(decodeURIComponent(inner.slice('vscode:mcp/install?'.length)))).toEqual({
      name: 'io.github.ahmed-al-hatem/matharium', gallery: true, type: 'stdio', command: 'npx', args: ['-y', 'matharium-mcp'],
    });
    expect(new URL(vscodeLink(true)).searchParams.get('url')!.startsWith('vscode-insiders:mcp/install?')).toBe(true);
  });

  it('LM Studio: lmstudio://add_mcp with a base64 config', () => {
    const link = lmStudioLink();
    expect(link.startsWith('lmstudio://add_mcp?name=matharium&config=')).toBe(true);
    expect(config(link.split('config=')[1])).toEqual({ command: 'npx', args: ['-y', 'matharium-mcp'] });
  });

  it('Claude Code, Claude Desktop and the shared config', () => {
    expect(claudeCodeCommand()).toBe('claude mcp add matharium -- npx -y matharium-mcp');
    expect(claudeCodeCommand('https://mcp.example.com/mcp')).toBe('claude mcp add --transport http matharium https://mcp.example.com/mcp');
    expect(MCPB_URL).toBe('https://github.com/ahmed-al-hatem/matharium/releases/latest/download/matharium-mcp.mcpb');
    expect(JSON.parse(MCP_CONFIG)).toEqual({ mcpServers: { matharium: { command: 'npx', args: ['-y', 'matharium-mcp'] } } });
  });

  it('Codex: codex mcp add, with stdio after --', () => {
    expect(codexCommand()).toBe('codex mcp add matharium -- npx -y matharium-mcp');
  });

  it('a ready prompt for each agent that checks Node, adds the server once, verifies it and says how to try it', () => {
    for (const [app, add, list] of [['claudeCode', claudeCodeCommand(), 'claude mcp list'], ['codex', codexCommand(), 'codex mcp list']] as const) {
      for (const lang of ['en', 'ar'] as const) {
        const lines = agentPrompt(app, lang).split('\n');
        expect(lines).toContain(add);
        expect(lines).toContain(list);
        expect(agentPrompt(app, lang)).toContain('node --version');
        expect(agentPrompt(app, lang)).toContain('x^4 - 1');
      }
    }
    expect(agentPrompt('codex', 'ar')).toMatch(/ثبّت لي/);
    expect(localItems('ar').find((i) => i.id === 'codex')).toMatchObject({ kind: 'copy', text: codexCommand(), prompt: agentPrompt('codex', 'ar') });
  });

  it('the VS Code link uses the name the server is listed under in the MCP Registry', async () => {
    const { readFileSync } = await import('node:fs');
    const serverJson = JSON.parse(readFileSync(new URL('../../mcp/server.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(readFileSync(new URL('../../mcp/package.json', import.meta.url), 'utf8'));
    expect(MCP_REGISTRY_NAME).toBe(serverJson.name);
    expect(MCP_REGISTRY_NAME).toBe(pkg.mcpName);
  });
});
