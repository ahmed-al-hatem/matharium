import { describe, expect, it } from 'vitest';
import { APP_IDS, APPS, appList, isAppId, panelFor, retryImport } from './registry';
import { translate } from '../i18n/i18n';

const PANELS = ['algebra', 'tools', 'table', 'spreadsheet'];
const TABS = ['general', 'graphics', '3d'];

describe('app registry', () => {
  it('registers the six apps of the suite once each, in switcher order', () => {
    expect(APP_IDS).toEqual(['graphing', 'geometry', '3d', 'cas', 'probability', 'scientific']);
    expect(appList.map((a) => a.id)).toEqual([...APP_IDS]);
    for (const id of APP_IDS) expect(APPS[id].id).toBe(id);
  });

  it('every app has a title, short name and description in English and Arabic', () => {
    for (const id of APP_IDS) for (const part of ['title', 'short', 'desc']) {
      const key = `app.${id}.${part}`;
      const en = translate('en', key), ar = translate('ar', key);
      expect(en, key).not.toBe(key);
      expect(ar, key).not.toBe(en);
      expect(ar, key).toMatch(/[؀-ۿ]/);
    }
  });

  it('rail sections, default section and settings tabs are valid', () => {
    for (const app of appList) {
      for (const p of app.rail) expect(PANELS).toContain(p);
      expect(new Set(app.rail).size).toBe(app.rail.length);
      if (app.defaultPanel) expect(app.rail).toContain(app.defaultPanel);
      else expect(app.rail).toEqual([]);
      expect(app.settings[0]).toBe('general');
      for (const tab of app.settings) expect(TABS).toContain(tab);
      expect(typeof app.icon).toBe('function');
      expect(app.Main).toBeTruthy();
    }
  });

  it('every app is ready (none is "coming soon" any more)', () => {
    for (const id of APP_IDS) expect(APPS[id].ready, id).toBe(true);
  });

  it('the CAS is ready, with the math keyboard and saved data', () => {
    expect(APPS.cas).toMatchObject({ ready: true, rail: [], keyboard: '2d', graphics: false, settings: ['general', 'graphics'] });
    expect(APPS.cas.migrateData?.({ rows: [{ id: 'a', input: 'Factor(x^2 - 1)', show: true }] })).toMatchObject({ rows: [{ id: 'a', input: 'Factor(x^2 - 1)', show: true }] });
    expect(APPS.cas.migrateData?.('garbage')).toBeUndefined();
  });

  it('the scientific calculator is ready, with its own keyboard and saved data', () => {
    expect(APPS.scientific).toMatchObject({ ready: true, rail: [], keyboard: 'scientific', graphics: false, settings: ['general'] });
    expect(APPS.scientific.migrateData?.({ rows: [{ id: 'a', input: '1+1' }] })).toMatchObject({ rows: [{ id: 'a', input: '1+1' }] });
    expect(APPS.scientific.migrateData?.('garbage')).toBeUndefined();
  });

  it('isAppId accepts only registered ids', () => {
    expect(isAppId('cas')).toBe(true);
    expect(isAppId('3d')).toBe(true);
    for (const x of ['CAS', 'foo', '', null, 3, undefined]) expect(isAppId(x)).toBe(false);
  });

  it('panelFor keeps the open section where the app has it', () => {
    expect(panelFor(APPS.graphing, 'table')).toBe('table');
    expect(panelFor(APPS['3d'], 'table')).toBe('algebra');
    expect(panelFor(APPS['3d'], 'tools')).toBe('tools');
    expect(panelFor(APPS.geometry, 'algebra')).toBe('tools'); // geometry always opens on its tools
    expect(panelFor(APPS.graphing, null)).toBe('algebra');
    expect(panelFor(APPS.cas, 'algebra')).toBeNull();
  });
});

describe('retryImport', () => {
  it('tries again after a failed load and gives up after the last try', async () => {
    let calls = 0;
    const flaky = () => (++calls < 3 ? Promise.reject(new Error('net')) : Promise.resolve('ok'));
    await expect(retryImport(flaky, 3, 1)).resolves.toBe('ok');
    expect(calls).toBe(3);
    calls = 0;
    await expect(retryImport(() => { calls++; return Promise.reject(new Error('down')); }, 2, 1)).rejects.toThrow('down');
    expect(calls).toBe(2);
  });
});
