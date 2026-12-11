import { describe, expect, it } from 'vitest';
import { migrateCasData } from './data';

describe('migrateCasData', () => {
  it('keeps valid rows', () => {
    const d = migrateCasData({ rows: [{ id: 'a', input: 'x^2', approx: true, show: true, color: '#e05d5d' }] });
    expect(d).toEqual({ rows: [{ id: 'a', input: 'x^2', approx: true, show: true, color: '#e05d5d' }] });
  });

  it('drops what it does not understand', () => {
    expect(migrateCasData(null)).toBeUndefined();
    expect(migrateCasData({ rows: 'x' })).toBeUndefined();
    expect(migrateCasData([1, 2])).toBeUndefined();
    const d = migrateCasData({ rows: [{ input: 3 }, 'x', { id: 'a', input: 'x', show: 'yes', color: 'red', approx: 1 }] })!;
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]).toEqual({ id: 'a', input: 'x' });
  });

  it('replaces duplicate or missing ids and never returns no rows', () => {
    const d = migrateCasData({ rows: [{ id: 'a', input: '1' }, { id: 'a', input: '2' }, { input: '3' }] })!;
    expect(new Set(d.rows.map((r) => r.id)).size).toBe(3);
    expect(migrateCasData({ rows: [] })!.rows).toEqual([{ id: expect.any(String), input: '' }]);
  });
});
