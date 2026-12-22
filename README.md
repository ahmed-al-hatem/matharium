# Matharium

[![CI](https://github.com/ahmed-al-hatem/matharium/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ahmed-al-hatem/matharium/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Interactive math web app: a suite of six calculators (graphing, geometry, 3D, CAS, probability and scientific) to graph functions and equations, solve, build geometric constructions, plot in 3D, compute symbolically and work with distributions. Dark scientific theme from the Matharium style guide (STIX Two Text, Space Grotesk, IBM Plex Sans Arabic, JetBrains Mono, Caveat), with an English/Arabic (RTL) interface. It runs entirely in the browser and works offline.

**Live app:** https://matharium.ahmadhatem.dev

<div dir="rtl">

**بالعربية:** Matharium تطبيق رياضيات تفاعلي مفتوح المصدر، فيه ست حاسبات: الرسم البياني، والهندسة، وثلاثية الأبعاد، والجبر الرمزي (CAS)، والاحتمالات، والحاسبة العلمية. الواجهة بالعربية (من اليمين لليسار) وبالإنجليزية، ويمكن كتابة الأوامر بالعربية مثل `حل(…)` والأرقام العربية. يعمل كله داخل المتصفح ودون إنترنت بعد أول زيارة، ويمكن تثبيته كتطبيق.

</div>

## Contents
- [Install as an app](#install-as-an-app)
- [Quick start](#quick-start)
- [Features](#features)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)

## Install as an app
Matharium is a Progressive Web App and works offline after the first visit.
- **Chrome / Edge (Windows, macOS, Linux, Android):** use the install icon in the address bar or Menu → *Install app* inside Matharium. The installed app opens `.mth` project files directly.
- **iPhone / iPad (Safari):** Share → *Add to Home Screen*.

Updates download in the background; a *Reload* banner appears when a new version is ready.

## Quick start
Requires Node.js 22 and npm. No backend, keys or environment variables.
```bash
git clone https://github.com/ahmed-al-hatem/matharium.git
cd matharium
npm ci
npm run dev      # http://localhost:5173
npm test         # unit tests (vitest)
npm run coverage # unit tests with a coverage report in coverage/
npm run lint     # ESLint (CI fails on errors, warnings are listed)
npm run e2e      # Playwright: desktop, mobile and offline PWA checks
npm run build    # type-check + production build in dist/
```
More in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Features
- **Six apps, one switcher**: Graphing, Geometry, 3D, CAS, Probability and Scientific, chosen from the app switcher in the top bar or by deep link (`#/graphing`, `#/cas`, `#/scientific`…, so the browser's Back button works; the installed app has a shortcut for each). Each app keeps its own work in the project file.
- **Scientific calculator**: numbered rows with `ans` and variables (`a = 5`); editing an earlier row recalculates the rows after it. Exact results with a ≈ toggle (`1/3 + 1/6` → `1/2`), degrees or radians, `n!`, `nCr`, `nPr`, inverse and hyperbolic functions, a value table for a function, one- and two-variable statistics with the regression line, and export of the history as text or CSV.
- **CAS (symbolic algebra)**: numbered rows with exact symbolic results and a ≈ button; refer to earlier rows with `$1`, `$2` or `$`. `Simplify`, `Expand`, `Factor`, `Solve` (with parameters, and systems), `Substitute`, `Derivative`, indefinite `Integral` (`Integral(x e^x)` → `(x − 1)e^x`), `Limit`, `Sum`, `Numeric`, `Numerator`, `Denominator`, `PartialFractions`, `GCD`, `LCM`, `Divisors`, `IsPrime`; *Show in graph* per row in a split view, and worked steps where available. The engine (nerdamer) runs offline in a Web Worker that loads only with this app.
- **Probability calculator**: 12 continuous distributions (normal, Student t, χ², F, exponential, uniform, Cauchy, Weibull, gamma, beta, lognormal, logistic) and 4 discrete ones (binomial, Pascal, Poisson, hypergeometric) with P(X ≤ b), P(a ≤ X ≤ b) or P(X ≥ a) shaded on the density or mass plot, draggable bounds, the inverse (type a probability to get the bound), a cumulative view, a normal-approximation overlay and a P(X = k) table. A Statistics tab runs Z and T tests and intervals for one and two means, one- and two-proportion tests, and χ² tests of independence and goodness of fit, with the critical region drawn.
- **Graphing**: `f(x) = sin(x)`, `y = 2x + 1`, implicit curves `x^2 + y^2 = 9`, inequalities `y < x^2`, piecewise `x < 0 ? -x : x^2`, sliders created automatically for unknown letters (`a x^2 + b`), `f'(x)`.
- **Commands**: `Solve`, `Roots`, `Extremum`, `Intersect`, `Derivative` (symbolic), `Integral` (definite and shaded, or numeric antiderivative), `Tangent`, `Simplify`, `Expand`, systems `Solve(x + y = 3, x - y = 1)`.
- **Worked solutions**: a *Steps* button under `Solve`, `Derivative` and `Factor` results, or the `Steps(…)` command, explains the solution line by line in English or Arabic: linear equations, quadratics (Δ, factoring or the formula), polynomials with rational roots (synthetic division), 2×2 linear systems, and derivatives with each rule named.
- **Calculus**: `RiemannSum(f, a, b, n, "mid")` with drawn strips, `SlopeField(x - y)`, `SolveODE(f(x, y), A)` (RK4, follows a draggable point), `TaylorPolynomial(f, a, n)`, `IntegralBetween(f, g, a, b)`.
- **Statistics**: `Mean`, `Median`, `SD`, `Histogram`, `BoxPlot` on lists `{…}` or spreadsheet ranges `A1:A20`; `Normal(μ, σ, a, b)` and `Binomial(n, p, a, b)` with the probability shaded.
- **Input autocomplete**: matching commands with their argument signatures (English/Arabic) and object names; Tab/Enter inserts and selects the first argument, Tab moves to the next. The same command table generates the Help dialog.
- **Geometry**: tools and commands for points, segments, lines, rays, vectors, polygons, circles, midpoints, perpendicular/parallel lines, bisectors, intersections, tangents, distances and angles. Free points can be dragged and dependent objects update. `Point(c)` (or the *Point on object* tool) makes a point that slides along a curve, circle, line or polygon, and `Locus(Q, P)` traces a dependent point.
- **Polar**: curves `r = 2 sin(3θ)` (θ range chosen automatically, e.g. a spiral `r = θ` runs to 6π), polar points `(3; 45°)` and `(2; π/3)`, and the *Polar* grid type (2D, and the z = 0 plane in 3D).
- **Regression**: `FitLine`, `FitPoly(list, n)` (QR least squares), `FitExp`, `FitLog`, `FitPow` (linearized, then refined with Gauss–Newton) and `FitSin`, on a list of points or its name, with R². The spreadsheet's *Regression line* menu offers every type.
- **Animation**: per-slider speed (×0.25–×4) and mode (back and forth, increasing, once), *Play all* / *Stop all*, traces for moving points, and video recording of the 2D or 3D view to `.webm` (offline, `canvas.captureStream` + `MediaRecorder`), stopping after one cycle. A whole animation is one undo step.
- **3D**: surfaces `z = f(x, y)`, implicit surfaces (`x^2 + y^2 + z^2 = 9`), planes, points, vectors, `Curve`, parametric `Surface`, `Sphere`.
- **Table & spreadsheet**: a table of function values, and a spreadsheet with A1 formulas (`=sum(A1:A5)`, `=f(B2)`). You can plot the A/B columns as points or fit a regression line.
- **Teacher tools**: text on the graph with `Text("…", (x, y))` or the Text tool (LaTeX between `$…$`, Arabic right-to-left, pinned to the graph or to the screen), a freehand Pen (`Stroke`, simplified with Douglas–Peucker) and Arrows; a printable worksheet (title, vector graph, equations, notes, answer space) saved as PDF from the browser's print dialog; 11 lesson templates in `src/templates/` (New from template), and your own templates saved in the browser.
- **Files**: New, Open (`.mth`/`.json` projects, `.csv` into the spreadsheet), Save, Save as (File System Access API, with a download fallback), Export PNG/SVG/CSV, a share link, and autosave. The `.mth` format is documented in [docs/FILE-FORMAT.md](docs/FILE-FORMAT.md), with a JSON Schema in [schema/](schema/); a broken file is explained, not loaded.
- **Arabic throughout**: a right-to-left interface, Arabic command names (`حل(…)`, `بسط(…)`), Arabic-Indic digits and the letters س، ص، ع in input, and an option (Settings → General, in Arabic) to show results with Arabic-Indic digits; copied results keep 0-9.
- **Live preview**: what you type in the algebra and CAS inputs is typeset under the field as you type, with a hint when it cannot be read yet.
- **Precise integrals on demand**: a definite integral that hits the time limit says so and offers *Compute more precisely*.
- Undo/redo, the on-screen math keyboard, keyboard shortcuts (Ctrl+Z/Y/S/Shift+S/O, Delete, Esc), and a responsive layout.

## Project structure
```
src/
  apps/        the app registry and URL routes; the Scientific, CAS (with its Web Worker) and Probability apps
  math/        parser, mathjs → JS compiler, evaluation engine, commands, exact forms, steps, solvers, statistics
    commands/  command handlers by area; golden/ holds hand-checked answers for every command
  graph2d/     canvas renderer (also exports SVG), implicit curves, grids, hit testing
  graph3d/     three.js scene and meshes (loaded only with the 3D view)
  components/  panels, dialogs, the math keyboard, context menus
  store/       project state (zustand): workspaces per app, undo/redo, file migrations, animation
  io/          open/save/export, .mth reader and validator, share links, autosave, PWA, video recording
  i18n/        every UI text in English and Arabic, error texts, Arabic-Indic digits
  templates/   lesson templates
schema/        JSON Schema of the .mth file
e2e/           Playwright browser tests
docs/          architecture, development, file format, golden answers, performance, roadmaps
```
How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documentation
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app is built
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): running, testing and debugging
- [docs/FILE-FORMAT.md](docs/FILE-FORMAT.md): the `.mth` project file
- [docs/GOLDEN-ANSWERS.md](docs/GOLDEN-ANSWERS.md): reference answers for every command
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md): bundle sizes and recompute times
- [AGENTS.md](AGENTS.md): the rules for every change, for people and coding agents
- Roadmaps (Arabic): [phase 1](docs/ROADMAP.md), [the six-app suite](docs/ROADMAP-SUITE.md)

## Contributing
Bug reports, wrong answers and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: work goes on a branch from `dev`, and pull requests target `dev`.

## Security
Please do not report vulnerabilities in public issues. See [SECURITY.md](SECURITY.md).

## License
Matharium is released under the [MIT License](LICENSE). The bundled CAS engine, nerdamer, is under the Apache License 2.0 ([public/licenses/nerdamer-LICENSE.txt](public/licenses/nerdamer-LICENSE.txt)).
