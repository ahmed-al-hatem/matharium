/**
 * Default view and settings, the colour palette, the label rule and the names new objects get: plain values with no dependency on the store, React or the app
 * registry, so the 2D renderer and code outside the app (the MCP server in mcp/) can use them. project.ts re-exports them.
 */
import { categorize } from '../math/parser';
import type { MObj } from '../math/types';
import type { Mode, Settings, View } from './project';

export const PALETTE = ['#E45B45', '#6DC4AA', '#E1B549', '#3282F6'];
export const EXTRA_COLORS = ['#DCDCDC', '#B07CE8', '#E87CB0', '#8FCB5A'];

export const DEFAULT_VIEW: View = { ox: 0, oy: 0, sx: 50, sy: 50 };

export const DEFAULT_SETTINGS: Settings = {
  grid: true, axes: true, snap: true, axisLabels: { x: 'x', y: 'y' }, gridType: 'majorMinor',
  labels: 'auto', digits: 4, sigFigs: false, angle: 'rad', fontSize: 14, exact: true, showAux: false,
  axes3d: true, plane3d: true, grid3d: true, range3d: 6, projection: 'perspective', lang: 'en', numerals: 'latin',
};

/** Whether an object shows its label when it has no explicit choice of its own. */
export function labelDefault(s: Pick<Settings, 'labels'>, mode: Mode, isPoint: boolean) {
  switch (s.labels) {
    case 'all': return true;
    case 'none': return false;
    case 'points': return isPoint;
    default: return mode === 'geometry' || isPoint;
  }
}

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

/** The colour a new object gets: blue for points and numbers, then the palette in turn. */
export function nextColor(objects: MObj[], input: string) {
  const cat = categorize(input);
  if (cat === 'point' || cat === 'number') return '#3282F6';
  if (cat === 'label') return '#DCDCDC';
  const n = objects.filter((o) => !['point', 'number'].includes(categorize(o.input))).length;
  return PALETTE[n % PALETTE.length];
}
