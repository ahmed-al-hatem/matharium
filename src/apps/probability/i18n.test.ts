import { describe, expect, it } from 'vitest';
import { translate } from '../../i18n/i18n';
import { DIST_IDS, PARAMS } from '../../math/distributions';
import { PROCEDURES } from '../../math/inference';
import { STAT_DEFAULTS } from './data';

const keys = [
  ...DIST_IDS.map((id) => `prob.dist.${id}`),
  ...Object.values(PARAMS).flat().map((p) => `prob.param.${p.key}`),
  ...PROCEDURES.map((id) => `prob.proc.${id}`),
  ...Object.keys(STAT_DEFAULTS).map((k) => `prob.field.${k}`),
  ...['number', 'integer', 'positive', 'min', 'max', 'tooLarge', 'order', 'notAbove', 'level', 'spread', 'sampleSize', 'sampleSize2',
    'successes', 'p0', 'tableSize', 'counts', 'emptyLine', 'expected'].map((k) => `prob.err.${k}`),
];

describe('probability texts', () => {
  it('every generated key has English and Arabic text', () => {
    for (const k of keys) {
      expect(translate('en', k), k).not.toBe(k);
      const ar = translate('ar', k);
      expect(ar, k).not.toBe(k);
      if (k !== 'prob.dist.f') expect(ar, k).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
