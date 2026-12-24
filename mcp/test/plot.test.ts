import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { readProjectText } from '../../src/io/mthFile';
import { call, connect } from './helpers';

let client: Client;
beforeAll(async () => { client = await connect(); }, 30_000);
afterAll(async () => { await client?.close(); });

interface PlotOut {
  svg: string; link: string;
  view: { xmin: number; xmax: number; ymin: number; ymax: number };
  objects: { name: string; input: string; type?: string; value?: string; error?: string; slider?: boolean }[];
  table?: { columns: string[]; rows: (number | null)[][] };
}
const plot = async (args: Record<string, unknown>) => {
  const r = await call(client, 'plot', args);
  return { r, out: r.structuredContent as unknown as PlotOut };
};
/** The project a link carries, read the way the app reads a #p= link. */
const linkProject = (link: string) => readProjectText(Buffer.from(link.split('#p=')[1], 'base64').toString('utf8'));

describe('plot', () => {
  it('draws functions as SVG with the app\'s colours', async () => {
    const { r, out } = await plot({ objects: ['f(x) = x^2 - 3', 'g(x) = 2x + 1'] });
    expect(r.isError).toBeFalsy();
    expect(out.svg).toMatch(/^<svg [^>]*width="640" height="480"/);
    expect(out.svg).toContain('stroke="#E45B45"');
    expect(out.svg).toContain('stroke="#6DC4AA"');
    expect(out.objects.map((o) => [o.name, o.type])).toEqual([['f', 'function'], ['g', 'function']]);
    expect(out.view).toEqual({ xmin: -10, xmax: 10, ymin: -7.5, ymax: 7.5 });
    const res = r.content.find((c) => c.type === 'resource') as unknown as { resource: { mimeType: string; text: string } };
    expect(res.resource.mimeType).toBe('image/svg+xml');
    expect(res.resource.text).toBe(out.svg);
  });

  it('gives a link that the app opens as the same graph', async () => {
    const { r, out } = await plot({ objects: ['f(x) = sin(x)', 'A = (1, 2)'], xmin: -5, xmax: 5, ymin: -3, ymax: 3 });
    expect(out.link).toMatch(/^https:\/\/matharium\.ahmadhatem\.dev\/#p=/);
    expect(r.content[0].text).toContain(out.link);
    const read = linkProject(out.link);
    expect(read.ok, JSON.stringify(read)).toBe(true);
    if (!read.ok) return;
    expect(read.project.mode).toBe('graphing');
    expect(read.project.objects.map((o) => o.input)).toEqual(['f(x) = sin(x)', 'A = (1, 2)']);
    expect(read.project.view).toEqual({ ox: 0, oy: 0, sx: 64, sy: 80 });
  });

  it('keeps Arabic input in the link', async () => {
    const { out } = await plot({ objects: ['ص = س^2'] });
    const read = linkProject(out.link);
    expect(read.ok && read.project.objects[0].input).toBe('ص = س^2');
  });

  it('gives each object its value line and names errors', async () => {
    const { out } = await plot({ objects: ['f(x) = x^2 - 4', 'Roots(f)', 'h(x) = 1/'] });
    expect(out.objects[1].value).toMatch(/2/);
    expect(out.objects[2].error).toBeTruthy();
  });

  it('turns an undefined name into a slider, as the app does', async () => {
    const { out } = await plot({ objects: ['f(x) = a x^2'] });
    expect(out.objects[0]).toMatchObject({ name: 'a', slider: true });
    expect(out.objects[1]).toMatchObject({ name: 'f', type: 'function' });
  });

  it('fits the view to points', async () => {
    const { out } = await plot({ objects: ['A = (100, 200)', 'B = (110, 210)'] });
    expect(out.view.xmin).toBeGreaterThan(90);
    expect(out.view.xmax).toBeLessThan(120);
  });

  it('gives a table of the functions\' values', async () => {
    const { out } = await plot({ objects: ['f(x) = x^2', 'g(x) = 1/x'], table: { start: -1, end: 1, step: 0.5 } });
    expect(out.table?.columns).toEqual(['x', 'f(x)', 'g(x)']);
    expect(out.table?.rows).toEqual([[-1, 1, -1], [-0.5, 0.25, -2], [0, 0, null], [0.5, 0.25, 2], [1, 1, 1]]);
  });

  it('draws the dark theme on request', async () => {
    const { out } = await plot({ objects: ['y = x'], theme: 'dark' });
    expect(out.svg).toContain('fill="#0D0E0D"');
  });

  it('draws every kind of input in its description without an error', async () => {
    const { out } = await plot({
      objects: ['f(x) = x^2 - 3', 'y = 2x + 1', 'sin(x)', 'x^2 + y^2 = 9', 'y < x^2', 'A = (1, 2)', 'B = (3, -1)', 'Tangent(1, f)',
        'Roots(f)', 'Intersect(f, g)', 'Segment(A, B)', 'Circle(A, 2)', 'Integral(f, 0, 2)'],
    });
    for (const o of out.objects) expect(o.error, `${o.input}: ${o.error}`).toBeUndefined();
  });
});
