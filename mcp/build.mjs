// Bundles the server into dist/: index.js (the command) and worker.js (the engine thread), and the hosted server
// into dist-remote/worker.js for Cloudflare Workers (not part of the npm package). The app's engine
// (../src) and its libraries (mathjs, nerdamer from the root node_modules) are bundled in, so the published
// package has no dependencies to install.
import { build } from 'esbuild';
import { chmod, readFile, rm } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
await rm(new URL('./dist', import.meta.url), { recursive: true, force: true });
await rm(new URL('./dist-remote', import.meta.url), { recursive: true, force: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'linked',
  define: { __VERSION__: JSON.stringify(pkg.version) },
  // CommonJS libraries in an ES module bundle still call require() for Node built-ins
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  logLevel: 'warning',
};

await build({ ...common, entryPoints: { index: 'src/index.ts' }, outdir: 'dist', banner: { js: `#!/usr/bin/env node\n${common.banner.js}` } });
await build({ ...common, entryPoints: { worker: 'src/worker.ts' }, outdir: 'dist' });
await chmod(new URL('./dist/index.js', import.meta.url), 0o755);

// the hosted server: no Node built-ins, and no eval or new Function at run time (Workers refuses both)
await build({
  bundle: true, platform: 'browser', format: 'esm', target: 'es2022', conditions: ['workerd', 'worker', 'browser'],
  legalComments: 'linked', define: { __VERSION__: JSON.stringify(pkg.version) }, logLevel: 'warning',
  entryPoints: { worker: 'src/remote-worker.ts' }, outdir: 'dist-remote',
});
