import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { GOLDEN } from '../../src/math/golden/answers';
import { evaluateRows } from '../../src/apps/cas/engine';
import { evaluateAll } from '../../src/math/engine';
import { displayIn } from '../../src/math/types';
import { engineErrorString } from '../../src/i18n/engineErrors';
import { translate } from '../../src/i18n/strings';
import { buildObjects } from '../src/plot';
import { call, connect, connectHttp } from './helpers';

/**
 * The server gives the app's answers: every golden case (src/math/golden/answers.ts, the hand-checked reference
 * answers) goes through the server and through the app's engine directly, and the two must agree field by field.
 * Whether the app's answer is right is the root suite's job (golden.test.ts); this checks that nothing is lost or
 * changed on the way through the server.
 */
// the local server (stdio) and the hosted one on Node (`--http`); the Workers build is checked in remote.test.ts
const SERVERS: [string, () => Promise<Client>][] = [['local', connect], ['hosted on Node', () => connectHttp({ MATHARIUM_RATE_PER_MINUTE: '100000' })]];

const casCases = GOLDEN.filter((k) => k.app === 'cas');
const graphingCases = GOLDEN.filter((k) => k.app === 'graphing');

describe.each(SERVERS)('parity with the app (%s server)', (_name, open) => {
  let client: Client;
  beforeAll(async () => { client = await open(); }, 30_000);
  afterAll(async () => { await client?.close(); (client as Client & { stopHost?(): void })?.stopHost?.(); });

  it(`gives the CAS's answer for all ${casCases.length} CAS golden cases`, async () => {
    expect(casCases.length).toBeGreaterThan(50);
    for (const k of casCases) {
      const inputs = [...(k.setup ?? []), k.input];
      const digits = k.opts?.digits ?? 6;
      const app = evaluateRows(inputs, { digits }).at(-1)!;
      const r = await call(client, 'cas_session', { rows: inputs, digits });
      const got = (r.structuredContent?.rows as Record<string, unknown>[]).at(-1)!;
      expect(got.kind, k.input).toBe(app.kind);
      if (app.kind === 'error') {
        expect(got.errorCode, k.input).toBe(app.errCode);
        continue;
      }
      expect(got.result, k.input).toBe(app.text);
      expect(got.tex, k.input).toBe(app.tex);
      expect(got.approx, k.input).toBe(app.approxText !== app.text ? app.approxText : undefined);
      expect(got.roots, k.input).toEqual(app.roots);
    }
  }, 120_000);

  it(`gives the Graphing app's value line for all ${graphingCases.length} Graphing golden cases`, async () => {
    expect(graphingCases.length).toBeGreaterThan(100);
    const t = (key: string) => translate('en', key);
    for (const k of graphingCases) {
      const inputs = [...(k.setup ?? []), k.input];
      const angle = k.opts?.angle ?? 'rad', digits = k.opts?.digits ?? 4;
      const app = evaluateAll(buildObjects(inputs).objects, digits, {}, { angle }).at(-1)!;
      const r = await call(client, 'plot', { objects: inputs, angle, digits, width: 300, height: 200 });
      const got = (r.structuredContent?.objects as Record<string, unknown>[]).at(-1)!;
      if (app.err || app.error) {
        expect(got.error, k.input).toBe(engineErrorString(app.err, app.error ?? '', 'en'));
        continue;
      }
      expect(got.error, k.input).toBeUndefined();
      expect(got.type, k.input).toBe(app.value?.type);
      expect(got.value, k.input).toBe(displayIn(app, t));
    }
  }, 120_000);
});
