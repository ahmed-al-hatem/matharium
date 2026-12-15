import { compileFn } from '../compile';
import type { Fn1, Fn2 } from '../types';
import { graphing, type GraphingHandler } from './types';

/** 3D objects. */

const runCurve: GraphingHandler = ({ eng, A, need }) => {
  need(5);
  const is3 = A.length >= 6;
  const t = A[is3 ? 3 : 2].trim();
  const t0 = eng.num(A[is3 ? 4 : 3]), t1 = eng.num(A[is3 ? 5 : 4]);
  const c = (i: number) => compileFn(eng.node(A[i]), [t], eng.scope) as Fn1;
  if (is3) return { value: { type: 'curve3d', fx: c(0), fy: c(1), fz: c(2), t0, t1 } };
  return { value: { type: 'curve', fx: c(0), fy: c(1), t0, t1 } };
};

const runSurface: GraphingHandler = ({ eng, A, need }) => {
  need(9);
  const u = A[3].trim(), v = A[6].trim();
  const c = (i: number) => compileFn(eng.node(A[i]), [u, v], eng.scope) as Fn2;
  return { value: { type: 'psurface', fx: c(0), fy: c(1), fz: c(2), u0: eng.num(A[4]), u1: eng.num(A[5]), v0: eng.num(A[7]), v1: eng.num(A[8]) } };
};

const runSphere: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const c = eng.pt3(A[0]); const r = eng.num(A[1]);
  return { value: { type: 'sphere', c, r }, display: `r = ${eng.f(r)}` };
};

export const SPACE_COMMANDS = [
  graphing('Curve', runCurve),
  graphing('Surface', runSurface),
  graphing('Sphere', runSphere),
];
