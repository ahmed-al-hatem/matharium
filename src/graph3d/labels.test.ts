import { afterEach, describe, expect, it, vi } from 'vitest';
import { labelFont3d, labelText3d, tickText3d } from './labels';
import { label } from './meshes';
import { LRM } from '../i18n/numerals';

/** The text without the invisible left-to-right marks that localizeNumerals adds after each number. */
const plain = (s: string) => s.replaceAll(LRM, '');

describe('3D tick labels', () => {
  it('keep 0-9 with the default digit style', () => {
    expect(tickText3d(2, 1, 'latin')).toBe('2');
    expect(tickText3d(-4, 2, 'latin')).toBe('−4');
    expect(tickText3d(0.5, 0.5, 'latin')).toBe('0.5');
    expect(tickText3d(-1.5, 0.5, 'latin')).toBe('−1.5');
  });

  it('use ٠-٩, the decimal separator ٫ and keep the minus sign in front with Arabic-Indic digits', () => {
    expect(plain(tickText3d(2, 1, 'arabic'))).toBe('٢');
    expect(plain(tickText3d(-4, 2, 'arabic'))).toBe('−٤');
    expect(plain(tickText3d(0.5, 0.5, 'arabic'))).toBe('٠٫٥');
    expect(plain(tickText3d(-1.5, 0.5, 'arabic'))).toBe('−١٫٥');
    expect(plain(tickText3d(-20, 10, 'arabic'))).toBe('−٢٠');
    // the mark after the number keeps the order in a right-to-left page, as in the 2D graph
    expect(tickText3d(2, 1, 'arabic').endsWith(LRM)).toBe(true);
  });
});

describe('3D object labels', () => {
  it('follow the digit style and keep names with digits', () => {
    expect(labelText3d('A = (1.5, −2)', 'latin')).toBe('A = (1.5, −2)');
    expect(plain(labelText3d('A = (1.5, −2)', 'arabic'))).toBe('A = (١٫٥، −٢)');
    expect(plain(labelText3d('P1', 'arabic'))).toBe('P1');
  });

  it('add the Arabic font for the Arabic-Indic glyphs', () => {
    expect(labelFont3d('latin')).not.toContain('IBM Plex Sans Arabic');
    expect(labelFont3d('arabic')).toContain('IBM Plex Sans Arabic');
  });
});

describe('label sprite', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Draws a label on a fake canvas and returns what was written and how. */
  function drawn(text: string, numerals: 'latin' | 'arabic') {
    const calls: { text: string; direction: string; font: string }[] = [];
    const ctx = {
      font: '', direction: '', textAlign: '', textBaseline: '', fillStyle: '',
      measureText: (s: string) => ({ width: s.length * 30 }),
      fillText(s: string) { calls.push({ text: s, direction: this.direction, font: this.font }); },
    };
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    label(text, '#787978', 1, numerals);
    return calls[0];
  }

  it('draws the digits in the chosen style, left to right so a minus stays in front', () => {
    expect(drawn('−4', 'latin')).toMatchObject({ text: '−4', direction: 'ltr' });
    const ar = drawn('−4', 'arabic');
    expect(plain(ar.text)).toBe('−٤');
    expect(ar.direction).toBe('ltr');
    expect(ar.font).toContain('IBM Plex Sans Arabic');
  });

  it('still draws an Arabic caption right to left', () => {
    expect(drawn('نقطة ٢', 'arabic').direction).toBe('rtl');
  });
});
