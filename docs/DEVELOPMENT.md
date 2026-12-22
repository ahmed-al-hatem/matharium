# Development guide

Running, testing and debugging Matharium locally. The rules every change follows are in [AGENTS.md](../AGENTS.md);
how the code is organised is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Setup

You need Node.js 22 (what CI uses) and npm.

```bash
git clone https://github.com/ahmed-al-hatem/matharium.git
cd matharium
git switch dev
npm ci
npm run dev        # http://localhost:5173
```

The app needs no environment variables, keys or backend. In development the service worker is off; build and preview
to test PWA behaviour (see below).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload on port 5173. |
| `npm run build` | `tsc --noEmit`, then the production build in `dist/`. |
| `npm run preview` | Serves `dist/` (port 4173), with the service worker. |
| `npm run lint` | ESLint. Errors fail CI; warnings are listed and paid down over time. |
| `npm test` | All unit tests once (`vitest run`). |
| `npm run coverage` | Unit tests with a coverage report in `coverage/` (`index.html` to browse it). |
| `npm run e2e` | The Playwright suite (starts the dev server and a production preview by itself). |

Useful variations:

```bash
npx vitest src/math/exact.test.ts          # one test file, in watch mode
npx vitest run -t "Factor"                 # tests whose name matches
npx playwright install chromium            # once, before the first e2e run
npx playwright test e2e/cas.spec.ts        # one browser spec
npx playwright test --project=mobile       # only the phone-sized project
npx playwright test --ui                   # step through tests in a browser
npx vitest bench --run src/math/engine.bench.ts   # recompute benchmark (docs/PERFORMANCE.md)
```

## Tests

### Unit tests (Vitest)

- Next to the code they test: `src/math/exact.ts` → `src/math/exact.test.ts`. They run in Node (no DOM), so keep
  logic out of components where you can.
- **Golden answers** (`src/math/golden/`) check every command and syntax against a hand-worked answer, and fail when a
  command has no case. See [GOLDEN-ANSWERS.md](GOLDEN-ANSWERS.md).
- **Performance budgets** in `src/math/edge.test.ts` fail if evaluation gets too slow.
- `src/io/mthSchema.sync.test.ts` keeps the file schema, the TypeScript types and `FILE_VERSION` in step.
- `src/styles/contrast.test.ts` checks text contrast of the theme colours.

### Browser tests (Playwright)

- Specs are in `e2e/`. Import `test` and `expect` from `e2e/helpers.ts`, not from `@playwright/test`: its `test`
  starts every test with empty storage and **fails a test on any console or page error**.
- Helpers such as `open(page)` and `addInput(page, text)` cover the common steps. In development the store is exposed
  as `window.__matharium`, so a spec can read or set state directly.
- Three projects run (`playwright.config.ts`): `desktop` (most specs), `mobile` (`mobile.spec.ts`, a Pixel 7) and `pwa`
  (`pwa.spec.ts`, against a production build, to check offline use and updates).
- `PWA_BASE_PATH=/matharium/ npm run e2e` tests the build the way the GitHub Pages mirror serves it.
- A failed run leaves a report: `npx playwright show-report`.

## Trying a change by hand

- Switch the language in **Settings → General**; check the layout in Arabic (right to left), and with Arabic-Indic
  digits if numbers are involved.
- Check a phone-sized window (the browser's device toolbar) and touch, especially for menus and the keyboard.
- For anything saved, save a file, reload, open it again, and try a share link.
- For PWA behaviour (offline, install, the update banner): `npm run build && npm run preview`.

## Debugging tips

- The CAS runs in a Web Worker: its errors and `console.log` output appear under the worker in the browser's dev tools.
- A CAS row that runs longer than 5 seconds is stopped and not tried again until its input changes; reload the page to
  clear that list while debugging.
- In development, `window.__mathariumTest.setIntegralTimeLimit(ms)` changes the integral time budget.
- The autosave lives in `localStorage` (`matharium.autosave` and the `matharium.*` keys). Clear site data to start fresh.

## Branches and pull requests

Work on a branch from `dev` and open the PR into `dev`; see [CONTRIBUTING.md](../CONTRIBUTING.md) and the `ship-change`
skill in `.agents/skills/`. Releases are merges from `dev` into `main`, which Vercel deploys to production.
