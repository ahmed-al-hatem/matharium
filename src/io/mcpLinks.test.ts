import { describe, expect, it } from 'vitest';
import { claudeCodeCommand, cursorLink, lmStudioLink, MCP_CONFIG, MCPB_URL, vscodeLink } from './mcpLinks';

const config = (b64: string) => JSON.parse(atob(decodeURIComponent(b64)));

describe('MCP install links', () => {
  it('Cursor: name and a base64 JSON config that runs npx matharium-mcp', () => {
    const url = new URL(cursorLink());
    expect(url.origin + url.pathname).toBe('https://cursor.com/install-mcp');
    expect(url.searchParams.get('name')).toBe('matharium');
    expect(JSON.parse(atob(url.searchParams.get('config')!))).toEqual({ command: 'npx', args: ['-y', 'matharium-mcp'] });
  });

  it('VS Code: vscode:mcp/install with URL-encoded JSON, behind vscode.dev/redirect', () => {
    const url = new URL(vscodeLink());
    expect(url.origin + url.pathname).toBe('https://vscode.dev/redirect');
    const inner = url.searchParams.get('url')!;
    expect(inner.startsWith('vscode:mcp/install?')).toBe(true);
    expect(JSON.parse(decodeURIComponent(inner.slice('vscode:mcp/install?'.length)))).toEqual({ name: 'matharium', type: 'stdio', command: 'npx', args: ['-y', 'matharium-mcp'] });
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
});
