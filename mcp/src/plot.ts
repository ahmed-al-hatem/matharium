/**
 * The plot tool's work, in the worker thread: Graphing inputs evaluated by the app's engine, drawn by the app's
 * 2D renderer into SVG (the same path as File > Export SVG), and a link that opens the same graph in Matharium.
 */
import { evaluateAll, missingSymbols } from '../../src/math/engine';
import { splitDefinition } from '../../src/math/parser';
import { displayIn, shown, type MObj, type Resolved } from '../../src/math/types';
import type { AngleUnit } from '../../src/math/compile';
import { draw } from '../../src/graph2d/renderer';
import { SvgCtx } from '../../src/graph2d/svgctx';
import { fitView } from '../../src/graph2d/viewport';
import { DEFAULT_SETTINGS, freeName, nextColor } from '../../src/store/defaults';
import type { Settings, View } from '../../src/store/project';
import { engineErrorString } from '../../src/i18n/engineErrors';
import { translate } from '../../src/i18n/strings';
import type { Lang } from './engine';

/** The project file version the link carries (ProjectFile.version, schema/mth-v7.schema.json). */
export const LINK_FILE_VERSION = 7;
export const APP_URL = 'https://matharium.ahmadhatem.dev/';

export interface PlotArgs {
  objects: string[];
  xmin?: number; xmax?: number; ymin?: number; ymax?: number;
  width?: number; height?: number;
  theme?: 'light' | 'dark';
  angle?: AngleUnit;
  digits?: number;
  lang?: Lang;
  /** A table of the functions' values for x = start, start + step, … end. */
  table?: { start: number; end: number; step: number };
}

export interface PlotObject {
  name: string;
  input: string;
  /** What the engine made of it: function, point, line, circle, number, … */
  type?: string;
  /** The value line the Graphing app shows (e.g. "= 2.83", "x = ±2"). */
  value?: string;
  exact?: string;
  error?: string;
  /** Added because the inputs used this name without defining it (a slider set to 1, as in the app). */
  slider?: boolean;
}

export interface PlotOut {
  svg: string;
  /** Opens the same graph in Matharium. */
  link: string;
  view: { xmin: number; xmax: number; ymin: number; ymax: number };
  objects: PlotObject[];
  table?: { columns: string[]; rows: (number | null)[][] };
}

const DEFAULT_SPAN = 20;
const MAX_TABLE_ROWS = 201;

/** The objects the app would create for these inputs, in order: names, colours and sliders for undefined names. */
export function buildObjects(inputs: string[]): { objects: MObj[]; sliders: Set<string> } {
  let objects: MObj[] = [];
  const sliders = new Set<string>();
  inputs.forEach((raw, i) => {
    const input = raw.trim();
    if (!input) return;
    const add: MObj[] = missingSymbols(input, objects).map((sym) => {
      sliders.add(sym);
      return { id: `s${sliders.size}`, name: sym, input: `${sym} = 1`, color: '#3282F6', visible: true, slider: { min: -5, max: 5, step: 0.1 } };
    });
    objects = [...objects, ...add];
    const name = splitDefinition(input).name ?? freeName(objects, input);
    objects = [...objects, { id: `o${i + 1}`, name, input, color: nextColor(objects, input), visible: true }];
  });
  return { objects, sliders };
}

function viewFor(a: PlotArgs, items: Resolved[], W: number, H: number): View {
  const { xmin, xmax, ymin, ymax } = a;
  if (xmin !== undefined && xmax !== undefined && xmax > xmin) {
    const sx = W / (xmax - xmin);
    const hasY = ymin !== undefined && ymax !== undefined && ymax > ymin;
    const sy = hasY ? H / (ymax! - ymin!) : sx;
    return { ox: (xmin + xmax) / 2, oy: hasY ? (ymin! + ymax!) / 2 : 0, sx, sy };
  }
  const base: View = { ox: 0, oy: 0, sx: W / DEFAULT_SPAN, sy: W / DEFAULT_SPAN };
  const values = items.filter(shown).flatMap((r) => (r.value ? [r.value] : []));
  const fit = fitView(values, base, W, H);
  // a fit of a single point (or none) keeps the default scale, centred on what there is
  return fit && Number.isFinite(fit.sx) && fit.sx < base.sx * 50 ? fit : { ...base, ox: fit?.ox ?? 0, oy: fit?.oy ?? 0 };
}

/** The project file a link carries: the Graphing app with these objects and this view. */
export function linkFor(objects: MObj[], view: View, settings: Settings, tableIds: string[], table?: PlotArgs['table']): string {
  const { lang: _lang, numerals: _numerals, ...fileSettings } = settings;
  const file = {
    app: 'matharium', version: LINK_FILE_VERSION, mode: 'graphing', view, settings: fileSettings, objects, sheet: {},
    table: { ids: tableIds, start: table?.start ?? -5, end: table?.end ?? 5, step: table?.step ?? 1 },
  };
  // the app reads it with decodeURIComponent(escape(atob(…))): base64 of the UTF-8 JSON
  return `${APP_URL}#p=${Buffer.from(JSON.stringify(file), 'utf8').toString('base64')}`;
}

export function runPlot(a: PlotArgs): PlotOut {
  const lang = a.lang ?? 'en';
  const W = Math.round(a.width ?? 640), H = Math.round(a.height ?? 480);
  const digits = a.digits ?? DEFAULT_SETTINGS.digits;
  const settings: Settings = { ...DEFAULT_SETTINGS, angle: a.angle ?? 'rad', digits, lang, numerals: 'latin' };
  const { objects, sliders } = buildObjects(a.objects);
  const items = evaluateAll(objects, digits, {}, { angle: settings.angle });
  const view = viewFor(a, items, W, H);

  const svg = new SvgCtx(W, H);
  draw(svg, items, { W, H, view, settings, selectedId: null, mode: 'graphing', light: a.theme !== 'dark' });

  const t = (key: string) => translate(lang, key);
  const out: PlotObject[] = items.map((r) => {
    const o: PlotObject = { name: r.obj.name, input: r.obj.input };
    if (r.value) o.type = r.value.type;
    const err = r.err || r.error ? engineErrorString(r.err, r.error ?? '', lang) : undefined;
    if (err) o.error = err;
    else {
      const value = displayIn(r, t);
      if (value) o.value = value;
      if (r.exact) o.exact = r.exact;
    }
    if (sliders.has(r.obj.name)) o.slider = true;
    return o;
  });

  const fns = items.filter((r) => r.value?.type === 'function' && !sliders.has(r.obj.name));
  let table: PlotOut['table'];
  if (a.table && a.table.step > 0 && a.table.end >= a.table.start && fns.length) {
    const rows: (number | null)[][] = [];
    for (let i = 0; i < MAX_TABLE_ROWS; i++) {
      const x = +(a.table.start + i * a.table.step).toFixed(10);
      if (x > a.table.end + 1e-9) break;
      rows.push([x, ...fns.map((r) => {
        const y = (r.value as { f: (x: number) => number }).f(x);
        return Number.isFinite(y) ? +y.toFixed(digits) : null;
      })]);
    }
    table = { columns: ['x', ...fns.map((r) => `${r.obj.name}(x)`)], rows };
  }

  const half = { x: W / view.sx / 2, y: H / view.sy / 2 };
  return {
    svg: svg.toString(),
    link: linkFor(objects, view, settings, fns.map((r) => r.obj.id), a.table),
    view: { xmin: view.ox - half.x, xmax: view.ox + half.x, ymin: view.oy - half.y, ymax: view.oy + half.y },
    objects: out,
    table,
  };
}
