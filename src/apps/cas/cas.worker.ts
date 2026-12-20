/// <reference lib="webworker" />
/*!
 * Matharium CAS worker. Contains nerdamer 2.1.0 (https://github.com/jiggzson/nerdamer), Apache License 2.0:
 * see licenses/nerdamer-LICENSE.txt. nerdamer contains decimal.js v10.6.0 (https://github.com/MikeMcl/decimal.js),
 * Copyright (c) 2025 Michael Mclaughlin, MIT Licence.
 */
import { evaluateRow, newSession, skipRow, type CasResult } from './engine';

/**
 * Runs the CAS engine off the main thread (and keeps nerdamer out of every other chunk).
 * A request evaluates rows top to bottom and posts each result as soon as it is ready, so the client
 * knows which row was running if it has to stop a computation that takes too long.
 */
/** `precise`: rows whose definite integrals get the longer time limit ("Compute more precisely"). */
export interface CasRequest { batch: number; inputs: string[]; digits: number; sig: boolean; skip: number[]; precise?: number[] }
export type CasResponse = { batch: number; index: number; result: CasResult } | { batch: number; done: true };

/** Results of rows already seen, by input and everything above it (a row depends only on the rows above). */
const cache = new Map<string, CasResult>();

self.onmessage = (e: MessageEvent<CasRequest>) => {
  const { batch, inputs, digits, sig, skip, precise = [] } = e.data;
  const s = newSession();
  let key = `${digits}${sig ? 's' : ''}`;
  inputs.forEach((input, index) => {
    const long = precise.includes(index);
    // a row computed with the longer limit is another entry, and so are the rows below it (they may use its result)
    key += `\u0000${input}${long ? '\u0002' : ''}`;
    let result: CasResult;
    if (skip.includes(index)) result = skipRow(s);
    else {
      const hit = cache.get(key);
      if (hit && !hit.kind.startsWith('define')) {
        s.refs.push(hit.ref);
        s.errors.push(hit.kind === 'error');
        result = hit;
      } else {
        result = evaluateRow(s, input, { digits, sig, precise: long });
        if (cache.size > 500) cache.clear();
        cache.set(key, result);
      }
    }
    (self as unknown as Worker).postMessage({ batch, index, result } satisfies CasResponse);
  });
  (self as unknown as Worker).postMessage({ batch, done: true } satisfies CasResponse);
};
