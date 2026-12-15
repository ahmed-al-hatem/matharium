import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FILE_VERSION, migrateMode, useStore, type ProjectFile } from './project';
import { APP_IDS, APPS } from '../apps/registry';
import { evaluateAll } from '../math/engine';
import { evalSheet } from '../math/sheet';
import { thumbItems } from '../graph2d/thumb';

const st = () => useStore.getState();
const inputs = () => st().objects.map((o) => o.input);

beforeEach(() => {
  st().load({ app: 'matharium', version: FILE_VERSION, mode: 'graphing' } as ProjectFile, 'Untitled');
});

describe('apps keep their own workspaces', () => {
  it('switching through all six apps keeps each one’s objects, data and history', () => {
    for (const id of APP_IDS) {
      st().setMode(id);
      expect(st().mode).toBe(id);
      expect(st().objects).toEqual([]);
      if (APPS[id].ready) st().addObject(`${id === '3d' ? 'P' : 'A'} = (1, 2${id === '3d' ? ', 3' : ''})`);
      else st().setData({ note: id });
    }
    for (const id of APP_IDS) {
      st().setMode(id);
      if (APPS[id].ready) {
        expect(inputs()).toHaveLength(1);
        expect(st().past).toHaveLength(1); // its own undo history came back too
      } else {
        expect(st().objects).toEqual([]);
        expect(st().data).toEqual({ note: id });
      }
    }
  });

  it('each app opens with its own panel, settings and tabs', () => {
    st().setPanel('table');
    st().setMode('3d');
    expect(st().panel).toBe('algebra');
    st().setMode('geometry');
    expect(st().panel).toBe('tools');
    expect(st().settings).toMatchObject({ grid: false, axes: false });
    st().setMode('cas');
    expect(st().panel).toBeNull();
    st().setMode('scientific');
    expect(st().panel).toBeNull();
    st().openSettings();
    expect(st().settingsTab).toBe('general');
    st().setMode('3d');
    st().openSettings();
    expect(st().settingsTab).toBe('3d');
    st().setMode('graphing');
    expect(st().settings).toMatchObject({ grid: true, axes: true });
    expect(st().panel).toBe('algebra');
    st().closeSettings();
  });

  it('ignores an id that is not an app', () => {
    st().setMode('nope' as never);
    expect(st().mode).toBe('graphing');
  });
});

describe('project files', () => {
  const restore = APPS.cas.migrateData;
  afterEach(() => { APPS.cas.migrateData = restore; });

  it('saves version 7 and reopens every app’s workspace and data', () => {
    // an app that keeps its own state (steps 6–8 register one like this)
    APPS.cas.migrateData = (raw) => (raw && typeof raw === 'object' && 'rows' in raw ? raw : undefined);
    st().addObject('f(x) = x^2');
    st().setMode('cas');
    st().setData({ rows: ['x+x'] });
    st().setMode('3d');
    st().addObject('z = x y');
    const file = JSON.parse(JSON.stringify(st().toFile())) as ProjectFile;
    expect(file.version).toBe(7);
    expect(file.mode).toBe('3d');
    expect(Object.keys(file.workspaces ?? {}).sort()).toEqual(['cas', 'graphing']);
    expect(file.workspaces?.cas?.data).toEqual({ rows: ['x+x'] });

    st().reset();
    st().load(file, 'x.mth');
    expect(inputs()).toEqual(['z = x y']);
    st().setMode('cas');
    expect(st().data).toEqual({ rows: ['x+x'] });
    st().setMode('graphing');
    expect(inputs()).toEqual(['f(x) = x^2']);
  });

  it('drops data an app cannot read, and data of apps that keep none', () => {
    APPS.cas.migrateData = (raw) => (raw && typeof raw === 'object' && 'rows' in raw ? raw : undefined);
    st().load({
      app: 'matharium', version: 6, mode: 'graphing', data: { stray: 1 },
      workspaces: { cas: { objects: [], sheet: {}, view: { ox: 0, oy: 0, sx: 50, sy: 50 }, table: { ids: [], start: -5, end: 5, step: 1 }, data: 'garbage' } },
    } as unknown as ProjectFile);
    expect(st().data).toBeUndefined();
    st().setMode('cas');
    expect(st().data).toBeUndefined();
  });

  it('opens a phase-1 file (version 1)', () => {
    // the format of the first release: boolean labels, shared 2D/3D grid and axes, the language saved inside, no table
    const v1 = {
      app: 'matharium', version: 1, mode: 'geometry', view: { ox: 1, oy: 2, sx: 40, sy: 40 },
      settings: { grid: false, axes: true, snap: true, labels: true, digits: 3, range3d: 6, lang: 'ar', polarGrid: true },
      objects: [{ id: 'a', name: 'A', input: 'A = (1, 2)', color: '#3282F6', visible: true }],
      sheet: { A1: '1' },
      workspaces: {
        graphing: { objects: [{ id: 'f', name: 'f', input: 'f(x) = x^2', color: '#E45B45', visible: true }], sheet: {}, view: { ox: 0, oy: 0, sx: 50, sy: 50 } },
        '3d': { objects: [{ id: 's', name: 'f', input: 'z = x y', color: '#E45B45', visible: true }], sheet: {}, view: { ox: 0, oy: 0, sx: 50, sy: 50 } },
      },
    } as unknown as ProjectFile;
    st().load(v1, 'old.mth');
    expect(st().mode).toBe('geometry');
    expect(inputs()).toEqual(['A = (1, 2)']);
    expect(st().settings).toMatchObject({ labels: 'all', grid: false, grid3d: false, axes3d: true, gridType: 'polar', digits: 3, lang: 'en' });
    expect(st().sheet).toEqual({ A1: '1' });
    st().setMode('graphing');
    expect(inputs()).toEqual(['f(x) = x^2']);
    st().setMode('3d');
    expect(inputs()).toEqual(['z = x y']);
    expect(st().toFile().version).toBe(FILE_VERSION);
  });

  it('a file from before v7 keeps its natural logs: log(x) is rewritten to ln(x), log(x, b) is kept', () => {
    const view = { ox: 0, oy: 0, sx: 50, sy: 50 }, table = { ids: [], start: -5, end: 5, step: 1 };
    const old = {
      app: 'matharium', version: 6, mode: 'graphing', view, table,
      objects: [
        { id: 'f', name: 'f', input: 'f(x) = log(x)', color: '#fff', visible: true, showIf: 'log(2) > 0' },
        { id: 'a', name: 'a', input: 'a = f(e) + log(8, 2)', color: '#fff', visible: true },
      ],
      sheet: { A1: '=log(e)', A2: 'log(x) as text' },
      workspaces: {
        cas: { objects: [], sheet: {}, view, table, data: { rows: [{ id: 'c1', input: 'Derivative(log(x))' }] } },
        scientific: { objects: [], sheet: {}, view, table, data: { rows: [{ id: 's1', input: 'log(e^2)' }], table: { fn: 'log(x)', start: 1, step: 1, count: 3 }, stats: { xs: '', ys: '' } } },
      },
    } as unknown as ProjectFile;
    st().load(old, 'old.mth');
    expect(inputs()).toEqual(['f(x) = ln(x)', 'a = f(e) + log(8, 2)']);
    expect(st().objects[0].showIf).toBe('ln(2) > 0');
    expect(st().sheet).toEqual({ A1: '=ln(e)', A2: 'log(x) as text' });
    expect(evaluateAll(st().objects, 4).find((r) => r.obj.name === 'a')?.display).toBe('= 4'); // ln(e) + 3, as before
    expect(evalSheet(st().sheet, {}).A1.v).toBe(1);
    st().setMode('cas');
    expect((st().data as { rows: { input: string }[] }).rows.map((r) => r.input)).toEqual(['Derivative(ln(x))']);
    st().setMode('scientific');
    const sci = st().data as { rows: { input: string }[]; table: { fn: string } };
    expect(sci.rows.map((r) => r.input)).toEqual(['ln(e^2)']);
    expect(sci.table.fn).toBe('ln(x)');

    // saved again it is a v7 file, opened as it is: a log typed now stays log (base 10)
    st().setMode('graphing');
    st().addObject('g(x) = log(x)');
    const saved = JSON.parse(JSON.stringify(st().toFile())) as ProjectFile;
    expect(saved.version).toBe(7);
    st().load(saved, 'new.mth');
    expect(inputs()).toEqual(['f(x) = ln(x)', 'a = f(e) + log(8, 2)', 'g(x) = log(x)']);
  });

  it('a file before v7 that defines its own log keeps it: log(x) = x^2 is not rewritten to ln', () => {
    const view = { ox: 0, oy: 0, sx: 50, sy: 50 }, table = { ids: [], start: -5, end: 5, step: 1 };
    const old = {
      app: 'matharium', version: 6, mode: 'graphing', view, table,
      objects: [
        { id: 'l', name: 'log', input: 'log(x) = x^2', color: '#fff', visible: true },
        { id: 'a', name: 'a', input: 'a = log(3)', color: '#fff', visible: true },
      ],
      sheet: {},
      workspaces: {
        // its own log only in the Scientific calculator: graphing's log(e) is still the natural log
        scientific: { objects: [], sheet: {}, view, table, data: { rows: [{ id: 's1', input: 'log = 2' }, { id: 's2', input: 'log(5)' }], table: { fn: 'log(x)', start: 1, step: 1, count: 3 }, stats: { xs: '', ys: '' } } },
        cas: { objects: [], sheet: {}, view, table, data: { rows: [{ id: 'c1', input: 'log(x) := x + 1' }, { id: 'c2', input: 'log(2)' }] } },
        geometry: { objects: [{ id: 'b', name: 'b', input: 'b = log(e)', color: '#fff', visible: true }], sheet: {}, view, table },
      },
    } as unknown as ProjectFile;
    st().load(old, 'old.mth');
    expect(inputs()).toEqual(['log(x) = x^2', 'a = log(3)']);
    expect(evaluateAll(st().objects, 4).find((r) => r.obj.name === 'a')?.display).toBe('= 9'); // the user's log, as before
    st().setMode('scientific');
    expect((st().data as { rows: { input: string }[] }).rows.map((r) => r.input)).toEqual(['log = 2', 'log(5)']);
    st().setMode('cas');
    expect((st().data as { rows: { input: string }[] }).rows.map((r) => r.input)).toEqual(['log(x) := x + 1', 'log(2)']);
    st().setMode('geometry');
    expect(inputs()).toEqual(['b = ln(e)']);
  });

  it('a file before v7 with an escaped quote in a Text still migrates the log after it', () => {
    const old = {
      app: 'matharium', version: 6, mode: 'graphing', view: { ox: 0, oy: 0, sx: 50, sy: 50 }, table: { ids: [], start: -5, end: 5, step: 1 },
      objects: [{ id: 't', name: 't', input: 'Text("a\\"b") + log(x)', color: '#fff', visible: true }], sheet: {},
    } as unknown as ProjectFile;
    st().load(old, 'old.mth');
    expect(inputs()).toEqual(['Text("a\\"b") + ln(x)']);
  });

  it('template previews are migrated like opened files: a v6 log(x) previews as ln(x)', () => {
    const tpl = {
      app: 'matharium', version: 6, mode: 'graphing', view: { ox: 0, oy: 0, sx: 50, sy: 50 }, table: { ids: [], start: -5, end: 5, step: 1 },
      objects: [{ id: 'a', name: 'a', input: 'a = log(e^2)', color: '#fff', visible: true }], sheet: {},
    } as unknown as ProjectFile;
    expect(thumbItems(tpl).items[0].display).toBe('= 2'); // natural log, as when the template is opened
    st().load(tpl, 'tpl');
    expect(evaluateAll(st().objects, 4)[0].display).toBe('= 2');
  });

  it('a file naming an unknown app opens in graphing, and unknown workspaces are dropped', () => {
    expect(migrateMode('notebook')).toBe('graphing');
    expect(migrateMode('scientific')).toBe('scientific');
    st().load({
      app: 'matharium', version: 99, mode: 'notebook', objects: [{ id: 'a', name: 'a', input: 'a = 1', color: '#fff', visible: true }],
      workspaces: { spreadsheet: { objects: [], sheet: { A1: '9' } } },
    } as unknown as ProjectFile);
    expect(st().mode).toBe('graphing');
    expect(inputs()).toEqual(['a = 1']);
    expect(Object.keys(st().workspaces)).toEqual([]);
  });
});
