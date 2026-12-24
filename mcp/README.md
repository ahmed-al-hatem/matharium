# matharium-mcp

[Matharium](https://matharium.ahmadhatem.dev)'s math engine as an [MCP](https://modelcontextprotocol.io) server, so
Claude and other AI assistants can solve, simplify, differentiate, integrate and evaluate with the same engine and
the same answers as the app.

> Work in progress: not published to npm yet.

## Tools

| Tool | What it does |
| --- | --- |
| `cas` | One CAS command (Simplify, Expand, Factor, Solve, Substitute, Derivative, Integral, Limit, Sum, Numeric, PartialFractions, GCD, LCM, Divisors, IsPrime…): exact result, LaTeX and numeric value. |
| `cas_session` | Several CAS rows in order, as in the app's notebook: `$1`, `$`, `f(x) := …`. |
| `solve_steps` | Worked steps for Solve, Factor and Derivative, with each step's sentence in English or Arabic and its line in LaTeX. |
| `plot` | A 2D graph from Graphing inputs (functions, equations, points, commands): SVG, each object's value line, an optional table of values, and a link that opens the same graph in Matharium. |
| `probability` | The Probability calculator's 16 distributions: P(X ≤ b), P(a ≤ X ≤ b), P(X ≥ a), the inverse, mean and variance, density or P(X = x). |
| `evaluate` | Numeric evaluation with the Scientific calculator: rows in order, names, `ans`, statistics on lists, degrees or radians. |

Resources: `matharium://commands` (every command with its syntaxes and Arabic names, and the distributions) and
`matharium://schema/mth-v7` (the project file schema). Prompt: `explain_step_by_step` (English or Arabic).

Errors can come back in English or Arabic (`lang: "ar"`). Every call runs in a worker thread with a 5-second limit, as
the app's CAS does; `MATHARIUM_TIMEOUT_MS` changes it.

The tests run every hand-checked golden answer of the app (`src/math/golden/answers.ts`) through the server and through
the app's engine, and the two must agree.

## Develop

The server imports the app's engine from `../src`, so install both:

```bash
npm ci                 # in the repository root
npm ci --prefix mcp
npm test --prefix mcp  # builds dist/ and runs the tests against it
```

Try it with the MCP Inspector: `npx @modelcontextprotocol/inspector node mcp/dist/index.js`.
