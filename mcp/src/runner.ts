/**
 * Runs engine operations in a worker thread, one at a time, each with a time limit. When a call runs past its
 * limit the thread is ended and a fresh one starts for the next call, so one slow input never blocks the server.
 */
import { Worker } from 'node:worker_threads';
import type { OpArgs, OpName, OpResult } from './ops';

/** The app's CAS gives a row 5 s (ROW_TIMEOUT in src/apps/cas/client.ts); the server does the same. */
export const DEFAULT_TIMEOUT_MS = 5000;

export class TimeoutError extends Error {
  constructor(public ms: number) { super(`Stopped after ${ms / 1000} s`); }
}

interface Reply { id: number; ok: boolean; result?: unknown; error?: string }

export class Runner {
  private worker: Worker | undefined;
  private nextId = 1;
  /** Calls run one after another: the engine keeps per-call settings (angle unit, rounding) in module state. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private workerFile: string, private timeoutMs = DEFAULT_TIMEOUT_MS) {}

  run<K extends OpName>(op: K, args: OpArgs<K>, timeoutMs = this.timeoutMs): Promise<OpResult<K>> {
    const call = this.tail.then(() => this.send(op, args, timeoutMs));
    this.tail = call.catch(() => undefined);
    return call as Promise<OpResult<K>>;
  }

  private send(op: OpName, args: unknown, timeoutMs: number): Promise<unknown> {
    const worker = (this.worker ??= this.spawn());
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); worker.off('message', onMessage); worker.off('error', onError); };
      const onMessage = (m: Reply) => {
        if (m.id !== id) return;
        done();
        if (m.ok) resolve(m.result); else reject(new Error(m.error));
      };
      const onError = (e: Error) => { done(); this.reset(worker); reject(e); };
      const timer = setTimeout(() => { done(); this.reset(worker); reject(new TimeoutError(timeoutMs)); }, timeoutMs);
      worker.on('message', onMessage);
      worker.on('error', onError);
      worker.postMessage({ id, op, args });
    });
  }

  private spawn(): Worker {
    const w = new Worker(this.workerFile);
    // an idle worker must not keep the process alive once the client has gone
    w.unref();
    return w;
  }

  private reset(worker: Worker) {
    if (this.worker === worker) this.worker = undefined;
    void worker.terminate();
  }

  async close() {
    const w = this.worker;
    this.worker = undefined;
    if (w) await w.terminate();
  }
}
