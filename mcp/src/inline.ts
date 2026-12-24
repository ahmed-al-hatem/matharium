/** Runs engine operations in place, for the hosted server (remote.ts), where there are no worker threads. */
import type { Exec } from './exec';
import { OPS, type OpArgs, type OpName, type OpResult } from './ops';

export class InlineExec implements Exec {
  async run<K extends OpName>(op: K, args: OpArgs<K>): Promise<OpResult<K>> {
    const fn = OPS[op] as (a: unknown) => unknown;
    if (!fn) throw new Error(`Unknown operation: ${op}`);
    return fn(args) as OpResult<K>;
  }
}
