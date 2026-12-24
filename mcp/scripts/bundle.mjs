// Packs dist/ into matharium-mcp.mcpb, a one-click install for Claude Desktop (MCP Bundle). Run after `npm run build`.
// The bundle holds the manifest, the built server, the licence and the app's icon; dist/ already contains every
// dependency, so no node_modules goes in.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const stage = new URL('./.bundle/', root);
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
if (manifest.version !== pkg.version) throw new Error(`manifest.json version ${manifest.version} differs from package.json ${pkg.version}`);

await rm(stage, { recursive: true, force: true });
await mkdir(stage, { recursive: true });
await cp(new URL('dist/', root), new URL('dist/', stage), { recursive: true });
for (const f of ['manifest.json', 'LICENSE', 'README.md']) await cp(new URL(f, root), new URL(f, stage));
await cp(new URL('../public/pwa-512x512.png', root), new URL('icon.png', stage));

const bin = new URL('node_modules/.bin/mcpb', root).pathname;
execFileSync(bin, ['validate', new URL('manifest.json', stage).pathname], { stdio: 'inherit' });
execFileSync(bin, ['pack', stage.pathname, new URL('matharium-mcp.mcpb', root).pathname], { stdio: 'inherit' });
await rm(stage, { recursive: true, force: true });
