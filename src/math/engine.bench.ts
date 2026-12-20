/**
 * How long a full recompute takes: evaluateAll (src/math/engine.ts) runs every object again on each change
 * (src/store/resolved.ts), so its time is what one slider step or one drag frame costs.
 *
 * Run:  npx vitest bench --run src/math/engine.bench.ts
 * Not part of `vitest run` (bench files are only collected by `vitest bench`). Method and results: docs/PERFORMANCE.md.
 */
import { bench, describe } from 'vitest';
import { evaluateAll } from './engine';
import type { MObj } from './types';

let seq = 0;
const obj = (name: string, input: string, extra: Partial<MObj> = {}): MObj =>
  ({ id: `b${seq++}`, name, input, color: '#3282F6', visible: true, ...extra });

/**
 * A worksheet of n objects of mixed kinds, in blocks of 10 that build on each other:
 * 1 slider, 2 free points, 2 functions of the slider, 1 intersection of the two functions, 1 segment,
 * 1 circle, 1 distance and 1 value that chains on the previous block's value (so the last value depends on all blocks).
 */
function worksheet(n: number): MObj[] {
  const objs: MObj[] = [];
  for (let b = 0; objs.length < n; b++) {
    const k = (b % 7) + 1;
    const block = [
      obj(`a${b}`, `a${b} = ${(k / 4).toFixed(2)}`, { slider: { min: -5, max: 5, step: 0.05 } }),
      obj(`P${b}`, `P${b} = (${k - 4}, ${(k % 3) + 1})`),
      obj(`Q${b}`, `Q${b} = (${4 - k}, ${-(k % 2) - 1})`),
      obj(`f${b}`, `f${b}(x) = a${b} x^2 - ${k}`),
      obj(`g${b}`, `g${b}(x) = sin(a${b} x) + x / ${k}`),
      obj(`I${b}`, `I${b} = Intersect(f${b}, g${b})`),
      obj(`s${b}`, `s${b} = Segment(P${b}, Q${b})`),
      obj(`c${b}`, `c${b} = Circle(P${b}, a${b} + 1)`),
      obj(`d${b}`, `d${b} = Distance(P${b}, Q${b})`),
      obj(`v${b}`, b === 0 ? `v${b} = d${b} + a${b}` : `v${b} = v${b - 1} + d${b} * a${b}`),
    ];
    objs.push(...block.slice(0, n - objs.length));
  }
  return objs;
}

/** The same worksheet with the first free point moved: what one frame of dragging P0 recomputes. */
function dragged(objs: MObj[], step: number): MObj[] {
  const i = objs.findIndex((o) => o.name === 'P0');
  const moved = { ...objs[i], input: `P0 = (${(-3 + step * 0.01).toFixed(3)}, 2)` };
  return objs.map((o, j) => (j === i ? moved : o));
}

for (const n of [50, 100, 200]) {
  const objs = worksheet(n);
  const errors = evaluateAll(objs).filter((r) => r.error).map((r) => `${r.obj.name}: ${r.error}`);
  if (errors.length) throw new Error(`the ${n}-object worksheet has errors: ${errors.join('; ')}`);
  describe(`${n} objects`, () => {
    bench('evaluateAll (full recompute)', () => { evaluateAll(objs); }, { time: 2000, warmupIterations: 5 });
    let step = 0;
    bench('drag P0 one step, then evaluateAll', () => { evaluateAll(dragged(objs, step++)); }, { time: 2000, warmupIterations: 5 });
  });
}
