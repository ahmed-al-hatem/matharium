import type { Step } from './steps';
import type { EngineErr } from './errors';

export interface Vec2 { x: number; y: number }
export interface Vec3 { x: number; y: number; z: number }

export type Fn1 = (x: number) => number;
export type Fn2 = (x: number, y: number) => number;
export type Fn3 = (x: number, y: number, z: number) => number;
export type RelOp = '=' | '<' | '>' | '<=' | '>=';

/** A user object as stored in the project file. Everything is derived from `input`. */
export interface MObj {
  id: string;
  name: string;
  input: string;
  color: string;
  visible: boolean;
  showLabel?: boolean;
  lineWidth?: number;
  slider?: { min: number; max: number; step: number; speed?: number; mode?: AnimMode };
  /** cannot be dragged on the graph (or moved with its slider) */
  fixed?: boolean;
  /** leave a trace of the point's positions while it moves */
  trace?: boolean;
  /** Value line shown as a decimal (true) or exact (false); unset follows Settings.exact. */
  approx?: boolean;
  /** Text shown as the label when labelMode is 'caption'. */
  caption?: string;
  /** What the label says; unset is the name. */
  labelMode?: LabelText;
  /** Hidden from the algebra list (unless Settings.showAux). */
  auxiliary?: boolean;
  /** Fill opacity 0–1 of shaded objects (circles, polygons, regions, surfaces); unset keeps each type's default. */
  opacity?: number;
  lineStyle?: LineStyle;
  pointStyle?: PointStyle;
  /** Point radius in pixels; unset is 5 for free points and 4.2 for others. */
  pointSize?: number;
  /** How a line's equation is written; unset is explicit (y = mx + b). */
  eqForm?: EqForm;
  /** Rounding for this object's value line; unset follows Settings.digits. */
  digits?: number;
  /** Condition such as `a > 2`; the object is drawn only while it is true. */
  showIf?: string;
  /** Drawing layer 0–9; higher layers are drawn on top. */
  layer?: number;
}

export const LABEL_TEXTS = ['name', 'nameValue', 'value', 'caption'] as const;
export type LabelText = (typeof LABEL_TEXTS)[number];
export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];
export const POINT_STYLES = ['dot', 'ring', 'cross', 'square', 'diamond'] as const;
export type PointStyle = (typeof POINT_STYLES)[number];
export const EQ_FORMS = ['implicit', 'explicit', 'parametric'] as const;
export type EqForm = (typeof EQ_FORMS)[number];

/** How an animated slider moves: back and forth, increasing and wrapping around, or once up to max. */
export type AnimMode = 'oscillate' | 'increase' | 'once';

export type Value =
  | { type: 'function'; f: Fn1; param: string; tex: string; node?: unknown; ineq?: RelOp }
  | { type: 'implicit'; F: Fn2; op: RelOp }
  /** `on`: a point constrained to an object at parameter t (see geometry.pointAt); `src` is the object's input text. */
  | { type: 'point'; p: Vec2; free: boolean; on?: { src: string; target: Value; t: number } }
  | { type: 'points'; pts: Vec2[] }
  | { type: 'segment'; a: Vec2; b: Vec2 }
  | { type: 'line'; a: Vec2; b: Vec2 }
  | { type: 'ray'; a: Vec2; b: Vec2 }
  | { type: 'vector'; a: Vec2; b: Vec2 }
  | { type: 'circle'; c: Vec2; r: number }
  | { type: 'polygon'; pts: Vec2[] }
  | { type: 'angle'; a: Vec2; b: Vec2; c: Vec2; value: number }
  | { type: 'number'; value: number; slider?: boolean }
  | { type: 'curve'; fx: Fn1; fy: Fn1; t0: number; t1: number }
  | { type: 'integral'; f: Fn1; a: number; b: number; value: number }
  | { type: 'text'; text: string; pts?: Vec2[] }
  /** an annotation; `p` is in world units, or in pixels from the graph's top-left when `screen` */
  | { type: 'label'; text: string; p: Vec2; screen: boolean }
  | { type: 'stroke'; pts: Vec2[]; arrow: boolean }
  | { type: 'numbers'; values: number[] }
  | { type: 'riemann'; f: Fn1; a: number; b: number; n: number; rule: 'left' | 'right' | 'mid' | 'trap'; value: number }
  | { type: 'between'; f: Fn1; g: Fn1; a: number; b: number; value: number }
  | { type: 'slopefield'; F: Fn2 }
  | { type: 'bars'; bars: { x0: number; x1: number; h: number; hi?: boolean }[]; value?: number }
  | { type: 'boxplot'; s: [number, number, number, number, number]; y: number }
  /** a path through sample points; non-finite points break it */
  | { type: 'polyline'; pts: Vec2[] }
  | { type: 'surface'; f: Fn2 }
  | { type: 'implicit3d'; F: Fn3 }
  | { type: 'point3d'; p: Vec3 }
  | { type: 'points3d'; pts: Vec3[] }
  | { type: 'curve3d'; fx: Fn1; fy: Fn1; fz: Fn1; t0: number; t1: number }
  | { type: 'psurface'; fx: Fn2; fy: Fn2; fz: Fn2; u0: number; u1: number; v0: number; v1: number }
  | { type: 'sphere'; c: Vec3; r: number }
  | { type: 'vector3d'; a: Vec3; b: Vec3 };

/** A value line the UI translates: an i18n key and the text for its {placeholders}. */
export interface DisplayKey { key: string; args?: Record<string, string> }

export interface Resolved {
  obj: MObj;
  value?: Value;
  error?: string;
  /** The error as a code with arguments and a hint, for the translated text (src/i18n/engineErrors.ts) */
  err?: EngineErr;
  /** LaTeX for the definition row */
  tex: string;
  /** Human readable value line (e.g. "= 2.83", "x = ±2") */
  display?: string;
  /** When set, the UI shows this translated text instead of `display` (which keeps the English wording) */
  displayKey?: DisplayKey;
  /** Exact form of `display` (fractions, √, π); undefined when it would read the same */
  exact?: string;
  /** Worked solution (Solve, Derivative, Factor), built on first call; null when no steps apply */
  steps?: () => Step[] | null;
  /** Show the steps expanded (the Steps command) */
  stepsOpen?: boolean;
  /**
   * A definite integral cut off by the time limit: the key that computePrecise (src/math/preciseIntegral.ts)
   * takes to compute it again with a longer limit ("Compute more precisely")
   */
  retry?: string;
  /** symbols that were undefined (used to auto-create sliders) */
  missing?: string[];
  /** obj.showIf is false right now */
  hidden?: boolean;
  /** obj.showIf could not be evaluated (the object stays shown) */
  showIfError?: string;
  showIfErr?: EngineErr;
}

/** The value line in the UI language: `text` (display or its exact form) unless the row has a translated message. */
export function displayIn(r: Pick<Resolved, 'display' | 'displayKey'>, t: (key: string) => string, text = r.display): string | undefined {
  const k = r.displayKey;
  if (!k) return text;
  return t(k.key).replace(/\{(\w+)\}/g, (m, name: string) => k.args?.[name] ?? m);
}

/** Whether an object is drawn: visible and its show-if condition holds. */
export const shown = (r: Resolved) => r.obj.visible && !r.hidden;

/** The text of an object's label on the graph. */
export function labelText(r: Resolved): string {
  const { obj } = r;
  const v = r.value, n = (x: number) => String(+x.toFixed(4));
  // free points, sliders and functions have no value line of their own: use their coordinates, number or definition
  const value = r.display?.replace(/^=\s*/, '')
    ?? (v?.type === 'point' ? `(${n(v.p.x)}, ${n(v.p.y)})` : v?.type === 'number' ? n(v.value)
      : obj.input.replace(/^\s*[A-Za-z]\w*(\([^)]*\))?\s*=\s*/, ''));
  switch (obj.labelMode) {
    case 'caption': return obj.caption || obj.name;
    case 'value': return value || obj.name;
    // an equation already has its own "=": g: y = 2x + 1
    case 'nameValue': {
      if (!value) return obj.name;
      if (value.includes('=')) return `${obj.name}: ${value}`;
      // a function reads f(x) = …
      const head = v?.type === 'function' ? /^\s*([A-Za-z]\w*\([^)]*\))\s*=/.exec(obj.input)?.[1] ?? `${obj.name}(${v.param})` : obj.name;
      return `${head} = ${value}`;
    }
    default: return obj.name;
  }
}

export const is3DOnly = (v?: Value) =>
  !!v && ['surface', 'implicit3d', 'point3d', 'points3d', 'curve3d', 'psurface', 'sphere', 'vector3d'].includes(v.type);
