import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { FILE_VERSION, useStore, type ProjectFile } from '../store/project';
import { emptyCasData } from '../apps/cas/data';
import { emptyData as emptySciData } from '../apps/scientific/data';
import { DEFAULT_DATA as DEFAULT_PROB_DATA } from '../apps/probability/data';
import { checkProject, readProject, readProjectText, type FileIssue } from './mthFile';
import { fileIssueText, pathText } from '../i18n/fileErrors';
import { translate } from '../i18n/i18n';

const st = () => useStore.getState();
const view = { ox: 0, oy: 0, sx: 50, sy: 50 };
const table = { ids: [], start: -5, end: 5, step: 1 };
const obj = (name: string, input: string, extra: Record<string, unknown> = {}) => ({ id: `id-${name}`, name, input, color: '#3282F6', visible: true, ...extra });
const v7 = (extra: Record<string, unknown> = {}) => ({ app: 'matharium', version: 7, mode: 'graphing', view, settings: {}, objects: [], sheet: {}, table, ...extra });

/** The problems of a file as English sentences. */
const problems = (raw: unknown, lang: 'en' | 'ar' = 'en') => {
  const r = readProject(raw);
  return r.ok ? [] : r.issues.map((i) => fileIssueText(i, lang));
};
const strip = (s: string) => s.replace(/[⁦-⁩]/g, ''); // the left-to-right isolates around code in Arabic

beforeEach(() => {
  st().load({ app: 'matharium', version: FILE_VERSION, mode: 'graphing' } as ProjectFile, 'Untitled');
});

describe('files that open', () => {
  const dir = (rel: string) => new URL(rel, import.meta.url);
  const mthFiles = (rel: string) => readdirSync(dir(rel)).filter((f) => f.endsWith('.mth')).map((f) => [`${rel}${f}`, readFileSync(new URL(f, dir(rel)), 'utf8')] as const);
  const files = [...mthFiles('../../e2e/fixtures/'), ...mthFiles('../templates/')];

  it('there are e2e fixtures and lesson templates to check', () => {
    expect(files.filter(([f]) => f.includes('fixtures')).length).toBeGreaterThan(0);
    expect(files.filter(([f]) => f.includes('templates')).length).toBeGreaterThanOrEqual(10);
  });

  for (const [name, text] of files) {
    it(`${name} opens, and saves a file that passes the schema as it is`, () => {
      const r = readProjectText(text);
      expect(r.ok ? [] : r.issues.map((i) => fileIssueText(i, 'en'))).toEqual([]);
      if (!r.ok) return;
      expect(r.project.version).toBe(FILE_VERSION);
      st().load(r.project, name);
      const saved = JSON.parse(JSON.stringify(st().toFile()));
      expect(checkProject(saved)).toEqual([]);
    });
  }

  it('a project the app saved, with every kind of object, property and app, passes the schema unchanged', () => {
    const add = (input: string, extra: Record<string, unknown> = {}) => {
      const name = st().addObject(input);
      const o = st().objects.find((x) => x.name === name)!;
      if (Object.keys(extra).length) st().patchObject(o.id, extra);
    };
    add('a = 2', { slider: { min: -5, max: 5, step: 0.1, speed: 2, mode: 'once' }, fixed: true });
    add('f(x) = a x^2', { lineWidth: 4, lineStyle: 'dashed', showIf: 'a > 0', layer: 3, caption: 'parabola', labelMode: 'caption', showLabel: true });
    add('A = (1, 2)', { pointStyle: 'diamond', pointSize: 7, trace: true, approx: false });
    add('B = (3, -1)');
    add('s = Segment(A, B)', { auxiliary: true });
    add('l = Line(A, B)', { eqForm: 'implicit', digits: 2 });
    add('c = Circle(A, 2)', { opacity: 0.4 });
    add('Polygon(A, B, (0, 3))');
    add('x^2 + y^2 = 4');
    add('y > x');
    add('L = {1, 2, 3}');
    add('Text("hi", (1, 1))');
    add('Integral(f, 0, 1)', { approx: true });
    st().setCell('A1', '1');
    st().setCell('B1', '=A1*2');
    st().setTable({ ids: [st().objects[1].id], start: 0, end: 4, step: 0.5 });
    st().setSettings({ gridType: 'polar', labels: 'all', digits: 6, sigFigs: true, angle: 'deg', exact: false, showAux: true, axisLabels: { x: 't', y: 'v' } });
    st().setView({ ox: 1.5, oy: -2, sx: 80, sy: 40 });
    st().setMode('3d');
    add('z = x y');
    add('P = (1, 2, 3)');
    st().setSettings({ projection: 'oblique', range3d: 8 });
    st().setMode('cas');
    st().setData({ rows: [...emptyCasData().rows, { id: 'c-x', input: 'Factor(x^2 - 1)', approx: true, show: true, color: '#E45B45' }] });
    st().setMode('scientific');
    st().setData({ ...emptySciData(), rows: [{ id: 'r-x', input: '2^10' }] });
    st().setMode('probability');
    st().setData(JSON.parse(JSON.stringify(DEFAULT_PROB_DATA)));
    st().setMode('geometry');
    add('G = (0, 0)');

    const file = JSON.parse(JSON.stringify(st().toFile()));
    expect(Object.keys(file.workspaces).sort()).toEqual(['3d', 'cas', 'graphing', 'probability', 'scientific']);
    expect(checkProject(file)).toEqual([]);
    // opening it again changes nothing
    const again = readProject(file);
    expect(again.ok && again.project).toEqual(file);
  });

  it('an empty new project passes too', () => {
    st().reset();
    expect(checkProject(JSON.parse(JSON.stringify(st().toFile())))).toEqual([]);
  });
});

describe('leniency: what real files vary in is accepted', () => {
  it('keys the schema does not name are allowed everywhere (and "$schema" for editors)', () => {
    const file = v7({
      $schema: 'https://matharium.ahmadhatem.dev/schema/mth-v7.schema.json', note: 'by hand',
      settings: { grid: false, futureSetting: 3 },
      objects: [obj('A', 'A = (1, 2)', { futureProp: { a: 1 } })],
      view: { ...view, zoomLevel: 2 },
      workspaces: { cas: { objects: [], sheet: {}, view, table, extra: [] } },
    });
    expect(problems(file)).toEqual([]);
  });

  it('parts a file may leave out are filled in: mode, view, settings, sheet, table and a workspace’s parts', () => {
    const r = readProject({ app: 'matharium', version: 7, objects: [obj('A', 'A = (1, 2)')], workspaces: { geometry: { objects: [obj('B', 'B = (0, 0)')] } } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project).toMatchObject({ mode: 'graphing', view, sheet: {}, table, settings: { grid: true, digits: 4 } });
    expect(r.project.workspaces?.geometry).toEqual({ objects: [obj('B', 'B = (0, 0)')], sheet: {}, view, table });
  });

  it('a part set to null counts as left out', () => {
    const r = readProject(v7({ view: null, settings: null, sheet: null, table: null, mode: null, workspaces: { cas: { objects: null, view: null } } }));
    expect(r.ok && r.project).toMatchObject({ mode: 'graphing', view, sheet: {}, table, settings: { grid: true }, workspaces: { cas: { objects: [], view } } });
  });

  it('a file without a version is read as the oldest format (its log(x) is the natural log)', () => {
    const r = readProject({ app: 'matharium', objects: [obj('f', 'f(x) = log(x)')] });
    expect(r.ok && r.project.objects[0].input).toBe('f(x) = ln(x)');
  });

  it('an app or workspace this version does not know, and properties it cannot use, are dropped as before', () => {
    const r = readProject(v7({
      mode: 'spreadsheet', settings: { gridType: 'hexagonal', projection: 'fisheye' },
      objects: [obj('c', 'c = Circle((0, 0), 1)', { opacity: 5, lineStyle: 'wavy', layer: 2 })],
      workspaces: { notes: { objects: 'whatever' }, cas: null },
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.mode).toBe('graphing');
    expect(r.project.settings).toMatchObject({ gridType: 'majorMinor', projection: 'perspective' });
    expect(r.project.objects[0]).toEqual(obj('c', 'c = Circle((0, 0), 1)', { layer: 2 }));
    expect(r.project.workspaces).toEqual({});
  });

  it('a byte order mark before the JSON is fine', () => {
    expect(readProjectText(`\uFEFF${JSON.stringify(v7())}`).ok).toBe(true);
  });
});

describe('broken files say what is wrong', () => {
  it('not JSON, not an object, not a Matharium file', () => {
    expect(readProjectText('{"app": "matharium",')).toMatchObject({ ok: false, issues: [{ code: 'json' }] });
    expect(fileIssueText((readProjectText('nope') as { issues: FileIssue[] }).issues[0], 'en')).toMatch(/^The file is not valid JSON \(.+\)\.$/);
    expect(problems([1, 2])).toEqual(['The file does not hold a JSON object { … }.']);
    expect(problems({ hello: 1 })).toEqual(['This is not a Matharium project: it has no "app": "matharium".']);
    expect(problems({ app: 'geogebra', objects: [] })).toHaveLength(1);
  });

  it('a file from a newer Matharium is refused with its version, not misread', () => {
    expect(problems(v7({ version: FILE_VERSION + 1 }))).toEqual([
      `This file was saved by a newer version of Matharium (file version ${FILE_VERSION + 1}; this version opens files up to version ${FILE_VERSION}). Update Matharium to open it.`,
    ]);
    expect(strip(problems(v7({ version: 99 }), 'ar')[0])).toBe(
      `حُفظ هذا الملف بإصدار أحدث من Matharium (إصدار الملف 99، وهذا الإصدار يفتح الملفات حتى الإصدار ${FILE_VERSION}). حدِّث Matharium لفتحه.`);
  });

  it('a version that is not a whole number from 1', () => {
    expect(problems(v7({ version: '7' }))).toEqual(['version: should be a whole number, but it is "7"']);
    expect(problems(v7({ version: 6.5 }))).toEqual(['version: should be a whole number, but it is 6.5']);
    expect(problems(v7({ version: 0 }))).toEqual(['version: should be at least 1, not 0']);
  });

  it('the object list: missing, not a list, or holding something that is not an object', () => {
    const { objects: _o, ...noObjects } = v7();
    expect(problems(noObjects)).toEqual(['The file: “objects” is missing']);
    expect(problems(v7({ objects: 'A = (1, 2)' }))).toEqual(['objects: should be a list [ … ], but it is "A = (1, 2)"']);
    expect(problems(v7({ objects: [obj('A', 'A = (1, 2)'), null, 3] }))).toEqual([
      'objects[1]: should be an object { … }, but it is null',
      'objects[2]: should be an object { … }, but it is 3',
    ]);
  });

  it('an object’s problems name the object', () => {
    const { color: _c, ...noColor } = obj('B', 'B = (0, 0)');
    expect(problems(v7({ objects: [obj('A', 'A = (1, 2)', { visible: 'yes' }), noColor, obj('a', 'a = 1', { slider: { min: '0', max: 5 } })] }))).toEqual([
      'objects[0].visible (object A): should be true or false, but it is "yes"',
      'objects[1] (object B): “color” is missing',
      'objects[2].slider (object a): “step” is missing',
      'objects[2].slider.min (object a): should be a number, but it is "0"',
    ]);
  });

  it('settings, sheet, view and table', () => {
    expect(problems(v7({ settings: { digits: 2.5, labels: 'some', axisLabels: { x: 'x' } } }))).toEqual([
      'settings.axisLabels: “y” is missing',
      'settings.labels: should be one of "auto", "points", "all", "none", not "some"',
      'settings.digits: should be a whole number, but it is 2.5',
    ]);
    expect(problems(v7({ settings: { digits: 40 } }))).toEqual(['settings.digits: should be at most 15, not 40']);
    expect(problems(v7({ settings: 'dark' }))).toEqual(['settings: should be an object { … }, but it is "dark"']);
    expect(problems(v7({ sheet: { A1: 5 } }))).toEqual(['sheet.A1: should be text, but it is 5']);
    expect(problems(v7({ view: { ox: 0 } }))).toEqual(['view: “oy” is missing', 'view: “sx” is missing', 'view: “sy” is missing']);
    expect(problems(v7({ table: { ids: [1], start: 0, end: 1, step: 1 } }))).toEqual(['table.ids[0]: should be text, but it is 1']);
  });

  it('workspaces of the other apps', () => {
    expect(problems(v7({ workspaces: { cas: 'x', '3d': { objects: [{ id: 's', input: 'z = x y', color: '#fff', visible: true }] } } }))).toEqual([
      'workspaces.cas: should be an object { … }, but it is "x"',
      'workspaces["3d"].objects[0]: “name” is missing',
    ]);
    expect(problems(v7({ workspaces: [] }))).toEqual(['workspaces: should be an object { … }, but it is a list [ … ]']);
  });

  it('a broken file of an older version is reported the same way instead of crashing its migration', () => {
    expect(problems({ app: 'matharium', version: 1, settings: 'dark', objects: 5, sheet: 'x', workspaces: { geometry: { objects: [null], sheet: [] } } })).toEqual([
      'settings: should be an object { … }, but it is "dark"',
      'objects: should be a list [ … ], but it is 5',
      'sheet: should be an object { … }, but it is "x"',
      'workspaces.geometry.objects[0]: should be an object { … }, but it is null',
      'workspaces.geometry.sheet: should be an object { … }, but it is a list [ … ]',
    ]);
  });

  it('a template’s title must have both languages', () => {
    expect(problems(v7({ meta: { title: { en: 'Lines' }, description: { en: 'x', ar: 'س' } } }))).toEqual(['meta.title: “ar” is missing']);
  });

  it('many problems are capped', () => {
    const r = readProject(v7({ objects: Array.from({ length: 40 }, () => ({})) }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.issues.length).toBe(20);
  });

  it('in Arabic, with the paths and values kept left to right', () => {
    const [visible, missing] = problems(v7({ objects: [obj('A', 'A = (1, 2)', { visible: 'yes' }), { id: 'b', name: 'B', input: 'B = (0, 0)', visible: true }] }), 'ar');
    expect(strip(visible)).toBe('objects[0].visible (الكائن A): النوع المطلوب true أو false، والقيمة الحالية "yes"');
    expect(visible).toContain('⁦objects[0].visible⁩');
    expect(strip(missing)).toBe('objects[1] (الكائن B): الحقل «color» مفقود');
    expect(strip(problems({ hello: 1 }, 'ar')[0])).toBe('هذا ليس مشروع Matharium: ينقصه "app": "matharium".');
    expect(strip(problems(v7({ settings: { angle: 'grad' } }), 'ar')[0])).toBe('settings.angle: يجب أن تكون القيمة إحدى "deg"، "rad"، لا "grad"');
  });
});

describe('texts', () => {
  it('paths read like code', () => {
    expect(pathText(['objects', 2, 'slider', 'min'])).toBe('objects[2].slider.min');
    expect(pathText(['workspaces', '3d', 'view'])).toBe('workspaces["3d"].view');
    expect(pathText(['sheet', 'A1'])).toBe('sheet.A1');
  });

  it('every message has an English and an Arabic text', () => {
    const keys = ['file.cantOpen', 'file.problemsIn', 'file.problemsLink', 'file.unchanged', 'file.more', 'file.where.root', 'file.where.object',
      ...['json', 'notObject', 'notMatharium', 'newerVersion', 'required', 'unknownKey', 'type', 'const', 'enum', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum'].map((k) => `file.err.${k}`),
      ...['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'].map((k) => `file.type.${k}`)];
    for (const k of keys) {
      expect(translate('en', k), k).not.toBe(k);
      if (k !== 'file.type.null') expect(translate('ar', k), k).not.toBe(translate('en', k));
    }
  });
});
