---
name: add-command
description: Add a new Graphing or CAS command to Matharium (or a new syntax of an existing one), with its help text, Arabic names, hand-checked golden answers and tests. Use when asked to add, extend or change a math command such as Solve, Integral or Factor.
---

# Add a command

Matharium has two command registries. Pick the one the command belongs to (some commands, like `Integral`, are in both).

## Graphing, Geometry and 3D (the `Engine`)

1. **Command table** (`src/math/commands.ts`, `COMMAND_TABLE`): add an entry with `name`, `cat` (what the result is,
   used to name the object before evaluation), `group` (the Help section), `sigs` (argument lists made of `ARG` keys;
   add a new key to `ARG` with English and Arabic if none fits), `examples` (English and Arabic), and `ar` (Arabic
   names that may be typed, e.g. `حل`). Parser categories, autocomplete and the Help dialog are generated from this
   table, so nothing else lists commands.
2. **Handler**: in the area module under `src/math/commands/` (`algebra`, `calculus`, `geometry`, `stats`, `fit`,
   `space`, `annotate`), add `graphing('Name', run)` to that module's list. `run` gets a `GraphingCtx` (`eng`, the
   typed arguments `A`, `need(n)`, `lineOf`, …) and returns an `Out` (`src/math/commands/shared.ts`). Reuse helpers in
   `src/math/` (`solve.ts`, `exact.ts`, `calculus.ts`, `geometry.ts`, `stats.ts`) before writing new math.
3. **Errors**: throw a `MathError` with an error code from `src/math/errors.ts`; add its English and Arabic text
   (`graph.err.*` in `src/i18n/i18n.ts`). Never show a raw exception.
4. **Drawing**: if the result is a new kind of value, add it to `Value` in `src/math/types.ts`, draw it in
   `drawValue()` (`src/graph2d/renderer.ts`, which also feeds SVG export) and, for 3D, in `build()`
   (`src/graph3d/meshes.ts`).

## CAS (nerdamer, in a worker)

1. Add the name and syntaxes to `CAS_COMMAND_SPECS` in `src/math/commands/cas.ts`, using the same `ARG` keys.
2. Add the handler to `HANDLERS` in `src/apps/cas/engine.ts` (key in lower case). The engine fails at load if a spec has
   no handler or a handler no spec.
3. CAS errors are `CasErr` codes with `cas.err.*` texts in English and Arabic; add new codes to the list in
   `src/apps/cas/i18n.test.ts`.
4. Keep `nerdamer` imports inside `src/apps/cas/`: it must stay out of the main bundle.

## Golden answers (both registries)

For **each** syntax, add a case to `src/math/golden/answers.ts`: `g(...)` for Graphing, `c(...)` for the CAS, with
`sig` set to the syntax's index. Work the expected answer out by hand and say why in `note`. Never paste the engine's
output as the expected answer. A case the engine gets wrong today stays correct and gets `knownBug`. Details:
`docs/GOLDEN-ANSWERS.md`.

## Tests and checks

- Unit tests next to the logic you added (`*.test.ts`), including edge cases: domain errors, degrees mode
  (`opts: { angle: 'deg' }`), very large or small numbers, and `log` = base 10, `ln` = natural.
- If the command has UI of its own (a button, a drawn result), add or extend a Playwright spec in `e2e/`.
- Try it in the running app (`npm run dev`) in English and Arabic.
- Run `npm run build && npm run lint && npm test`, then follow the `ship-change` skill.
