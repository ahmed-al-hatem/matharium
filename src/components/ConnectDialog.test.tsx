import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConnectView } from './ConnectDialog';

const text = (html: string) => html.replace(/<[^>]+>/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
const close = () => {};

describe('ConnectDialog', () => {
  it('offers an install link or a command for each app on the computer, and says the web apps come later', () => {
    const html = renderToStaticMarkup(<ConnectView lang="en" onClose={close} remoteUrl="" />);
    expect(html).toContain('aria-label="Connect Matharium to your AI assistant"');
    for (const name of ['Claude Desktop', 'Claude Code', 'Codex', 'Cursor', 'VS Code', 'LM Studio', 'Windsurf']) expect(text(html)).toContain(name);
    expect(html).toContain('href="https://github.com/ahmed-al-hatem/matharium/releases/latest/download/matharium-mcp.mcpb"');
    expect(html).toContain('href="https://cursor.com/install-mcp?name=matharium&amp;config=');
    expect(html).toContain('href="https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall');
    expect(html).toContain('href="lmstudio://add_mcp?name=matharium&amp;config=');
    expect(text(html)).toContain('claude mcp add matharium -- npx -y matharium-mcp');
    expect(text(html)).toContain('codex mcp add matharium -- npx -y matharium-mcp');
    expect(html).toContain('aria-label="Copy prompt Claude Code"');
    expect(html).toContain('aria-label="Copy prompt Codex"');
    expect(text(html)).toContain('Coming soon: Claude on the web and phone, and ChatGPT, need the hosted server, which is not live yet.');
    expect(html).not.toContain('ChatGPT</strong>');
  });

  it('shows the hosted address for Claude and ChatGPT once it is set, in Arabic too', () => {
    const html = renderToStaticMarkup(<ConnectView lang="ar" onClose={close} remoteUrl="https://mcp.example.com/mcp" />);
    expect(html).toContain('aria-label="اربط Matharium بمساعدك الذكي"');
    expect(html).toContain('ChatGPT</strong>');
    expect(text(html).filter((s) => s === 'https://mcp.example.com/mcp')).toHaveLength(2);
    expect(html).not.toContain('قريبًا');
    expect(html).toContain('aria-label="نسخ الطلب Codex"');
  });
});
