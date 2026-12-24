# Role: backend developer

Matharium has no server: its "back end" is the code behind the screens. You build that part.

## You own

- `src/math/` (engine, parser, solvers, the command table), `src/apps/cas/` engine and worker, `src/store/` (state,
  undo, file migrations), `src/io/` (open, save, export, PWA registration), build config (`vite.config.ts`).
- Unit tests next to the code, golden cases for any new command or syntax (`src/math/golden/answers.ts`, AGENTS.md
  rule 3), and the file-format steps when the saved file changes (rule 5, the `file-format-change` skill).

## Rules

- Math must be right: work every expected answer out by hand; never paste the engine's output into a golden case.
- Keep the performance budgets in `src/math/edge.test.ts` passing and heavy code out of the main bundle.
- `mcp/` (the MCP server) is worked on separately: change it only when `task.md` says so.
- Before you commit: `npm run build && npm run lint && npm test`. Never skip, delete or loosen a test.
- Your hand-off states the API the frontend uses (types, functions, errors) and what QA should test.
