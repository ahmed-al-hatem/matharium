import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { Icon } from '../components/Icons';
// type-only: the store imports this registry, so nothing here may import the store at run time
import type { Panel, Settings, SettingsTab } from '../store/project';
import { migrateSciData } from './scientific/data';
import { migrateProbData } from './probability/data';
import { migrateCasData } from './cas/data';

/**
 * The calculator suite. Everything that differs between apps lives here, so adding an app
 * (steps 6–8) means registering it and adding its texts to i18n.ts: `app.<id>.title`, `.short` and `.desc`.
 */
export const APP_IDS = ['graphing', 'geometry', '3d', 'cas', 'probability', 'scientific'] as const;
export type AppId = (typeof APP_IDS)[number];

/** Keyboard layout an app's MathKeyboard shows; null means the app has no math keyboard. */
export type KeyboardLayout = '2d' | '3d' | 'scientific' | null;

export interface AppDef {
  id: AppId;
  icon: () => JSX.Element;
  /** Side-rail sections, in order (empty: no rail). */
  rail: Panel[];
  /** The section opened on entering the app (null: none). */
  defaultPanel: Panel | null;
  /** false: always open `defaultPanel` on entering, even if the open section exists here too. */
  keepPanel?: boolean;
  /** What fills the main area. Lazy, so the registry never loads components (and the store) eagerly. */
  Main: LazyExoticComponent<ComponentType>;
  keyboard: KeyboardLayout;
  /** The app draws a graph view: image, video and worksheet export are offered. */
  graphics: boolean;
  /** Settings tabs this app offers ('general' always first). */
  settings: SettingsTab[];
  /** Settings applied on entering the app. */
  onEnter?: Partial<Settings>;
  /** false: the switcher marks the app "Soon" (an app registered before it is built). */
  ready: boolean;
  /**
   * The app's own saved state (`data` in its workspace) from any file version; return undefined to drop it.
   * Apps without own state leave this out, and their data is dropped on load.
   */
  migrateData?(raw: unknown): unknown;
}

/** A dynamic import that tries again a few times, so a dropped connection does not leave the app blank. */
export function retryImport<T>(load: () => Promise<T>, tries = 3, wait = 400): Promise<T> {
  return load().catch((e) => {
    if (tries <= 1) throw e;
    return new Promise<T>((ok, fail) => setTimeout(() => retryImport(load, tries - 1, wait * 2).then(ok, fail), wait));
  });
}

const loadStage = () => retryImport(() => import('../components/Stage')).then((m) => ({ default: m.Stage }));
const Stage = lazy(loadStage);
const ScientificApp = lazy(() => retryImport(() => import('./scientific/ScientificApp')).then((m) => ({ default: m.ScientificApp })));
const Probability = lazy(() => retryImport(() => import('./probability/ProbabilityApp')).then((m) => ({ default: m.ProbabilityApp })));
// the CAS engine (nerdamer) lives in the CAS worker chunk only, so no other app loads it
const CasApp = lazy(() => retryImport(() => import('./cas/CasApp')).then((m) => ({ default: m.CasApp })));

/** Start fetching the graph view right away (it is what most apps show), in parallel with the first render. */
export const preloadMain = () => { void loadStage().catch(() => { /* the error boundary reports it */ }); };

const PANELS_2D: Panel[] = ['algebra', 'tools', 'table', 'spreadsheet'];

export const APPS: Record<AppId, AppDef> = {
  graphing: {
    id: 'graphing', icon: Icon.graph, rail: PANELS_2D, defaultPanel: 'algebra', Main: Stage, keyboard: '2d', graphics: true,
    settings: ['general', 'graphics'], onEnter: { grid: true, axes: true }, ready: true,
  },
  geometry: {
    id: 'geometry', icon: Icon.geometry, rail: PANELS_2D, defaultPanel: 'tools', keepPanel: false, Main: Stage, keyboard: '2d', graphics: true,
    settings: ['general', 'graphics'], onEnter: { grid: false, axes: false }, ready: true,
  },
  '3d': {
    id: '3d', icon: Icon.cube, rail: ['algebra', 'tools'], defaultPanel: 'algebra', Main: Stage, keyboard: '3d', graphics: true,
    settings: ['general', 'graphics', '3d'], ready: true,
  },
  cas: {
    id: 'cas', icon: Icon.cas, rail: [], defaultPanel: null, Main: CasApp, keyboard: '2d', graphics: false,
    settings: ['general', 'graphics'], ready: true, migrateData: migrateCasData,
  },
  probability: {
    id: 'probability', icon: Icon.probability, rail: [], defaultPanel: null, Main: Probability, keyboard: null, graphics: false,
    settings: ['general'], ready: true, migrateData: migrateProbData,
  },
  scientific: {
    id: 'scientific', icon: Icon.scientific, rail: [], defaultPanel: null, Main: ScientificApp, keyboard: 'scientific', graphics: false,
    settings: ['general'], ready: true, migrateData: migrateSciData,
  },
};

/** The apps in switcher order. */
export const appList: AppDef[] = APP_IDS.map((id) => APPS[id]);

export const isAppId = (x: unknown): x is AppId => typeof x === 'string' && (APP_IDS as readonly string[]).includes(x);

/** The section to show after entering `app`: the open one if the app has it too, else the app's default. */
export function panelFor(app: AppDef, current: Panel | null): Panel | null {
  if (app.keepPanel !== false && current && app.rail.includes(current)) return current;
  return app.defaultPanel;
}
