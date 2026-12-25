# AGENTS.md

The rules for anyone who changes Matharium: people and coding agents (Claude Code, Codex, Cursor, …).
`CLAUDE.md` only imports this file, so this is the one place to keep them. Longer guides are in [docs/](docs/README.md).

## What Matharium is

An interactive math web app, open source under MIT: a suite of six calculators (Graphing, Geometry, 3D, CAS,
Probability, Scientific) with an English and Arabic (right-to-left) interface. It is a Progressive Web App that works
offline. Live at https://matharium.ahmadhatem.dev.

## Stack

- React 18 + TypeScript (strict) + Vite 5, built as a PWA with `vite-plugin-pwa` (Workbox).
- State: zustand (`src/store/project.ts`).
- Math: mathjs (parsing, numeric evaluation, compiled to fast JS in `src/math/compile.ts`), nerdamer (the CAS, only in
  a Web Worker), KaTeX (rendering), three.js (3D, lazy-loaded).
- Tests: Vitest (unit, next to the code) and Playwright (browser, in `e2e/`).
- Package manager: **npm** (`package-lock.json` is committed). Node 22, as in CI.

## Commands

```bash
npm ci               # install exactly what the lock file says
npm run dev          # dev server on http://localhost:5173
npm run build        # tsc --noEmit (type-check) + production build in dist/
npm run lint         # ESLint; errors fail CI, warnings are listed
npm test             # unit tests (vitest run)
npm run coverage     # unit tests with a coverage report in coverage/
npm run e2e          # Playwright: desktop, mobile and offline PWA projects (needs `npx playwright install chromium`)
```

Before every PR, these must pass: `npm run build && npm run lint && npm test`. Run `npm run e2e` too when you change the
UI; CI always runs it.

## Where things live

| Path | What |
|---|---|
| `index.html`, `app/index.html` | The landing page at the root and the calculator in `app/` (docs/LANDING.md). |
| `src/apps/registry.ts` | The six apps: rail sections, main component (lazy), keyboard, settings tabs, `migrateData`. |
| `src/apps/{scientific,cas,probability}/` | The three apps with their own UI and state (`data.ts` holds each one's saved data and migration). |
| `src/apps/cas/` | CAS: `engine.ts` (nerdamer handlers), `cas.worker.ts` (runs it off the main thread), `client.ts` (the hook the UI uses). |
| `src/math/` | Parser, `compile.ts` (mathjs → JS), `engine.ts` (`Engine`, `evaluateAll`), solvers, exact forms, steps, statistics, distributions. |
| `src/math/commands.ts` | The one command table: names, syntaxes, help and Arabic names. Parser categories, autocomplete and Help come from it. |
| `src/math/commands/` | Graphing command handlers, one module per area, and the CAS command specs (`cas.ts`). |
| `src/math/golden/` | Hand-checked reference answers for every command and syntax (see docs/GOLDEN-ANSWERS.md). |
| `src/graph2d/`, `src/graph3d/` | Canvas 2D renderer (also renders to SVG for export) and the three.js scene. |
| `src/components/` | UI panels, dialogs, the math keyboard, context menus. |
| `src/store/` | The project state, undo/redo, workspaces per app, file migrations, animation. |
| `src/io/` | Open/save/export, the `.mth` reader and its JSON Schema validator, PWA registration, video recording. |
| `src/i18n/` | All UI text in English and Arabic (`strings.ts`; the React hooks in `i18n.ts`), engine and file error texts, Arabic-Indic digits. |
| `src/templates/` | Lesson templates (`.mth`). |
| `schema/` | JSON Schema of the `.mth` file (published with the app). |
| `e2e/` | Playwright specs; shared helpers in `e2e/helpers.ts`. |
| `mcp/` | The MCP server (`matharium-mcp`): its own package that bundles the engine from `src/` for AI assistants. `npm test --prefix mcp`. |
| `docs/` | Architecture, development guide, file format, golden answers, performance, roadmaps. |

## Rules for changes

1. **Bilingual.** Every new UI text goes into `src/i18n/i18n.ts` in English and Arabic together. Check the layout in
   Arabic (RTL) as well as English. Never hard-code UI text in a component.
2. **Offline.** No CDN, no runtime network calls, no remote fonts. A new library comes from npm at a pinned version and
   must work offline once precached. Ask the owner before adding a dependency.
3. **Math must be right.** A new command or syntax needs a hand-checked golden case (`src/math/golden/answers.ts`); CI
   fails without one. Never copy the engine's current output into a golden case without working the answer out.
   Logarithms: `log(x)` is base 10, `ln(x)` is natural.
4. **Tests.** Unit tests next to the code (`foo.ts` → `foo.test.ts`) for any logic; a Playwright spec in `e2e/` for any
   UI feature, using `e2e/helpers.ts`. Do not weaken or delete existing tests to get green, and keep the performance
   budgets in `src/math/edge.test.ts` passing.
5. **File compatibility.** A change to the saved project (`ProjectFile` in `src/store/project.ts`) raises
   `FILE_VERSION`, adds a migration, updates the schema in `schema/` and docs/FILE-FORMAT.md, and adds a test that
   opens an old file. An app's own `data` is migrated by its `migrateData` in the registry.
6. **Main bundle.** Heavy code loads lazily: three.js only with the 3D view, nerdamer only in the CAS worker. Do not
   import `nerdamer` or `three` from code that the first page loads.
7. **Accessibility.** Menus open from the keyboard (Menu / Shift+F10) and close with Esc; use ARIA roles; results that
   change are announced through `LiveRegion`. Colours come from the CSS variables in `src/styles/app.css` (a test checks
   contrast).
8. **Style.** Match the code around you: small functions, JSDoc comments that say *why*, no new lint errors. Keep
   comments and code in English.
9. **Identity.** Matharium learns from other math software by behaviour only: never copy another product's name, logo,
   icons, texts or code into the app.

## Branches, commits and PRs

- `dev` is where work lands; `main` is production (Vercel deploys it to matharium.ahmadhatem.dev, and CI mirrors it
  to GitHub Pages under `/matharium/`).
- Every change goes on its own branch from an up-to-date `dev`: `feat/…`, `fix/…`, `chore/…`, `docs/…`, `refactor/…`.
- Commit messages follow Conventional Commits: `feat(cas): …`, `fix(layout): …`, `chore(deps): …`, `docs: …`.
- Open the PR **into `dev`**, describe what changed and how it was tested, and wait for CI.
- **Never merge a PR yourself.** Merging into `dev`, and each release from `dev` to `main` (a merge commit, not a
  squash), happen only with the owner's explicit approval. If a script or command fails, stop; do not carry on to a
  merge.

## Skills

Step-by-step guides for recurring jobs, usable by any agent, are in `.agents/skills/` (Claude Code finds them through
`.claude/skills/`):

- `add-command`: a new Graphing or CAS command, with help text, Arabic, golden cases and tests.
- `file-format-change`: a change to the `.mth` project file, with version, migration, schema and docs.
- `ship-change`: from branch to a PR into `dev`, with the checks.
