/**
 * How the server runs an engine operation. The local server (index.ts) runs each one in a worker thread with a time
 * limit (runner.ts); the hosted one (remote.ts) runs it in place, and the platform's CPU limit stops a runaway call.
 */
import type { OpArgs, OpName, OpResult } from './ops';

/** The app's CAS gives a row 5 s (ROW_TIMEOUT in src/apps/cas/client.ts); the server does the same. */
export const DEFAULT_TIMEOUT_MS = 5000;

export class TimeoutError extends Error {
  constructor(public ms: number) { super(`Stopped after ${ms / 1000} s`); }
}

export interface Exec {
  run<K extends OpName>(op: K, args: OpArgs<K>, timeoutMs?: number): Promise<OpResult<K>>;
}
