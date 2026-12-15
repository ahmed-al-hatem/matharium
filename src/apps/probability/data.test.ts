import { describe, expect, it } from 'vitest';
import { DEFAULT_DATA, migrateProbData } from './data';
import { FILE_VERSION, useStore, type ProjectFile } from '../../store/project';
import { APPS } from '../registry';

describe('probability app data', () => {
  it('missing or broken data gives the defaults', () => {
    for (const raw of [undefined, null, 3, 'x', [], {}]) expect(migrateProbData(raw)).toEqual(DEFAULT_DATA);
  });

  it('another app\'s data, or a stats state missing its lists, still gives a complete state', () => {
    const sci = { rows: [{ id: 'a', input: '1+1' }], table: { fn: '', start: 0, step: 1, count: 10 }, stats: { xs: '', ys: '' } };
    const fromSci = migrateProbData(sci);
    expect(fromSci.stats).toEqual(DEFAULT_DATA.stats);
    const partial = migrateProbData({ tab: 'stats', stats: { proc: 'chi2Gof' } });
    expect(partial.tab).toBe('stats');
    expect(partial.stats.proc).toBe('chi2Gof');
    expect(partial.stats.observed).toEqual(DEFAULT_DATA.stats.observed);
    expect(partial.stats.expected).toEqual(DEFAULT_DATA.stats.expected);
  });

  it('keeps valid saved state', () => {
    const saved = {
      v: 1, tab: 'stats', digits: 6,
      dist: { id: 'binomial', params: { binomial: [20, 0.3], normal: [1, 2] }, mode: 'interval', a: 2, b: 7, cumulative: true, overlay: true },
      stats: { proc: 'chi2Ind', alt: 'gt', level: 0.99, pooled: true, values: { mean: 3 }, table: [[1, 2], [3, 4]], observed: [5, 6, 7], expected: [1, 1, 1] },
    };
    const d = migrateProbData(JSON.parse(JSON.stringify(saved)));
    expect(d.tab).toBe('stats');
    expect(d.digits).toBe(6);
    expect(d.dist).toEqual(saved.dist);
    expect(d.stats.proc).toBe('chi2Ind');
    expect(d.stats.values.mean).toBe(3);
    expect(d.stats.values.n).toBe(DEFAULT_DATA.stats.values.n);
    expect(d.stats.table).toEqual([[1, 2], [3, 4]]);
    expect(d.stats.observed).toEqual([5, 6, 7]);
  });

  it('drops what this version does not know', () => {
    const d = migrateProbData({
      tab: 'other', digits: 99,
      dist: { id: 'zeta', params: { zeta: [1], normal: [0], binomial: [10, 'p'] }, mode: 'both', a: 'x', b: null },
      stats: { proc: 'anova', alt: '≠', level: 2, values: { evil: 1, n: Infinity }, table: [[1, 2], [3]], observed: [1, 2], expected: [1] },
    });
    expect(d.tab).toBe('dist');
    expect(d.digits).toBe(12);
    expect(d.dist.id).toBe('normal');
    expect(d.dist.params).toEqual({});
    expect(d.dist.mode).toBe('left');
    expect([d.dist.a, d.dist.b]).toEqual([DEFAULT_DATA.dist.a, DEFAULT_DATA.dist.b]);
    expect(d.stats.proc).toBe('zMean1');
    expect(d.stats.alt).toBe('ne');
    expect(d.stats.level).toBe(0.95);
    expect(d.stats.values).toEqual(DEFAULT_DATA.stats.values);
    expect(d.stats.table).toEqual(DEFAULT_DATA.stats.table);
    expect(d.stats.observed).toEqual(DEFAULT_DATA.stats.observed);
  });
});

describe('saved with the project (file v6, no version bump)', () => {
  it('the registry entry reads it back', () => expect(APPS.probability.migrateData).toBe(migrateProbData));

  it('a file keeps the probability workspace data, in and out', () => {
    const data = { ...DEFAULT_DATA, tab: 'stats' as const, digits: 6 };
    const file = {
      app: 'matharium', version: 6, mode: 'graphing', view: { ox: 0, oy: 0, sx: 50, sy: 50 }, settings: {}, objects: [], sheet: {},
      table: { ids: [], start: -5, end: 5, step: 1 },
      workspaces: { probability: { objects: [], sheet: {}, view: { ox: 0, oy: 0, sx: 50, sy: 50 }, table: { ids: [], start: -5, end: 5, step: 1 }, data: { ...data, junk: 1 } } },
    } as unknown as ProjectFile;
    const st = useStore.getState();
    st.load(file);
    st.setMode('probability');
    expect(useStore.getState().data).toEqual(data);
    const out = useStore.getState().toFile();
    expect(out.version).toBe(FILE_VERSION);
    expect(out.mode).toBe('probability');
    expect(out.data).toEqual(data);
    useStore.getState().setMode('graphing');
    expect(useStore.getState().toFile().workspaces?.probability?.data).toEqual(data);
  });
});
