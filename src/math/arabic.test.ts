import { describe, expect, it } from 'vitest';
import { evaluateAll } from './engine';
import { normalize } from './parser';
import { arabicMath, latinDigits } from './arabic';
import { COMMAND_BY_ARABIC, COMMAND_BY_NAME, COMMAND_TABLE, helpRows, suggest } from './commands';
import { evaluateRows } from '../apps/scientific/calc';
import { parseNum } from '../apps/probability/NumField';
import type { Fn1, MObj, Resolved } from './types';

const o = (input: string, name = 'q'): MObj => ({ id: name, name, input, color: '#000', visible: true });
const FG = [o('f(x) = x^2', 'f'), o('g(x) = 2x + 3', 'g')];
const last = (input: string, before: MObj[] = []) => { const r = evaluateAll([...before, o(input)]); return r[r.length - 1]; };
const fn = (r: Resolved) => { expect(r.error, r.obj.input).toBeUndefined(); expect(r.value?.type).toBe('function'); return (r.value as { f: Fn1 }).f; };

describe('Arabic digits and punctuation', () => {
  it('y = ٢x + ٣ (and Eastern ۲, ۳) plot as y = 2x + 3', () => {
    expect(fn(last('y = ٢x + ٣'))(1)).toBe(5);
    expect(fn(last('y = ۲x + ۳'))(1)).toBe(5);
    expect(latinDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789 0123456789');
  });

  it('٫ is the decimal separator: y = 1٫5x', () => {
    expect(normalize('y = 1٫5x')).toBe('y = 1.5x');
    expect(fn(last('y = 1٫5x'))(2)).toBe(3);
  });

  it('، separates arguments: Intersect(f، g)', () => {
    const r = last('Intersect(f، g)', FG);
    expect(r.error).toBeUndefined();
    expect(r.display).toBe('(−1, 1), (3, 9)');
  });

  it('a Latin comma is unchanged: 1,5 is not a decimal', () => {
    expect(normalize('y = 1,5x')).toBe('y = 1,5x');
    expect(last('y = 1,5x').error).toMatch(/Unexpected operator ,/);
    expect(last('(1,5)').value).toMatchObject({ type: 'point', p: { x: 1, y: 5 } });
    expect(normalize('Intersect(f,g)')).toBe('Intersect(f,g)');
  });
});

describe('√ takes the atom that follows it', () => {
  it('y = √x and y = 2√x', () => {
    expect(normalize('y = √x')).toBe('y = sqrt(x)');
    expect(fn(last('y = √x'))(9)).toBe(3);
    expect(normalize('y = 2√x')).toBe('y = 2sqrt(x)');
    expect(fn(last('y = 2√x'))(9)).toBe(6);
  });

  it('√(x+1) is unchanged, √16 is sqrt(16), a call is one atom, √2x is √(2)·x', () => {
    expect(normalize('y = √(x+1)')).toBe('y = sqrt(x+1)');
    expect(fn(last('y = √(x+1)'))(3)).toBe(2);
    expect(last('√16').value).toMatchObject({ type: 'number', value: 4 });
    expect(normalize('√sin(x)')).toBe('sqrt(sin(x))');
    expect(normalize('√2x')).toBe('sqrt(2)x');
    expect(fn(last('y = √2x'))(2)).toBeCloseTo(2 * Math.SQRT2, 12);
  });

  it('the Scientific app reads √ the same way', () => {
    const r = evaluateRows([{ input: '√16' }, { input: '2√9' }, { input: '٢√٩' }]).results;
    expect(r.map((x) => x.value)).toEqual([4, 6, 6]);
  });
});

describe('Arabic letters and command names', () => {
  it('س ص ع are x y z when they stand alone: y = 2س + 3, ص = س^2', () => {
    expect(fn(last('y = 2س + 3'))(1)).toBe(5);
    expect(normalize('ص = س^2')).toBe('y = x^2');
    expect(normalize('ع = س ص')).toBe('z = x y');
    expect(arabicMath('سص')).toBe('سص');
    expect(arabicMath('سَ')).toBe('x');
  });

  it('حل(x^2-5x+6=0) solves', () => {
    const r = last('حل(x^2-5x+6=0)');
    expect(r.error).toBeUndefined();
    expect(r.display).toBe('x = 2, x = 3');
  });

  it('نص("مرحبا", (1,2)) is Text, and quoted text is never changed', () => {
    expect(last('نص("مرحبا", (1,2))').value).toMatchObject({ type: 'label', text: 'مرحبا', p: { x: 1, y: 2 } });
    expect(last('Text("س ص", (1, 2))').value).toMatchObject({ type: 'label', text: 'س ص' });
    expect(normalize('Text("حل(٢) ١٫٥، ص", (1, 2))')).toBe('Text("حل(٢) ١٫٥، ص", (1, 2))');
  });

  it('aliases match whole words only', () => {
    expect(normalize('تحليل(x^2-1)')).toBe('Factor(x^2-1)');
    expect(normalize('حلل(x^2-1)')).toBe('Factor(x^2-1)');
    expect(normalize('حل (x = 1)')).toBe('Solve (x = 1)');
    expect(normalize('مشتقة(x^3) + تكامل(x)')).toBe('Derivative(x^3) + Integral(x)');
    expect(normalize('حلx(1)')).toBe('حلx(1)');
    expect(last('بسط(x + x)').display).toBe('= 2 * x');
  });

  it('every alias names a real command and none is shared', () => {
    const all = COMMAND_TABLE.flatMap((c) => c.ar ?? []);
    expect(new Set(all).size).toBe(all.length);
    for (const [a, name] of COMMAND_BY_ARABIC) {
      expect(COMMAND_BY_NAME.has(name), a).toBe(true);
      expect(a, name).toMatch(/^[ؠ-ي]+$/);
    }
    for (const [a, name] of [['حل', 'Solve'], ['جذور', 'Roots'], ['تقاطع', 'Intersect'], ['مشتق', 'Derivative'], ['تكامل', 'Integral'],
      ['حلل', 'Factor'], ['تحليل', 'Factor'], ['بسط', 'Simplify'], ['تبسيط', 'Simplify'], ['نص', 'Text']]) expect(COMMAND_BY_ARABIC.get(a)).toBe(name);
  });

  it('autocomplete matches Arabic names and inserts the command', () => {
    const s = suggest('حل', [], 'ar');
    expect(s[0]).toMatchObject({ kind: 'command', detail: 'حل' });
    expect(s[0].insert.startsWith('Solve(')).toBe(true);
    expect(suggest('تحل', [], 'ar').map((x) => x.insert.split('(')[0])).toContain('Factor');
    expect(suggest('Sol', [], 'en')[0].detail).toBeUndefined();
  });

  it('Help lists the Arabic names', () => {
    const solve = helpRows('commands', 'ar').find((r) => r.code.startsWith('Solve('))!;
    expect(solve.desc).toContain('حل(…)');
    expect(helpRows('annotate', 'ar').find((r) => r.code.startsWith('Text('))!.desc).toContain('نص(…)');
    expect(helpRows('commands', 'en').every((r) => !/[؀-ۿ]/.test(r.desc))).toBe(true);
  });
});

describe('number fields share the digit conversion', () => {
  it('parseNum reads Arabic digits and decimal separators', () => {
    expect(parseNum('١٫٥')).toBe(1.5);
    expect(parseNum('۲,۵')).toBe(2.5);
    expect(parseNum('-٣')).toBe(-3);
  });
});
