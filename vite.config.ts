import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** The official site. Link previews and search engines need absolute addresses, and every copy points here. */
const SITE_URL = 'https://matharium.ahmadhatem.dev';
const base = process.env.BASE_PATH ?? '/';

/**
 * Share and search tags (docs/SHARING.md): fills %SITE_URL% in index.html, keeps the GitHub Pages mirror out of
 * search results, and writes share/animated.html, the copy of the page whose preview image moves. vercel.json serves
 * that copy to Telegram's and Discord's link-preview bots only; everyone else gets the still card.
 */
const sharePreview: Plugin = {
  name: 'matharium-share-preview',
  // 'pre': before Vite's own %ENV% replacement, which would warn that SITE_URL is not an env variable
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      html = html.replaceAll('%SITE_URL%', SITE_URL);
      // the mirror is a copy: its canonical link already names the official site, and noindex keeps it out of results
      return base === '/' ? html : html.replace('</title>', '</title>\n    <meta name="robots" content="noindex" />');
    },
  },
  writeBundle(options) {
    if (base !== '/' || !options.dir) return;
    const html = readFileSync(join(options.dir, 'index.html'), 'utf8')
      .replaceAll(`${SITE_URL}/og/card.png`, `${SITE_URL}/og/card.gif`)
      .replace('content="image/png"', 'content="image/gif"');
    mkdirSync(join(options.dir, 'share'), { recursive: true });
    writeFileSync(join(options.dir, 'share', 'animated.html'), html);
  },
};

export default defineConfig({
  // "/" for the official site on Vercel (matharium.ahmadhatem.dev); the GitHub Pages mirror builds with BASE_PATH=/matharium/
  base,
  plugins: [
    react(),
    publishSchemas,
    sharePreview,
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // registered in src/io/pwa.ts so the UI can offer updates
      manifest: {
        name: 'Matharium',
        short_name: 'Matharium',
        description: 'Free math calculators: graphing, geometry, 3D, CAS, probability and scientific. Works offline, in English and Arabic.',
        start_url: '.',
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
        ].map(([id, name, short_name]) => ({ name, short_name, url: `./#/${id}`, icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }] })),
        file_handlers: [{ action: '.', accept: { 'application/x-matharium+json': ['.mth'] } }],
      },
      workbox: {
        // app code (incl. the lazy 3D chunk), KaTeX fonts and the latin/arabic font subsets work offline
        globPatterns: ['**/*.{js,css,html,svg,png,ico}', 'assets/KaTeX_*.woff2', 'assets/*-latin-*.woff2', 'assets/*-arabic-*.woff2'],
        // the link-preview card is for chat apps, not for the app: keep it out of every visitor's offline cache
        globIgnores: ['**/node_modules/**/*', 'og/**', 'share/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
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
  build: { chunkSizeWarningLimit: 1600 },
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
