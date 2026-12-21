import { describe, expect, it } from 'vitest';
import { translate } from '../../i18n/i18n';
import type { CasErr } from './engine';

const ERRS: CasErr[] = ['syntax', 'ref', 'noRef', 'args', 'unknownCmd', 'cantIntegrate', 'diverges', 'integralUnknown', 'integralTimeLimit', 'integralTooHard', 'noLimit', 'limitUnknown', 'cantSum', 'notInt', 'tooBig', 'timeout', 'engine',
  'expandTooBig', 'limitOscillates'];
const keys = [
  ...ERRS.map((e) => `cas.err.${e}`),
  ...['exact', 'approx', 'solve', 'factor', 'expand'].map((q) => `cas.quick.${q}`),
  'cas.row', 'cas.placeholder', 'cas.deleteRow', 'cas.deleteRowShort', 'cas.clear', 'cas.clearConfirm', 'cas.quick', 'cas.showGraph', 'cas.hideGraph',
  'cas.showGraphShort', 'cas.hideGraphShort', 'cas.cantDraw', 'cas.working', 'cas.true', 'cas.false', 'cas.help.commands', 'cas.help.refs',
];

describe('CAS texts', () => {
  it('every key has English and Arabic text', () => {
    for (const k of keys) {
      expect(translate('en', k), k).not.toBe(k);
      expect(translate('ar', k), k).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
