/**
 * The worker thread that runs Matharium's engine. The server thread sends `{ id, op, args }` and gets
 * `{ id, ok, result | error }` back. Keeping the engine here lets the server stop a computation that runs too
 * long by ending this thread (runner.ts), the way the app restarts its CAS worker.
 */
import { parentPort } from 'node:worker_threads';
import { OPS, type OpName } from './ops';

interface Request { id: number; op: OpName; args: unknown }

parentPort!.on('message', ({ id, op, args }: Request) => {
  try {
    const run = OPS[op] as (a: unknown) => unknown;
    if (!run) throw new Error(`Unknown operation: ${op}`);
    parentPort!.postMessage({ id, ok: true, result: run(args) });
  } catch (e) {
    parentPort!.postMessage({ id, ok: false, error: (e as Error)?.message || String(e) });
  }
});
