import { describe, expect, it } from 'vitest';
import { evaluateRows, exportCsv, exportText, tableValues, type EvalOpts } from './calc';
import { stats1, stats2 } from './stats2';
import { migrateSciData } from './data';

const run = (inputs: string[], opts: EvalOpts = {}) => evaluateRows(inputs.map((input) => ({ input })), opts).results;
const one = (input: string, opts: EvalOpts = {}) => run([input], opts)[0];
const stat = (lines: { id: string; value: number }[], id: string) => lines.find((l) => l.id === id)!.value;

describe('scientific calculator: acceptance', () => {
  it('2^10 gives 1024', () => {
    const r = one('2^10');
    expect(r.value).toBe(1024);
    expect(r.display).toBe('1024');
    expect(r.exact).toBeUndefined();
  });
  it('1/3 + 1/6 gives 1/2 exactly and 0.5 as a decimal', () => {
    const r = one('1/3 + 1/6');
    expect(r.exact).toBe('1/2');
    expect(r.display).toBe('0.5');
  });
  it('sin(30) in degrees gives 1/2', () => {
    const r = one('sin(30)', { angle: 'deg' });
    expect(r.value).toBe(0.5);
    expect(r.exact).toBe('1/2');
    expect(one('sin(30°)', { angle: 'deg' }).value).toBe(0.5);
    expect(one('sin(30°)', { angle: 'rad' }).value).toBeCloseTo(0.5, 12);
  });
  it('5! gives 120 exactly', () => {
    expect(one('5!').value).toBe(120);
    expect(one('20!').value).toBe(2432902008176640000);
  });
  it('nCr(5, 2) gives 10 and nPr(5, 2) gives 20', () => {
    expect(one('nCr(5, 2)').value).toBe(10);
    expect(one('nPr(5, 2)').value).toBe(20);
    expect(one('nCr(52, 5)').value).toBe(2598960);
  });
  it('ans * 2 uses the previous row', () => {
    const r = run(['7', 'ans * 2', 'ans + 1']);
    expect(r.map((x) => x.value)).toEqual([7, 14, 15]);
  });
});

describe('scientific calculator: rows', () => {
  it('variables are used by later rows and may be redefined', () => {
    const r = run(['a = 5', 'a * 2', 'a = 6', 'a * 2']);
    expect(r.map((x) => x.value)).toEqual([5, 10, 6, 12]);
    expect(r[0].name).toBe('a');
  });
  it('editing an earlier row changes the rows after it', () => {
    expect(run(['a = 5', 'a + ans'])[1].value).toBe(10);
    expect(run(['a = 7', 'a + ans'])[1].value).toBe(14);
  });
  it('an error does not break later rows; ans keeps the last good value', () => {
    const r = run(['3', 'b + 1', 'ans * 2']);
    expect(r[1]).toMatchObject({ kind: 'error', errCode: 'undef', symbol: 'b' });
    expect(r[2].value).toBe(6);
  });
  it('ans on the first row is an error', () => {
    expect(one('ans + 1').errCode).toBe('noAns');
  });
  it('empty rows are skipped', () => {
    const r = run(['4', '', 'ans^2']);
    expect(r[1].kind).toBe('empty');
    expect(r[2].value).toBe(16);
  });
  it('functions can be defined and called', () => {
    const r = run(['f(x) = x^2 + 1', 'f(3)']);
    expect(r[0].kind).toBe('function');
    expect(r[1].value).toBe(10);
  });
  it('keyboard spellings work', () => {
    expect(one('√16').value).toBe(4);
    expect(one('√sin(90)', { angle: 'deg' }).value).toBe(1);
    expect(run(['a = 9', '√a + √(16)'])[1].value).toBe(7);
    expect(one('2⁻¹').value).toBe(0.5);
    expect(one('log₁₀(1000)').value).toBeCloseTo(3, 12);
    expect(one('|−3|').value).toBe(3);
    expect(one('nthRoot(27, 3)').value).toBeCloseTo(3, 12);
    expect(one('17 mod 5').value).toBe(2);
    expect(one('π').exact).toBe('π');
    expect(one('ln(e)').value).toBe(1);
  });
  it('inverse and hyperbolic functions follow the angle unit', () => {
    expect(one('asin(0.5)', { angle: 'deg' }).value).toBeCloseTo(30, 10);
    expect(one('asin(1)', { angle: 'rad' }).exact).toBe('π/2');
    expect(one('sinh(0)').value).toBe(0);
    expect(one('atanh(0)').value).toBe(0);
  });
  it('a real-number error for √(−1)', () => {
    expect(one('sqrt(-1)').errCode).toBe('nan');
  });
  it('pi cannot be redefined', () => {
    expect(one('pi = 3').errCode).toBe('reserved');
  });
  it('random numbers are replayed from the row', () => {
    const first = evaluateRows([{ input: 'random()' }]).results[0];
    expect(first.rnd).toHaveLength(1);
    const again = evaluateRows([{ input: 'random()', rnd: first.rnd }]).results[0];
    expect(again.value).toBe(first.value);
    const d = evaluateRows([{ input: 'randInt(1, 6)', rnd: [0.999] }]).results[0];
    expect(d.value).toBe(6);
  });
  it('decimal places follow the options', () => {
    expect(one('1/3', { digits: 2 }).display).toBe('0.33');
    expect(one('1/3', { digits: 2 }).exact).toBe('1/3');
  });
});

describe('scientific calculator: lists and statistics', () => {
  it('lists and list variables', () => {
    const r = run(['L = {1, 2, 3, 4}', 'Mean(L)', 'ans * 2']);
    expect(r[0].kind).toBe('list');
    expect(r[0].display).toBe('{1, 2, 3, 4}');
    expect(r[1].value).toBe(2.5);
    expect(r[2].value).toBe(5);
  });
  it('commands in any case, with numbers as arguments', () => {
    expect(one('median(3, 1, 2)').value).toBe(2);
    expect(one('Sum({1, 2, 3})').value).toBe(6);
    expect(one('SampleSD({2, 4, 4, 4, 5, 5, 7, 9})').value).toBeCloseTo(2.13809, 5);
    expect(one('SD({2, 4, 4, 4, 5, 5, 7, 9})').value).toBe(2);
  });
  it('Stats1 summarises one list', () => {
    const r = one('Stats1({2, 4, 4, 4, 5, 5, 7, 9})');
    expect(r.kind).toBe('stats');
    expect(stat(r.lines!, 'n')).toBe(8);
    expect(stat(r.lines!, 'meanX')).toBe(5);
    expect(stat(r.lines!, 'sdX')).toBe(2);
    expect(stat(r.lines!, 'sumX2')).toBe(232);
  });
  it('Stats2 gives the regression line', () => {
    const lines = stats2([1, 2, 3, 4], [3, 5, 7, 9]);
    expect(stat(lines, 'a')).toBeCloseTo(1, 12);
    expect(stat(lines, 'b')).toBeCloseTo(2, 12);
    expect(stat(lines, 'r')).toBeCloseTo(1, 12);
    expect(stat(lines, 'sumXY')).toBe(70);
    expect(() => stats2([1, 2], [1])).toThrow();
    expect(one('Stats2({1, 2, 3}, {2, 4, 6})').kind).toBe('stats');
  });
  it('Stats1 quartiles match the shared five-number summary', () => {
    const lines = stats1([1, 2, 3, 4, 5, 6, 7]);
    expect([stat(lines, 'q1'), stat(lines, 'median'), stat(lines, 'q3')]).toEqual([2, 4, 6]);
  });
});

describe('scientific calculator: table and export', () => {
  it('a value table with start and step', () => {
    const t = tableValues('x^2', -1, 0.5, 5);
    expect(t.map((r) => r.x)).toEqual([-1, -0.5, 0, 0.5, 1]);
    expect(t.map((r) => r.y)).toEqual([1, 0.25, 0, 0.25, 1]);
  });
  it('uses functions from the rows and the angle unit', () => {
    const { scope } = evaluateRows([{ input: 'g(x) = 2x + 1' }]);
    expect(tableValues('g', 0, 1, 3, scope).map((r) => r.y)).toEqual([1, 3, 5]);
    expect(tableValues('y = sin(x)', 0, 30, 2, {}, 'deg')[1].y).toBe(0.5);
  });
  it('a zero step is an error', () => {
    expect(() => tableValues('x', 0, 0, 3)).toThrow();
  });
  it('exports text and CSV', () => {
    const rows = [{ input: '1/3 + 1/6', result: '1/2' }, { input: 'a = "x, y"', result: '' }];
    expect(exportText(rows)).toBe('1) 1/3 + 1/6  →  1/2\n2) a = "x, y"\n');
    expect(exportCsv(rows)).toBe('#,input,result\r\n1,1/3 + 1/6,1/2\r\n2,"a = ""x, y""",\r\n');
  });
});

describe('scientific calculator: saved data', () => {
  it('keeps valid rows and settings', () => {
    const d = migrateSciData({ rows: [{ id: 'a', input: '2^10', approx: true, rnd: [0.5] }], table: { fn: 'x^2', start: -2, step: 0.5, count: 4 }, stats: { xs: '1,2', ys: '' } });
    expect(d).toEqual({ rows: [{ id: 'a', input: '2^10', approx: true, rnd: [0.5] }], table: { fn: 'x^2', start: -2, step: 0.5, count: 4 }, stats: { xs: '1,2', ys: '' } });
  });
  it('drops malformed parts', () => {
    const d = migrateSciData({ rows: [{ input: 5 }, null, { id: 'x', input: '1', approx: 'yes', rnd: [2] }, { id: 'x', input: '2' }], table: { step: 0, count: 9999 } })!;
    expect(d.rows.map((r) => r.input)).toEqual(['1', '2']);
    expect(d.rows[0]).toEqual({ id: 'x', input: '1' });
    expect(d.rows[1].id).not.toBe('x');
    expect(d.table).toEqual({ fn: '', start: 0, step: 1, count: 200 });
    expect(d.stats).toEqual({ xs: '', ys: '' });
  });
  it('rejects data that is not calculator history', () => {
    expect(migrateSciData(undefined)).toBeUndefined();
    expect(migrateSciData('rows')).toBeUndefined();
    expect(migrateSciData({ rows: 'x' })).toBeUndefined();
    expect(migrateSciData({ rows: [] })!.rows).toHaveLength(1);
  });
});
