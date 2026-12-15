import { create } from 'zustand';
import { categorize, splitDefinition } from '../math/parser';
import { missingSymbols } from '../math/engine';
import { legacyLogs } from '../math/compile';
import { EQ_FORMS, LABEL_TEXTS, LINE_STYLES, POINT_STYLES, type MObj, type Vec3 } from '../math/types';
import { APPS, isAppId, panelFor, type AppId } from '../apps/registry';
import type { FileIssue } from '../io/mthFile';
import type { Numerals } from '../i18n/numerals';

export const PALETTE = ['#E45B45', '#6DC4AA', '#E1B549', '#3282F6'];
export const EXTRA_COLORS = ['#DCDCDC', '#B07CE8', '#E87CB0', '#8FCB5A'];

/** The open app of the suite (see src/apps/registry.ts). */
export type Mode = AppId;
export type Panel = 'algebra' | 'tools' | 'table' | 'spreadsheet';
export type ToolId =
  | 'move' | 'point' | 'pointOn' | 'segment' | 'line' | 'ray' | 'vector' | 'polygon' | 'circle' | 'circle3'
  | 'midpoint' | 'perpendicular' | 'parallel' | 'bisector' | 'intersect' | 'tangent'
  | 'distance' | 'angle' | 'slider' | 'delete' | 'text' | 'pen' | 'arrow';

export interface View { ox: number; oy: number; sx: number; sy: number }
export type LabelMode = 'auto' | 'points' | 'all' | 'none';
export type SettingsTab = 'general' | 'graphics' | '3d';
export const GRID_TYPES = ['majorMinor', 'major', 'polar', 'isometric', 'dots'] as const;
export type GridType = (typeof GRID_TYPES)[number];
export const PROJECTIONS = ['perspective', 'orthographic', 'oblique', 'anaglyph'] as const;
export type Projection = (typeof PROJECTIONS)[number];
export interface Settings {
  // 2D graphics
  grid: boolean; axes: boolean; snap: boolean; axisLabels: { x: string; y: string }; gridType: GridType;
  // general
  labels: LabelMode; digits: number; sigFigs: boolean; angle: 'deg' | 'rad'; fontSize: number;
  /** Show results as fractions, roots and multiples of π where possible (per-row ≈ overrides). */
  exact: boolean;
  /** List auxiliary objects in the algebra view too. */
  showAux: boolean;
  // 3D
  axes3d: boolean; plane3d: boolean; grid3d: boolean; range3d: number; projection: Projection;
  /** A device preference (localStorage), not saved with the project. */
  lang: 'en' | 'ar';
  /** Digits of displayed numbers in the Arabic interface (src/i18n/numerals.ts); a device preference like lang. */
  numerals: Numerals;
}
/** Settings of the device, not of the project: kept in localStorage, never written to a file. */
export type DevicePref = 'lang' | 'numerals';

interface Snapshot { objects: MObj[]; sheet: Record<string, string> }

/** What each app keeps for itself while another app is open. */
export interface Workspace {
  objects: MObj[]; sheet: Record<string, string>; view: View; table: TableCfg;
  /** The app's own state (e.g. calculator history), checked by its registry entry's migrateData. */
  data?: unknown;
}

export interface ProjectFile {
  app: 'matharium'; version: 7; mode: Mode; view: View; settings: Omit<Settings, DevicePref>;
  objects: MObj[]; sheet: Record<string, string>; table: TableCfg;
  /** The current app's own state (see Workspace.data). */
  data?: unknown;
  /** The other apps' workspaces (the current app's lives in the fields above). */
  workspaces?: Partial<Record<Mode, Workspace>>;
  /** Lesson templates only: what the "New from template" dialog shows. */
  meta?: TemplateMeta;
}

export interface TemplateMeta { title: Record<'en' | 'ar', string>; description: Record<'en' | 'ar', string> }

export interface PwaState { canInstall: boolean; installed: boolean; ios: boolean; updateReady: boolean }

export interface TableCfg { ids: string[]; start: number; end: number; step: number }

/** A file (or shared link) that could not be opened, and why (shown by FileErrorDialog). */
export interface OpenError { source: { kind: 'file'; name: string } | { kind: 'link' }; issues: FileIssue[] }

export const DEFAULT_VIEW: View = { ox: 0, oy: 0, sx: 50, sy: 50 };
const DEFAULT_TABLE: TableCfg = { ids: [], start: -5, end: 5, step: 1 };

interface ParkedWorkspace extends Workspace { past: Snapshot[]; future: Snapshot[] }
export const DEFAULT_SETTINGS: Settings = {
  grid: true, axes: true, snap: true, axisLabels: { x: 'x', y: 'y' }, gridType: 'majorMinor',
  labels: 'auto', digits: 4, sigFigs: false, angle: 'rad', fontSize: 14, exact: true, showAux: false,
  axes3d: true, plane3d: true, grid3d: true, range3d: 6, projection: 'perspective', lang: 'en', numerals: 'latin',
};

/**
 * File versions: v1 had boolean labels and shared 2D/3D axes and grid; v2 split them; v3 added grid type and projection;
 * v4 added the optional per-object `fixed` flag (older objects simply lack it, so objects need no migration);
 * v5 added the object properties (caption, label text, style, equation form, digits, show-if condition, layer), checked by migrateObjects;
 * v6 made it a suite: `mode` and the workspace keys may name any app in the registry, and each workspace may carry the
 * app's own `data`. Older files need nothing new; an unknown app falls back to graphing and unknown workspaces are dropped;
 * v7 made a one-argument log(x) the base-10 logarithm (ln is the natural one): older files have their log(x) rewritten to
 * ln(x) by migrateLogs, so they keep their meaning.
 */
export const FILE_VERSION = 7;

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** An object's expressions with log(x) of a file before v7 rewritten to ln(x) (see legacyLogs). */
const legacyObject = (o: MObj): MObj => (!isRec(o) ? o : {
  ...o, input: typeof o.input === 'string' ? legacyLogs(o.input) : o.input,
  ...(typeof o.showIf === 'string' ? { showIf: legacyLogs(o.showIf) } : {}),
});
/** Spreadsheet formulas (cells starting with =). Anything that is not a sheet is left for the file check to report. */
const legacySheet = (sheet: Record<string, string> | undefined) => (!isRec(sheet) ? sheet : Object.fromEntries(Object.entries(sheet)
  .map(([k, v]) => [k, typeof v === 'string' && v.startsWith('=') ? legacyLogs(v) : v])));
/** An object list's objects, rewritten; anything that is not a list is kept for the file check to report. */
const legacyObjects = (objs: MObj[] | undefined) => (Array.isArray(objs) ? objs.map(legacyObject) : objs);
/** An app's data: the rows of the CAS and Scientific calculators and the Scientific table's f(x). */
function legacyData(d: unknown): unknown {
  if (!isRec(d)) return d;
  const out: Record<string, unknown> = { ...d };
  if (Array.isArray(d.rows)) out.rows = d.rows.map((r) => (isRec(r) && typeof r.input === 'string' ? { ...r, input: legacyLogs(r.input) } : r));
  if (isRec(d.table) && typeof d.table.fn === 'string') out.table = { ...d.table, fn: legacyLogs(d.table.fn) };
  return out;
}

/** A row of the CAS (log(x) := …) or the Scientific calculator (log = …, log(x) = …) that defines log itself. */
const LOG_DEF = /^\s*log\s*(?:\([^)]*\))?\s*:?=(?!=)/;
const objectDefinesLog = (o: unknown) => isRec(o) && (o.name === 'log' || (typeof o.input === 'string' && splitDefinition(o.input).name === 'log'));

/**
 * Does a workspace define its own `log` (a function or a variable)? Then each log in it is the user's own, as at run
 * time (userLogs), and it is not rewritten: log(x) = x^2 must not become ln(x) = x^2.
 */
function definesLog(objects: unknown, data: unknown): boolean {
  if (Array.isArray(objects) && objects.some(objectDefinesLog)) return true;
  return isRec(data) && Array.isArray(data.rows) && data.rows.some((r) => isRec(r) && typeof r.input === 'string' && LOG_DEF.test(r.input));
}

/** A file from before v7, where log(x) was the natural logarithm, with every log(x) the user typed rewritten to ln(x). */
export function migrateLogs(p: ProjectFile): ProjectFile {
  if (typeof p.version === 'number' && p.version >= 7) return p;
  const ws = (w: Workspace): Workspace => (definesLog(w.objects, w.data) ? w
    : { ...w, objects: legacyObjects(w.objects) ?? [], sheet: legacySheet(w.sheet) ?? {}, data: legacyData(w.data) });
  return {
    ...p,
    ...(definesLog(p.objects, p.data) ? {} : {
      objects: legacyObjects(p.objects) as MObj[],
      sheet: legacySheet(p.sheet) ?? {},
      data: legacyData(p.data),
    }),
    ...(isRec(p.workspaces) ? { workspaces: Object.fromEntries(Object.entries(p.workspaces).map(([m, w]) => [m, isRec(w) ? ws(w as Workspace) : w])) } : {}),
  };
}

/** A file's app, or graphing when the file names one this version does not know. */
export const migrateMode = (m: unknown): Mode => (isAppId(m) ? m : 'graphing');

/** An app's saved data, kept only if the app knows how to read it. */
export const migrateData = (mode: Mode, raw: unknown): unknown => (raw === undefined ? undefined : APPS[mode].migrateData?.(raw));

/** Bring settings from any file version up to the current one. */
export function migrateSettings(raw: Record<string, unknown> | undefined): Omit<Settings, DevicePref> {
  const r = { ...(raw ?? {}) } as Record<string, unknown>;
  if (typeof r.labels === 'boolean') r.labels = r.labels ? 'all' : 'none';
  if (r.axes3d === undefined && typeof r.axes === 'boolean') r.axes3d = r.axes;
  if (r.grid3d === undefined && typeof r.grid === 'boolean') r.grid3d = r.grid;
  // session B's polar grid checkbox became a grid type
  if (r.polarGrid === true && r.gridType === undefined) r.gridType = 'polar';
  delete r.polarGrid;
  if (!GRID_TYPES.includes(r.gridType as GridType)) delete r.gridType;
  if (!PROJECTIONS.includes(r.projection as Projection)) delete r.projection;
  const { lang: _lang, numerals: _numerals, ...rest } = { ...DEFAULT_SETTINGS, ...r } as Settings;
  return rest;
}

const inRange = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi;
const OPTIONAL_CHECKS: [keyof MObj, (v: unknown) => boolean][] = [
  ['labelMode', (v) => LABEL_TEXTS.includes(v as never)],
  ['lineStyle', (v) => LINE_STYLES.includes(v as never)],
  ['pointStyle', (v) => POINT_STYLES.includes(v as never)],
  ['eqForm', (v) => EQ_FORMS.includes(v as never)],
  ['opacity', (v) => inRange(v, 0, 1)],
  ['lineWidth', (v) => inRange(v, 0.5, 20)],
  ['pointSize', (v) => inRange(v, 1, 20)],
  ['digits', (v) => Number.isInteger(v) && inRange(v, 0, 15)],
  ['layer', (v) => Number.isInteger(v) && inRange(v, 0, 9)],
  ['caption', (v) => typeof v === 'string'],
  ['showIf', (v) => typeof v === 'string'],
];

/** Objects from any file version: optional properties with values this version does not know are dropped. */
export function migrateObjects(objs: MObj[] | undefined): MObj[] {
  return (objs ?? []).map((o) => {
    if (!isRec(o)) return o; // not an object: left for the file check (src/io/mthFile.ts) to report
    const bad = OPTIONAL_CHECKS.filter(([k, ok]) => o[k] !== undefined && !ok(o[k]));
    if (!bad.length) return o;
    const out = { ...o };
    for (const [k] of bad) delete out[k];
    return out;
  });
}

const DEFAULT_TABLE_CFG = (): TableCfg => ({ ...DEFAULT_TABLE, ids: [] });

/** A workspace of the file with every migration applied and the parts it lacks filled in. */
function migrateWorkspace(mode: Mode, w: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    ...w,
    objects: w.objects == null ? [] : Array.isArray(w.objects) ? migrateObjects(w.objects as MObj[]) : w.objects,
    sheet: w.sheet ?? {},
    view: w.view ?? { ...DEFAULT_VIEW },
    table: w.table ?? DEFAULT_TABLE_CFG(),
  };
  const data = migrateData(mode, w.data);
  if (data === undefined) delete out.data; else out.data = data;
  return out;
}

/**
 * A file of any version brought up to the current one (FILE_VERSION): every migration above applied, the current app's
 * workspace and the others alike, and the parts a file may leave out (mode, view, settings, sheet, table) filled in.
 * It never throws: whatever it does not recognise (an object list that is not a list, a view that is not an object…) is
 * kept as it is, so that the file check (src/io/mthFile.ts, against schema/mth-v7.schema.json) can say what is wrong.
 * The input must be a JSON object; its version is not checked here (a newer file is refused before this).
 */
export function migrateProject(raw: Record<string, unknown>): ProjectFile {
  const p = migrateLogs(raw as unknown as ProjectFile) as unknown as Record<string, unknown>;
  const mode = migrateMode(p.mode);
  const out: Record<string, unknown> = {
    ...p,
    app: 'matharium',
    version: FILE_VERSION,
    mode,
    view: p.view ?? { ...DEFAULT_VIEW },
    settings: p.settings == null || isRec(p.settings) ? migrateSettings((p.settings ?? undefined) as Record<string, unknown> | undefined) : p.settings,
    objects: Array.isArray(p.objects) ? migrateObjects(p.objects as MObj[]) : p.objects,
    sheet: p.sheet ?? {},
    table: p.table ?? DEFAULT_TABLE_CFG(),
  };
  const data = migrateData(mode, p.data);
  if (data === undefined) delete out.data; else out.data = data;
  if (isRec(p.workspaces)) {
    // the open app's workspace lives in the fields above; workspaces of apps this version does not know are dropped (v6)
    out.workspaces = Object.fromEntries(Object.entries(p.workspaces)
      .filter(([m, w]) => isAppId(m) && m !== mode && w !== null && w !== undefined)
      .map(([m, w]) => [m, isRec(w) ? migrateWorkspace(m as Mode, w) : w]));
  } else if (p.workspaces === null) delete out.workspaces;
  return out as unknown as ProjectFile;
}

/** Whether an object shows its label when it has no explicit choice of its own. */
export function labelDefault(s: Pick<Settings, 'labels'>, mode: Mode, isPoint: boolean) {
  switch (s.labels) {
    case 'all': return true;
    case 'none': return false;
    case 'points': return isPoint;
    default: return mode === 'geometry' || isPoint;
  }
}

interface State {
  mode: Mode;
  objects: MObj[];
  /** The current app's own state (undefined for apps without one). */
  data: unknown;
  sheet: Record<string, string>;
  view: View;
  settings: Settings;
  panel: Panel | null;
  tool: ToolId;
  selectedId: string | null;
  editingId: string | null;
  keyboardOpen: boolean;
  /** The open Settings tab, or null when the dialog is closed. */
  settingsTab: SettingsTab | null;
  /** Objects shown in the properties panel, or null when it is closed. */
  propsIds: string[] | null;
  table: TableCfg;
  past: Snapshot[];
  future: Snapshot[];
  fileName: string;
  dirty: boolean;
  homeToken: number;
  toast: string | null;
  pwa: PwaState;
  workspaces: Partial<Record<Mode, ParkedWorkspace>>;
  /** ids of the sliders that are animating */
  playing: string[];
  /** positions left behind by points with `trace` on (not saved, not part of undo) */
  traces: Record<string, Vec3[]>;
  /** start time (ms) of the video recording in progress */
  recording: number | null;
  /** the 3D view turns by itself (not saved) */
  autoRotate: boolean;
  /** the last file that could not be opened, until its dialog is closed */
  openError: OpenError | null;

  setMode(m: Mode): void;
  /** Replace the current app's own state (marks the project changed). */
  setData(data: unknown): void;
  setPanel(p: Panel | null): void;
  setTool(t: ToolId): void;
  select(id: string | null): void;
  setEditing(id: string | null): void;
  setView(v: Partial<View>): void;
  resetView(): void;
  zoom(f: number): void;
  setSettings(s: Partial<Settings>): void;
  setKeyboard(open: boolean): void;
  /** Open Settings on a tab (default: the one for the current mode). */
  openSettings(tab?: SettingsTab): void;
  closeSettings(): void;
  openProperties(ids: string[]): void;
  closeProperties(): void;
  setTable(t: Partial<TableCfg>): void;
  notify(msg: string): void;
  setPwa(p: Partial<PwaState>): void;
  setOpenError(e: OpenError | null): void;

  /** Add an object from user input; returns its name. */
  addObject(input: string, opts?: Partial<MObj>): string;
  updateInput(id: string, input: string): void;
  /** Change without a history entry (dragging, slider animation); call commit() afterwards. */
  liveUpdate(id: string, patch: Partial<MObj>): void;
  /** Several live changes in one state update (one re-render per animation frame). */
  liveUpdateMany(patches: Record<string, Partial<MObj>>): void;
  setPlaying(ids: string[]): void;
  togglePlay(id: string): void;
  playAll(): void;
  stopAll(): void;
  addTracePoints(pts: Record<string, Vec3>): void;
  clearTrace(id: string): void;
  setRecording(start: number | null): void;
  setAutoRotate(on: boolean): void;
  patchObject(id: string, patch: Partial<MObj>): void;
  /** One change to several objects, as one undo step. */
  patchObjects(ids: string[], patch: Partial<MObj>): void;
  removeObject(id: string): void;
  renameObject(id: string, name: string): void;
  setCell(ref: string, raw: string): void;
  setSheet(sheet: Record<string, string>): void;
  commit(): void;
  undo(): void;
  redo(): void;
  load(p: ProjectFile, fileName?: string): void;
  reset(): void;
  toFile(): ProjectFile;
  markSaved(name: string): void;
}

let idSeq = Date.now();
export const newId = () => (idSeq++).toString(36);

const RESERVED = new Set(['x', 'y', 'z', 't', 'e', 'i', 'pi']);
const SEQ: Record<string, string[]> = {
  function: ['f', 'g', 'h', 'p', 'q', 'r', 's', 'u', 'v', 'w', 'k'],
  path: ['f', 'g', 'h', 'p', 'q', 'r', 's', 'u', 'v', 'w', 'k'],
  number: ['a', 'b', 'c', 'd', 'k', 'm', 'n'],
  point: 'ABCDEFGHIJKLMNOPQRSTUVWZ'.split(''),
  surface: ['f', 'g', 'h', 'p', 'q', 'r'],
};

export function freeName(objects: MObj[], input: string): string {
  const used = new Set(objects.map((o) => o.name));
  const cat = categorize(input);
  const take = (base: string[]) => {
    for (let n = 0; ; n++) for (const b of base) {
      const name = n ? `${b}${n}` : b;
      if (!used.has(name) && !RESERVED.has(name)) return name;
    }
  };
  const numbered = (p: string) => { for (let n = 1; ; n++) if (!used.has(p + n)) return p + n; };
  if (cat === 'equation') return numbered('eq');
  if (cat === 'list' || cat === 'text') return numbered('l');
  if (cat === 'label') return numbered('text');
  if (cat === 'stroke') return numbered('pen');
  if (cat === 'arrow') return numbered('arrow');
  return take(SEQ[cat] ?? SEQ.function);
}

function nextColor(objects: MObj[], input: string) {
  const cat = categorize(input);
  if (cat === 'point' || cat === 'number') return '#3282F6';
  if (cat === 'label') return '#DCDCDC';
  const n = objects.filter((o) => !['point', 'number'].includes(categorize(o.input))).length;
  return PALETTE[n % PALETTE.length];
}

const snap = (s: State): Snapshot => ({ objects: s.objects, sheet: s.sheet });

export const useStore = create<State>((set, get) => {
  const record = (patch: Partial<State>) => {
    const s = get();
    set({ ...patch, past: [...s.past.slice(-99), snap(s)], future: [], dirty: true });
  };

  return {
    mode: 'graphing',
    objects: [],
    data: undefined,
    sheet: {},
    view: { ...DEFAULT_VIEW },
    settings: { ...DEFAULT_SETTINGS },
    panel: 'algebra',
    tool: 'move',
    selectedId: null,
    editingId: null,
    keyboardOpen: false,
    settingsTab: null,
    propsIds: null,
    table: { ...DEFAULT_TABLE },
    past: [],
    future: [],
    fileName: 'Untitled',
    dirty: false,
    homeToken: 0,
    toast: null,
    pwa: { canInstall: false, installed: false, ios: false, updateReady: false },
    workspaces: {},
    playing: [],
    traces: {},
    recording: null,
    autoRotate: false,
    openError: null,

    setMode(mode) {
      const s = get();
      if (mode === s.mode || !isAppId(mode)) return;
      get().stopAll();
      // each app has its own objects, sheet, view, data and history; park the current one and bring back the target's
      const parked: ParkedWorkspace = { objects: s.objects, sheet: s.sheet, view: s.view, table: s.table, data: s.data, past: s.past, future: s.future };
      const next = s.workspaces[mode] ?? { objects: [], sheet: {}, view: { ...DEFAULT_VIEW }, table: { ...DEFAULT_TABLE }, data: undefined, past: [], future: [] };
      const workspaces = { ...s.workspaces, [s.mode]: parked };
      delete workspaces[mode];
      const app = APPS[mode];
      set({
        mode,
        workspaces,
        ...next,
        data: next.data,
        selectedId: null,
        editingId: null,
        propsIds: null,
        tool: 'move',
        panel: panelFor(app, s.panel),
        settings: { ...s.settings, ...app.onEnter },
        traces: {},
      });
    },
    setData: (data) => set({ data, dirty: true }),
    setPanel: (panel) => set({ panel }),
    setTool: (tool) => set({ tool }),
    select: (selectedId) => set({ selectedId }),
    setEditing: (editingId) => set({ editingId }),
    setView: (v) => set({ view: { ...get().view, ...v } }),
    resetView: () => set({ view: { ...DEFAULT_VIEW }, homeToken: get().homeToken + 1 }),
    zoom(f) {
      const v = get().view;
      set({ view: { ...v, sx: v.sx * f, sy: v.sy * f } });
    },
    setSettings: (p) => set({ settings: { ...get().settings, ...p } }),
    setKeyboard: (keyboardOpen) => set({ keyboardOpen }),
    // by default the most specific tab the app has (3D for 3D, Graphics for 2D, General otherwise)
    openSettings: (tab) => set({ settingsTab: tab ?? APPS[get().mode].settings[APPS[get().mode].settings.length - 1] }),
    closeSettings: () => set({ settingsTab: null }),
    openProperties: (ids) => set({ propsIds: ids }),
    closeProperties: () => set({ propsIds: null }),
    setTable: (t) => set({ table: { ...get().table, ...t }, dirty: true }),
    notify(toast) {
      set({ toast });
      setTimeout(() => get().toast === toast && set({ toast: null }), 2600);
    },

    setPwa: (p) => set({ pwa: { ...get().pwa, ...p } }),
    setOpenError: (openError) => set({ openError }),

    addObject(input, opts = {}) {
      const s = get();
      const def = splitDefinition(input);
      let objects = s.objects;
      if (def.name) {
        const existing = objects.find((o) => o.name === def.name);
        if (existing) {
          // redefining an existing name updates it (and says so, since the old definition is gone)
          get().updateInput(existing.id, input);
          get().notify('redefined');
          return def.name;
        }
      }
      const sliders: MObj[] = missingSymbols(input, objects).map((sym) => ({
        id: newId(), name: sym, input: `${sym} = 1`, color: '#3282F6', visible: true, slider: { min: -5, max: 5, step: 0.1 },
      }));
      objects = [...objects, ...sliders];
      const name = def.name ?? freeName(objects, input);
      const isSliderDef = !!def.name && !def.params && /^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(def.body);
      const obj: MObj = {
        id: newId(), name, input: input.trim(), color: nextColor(objects, input), visible: true,
        slider: isSliderDef ? { min: Math.min(-5, +def.body * 2), max: Math.max(5, +def.body * 2), step: 0.1 } : undefined,
        ...opts,
      };
      record({ objects: [...objects, obj] });
      return name;
    },
    updateInput(id, input) {
      const s = get();
      const def = splitDefinition(input);
      const sliders: MObj[] = missingSymbols(input, s.objects.filter((o) => o.id !== id)).map((sym) => ({
        id: newId(), name: sym, input: `${sym} = 1`, color: '#3282F6', visible: true, slider: { min: -5, max: 5, step: 0.1 },
      }));
      record({
        objects: [...sliders, ...s.objects.map((o) => (o.id === id ? { ...o, input: input.trim(), name: def.name ?? o.name } : o))],
      });
    },
    liveUpdate(id, patch) {
      set({ objects: get().objects.map((o) => (o.id === id ? { ...o, ...patch } : o)), dirty: true });
    },
    liveUpdateMany(patches) {
      set({ objects: get().objects.map((o) => (patches[o.id] ? { ...o, ...patches[o.id] } : o)), dirty: true });
    },
    setPlaying(ids) {
      const s = get();
      const playing = ids.filter((id, i) => ids.indexOf(id) === i && s.objects.some((o) => o.id === id && o.slider));
      if (playing.length && !s.playing.length) beginLive();
      set({ playing });
      // the whole animation becomes one undo step, recorded when the last slider stops
      if (!playing.length && s.playing.length) get().commit();
    },
    togglePlay(id) {
      const p = get().playing;
      get().setPlaying(p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
    },
    playAll() { get().setPlaying(get().objects.filter((o) => o.slider).map((o) => o.id)); },
    stopAll() { get().setPlaying([]); },
    addTracePoints(pts) {
      const traces = { ...get().traces };
      for (const [id, p] of Object.entries(pts)) traces[id] = [...(traces[id] ?? []).slice(-4999), p];
      set({ traces });
    },
    clearTrace(id) {
      const traces = { ...get().traces };
      delete traces[id];
      set({ traces });
    },
    setRecording: (recording) => set({ recording }),
    setAutoRotate: (autoRotate) => set({ autoRotate }),
    patchObject(id, patch) {
      record({ objects: get().objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
    },
    patchObjects(ids, patch) {
      record({ objects: get().objects.map((o) => (ids.includes(o.id) ? { ...o, ...patch } : o)) });
    },
    removeObject(id) {
      const s = get();
      const propsIds = s.propsIds?.filter((x) => x !== id) ?? null;
      record({ objects: s.objects.filter((o) => o.id !== id), selectedId: s.selectedId === id ? null : s.selectedId, propsIds: propsIds?.length ? propsIds : null });
    },
    renameObject(id, name) {
      const s = get();
      const o = s.objects.find((x) => x.id === id);
      if (!o || !/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || s.objects.some((x) => x.name === name)) return;
      const def = splitDefinition(o.input);
      const input = def.name ? o.input.replace(/^\s*[A-Za-z][A-Za-z0-9_]*/, name) : o.input;
      // update references in other objects
      const re = new RegExp(`\\b${o.name}\\b`, 'g');
      record({
        objects: s.objects.map((x) => (x.id === id ? { ...x, name, input } : { ...x, input: x.input.replace(re, name) })),
      });
    },
    setCell(ref, raw) {
      const sheet = { ...get().sheet };
      if (raw.trim()) sheet[ref] = raw; else delete sheet[ref];
      record({ sheet });
    },
    setSheet(sheet) { record({ sheet }); },
    commit() {
      // the live state is already applied; just push the pre-drag snapshot captured by beginLive
      const s = get();
      if (liveStart) {
        set({ past: [...s.past.slice(-99), liveStart], future: [], dirty: true });
        liveStart = null;
      }
    },
    undo() {
      const s = get();
      const prev = s.past[s.past.length - 1];
      if (!prev) return;
      set({ ...prev, past: s.past.slice(0, -1), future: [snap(s), ...s.future], dirty: true });
    },
    redo() {
      const s = get();
      const next = s.future[0];
      if (!next) return;
      set({ ...next, future: s.future.slice(1), past: [...s.past, snap(s)], dirty: true });
    },
    load(file, fileName) {
      get().stopAll();
      // files opened by the user were checked by src/io/mthFile.ts (readProject) already; migrating twice changes nothing
      const p = migrateProject(file as unknown as Record<string, unknown>);
      const mode = p.mode;
      set({
        traces: {},
        mode,
        objects: p.objects ?? [],
        sheet: p.sheet,
        view: p.view,
        data: p.data,
        settings: { ...p.settings, lang: get().settings.lang, numerals: get().settings.numerals },
        table: p.table,
        workspaces: Object.fromEntries(Object.entries(p.workspaces ?? {})
          .map(([m, w]) => [m, { ...(w as Workspace), past: [], future: [] }])),
        past: [], future: [], dirty: false, selectedId: null, editingId: null, propsIds: null,
        panel: panelFor(APPS[mode], get().panel),
        fileName: fileName ?? get().fileName,
        homeToken: get().homeToken + 1,
      });
    },
    reset() {
      get().stopAll();
      set({
        traces: {},
        objects: [], sheet: {}, data: undefined, view: { ...DEFAULT_VIEW }, past: [], future: [], dirty: false,
        selectedId: null, editingId: null, propsIds: null, fileName: 'Untitled', table: { ...DEFAULT_TABLE }, workspaces: {},
        homeToken: get().homeToken + 1,
        // a new project starts with the app's own settings, like switching into it does (geometry: a blank sheet)
        settings: { ...get().settings, ...APPS[get().mode].onEnter },
      });
    },
    toFile() {
      const s = get();
      const workspaces = Object.fromEntries(Object.entries(s.workspaces)
        .filter(([, w]) => w.objects.length || Object.keys(w.sheet).length || w.data !== undefined)
        .map(([m, w]) => [m, { objects: w.objects, sheet: w.sheet, view: w.view, table: w.table, ...(w.data !== undefined ? { data: w.data } : {}) }]));
      const { lang: _lang, numerals: _numerals, ...settings } = s.settings;
      return {
        app: 'matharium', version: FILE_VERSION, mode: s.mode, view: s.view, settings, objects: s.objects, sheet: s.sheet, table: s.table,
        ...(s.data !== undefined ? { data: s.data } : {}),
        ...(Object.keys(workspaces).length ? { workspaces } : {}),
      };
    },
    markSaved(fileName) { set({ fileName, dirty: false }); },
  };
});

let liveStart: Snapshot | null = null;
/** Remember the state before a drag / animation so it becomes one undo step. */
export function beginLive() {
  if (!liveStart) liveStart = snap(useStore.getState());
}
