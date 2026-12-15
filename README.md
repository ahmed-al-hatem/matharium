# Matharium

Interactive math web app: a suite of six calculators (graphing, geometry, 3D, CAS, probability and scientific) to graph functions and equations, solve, build geometric constructions, plot in 3D, compute symbolically and work with distributions. Dark scientific theme from the Matharium style guide (STIX Two Text, Space Grotesk, IBM Plex Sans Arabic, JetBrains Mono, Caveat), with an English/Arabic (RTL) interface.

**Live app:** https://matharium.ahmadhatem.dev

## Install as an app
Matharium is a Progressive Web App and works offline after the first visit.
- **Chrome / Edge (Windows, macOS, Linux, Android):** use the install icon in the address bar or Menu → *Install app* inside Matharium. The installed app opens `.mth` project files directly.
- **iPhone / iPad (Safari):** Share → *Add to Home Screen*.

Updates download in the background; a *Reload* banner appears when a new version is ready.

## Development
```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (vitest)
npm run coverage # unit tests with a coverage report in coverage/
npm run lint     # ESLint (CI fails on errors, warnings are listed)
npm run e2e      # Playwright: desktop, mobile and offline PWA checks
npm run build    # production build in dist/
```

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
- Undo/redo, the on-screen math keyboard, keyboard shortcuts (Ctrl+Z/Y/S/Shift+S/O, Delete, Esc), and a responsive layout.

## Structure
- `src/math`: the parser, the expression compiler (mathjs → fast JS), the evaluation engine, solvers and geometry
- `src/graph2d`: the canvas renderer, marching squares, hit testing and the SVG context
- `src/graph3d`: the three.js scene and meshes
- `src/components`: the UI panels, the keyboard and dialogs
- `src/store`: the project state (zustand)
- `src/io`: save/open/export
- `src/apps`: the app registry and switcher routes, and the Scientific, CAS and Probability apps

## License
Matharium is released under the [MIT License](LICENSE). The bundled CAS engine, nerdamer, is under the Apache License 2.0 ([public/licenses/nerdamer-LICENSE.txt](public/licenses/nerdamer-LICENSE.txt)).
