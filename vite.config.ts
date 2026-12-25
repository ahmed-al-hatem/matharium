import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** The project-file schemas (schema/*.schema.json) are published with the app, at the URL their $id names. */
const schemaDir = new URL('./schema/', import.meta.url);
const publishSchemas: Plugin = {
  name: 'matharium-publish-schemas',
  apply: 'build',
  generateBundle() {
    for (const f of readdirSync(schemaDir).filter((n) => n.endsWith('.schema.json'))) {
      this.emitFile({ type: 'asset', fileName: `schema/${f}`, source: readFileSync(new URL(f, schemaDir), 'utf8') });
    }
  },
};

/**
 * `vite preview` answers like Vercel and GitHub Pages: an address with no file gets 404.html with status 404, so the
 * end-to-end tests see what visitors see (docs/LANDING.md).
 */
const notFoundPage: Plugin = {
  name: 'matharium-404',
  configurePreviewServer(server) {
    const out = resolve(server.config.root, server.config.build.outDir), b = server.config.base;
    server.middlewares.use((req, res, next) => {
      const url = decodeURIComponent((req.url ?? '/').split(/[?#]/)[0]);
      if (!url.startsWith(b) || !(req.headers.accept ?? '').includes('text/html')) return next();
      const rel = url.slice(b.length);
      const hit = [rel, join(rel, 'index.html'), `${rel}.html`].some((p) => { const f = join(out, p); return f.startsWith(out) && existsSync(f) && statSync(f).isFile(); });
      if (hit || rel === '') return next();
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(readFileSync(join(out, '404.html')));
    });
  },
};

/** The official site. Link previews and search engines need absolute addresses, and every copy points here. */
const SITE_URL = 'https://matharium.ahmadhatem.dev';
const base = process.env.BASE_PATH ?? '/';

/**
 * A short hash of the share card's files. Chat apps keep a preview image or video by its address, often for weeks, so
 * the card's address changes whenever the card does (`card.png?v=<hash>`), and a new card is fetched at once.
 */
const ogVersion = createHash('sha256')
  .update(readFileSync(new URL('./public/og/card.png', import.meta.url)))
  .update(readFileSync(new URL('./public/og/card.mp4', import.meta.url)))
  .digest('hex')
  .slice(0, 8);

/**
 * Share and search tags (docs/SHARING.md): fills %SITE_URL% and %OG_V% in index.html, and keeps the GitHub Pages
 * mirror out of search results.
 */
const sharePreview: Plugin = {
  name: 'matharium-share-preview',
  // 'pre': before Vite's own %ENV% replacement, which would warn that SITE_URL is not an env variable
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      html = html.replaceAll('%SITE_URL%', SITE_URL).replaceAll('%OG_V%', ogVersion);
      // the mirror is a copy: its canonical link already names the official site, and noindex keeps it out of results
      return base === '/' ? html : html.replace('</title>', '</title>\n    <meta name="robots" content="noindex" />');
    },
  },
};

export default defineConfig({
  // "/" for the official site on Vercel (matharium.ahmadhatem.dev); the GitHub Pages mirror builds with BASE_PATH=/matharium/
  base,
  plugins: [
    react(),
    publishSchemas,
    sharePreview,
    notFoundPage,
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // registered in src/io/pwa.ts so the UI can offer updates
      manifest: {
        name: 'Matharium',
        short_name: 'Matharium',
        description: 'Free math calculators: graphing, geometry, 3D, CAS, probability and scientific. Works offline, in English and Arabic.',
        // the calculator lives in app/; the landing page at the root is part of the same installed app's scope
        start_url: 'app/',
        scope: '.',
        display: 'standalone',
        theme_color: '#000000',
        background_color: '#0D0E0D',
        lang: 'en',
        categories: ['education', 'productivity', 'utilities'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // one shortcut per app of the suite (src/apps/registry.ts); the hash picks the app
        shortcuts: [
          ['graphing', 'Graphing Calculator', 'Graphing'],
          ['geometry', 'Geometry', 'Geometry'],
          ['3d', '3D Calculator', '3D'],
          ['cas', 'CAS Calculator', 'CAS'],
          ['probability', 'Probability Calculator', 'Probability'],
          ['scientific', 'Scientific Calculator', 'Scientific'],
        ].map(([id, name, short_name]) => ({ name, short_name, url: `app/#/${id}`, icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] })),
        file_handlers: [{ action: 'app/', accept: { 'application/x-matharium+json': ['.mth'] } }],
      },
      workbox: {
        // app code (incl. the lazy 3D chunk), KaTeX fonts and the latin/arabic font subsets work offline
        globPatterns: ['**/*.{js,css,html,svg,png,ico}', 'assets/KaTeX_*.woff2', 'assets/*-latin-*.woff2', 'assets/*-arabic-*.woff2'],
        // the link-preview card is for chat apps, not for the app: keep it out of every visitor's offline cache
        globIgnores: ['**/node_modules/**/*', 'og/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // the pages (landing, app/, …) are precached by their own addresses; anything else under app/ opens the calculator
        navigateFallback: 'app/index.html',
        navigateFallbackAllowlist: [/\/app\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'font',
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 80 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { port: 5173 },
  // nerdamer is imported only by the CAS worker, so the dev server would find it on first use and reload
  // mid-session (a cold CI run lost its first CAS computation that way); pre-bundle it at startup instead
  optimizeDeps: { include: ['nerdamer'] },
  build: {
    chunkSizeWarningLimit: 1600,
    // the landing page at the root and the calculator in app/ (docs/LANDING.md)
    rollupOptions: { input: { landing: 'index.html', 'landing-ar': 'ar/index.html', privacy: 'privacy/index.html', 'privacy-ar': 'ar/privacy/index.html', notfound: '404.html', app: 'app/index.html' } },
  },
  test: {
    environment: 'node',
    exclude: ['e2e/**', 'node_modules/**', 'mcp/**'],
    // `npm run coverage`: app code only (no thresholds yet; CI reports the numbers)
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.d.ts'],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
} as never);
