# The Matharium project file (`.mth`)

A Matharium project is saved as a `.mth` file: plain UTF-8 JSON, the same data that the share link and autosave carry.
This page describes the current version (7), how older files are upgraded, and what happens when a file is broken.

The exact format is the JSON Schema [`schema/mth-v7.schema.json`](../schema/mth-v7.schema.json) (draft 2020-12). It is
published with the app at `https://matharium.ahmadhatem.dev/schema/mth-v7.schema.json`, its `$id`, so an editor can
check a hand-edited file by adding one key:

```json
{ "$schema": "https://matharium.ahmadhatem.dev/schema/mth-v7.schema.json", "app": "matharium", "version": 7, ... }
```

## Version 7 at a glance

```json
{
  "app": "matharium",
  "version": 7,
  "mode": "graphing",
  "view": { "ox": 0, "oy": 0, "sx": 50, "sy": 50 },
  "settings": { "grid": true, "axes": true, "labels": "auto", "digits": 4, "angle": "rad", "...": "..." },
  "objects": [
    { "id": "m1k2", "name": "f", "input": "f(x) = x^2", "color": "#E45B45", "visible": true },
    { "id": "m1k3", "name": "a", "input": "a = 2", "color": "#3282F6", "visible": true, "slider": { "min": -5, "max": 5, "step": 0.1 } }
  ],
  "sheet": { "A1": "1", "B1": "=A1*2" },
  "table": { "ids": [], "start": -5, "end": 5, "step": 1 },
  "workspaces": { "cas": { "objects": [], "sheet": {}, "view": { "...": "..." }, "table": { "...": "..." }, "data": { "rows": [] } } }
}
```

| Key | Required | Meaning |
| --- | --- | --- |
| `app` | yes | Always `"matharium"`. |
| `version` | yes | The file format version, `FILE_VERSION` in `src/store/project.ts`. |
| `objects` | yes | The open app's objects (`MObj` in `src/math/types.ts`): `id`, `name`, `input`, `color`, `visible`, plus optional look properties (slider, line width and style, point style and size, opacity, caption, label, layer, show-if condition, …). Everything an object shows is computed from `input`. |
| `mode` | no (`graphing`) | The app that was open: `graphing`, `geometry`, `3d`, `cas`, `probability` or `scientific`. |
| `view` | no (default view) | The 2D graph view: centre `ox`, `oy` and pixels per unit `sx`, `sy`. |
| `settings` | no (defaults) | Grid, axes, labels, rounding, angle unit, font size, 3D options. Missing settings take their defaults. The interface language and the digit style are not saved (they are device preferences). |
| `sheet` | no (`{}`) | Spreadsheet cells by reference (`A1`), as typed; formulas start with `=`. |
| `table` | no (default table) | The table of values: function ids and the x range. |
| `data` | no | The open app's own state (CAS rows, scientific history, probability inputs). Each app checks its own data (`migrateData` in `src/apps/*/data.ts`), so the schema leaves it open. |
| `workspaces` | no | The other apps' workspaces by app id, each with the same `objects`, `sheet`, `view`, `table`, `data`. |
| `meta` | no | Lesson templates only (`src/templates`): title and description in English and Arabic. |

## Version history

Matharium opens files of every version. Older files are upgraded in memory when they are opened (the file on disk is not
changed until you save), by the migrations in `src/store/project.ts`, all run by `migrateProject`.

| Version | What changed |
| --- | --- |
| 1 | First release: boolean `labels`, one grid and axes setting for 2D and 3D. |
| 2 | 2D and 3D grid and axes became separate settings (`grid3d`, `axes3d`). |
| 3 | `gridType` and `projection` settings. |
| 4 | Optional object flag `fixed`. |
| 5 | Object properties: caption, label text, styles, equation form, digits, show-if condition, layer. |
| 6 | The suite: `mode` and `workspaces` may name any app, and a workspace may carry the app's own `data`. |
| 7 | A one-argument `log(x)` is the base-10 logarithm; older files have their `log(x)` rewritten to `ln(x)`, so they keep their meaning. |

## Opening a file

`src/io/mthFile.ts` (`readProject`) runs on every file opened with Open…, on a share link, and on the autosave:

1. **Is it a Matharium file?** The text must be JSON, an object, with `"app": "matharium"`. A `version` must be a whole
   number from 1; a file without one is read as version 1. A file from a newer Matharium (version above 7) is refused
   with a message that says so, rather than being misread.
2. **Migrate** it to version 7 (`migrateProject`). Migration never throws on a broken file: what it does not recognise
   is left as it is for step 3 to report.
3. **Validate** the result against the schema, with the small validator in `src/io/jsonSchema.ts` (no dependency; it
   implements exactly the keywords the schema uses and refuses a schema that uses any other).

If anything fails, nothing is loaded: the current work stays open, a toast says the file is not valid, and a dialog lists
what is wrong, in English or Arabic, with the place in the file and the object's name, for example

- `objects[0].visible (object A): should be true or false, but it is "yes"`
- `objects[1] (object B): “color” is missing`
- `settings.digits: should be at most 15, not 40`

A broken autosave is skipped silently (the app starts empty rather than failing to start).

### What is accepted on purpose

Files the app writes always pass; these differences are accepted too:

- **Keys the schema does not name are allowed and ignored**, at every level. Reasons: an editor needs `"$schema"`; a
  later release may add an optional key without a new version (as `fixed` and the object properties were added), and an
  older Matharium should still open such a file; and a misspelt optional key does no harm (the property is simply not
  applied), while a misspelt *required* key is still reported as missing. Unknown object keys are kept and saved again;
  unknown top-level keys are dropped on save.
- **Parts that may be left out are filled in** (absent or `null`): `mode`, `view`, `settings` (and each setting), `sheet`,
  `table`, and a workspace's `objects`, `sheet`, `view`, `table`. Only `app`, `version` (see above) and `objects` must be there.
- **Repaired, not reported** (as earlier versions already did): an unknown `mode` opens the graphing app; workspaces of
  unknown apps are dropped; an unknown `gridType` or `projection` takes the default; an optional object property with a
  value this version cannot use (for example `opacity: 5` or `lineStyle: "wavy"`) is dropped; app `data` an app cannot
  read is dropped by that app.
- A UTF-8 byte order mark before the JSON is ignored.

Everything else that does not match the schema is reported: wrong types (`"visible": "yes"`, a number in a `sheet`
cell), missing required keys (an object without `color`), values outside a list or a range (`"labels": "some"`,
`"digits": 40`), and an `objects` that is not a list or holds something that is not an object.

Not checked: that ids are unique, that names are valid identifiers, that `input` can be evaluated (a definition with an
error opens and shows its error in the algebra view, as when it is typed).

## Changing the format

When a change needs a new version (an old file would be misread without a migration):

1. Raise `FILE_VERSION` and the `version` type in `ProjectFile` (`src/store/project.ts`), and add the migration to `migrateProject`.
2. Copy `schema/mth-v7.schema.json` to `schema/mth-v8.schema.json`, change `$id`, `title` and `version.const`, and make
   the change; point `PROJECT_SCHEMA` in `src/io/mthFile.ts` at it. Keep the old schema file: old links to it keep working.
3. Add a row to the version history above.

A new optional key that older versions can safely ignore needs no new version, but it still goes into the schema, with
a description. `src/io/mthSchema.sync.test.ts` fails until the schema, the TypeScript types (`MObj`, `Settings`,
`ProjectFile`, `Workspace`, …), their lists of choices, `FILE_VERSION` and this page agree.
