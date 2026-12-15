import { defineConfig, devices } from '@playwright/test';

// the path the production build is served from: "/" like the official site, https://matharium.ahmadhatem.dev
// (deployed by Vercel). PWA_BASE_PATH=/matharium/ tests it the way the GitHub Pages mirror serves it.
const pwaBase = `/${(process.env.PWA_BASE_PATH ?? '/').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const pwaURL = `http://localhost:4173${pwaBase}`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure' },
  webServer: [
    { command: 'npm run dev', port: 5173, reuseExistingServer: true, timeout: 60_000 },
    // production build served under the deployed base path, like matharium.ahmadhatem.dev (the service worker only exists in builds)
    {
      command: 'npx vite build && npx vite preview --port 4173 --strictPort',
      url: pwaURL,
      env: { BASE_PATH: pwaBase },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
  projects: [
    { name: 'desktop', testIgnore: /(mobile|pwa)\.spec/, use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 860 } } },
    { name: 'mobile', testMatch: /mobile\.spec/, use: { ...devices['Pixel 7'] } },
    { name: 'pwa', testMatch: /pwa\.spec/, use: { ...devices['Desktop Chrome'], baseURL: pwaURL } },
  ],
});
