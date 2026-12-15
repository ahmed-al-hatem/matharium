import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANNOUNCE_DELAY, LIVE_REGION_ID, announce, resultMessage, type AnnounceDoc } from './announce';
import { rowAnnouncement } from './AlgebraPanel';
import { casAnnouncement } from '../apps/cas/CasApp';
import { sciAnnouncement } from '../apps/scientific/ScientificApp';
import { evaluateAll } from '../math/engine';
import { translate } from '../i18n/i18n';
import { engineErrorString } from '../i18n/engineErrors';
import type { MObj } from '../math/types';
import { evaluateRows, type RowResult } from '../apps/scientific/calc';

/** A stand-in for the few parts of `document` the announcer uses. */
function fakeDoc() {
  const nodes: Array<{ id: string; className: string; textContent: string | null; attrs: Record<string, string>; setAttribute(n: string, v: string): void }> = [];
  const doc: AnnounceDoc & { nodes: typeof nodes } = {
    nodes,
    getElementById: (id) => nodes.find((n) => n.id === id) ?? null,
    createElement: () => {
      const n = { id: '', className: '', textContent: null as string | null, attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { n.attrs[k] = v; } };
      return n;
    },
    body: { appendChild: (n) => { nodes.push(n as (typeof nodes)[number]); return n; } },
  };
  return doc;
}

describe('announce (screen-reader live region)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('creates one polite, visually hidden region and writes the message after a short delay', () => {
    const doc = fakeDoc();
    announce('Row 1: x = 2', doc);
    expect(doc.nodes).toHaveLength(1);
    const el = doc.nodes[0];
    expect(el.id).toBe(LIVE_REGION_ID);
    expect(el.className).toBe('sr-only');
    expect(el.attrs).toMatchObject({ role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    expect(el.textContent).toBe('');
    vi.advanceTimersByTime(ANNOUNCE_DELAY);
    expect(el.textContent).toBe('Row 1: x = 2');
  });

  it('reuses the region, and clears it first so the same message is read again', () => {
    const doc = fakeDoc();
    announce('= 5', doc);
    vi.advanceTimersByTime(ANNOUNCE_DELAY);
    announce('= 5', doc);
    expect(doc.nodes).toHaveLength(1);
    expect(doc.nodes[0].textContent).toBe('');
    vi.advanceTimersByTime(ANNOUNCE_DELAY);
    expect(doc.nodes[0].textContent).toBe('= 5');
  });

  it('a newer message replaces one not yet read', () => {
    const doc = fakeDoc();
    announce('first', doc);
    announce('second', doc);
    vi.advanceTimersByTime(ANNOUNCE_DELAY);
    expect(doc.nodes[0].textContent).toBe('second');
  });

  it('writes to the region already in the page (rendered by App at mount) and adds no second one', () => {
    const doc = fakeDoc();
    const mounted = doc.createElement('div');
    mounted.id = LIVE_REGION_ID;
    doc.body.appendChild(mounted);
    announce('Row 1: 2', doc);
    vi.advanceTimersByTime(ANNOUNCE_DELAY);
    expect(doc.nodes).toHaveLength(1);
    expect(mounted.textContent).toBe('Row 1: 2');
  });

  it('ignores empty messages and works without a document', () => {
    const doc = fakeDoc();
    announce('   ', doc);
    expect(doc.nodes).toHaveLength(0);
    expect(() => announce('x', undefined)).not.toThrow();
  });
});

describe('result messages', () => {
  it('joins a label and a value', () => {
    expect(resultMessage('Row 2', 'x = 3')).toBe('Row 2: x = 3');
    expect(resultMessage('a = 2 + 3', '= 5')).toBe('a = 2 + 3 = 5');
    expect(resultMessage('Row 1', '≈ 1.41')).toBe('Row 1 ≈ 1.41');
  });

  const t = (k: string) => translate('en', k);
  const ar = (k: string) => translate('ar', k);
  const row = (input: string, extra: Partial<MObj> = {}) => {
    const objs: MObj[] = [{ id: 'r', name: 'r', input, color: '#fff', visible: true, ...extra }];
    return evaluateAll(objs, 4).find((x) => x.obj.id === 'r')!;
  };

  it('algebra: the row and the value it shows', () => {
    expect(rowAnnouncement(row('a = 2 + 3'), true, t)).toBe('a = 2 + 3 = 5');
    expect(rowAnnouncement(row('Solve(x^2 - 2x = 3)'), true, t)).toMatch(/^Solve\(x\^2 - 2x = 3\): x = .*3/);
  });

  it('algebra: a row without a value line says it was added', () => {
    expect(rowAnnouncement(row('f(x) = sin(x)'), true, t)).toBe('Added f(x) = sin(x)');
    expect(translate('ar', 'a11y.added')).toMatch(/[؀-ۿ]/);
  });

  it('algebra: a row entered or edited into an error reads out the input and its error (the error element has no live role)', () => {
    const r = row('1/');
    expect(r.error).toBeTruthy();
    // the translated text the row shows (#24), not the engine's raw message
    expect(rowAnnouncement(r, true, t)).toBe('1/: The input is incomplete: something is missing at the end');
    expect(rowAnnouncement(r, true, ar, 'ar')).toBe(`1/: ${engineErrorString(r.err, r.error!, 'ar')}`);
    expect(rowAnnouncement(r, true, ar, 'ar')).toMatch(/[؀-ۿ]/);
  });

  it('algebra: an error is read out with how to fix it, as shown under the input', () => {
    const r = row('Segment(A)');
    expect(rowAnnouncement(r, true, t)).toBe('Segment(A): Segment needs 2 arguments Write it like this: Segment( <Point>, <Point 2> )');
  });

  it('algebra: a translated value line (#20 Solve, #18 Integral) is read out in the UI language', () => {
    expect(rowAnnouncement(row('Solve(x + 1 = x + 1)'), true, t)).toBe('Solve(x + 1 = x + 1): all real numbers (x ∈ ℝ)');
    expect(rowAnnouncement(row('Solve(x + 1 = x + 1)'), true, ar, 'ar')).toBe('Solve(x + 1 = x + 1): كل الأعداد الحقيقية (\u2066x ∈ ℝ\u2069)');
    expect(rowAnnouncement(row('Integral(1/x^2, -1, 1)'), true, t)).toBe('Integral(1/x^2, -1, 1): The integral diverges (to +∞)');
    expect(rowAnnouncement(row('Integral(1/x^2, -1, 1)'), true, ar, 'ar')).toBe('Integral(1/x^2, -1, 1): التكامل متباعد (نحو \u2066+∞\u2069)');
  });

  it('CAS: "Row n: result", exact or numeric as shown', () => {
    const r = { kind: 'value' as const, text: 'sqrt(2)', approxText: '1.4142' };
    expect(casAnnouncement(r, 3, false, t)).toBe('Row 3: sqrt(2)');
    expect(casAnnouncement(r, 3, true, t)).toBe('Row 3: 1.4142');
    expect(casAnnouncement({ kind: 'bool', bool: true }, 1, false, t)).toBe('Row 1: true');
    expect(casAnnouncement({ kind: 'empty' }, 1, false, t)).toBeNull();
    expect(casAnnouncement(undefined, 1, false, t)).toBeNull();
    expect(casAnnouncement({ kind: 'value', text: '2' }, 1, false, (k) => translate('ar', k))).toBe('الصف 1: 2');
  });

  it('CAS: an error is read out on Enter as "Row n: error", in the UI language', () => {
    expect(casAnnouncement({ kind: 'error', errCode: 'syntax' }, 1, false, t)).toBe('Row 1: Check the input: it cannot be read');
    expect(casAnnouncement({ kind: 'error', errCode: 'ref', arg: '$7' }, 4, false, t)).toBe('Row 4: $7 does not refer to an earlier row with a result');
    expect(casAnnouncement({ kind: 'error', errCode: 'syntax' }, 2, false, (k) => translate('ar', k))).toBe('الصف 2: تحقّق من الإدخال: تعذّرت قراءته');
  });

  it('Scientific: "Row n = result"', () => {
    const num = { kind: 'number', display: '1.4142', exact: '√2' } as RowResult;
    expect(sciAnnouncement(num, 2, false, t)).toBe('Row 2 = √2');
    expect(sciAnnouncement(num, 2, true, t)).toBe('Row 2 = 1.4142');
    expect(sciAnnouncement({ kind: 'function', display: 'f(x)' } as RowResult, 1, false, t)).toBe('Row 1: Defined f(x)');
    expect(sciAnnouncement({ kind: 'error', error: 'bad' } as RowResult, 1, false, t)).toBe('Row 1: bad');
    expect(sciAnnouncement({ kind: 'empty' } as RowResult, 1, false, t)).toBeNull();
  });

  it('Scientific: an error after Enter is read out ("2+" is the row being typed, so nothing is said until Enter)', () => {
    const [r] = evaluateRows([{ input: '2+' }]).results;
    expect(r.kind).toBe('error');
    const msg = sciAnnouncement(r, 1, false, t);
    expect(msg).toMatch(/^Row 1: \S/);
    const msgAr = sciAnnouncement(r, 1, false, (k) => translate('ar', k));
    expect(msgAr).toMatch(/^الصف 1: \S/);
  });
});
