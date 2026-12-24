import { afterAll, describe, expect, it } from 'vitest';
import { Runner, TimeoutError } from '../src/runner';
import { WORKER } from './helpers';

const runner = new Runner(WORKER);
afterAll(() => runner.close());

describe('runner', () => {
  it('stops a call at its time limit and keeps working after it', async () => {
    // 1 ms is shorter than starting the worker thread, so this call always runs out of time
    await expect(runner.run('cas', { inputs: ['Factor(x^2 - 1)'] }, 1)).rejects.toBeInstanceOf(TimeoutError);
    const [row] = await runner.run('cas', { inputs: ['Factor(x^2 - 1)'] });
    expect(row.result).toBe('(x − 1)(x + 1)');
  });

  it('runs calls one after another', async () => {
    const results = await Promise.all(['x^2', 'x^3', 'x^4'].map((f) => runner.run('cas', { inputs: [`Derivative(${f})`] })));
    expect(results.map(([r]) => r.result)).toEqual(['2x', '3x²', '4x³']);
  });

  it('passes an engine failure back as an error', async () => {
    await expect(runner.run('nope' as 'cas', { inputs: [] })).rejects.toThrow(/Unknown operation/);
  });
});
