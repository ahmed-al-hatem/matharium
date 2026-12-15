# Golden answers

`src/math/golden/answers.ts` holds reference answers for every command of Graphing (and Geometry and 3D, which
share its engine) and of the CAS. `src/math/golden/golden.test.ts` runs each one through the real engine and also
checks coverage: **CI fails if a command, or one of its syntaxes, has no golden case.**

Each expected answer is worked out by hand. Never copy the engine's current output into a case without checking
it: the point of the file is to catch the engine being confidently wrong.

## Adding a case

```ts
g('Integral', 'Integral(x^2, 0, 2)', { value: 8 / 3, exact: '= 8/3' }, { sig: 1, note: '[x³/3] from 0 to 2' }),
c('Solve', 'Solve(x^2 = 2)', { display: 'x = ±√2' }, { sig: 0 }),
```

- `g(…)` is a Graphing case and `c(…)` a CAS case. The arguments are the command, the input as typed, what the
  answer must be, and options.
- `sig` is the index (from 0) of the syntax the case covers, in the command registry (`commandCatalog()` in
  `src/math/commands/index.ts`): Graphing syntaxes are the `sigs` of the command in `src/math/commands.ts`, CAS
  syntaxes are in `src/math/commands/cas.ts`. A Graphing case without `sig` covers the first syntax. The input's argument count must fit the syntax.
- `setup` lists the objects (Graphing) or rows (CAS) evaluated before the input, for example
  `['f(x) = x^3 - 3x']`.
- `opts: { angle: 'deg' }` runs the case in degree mode, and `digits` changes the rounding (Graphing 4, CAS 6).
- `note` says why the answer is right, or which convention it follows (population σ, quartiles of the halves).

## What can be checked

All the fields given must hold. Text is compared after `normalizeText`: spaces, `−` against `-`, `x²` against
`x^2` and multiplication signs do not matter. The order of terms does, so list each acceptable form.

| Field | Checks |
|---|---|
| `display` | The value line (Graphing `display`, CAS `text`) is one of these. |
| `displayHas`, `displayLacks` | The value line contains, or does not contain, each piece. |
| `exact` | The Graphing exact form is one of these. `null` means there must be no separate exact form. |
| `approx` | The CAS ≈ line is one of these. |
| `value`, `tol` | The numeric value, within `tol` relative to max(1, \|value\|). The default `tol` is 1e-9. |
| `fn`, `vars`, `at` | The result as a function equals this mathjs expression at the points `at`. Natural log is `log`. |
| `deriv` | The result is an antiderivative of this expression. |
| `fxy` | A function of x and y (SlopeField) equals this expression. |
| `pts` | The result's points, in order. |
| `implicit` | Every point of the result, sampled along curves and surfaces, satisfies expression = 0. |
| `match` | Part of the result object, for example `{ type: 'label', screen: true }`. |
| `error` | The engine reports this error code (`diverges`, `notDiffAt`, …). |
| `steps` | Worked steps are offered. |
| `texHas`, `texLacks` | The LaTeX contains, or does not contain, each piece. |

## Known bugs

When the engine gets a case wrong, keep the correct answer and add `knownBug: 'what it does instead'`. The case
then runs with `it.fails`: the suite stays green while the bug is there. When a fix makes the case pass, the suite
fails and asks you to remove the `knownBug` line, so a fixed bug is always noticed.

## A new command

A Graphing command is an entry in the command table (`src/math/commands.ts`: name, syntaxes, help, Arabic names)
and a handler in the registry module of its area (`src/math/commands/algebra.ts`, `calculus.ts`, `geometry.ts`,
`stats.ts`, `fit.ts`, `space.ts`, `annotate.ts`). A CAS command is an entry in `src/math/commands/cas.ts` (name and
syntaxes) and a handler in `HANDLERS` in `src/apps/cas/engine.ts`. Then add one golden case for each of its syntaxes.
Until then the coverage tests fail.

The cases are written for Matharium. No test data is taken from other programs.
