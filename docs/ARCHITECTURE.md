# Architecture

How Matharium is put together, for someone about to change it. The rules for changes are in
[AGENTS.md](../AGENTS.md); how to run and test the app is in [DEVELOPMENT.md](DEVELOPMENT.md).

## The big picture

Matharium is a single-page React app with no server: everything (parsing, evaluation, symbolic algebra, drawing,
saving) runs in the browser, and the service worker keeps it working offline.

```
app/index.html → src/main.tsx      (the landing page is index.html at the root: docs/LANDING.md)
               ├─ startAutosave()   restore the last project (or a #p= share link) from localStorage
               ├─ startRouter()     #/graphing, #/cas … ↔ the open app
               ├─ initPwa()         service worker, install prompt, "Reload" banner, .mth file handler
               └─ <App>             top bar, side rail, panels, dialogs, and the open app's main area
                                     │
              src/apps/registry.ts ──┤  six apps; each says what fills the main area (lazy)
                                     │
        ┌────────────────────────────┼──────────────────────────────┐
   Graphing / Geometry / 3D        CAS                       Probability / Scientific
   <Stage>: Canvas2D or Canvas3D   <CasApp> ⇄ cas.worker     their own components
   objects → Engine (src/math)     (nerdamer, off thread)    and src/math helpers
```

## Apps and the registry

`src/apps/registry.ts` lists the six apps (`APP_IDS`) and everything that differs between them: the side-rail sections,
the component that fills the main area (`React.lazy`, so an app's code loads only when it opens), the math keyboard
layout, the Settings tabs, settings applied on entering, and `migrateData` for apps that save their own state.

- **Graphing, Geometry and 3D** share one model: a list of objects (`MObj`: name, input, colour, style…) evaluated by
  the math engine and drawn by `src/graph2d` or `src/graph3d`. They render `<Stage>`.
- **CAS, Probability and Scientific** keep their own state in their workspace's `data`
  (`src/apps/<app>/data.ts` defines it and migrates old shapes).

`src/apps/route.ts` keeps the URL hash and the open app in step, so Back and Forward move between apps and the PWA's
shortcuts can open one directly.

## State: `src/store/project.ts`

One zustand store holds the whole project: the open app (`mode`), its objects, spreadsheet, view, table settings and
`data`, plus UI state (open panel, tool, selection, dialogs) and undo/redo history (`past` / `future`).

- **Workspaces.** Each app has its own objects, sheet, view, data and history. `setMode` parks the current app's
  workspace and brings back the target's.
- **Undo.** Each change pushes a snapshot. Continuous changes (dragging, animating a slider) go through `liveUpdate`
  without history and end with one `commit()`, so they make a single undo step.
- **Settings** are saved with the project, except the device preferences `lang` and `numerals`, which stay in
  `localStorage`.
- **Files.** `toFile()` builds a `ProjectFile`; `load()` takes one that `migrateProject` has already brought to the
  current version. The format is in [FILE-FORMAT.md](FILE-FORMAT.md).

`src/store/resolved.ts` (`useResolved`) evaluates the current objects with `evaluateAll` whenever they or the display
settings change; every view reads the results from there. `src/store/animate.ts` drives slider animation.

## The math engine: `src/math/`

Input goes through these steps:

1. **Normalize and split** (`parser.ts`): Unicode and Arabic input to ASCII math (`arabic.ts` handles Arabic-Indic
   digits, the letters س ص ع for x y z and notebook notation), then `f(x) = …`, `a = …`, relations (`=`, `<`…), points `(1, 2)`, polar `(3; 45°)`, lists `{…}` and
   commands `Name(…)` are recognised. `categorize` guesses what an input will be, to name it before evaluation.
2. **Parse and compile** (`compile.ts`): mathjs parses the expression with Matharium's scope and conventions
   (`log` = base 10, `ln` = natural, degrees or radians, implicit products like `2x`), and `compileFn` turns the tree
   into plain JavaScript functions that are fast enough to call for every pixel column.
3. **Evaluate** (`engine.ts`): `evaluateAll(objects)` runs the `Engine` over all objects, in passes, so an object can use
   one defined below it; cycles are reported, not looped. Each object becomes a `Resolved` with a `Value` (number,
   point, function, curve, polygon, surface, text… see `types.ts`), its display text, exact form and TeX.
4. **Commands** (`commands.ts` + `commands/`): `COMMAND_TABLE` is the single list of command names, syntaxes, Help
   examples and Arabic names; autocomplete, Help and parser categories are generated from it. Handlers live in
   `commands/<area>.ts` and are looked up by name (`graphingHandler`).

Supporting modules: `exact.ts` (fractions, roots and π multiples from decimals; exact polynomial roots), `steps.ts`
(worked solutions), `diff.ts` (symbolic derivatives), `solve.ts` / `equation.ts` (numeric solving), `quad.ts` and
`preciseIntegral.ts` (adaptive integration with a time budget, and "Compute more precisely"), `expand.ts`, `fit.ts`
(regression), `stats.ts`, `inference.ts` and `distributions.ts` (statistics and probability), `geometry.ts`,
`polar.ts`, `sheet.ts` (spreadsheet formulas), `errors.ts` (error codes, translated in `src/i18n/engineErrors.ts`).

`golden/` holds hand-checked reference answers for every command and syntax ([GOLDEN-ANSWERS.md](GOLDEN-ANSWERS.md)),
and `edge.test.ts` holds robustness checks and performance budgets.

## The CAS: `src/apps/cas/`

The symbolic engine is nerdamer, which is large and can be slow, so it never runs on the main thread:

- `engine.ts` evaluates CAS rows: each command in `CAS_COMMAND_SPECS` (`src/math/commands/cas.ts`) has a handler in
  `HANDLERS`, and the module fails at load if either side is missing. Rows can refer to earlier rows (`$1`, `$`).
- `cas.worker.ts` runs `engine.ts` in a Web Worker and caches results by a row's input and the inputs above it.
- `client.ts` (`useCasResults`) sends the rows to the worker, shows previous results while new ones compute, and
  restarts the worker when a row takes longer than `ROW_TIMEOUT` (5 s); such a row is not run again.
- `format.ts` turns results into display text and TeX.

Because only the worker imports nerdamer, it stays out of every other chunk ([PERFORMANCE.md](PERFORMANCE.md) has the
current sizes).

## Drawing

- **2D** (`src/graph2d/`): `Canvas2D.tsx` handles input (pan, zoom, drag, tools) and `renderer.ts` draws every value
  type (`drawValue()`). The same drawing code renders into `svgctx.ts`, a canvas-like context that writes SVG, for
  export. `march.ts` draws implicit curves and inequalities (marching squares), `grid.ts` the grid types, `hit.ts`
  picking, `viewport.ts` coordinates, `TextLayer.tsx` text and LaTeX on the graph.
- **3D** (`src/graph3d/`): `Canvas3D.tsx` sets up three.js (lazy-loaded with the 3D view), `meshes.ts` builds a mesh for
  each value with `build()`, `labels.ts` draws axis labels (also with Arabic-Indic digits).

## Languages and right-to-left

- `src/i18n/i18n.ts` holds every UI string in English and Arabic; components call `useT()`. Engine and file errors are
  codes with arguments, translated in `engineErrors.ts` and `fileErrors.ts`.
- `App.tsx` sets `lang` and `dir` on `<html>`; layout uses logical CSS properties so it mirrors in Arabic.
- Arabic-Indic digits (`numerals.ts`) are for display only: inputs keep what was typed, and copying a result gives
  0-9 digits.
- Users can type Arabic command names (such as `حل` for Solve, from the `ar` field of `COMMAND_TABLE`) and Arabic digits and letters
  (`src/math/arabic.ts`).

## Files, sharing and the PWA: `src/io/`

- `fileio.ts`: New, Open, Save / Save as (File System Access API with a download fallback), export PNG / SVG / CSV, the
  share link (`#p=` with the project in base64), and the autosave to `localStorage`.
- `mthFile.ts` + `jsonSchema.ts`: `readProject` checks, migrates and validates every file opened, link followed and
  autosave restored; a broken file is explained, never loaded halfway.
- `pwa.ts`: service-worker registration (`registerType: 'prompt'`, so the user chooses when to reload), the install
  prompt, and the file handler that opens `.mth` files in the installed app.
- `record.ts`: video recording of the 2D or 3D view to `.webm`. `templates.ts`: built-in and user lesson templates.

The PWA itself is configured in `vite.config.ts` (manifest, one shortcut per app, precached files, font caching), which
also publishes `schema/*.schema.json` with the build.

## The MCP server: `mcp/`

`matharium-mcp` exposes the engine to AI assistants over the Model Context Protocol (stdio). It is its own npm package
in `mcp/`, but it does not copy the engine: esbuild bundles `src/apps/cas/engine.ts`, `src/apps/scientific/calc.ts`,
`src/math/`, the 2D renderer and `src/i18n/strings.ts` into `mcp/dist/`.

- `server.ts` declares the tools (`cas`, `cas_session`, `solve_steps`, `plot`, `probability`, `evaluate`), the
  resources and the prompt; `index.ts` connects it to stdio.
- `runner.ts` sends every call to `worker.ts` (a worker thread) with a time limit (5 s, like the CAS's `ROW_TIMEOUT`);
  past it the thread is ended and a fresh one serves the next call.
- `plot.ts` builds objects the way `addObject` does, draws them with `draw()` into `SvgCtx` (the Export SVG path) and
  writes a `#p=` link in the share-link format.
- Code the server uses must not import React or the store: that is why the strings live in `src/i18n/strings.ts` and
  the default settings, palette and naming rules in `src/store/defaults.ts`.
- Its tests (`npm test --prefix mcp`, a CI job of its own) run every golden case through the server and the engine and
  require the same answer.

## Build and deployment

- `npm run build` type-checks with `tsc --noEmit`, then Vite builds `dist/`. `BASE_PATH` sets the base URL (default `/`).
- **Production** is the Vercel project that builds `main` at the root: https://matharium.ahmadhatem.dev. Pull requests
  get Vercel preview deployments.
- **GitHub Pages** is a mirror: the CI `deploy` job builds `main` with `BASE_PATH=/matharium/`, publishes it, and
  smoke-tests the page, a script, the manifest and the service worker.
- **CI** (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `main`: build, lint, unit tests with
  coverage (reported in the job summary), then the Playwright suite.
- **Dependabot** opens weekly updates against `dev`; React 19 / Vite majors are held back until their own upgrade.
