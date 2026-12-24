// How the server presents itself: the name, logo and description that MCP clients and the MCP Registry show.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { connect } from './helpers';
import { ICON_PNG_64, ICON_SVG } from '../src/icon';
import { DESCRIPTION } from '../src/server';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const json = (path: string) => JSON.parse(read(path).toString('utf8'));
const pkg = json('../package.json');
const serverJson = json('../server.json');
const manifest = json('../manifest.json');

let client: Client;
beforeAll(async () => { client = await connect(); }, 30_000);
afterAll(async () => { await client?.close(); });

describe('listing', () => {
  it('sends its title, description, website and logo when a client connects', () => {
    const info = client.getServerVersion();
    expect(info?.title).toBe('Matharium');
    expect(info?.description).toBe(DESCRIPTION);
    expect(info?.websiteUrl).toBe('https://matharium.ahmadhatem.dev');
    expect(info?.icons?.map((i) => i.mimeType)).toEqual(['image/svg+xml', 'image/png']);
  });

  it('inlines the app\'s own logo files', () => {
    expect(ICON_SVG).toBe(`data:image/svg+xml;base64,${read('../../public/icon.svg').toString('base64')}`);
    expect(ICON_PNG_64).toBe(`data:image/png;base64,${read('../../public/pwa-64x64.png').toString('base64')}`);
  });

  it('keeps server.json in step with package.json for the MCP Registry', () => {
    expect(serverJson.name).toBe(pkg.mcpName);
    expect(serverJson.version).toBe(pkg.version);
    expect(serverJson.packages[0]).toMatchObject({ registryType: 'npm', identifier: pkg.name, version: pkg.version });
    expect(serverJson.description).toBe(DESCRIPTION);
    expect(DESCRIPTION.length).toBeLessThanOrEqual(100);
    expect(manifest.version).toBe(pkg.version);
    for (const icon of serverJson.icons) {
      expect(icon.src).toMatch(/^https:\/\/matharium\.ahmadhatem\.dev\//);
      expect(read(`../../public/${icon.src.split('/').pop()}`).length).toBeGreaterThan(0);
    }
  });
});
