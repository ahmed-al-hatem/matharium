/**
 * Keeps schema/mth-v<FILE_VERSION>.schema.json in step with the TypeScript types and FILE_VERSION. When one of these
 * fails, change the schema (and docs/FILE-FORMAT.md) together with the code: see "Changing the format" there.
 * The key lists below are checked by the type checker (`satisfies`): a key added to or removed from a type without the
 * same change here is a type error in this file, and then this test compares the list with the schema.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, DEFAULT_VIEW, FILE_VERSION, GRID_TYPES, PROJECTIONS, migrateObjects, useStore,
  type DevicePref, type LabelMode, type ProjectFile, type Settings, type TableCfg, type TemplateMeta, type View, type Workspace,
} from '../store/project';
import { EQ_FORMS, LABEL_TEXTS, LINE_STYLES, POINT_STYLES, type AnimMode, type MObj } from '../math/types';
import { APP_IDS } from '../apps/registry';
import { unsupportedKeywords, validate, type Schema } from './jsonSchema';
import { PROJECT_SCHEMA } from './mthFile';

type Keys<T> = Record<keyof T, true>;
const OBJECT_KEYS = {
  id: true, name: true, input: true, color: true, visible: true, showLabel: true, lineWidth: true, slider: true, fixed: true, trace: true,
  approx: true, caption: true, labelMode: true, auxiliary: true, opacity: true, lineStyle: true, pointStyle: true, pointSize: true,
  eqForm: true, digits: true, showIf: true, layer: true,
} satisfies Keys<MObj>;
const SLIDER_KEYS = { min: true, max: true, step: true, speed: true, mode: true } satisfies Keys<NonNullable<MObj['slider']>>;
const SETTINGS_KEYS = {
  grid: true, axes: true, snap: true, axisLabels: true, gridType: true, labels: true, digits: true, sigFigs: true, angle: true,
  fontSize: true, exact: true, showAux: true, axes3d: true, plane3d: true, grid3d: true, range3d: true, projection: true,
} satisfies Keys<Omit<Settings, DevicePref>>; // device preferences (language, digits) are not saved in files
const FILE_KEYS = {
  app: true, version: true, mode: true, view: true, settings: true, objects: true, sheet: true, table: true, data: true, workspaces: true, meta: true,
} satisfies Keys<ProjectFile>;
const WORKSPACE_KEYS = { objects: true, sheet: true, view: true, table: true, data: true } satisfies Keys<Workspace>;
const VIEW_KEYS = { ox: true, oy: true, sx: true, sy: true } satisfies Keys<View>;
const TABLE_KEYS = { ids: true, start: true, end: true, step: true } satisfies Keys<TableCfg>;
const META_KEYS = { title: true, description: true } satisfies Keys<TemplateMeta>;

/** Every member of a union type, checked both ways by the type checker. */
function all<T extends string>() {
  return <const A extends readonly T[]>(xs: A & ([Exclude<T, A[number]>] extends [never] ? unknown : 'is missing members')) => xs;
}
const LABEL_MODES = all<LabelMode>()(['auto', 'points', 'all', 'none']);
const ANIM_MODES = all<AnimMode>()(['oscillate', 'increase', 'once']);
const ANGLES = all<Settings['angle']>()(['deg', 'rad']);

const defs = PROJECT_SCHEMA.$defs as Record<string, Schema>;
const props = (s: Schema) => Object.keys(s.properties ?? {}).sort();
const keys = (o: object) => Object.keys(o).sort();

describe('the schema matches FILE_VERSION', () => {
  it(`there is a schema for version ${FILE_VERSION}, and it is the one files are checked against`, () => {
    const url = new URL(`../../schema/mth-v${FILE_VERSION}.schema.json`, import.meta.url);
    expect(existsSync(url), `add schema/mth-v${FILE_VERSION}.schema.json for the new file version`).toBe(true);
    expect(JSON.parse(readFileSync(url, 'utf8'))).toEqual(PROJECT_SCHEMA);
    expect(PROJECT_SCHEMA.$id).toBe(`https://matharium.ahmadhatem.dev/schema/mth-v${FILE_VERSION}.schema.json`);
    expect(PROJECT_SCHEMA.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect((PROJECT_SCHEMA.properties!.version as Schema).const).toBe(FILE_VERSION);
    expect(PROJECT_SCHEMA.title).toContain(`version ${FILE_VERSION}`);
  });

  it('the docs describe this version', () => {
    const doc = readFileSync(new URL('../../docs/FILE-FORMAT.md', import.meta.url), 'utf8');
    expect(doc).toContain(`mth-v${FILE_VERSION}.schema.json`);
    expect(doc).toMatch(new RegExp(`\\|\\s*${FILE_VERSION}\\s*\\|`)); // a row in the version history table
  });

  it('uses only keywords the in-repo validator implements, and every reference resolves', () => {
    expect(unsupportedKeywords(PROJECT_SCHEMA)).toEqual([]);
    const refs = JSON.stringify(PROJECT_SCHEMA).match(/"\$ref":"[^"]+"/g) ?? [];
    for (const r of refs) expect(() => validate({ ...PROJECT_SCHEMA, $ref: JSON.parse(`{${r}}`).$ref }, null)).not.toThrow();
  });
});

describe('the schema matches the TypeScript types', () => {
  it('names exactly the keys of each saved type', () => {
    expect(props(PROJECT_SCHEMA).filter((k) => k !== '$schema')).toEqual(keys(FILE_KEYS));
    expect(props(defs.object)).toEqual(keys(OBJECT_KEYS));
    expect(props(defs.object.properties!.slider)).toEqual(keys(SLIDER_KEYS));
    expect(props(defs.settings)).toEqual(keys(SETTINGS_KEYS));
    expect(props(defs.workspace)).toEqual(keys(WORKSPACE_KEYS));
    expect(props(defs.view)).toEqual(keys(VIEW_KEYS));
    expect(props(defs.table)).toEqual(keys(TABLE_KEYS));
    expect(props(defs.templateMeta)).toEqual(keys(META_KEYS));
    expect(props(PROJECT_SCHEMA.properties!.workspaces)).toEqual([...APP_IDS].sort());
  });

  it('requires what the types require', () => {
    expect(defs.object.required).toEqual(['id', 'name', 'input', 'color', 'visible']);
    expect([...defs.view.required!].sort()).toEqual(keys(VIEW_KEYS));
    expect([...defs.table.required!].sort()).toEqual(keys(TABLE_KEYS));
    expect(defs.object.properties!.slider.required).toEqual(['min', 'max', 'step']);
  });

  it('lists the same choices as the code', () => {
    const p = defs.object.properties!, s = defs.settings.properties!;
    expect(defs.appId.enum).toEqual([...APP_IDS]);
    expect(p.labelMode.enum).toEqual([...LABEL_TEXTS]);
    expect(p.lineStyle.enum).toEqual([...LINE_STYLES]);
    expect(p.pointStyle.enum).toEqual([...POINT_STYLES]);
    expect(p.eqForm.enum).toEqual([...EQ_FORMS]);
    expect(p.slider.properties!.mode.enum).toEqual([...ANIM_MODES]);
    expect(s.gridType.enum).toEqual([...GRID_TYPES]);
    expect(s.projection.enum).toEqual([...PROJECTIONS]);
    expect(s.labels.enum).toEqual([...LABEL_MODES]);
    expect(s.angle.enum).toEqual([...ANGLES]);
  });

  it('its limits on object properties are the ones migrateObjects keeps', () => {
    // a value the schema allows is kept when a file is opened; one just outside is dropped (so the app never writes it)
    for (const [k, s] of Object.entries(defs.object.properties!)) {
      if (s.minimum === undefined && s.maximum === undefined) continue;
      const base = { id: 'a', name: 'a', input: 'a = 1', color: '#fff', visible: true };
      const step = s.type === 'integer' ? 1 : 0.01;
      for (const [v, ok] of [[s.minimum, true], [s.maximum, true], [s.minimum! - step, false], [s.maximum! + step, false]] as const) {
        const kept = k in migrateObjects([{ ...base, [k]: v } as MObj])[0];
        expect(kept, `${k} = ${v}`).toBe(ok);
        expect(validate(defs.object, { ...base, [k]: v }, 5).length === 0, `${k} = ${v}`).toBe(ok);
      }
      if (s.type === 'integer') expect(k in migrateObjects([{ ...base, [k]: s.minimum! + 0.5 } as MObj])[0], `${k} not whole`).toBe(false);
    }
  });

  it('its defaults are the code’s defaults', () => {
    const { lang: _lang, ...settings } = DEFAULT_SETTINGS;
    expect(validate(defs.settings, settings)).toEqual([]);
    expect(defs.view.default).toEqual(DEFAULT_VIEW);
    useStore.getState().reset();
    expect(defs.table.default).toEqual(useStore.getState().table);
    expect((PROJECT_SCHEMA.properties!.mode as Schema).default).toBe('graphing');
  });
});
