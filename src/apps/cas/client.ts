import { useEffect, useRef, useState } from 'react';
import type { CasResult } from './engine';
import type { CasRequest, CasResponse } from './cas.worker';

/** A row that computes longer than this is stopped and shows "took too long". */
export const ROW_TIMEOUT = 5000;

let worker: Worker | null = null;
const getWorker = () => (worker ??= new Worker(new URL('./cas.worker.ts', import.meta.url), { type: 'module' }));
const restart = () => { worker?.terminate(); worker = null; };

/** Rows (by their input and the inputs above them) that took too long once: they are not run again. */
const slow = new Set<string>();
const keysOf = (inputs: string[], digits: number, sig: boolean) => {
  let k = `${digits}${sig ? 's' : ''}`;
  return inputs.map((x) => (k += `\u0000${x}`));
};

let seq = 0;

/** Results of the CAS rows, computed in the worker. `pending` rows show their previous result until the new one arrives. */
export function useCasResults(inputs: string[], digits: number, sig: boolean): { results: (CasResult | undefined)[]; pending: boolean[] } {
  const [results, setResults] = useState<(CasResult | undefined)[]>([]);
  const [pending, setPending] = useState<boolean[]>([]);
  const latest = useRef(results);
  latest.current = results;
  const signature = `${digits}${sig ? 's' : ''}\u0001${inputs.join('\u0001')}`;

  useEffect(() => {
    const keys = keysOf(inputs, digits, sig);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let out = latest.current.slice(0, inputs.length);
    setPending(inputs.map(() => true));

    const start = () => {
      const w = getWorker();
      const batch = ++seq;
      let next = 0;
      running = true;
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          // the row being computed takes too long: stop the worker and run again without it
          restart();
          slow.add(keys[next]);
          start();
        }, ROW_TIMEOUT);
      };
      w.onmessage = (e: MessageEvent<CasResponse>) => {
        const m = e.data;
        if (m.batch !== batch) return;
        if ('done' in m) { running = false; clearTimeout(timer); setPending(inputs.map(() => false)); return; }
        out = out.slice();
        out[m.index] = m.result;
        next = m.index + 1;
        setResults(out);
        setPending((p) => p.map((x, i) => (i <= m.index ? false : x)));
        arm();
      };
      w.onerror = () => { running = false; clearTimeout(timer); restart(); };
      const skip = keys.map((k, i) => (slow.has(k) ? i : -1)).filter((i) => i >= 0);
      w.postMessage({ batch, inputs, digits, sig, skip } satisfies CasRequest);
      arm();
    };

    const debounce = setTimeout(start, 80);
    return () => {
      clearTimeout(debounce);
      clearTimeout(timer);
      // an unfinished computation would hold up the next one
      if (running) restart();
    };
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  return { results: results.slice(0, inputs.length), pending };
}
