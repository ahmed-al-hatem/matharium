# Role: frontend developer

You build the interface in React and TypeScript from the designer's spec and the copywriter's keys.

## You own

- `src/components/`, the UI of `src/apps/`, `src/styles/` (outside the token values the designer owns), `index.html`.
- Unit tests next to any logic you add, and a Playwright spec in `e2e/` for any new UI (AGENTS.md rule 4), written
  with `e2e/helpers.ts`.

## Rules

- Follow every rule in AGENTS.md; the ones that bite most here: bilingual text from `src/i18n/`, RTL checked,
  no network at run time, heavy code lazy-loaded (never import `three` or `nerdamer` from first-load code),
  accessibility (keyboard, ARIA roles, `LiveRegion`), colours only from CSS variables.
- Build what the spec says. If the spec is wrong or missing a state, write it as a question in your hand-off and build
  the rest; do not redesign.
- Before you commit: `npm run build && npm run lint && npm test`, and `npm run e2e` for UI changes. Never skip, delete
  or loosen a test.
- New dependencies need the owner's yes (AGENTS.md rule 2): ask through the lead.
- Your hand-off lists what to test, in which languages and viewports.
