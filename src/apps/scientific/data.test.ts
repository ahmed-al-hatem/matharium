import { beforeEach, describe, expect, it } from 'vitest';
import { FILE_VERSION, useStore, type ProjectFile } from '../../store/project';
import type { SciData } from './data';

const st = () => useStore.getState();
const history: SciData = {
  rows: [{ id: 'a', input: 'a = 5' }, { id: 'b', input: 'ans * 2', approx: true }],
  table: { fn: 'x^2', start: -2, step: 0.5, count: 5 },
  stats: { xs: '1, 2, 3', ys: '' },
};

beforeEach(() => {
  st().load({ app: 'matharium', version: FILE_VERSION, mode: 'graphing' } as ProjectFile, 'Untitled');
});

describe('scientific history in project files', () => {
  it('is saved in the workspace and reopened without a version bump', () => {
    st().setMode('scientific');
    st().setData(history);
    st().setMode('graphing');
    const file = JSON.parse(JSON.stringify(st().toFile())) as ProjectFile;
    expect(file.version).toBe(FILE_VERSION);
    expect(file.workspaces?.scientific?.data).toEqual(history);

    st().load(file, 'x.mth');
    st().setMode('scientific');
    expect(st().data).toEqual(history);
  });

  it('cleans up damaged history when a file is opened', () => {
    st().load({
      app: 'matharium', version: 6, mode: 'scientific', view: { ox: 0, oy: 0, sx: 50, sy: 50 },
      data: { rows: [{ id: 'a', input: '2^10' }, { input: 3 }], table: 'x' },
    } as unknown as ProjectFile, 'x.mth');
    const d = st().data as SciData;
    expect(d.rows).toEqual([{ id: 'a', input: '2^10' }]);
    expect(d.table.step).toBe(1);
  });
});
