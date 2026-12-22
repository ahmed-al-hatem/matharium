---
name: file-format-change
description: Change what Matharium saves in a project (.mth) file, a share link or the autosave, without breaking files people already have. Use when a change adds, renames or removes anything in ProjectFile, Settings, an object (MObj) or an app's saved data.
---

# Change the project file

Files saved by any earlier version must still open. Read `docs/FILE-FORMAT.md` first.

## Decide whether the version changes

- **Optional new key** that older Matharium versions can ignore (a new object property, a new setting with a default):
  no new version. Give it a default in `DEFAULT_SETTINGS` or treat it as absent, and accept it in the schema.
- **Anything that changes the meaning of existing data** (a rename, a new required key, a different convention such as
  `log` becoming base 10 in version 7): raise `FILE_VERSION` in `src/store/project.ts` and the `version` literal in
  `ProjectFile`.

## Steps

1. Change the types in `src/store/project.ts` (`ProjectFile`, `Settings`, `Workspace`) or `src/math/types.ts` (`MObj`).
2. Migration: extend `migrateProject` (and `migrateSettings` / `migrateObjects`) so a file from every earlier version
   becomes the current shape. Migration never throws: anything it does not recognise is left for validation to report.
   An app's own `data` is migrated by its `migrateData` in `src/apps/registry.ts` (`src/apps/<app>/data.ts`).
3. Schema: follow "Changing the format" in `docs/FILE-FORMAT.md`. On a new version, copy the schema to
   `schema/mth-v<N>.schema.json` (new `$id`, `title`, `version.const`), point `PROJECT_SCHEMA` in `src/io/mthFile.ts`
   at it and keep the old file; otherwise edit the current schema. `src/io/mthSchema.sync.test.ts` fails until the
   schema, the TypeScript types and `FILE_VERSION` agree, and `src/io/jsonSchema.ts` refuses keywords it does not
   support, so use only the ones the schema already uses.
4. Error texts: a new kind of file problem needs English and Arabic text in `src/i18n/fileErrors.ts`.
5. Tests: in `src/io/mthFile.test.ts` / `src/store/project.test.ts`, open a file of the previous version and check the
   migrated result; check that a file from a newer version is refused. If templates in `src/templates/` should use
   the new field, update them and `src/templates/templates.test.ts`.
6. Docs: update `docs/FILE-FORMAT.md` (the example, the version table, what is accepted).
7. Run `npm run build && npm run lint && npm test` and the files e2e spec (`npx playwright test e2e/files.spec.ts`), then
   follow the `ship-change` skill. Mention the format change in the PR description.
