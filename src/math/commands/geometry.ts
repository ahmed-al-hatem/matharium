import { UndefinedSymbolError } from '../compile';
import { MathError } from '../errors';
import { toExact } from '../exact';
import { angle, asLine, canHostPoint, circleThrough, dist, mid, paramRange, pointAt, polygonArea, projectOnLine, sub } from '../geometry';
import { splitDefinition } from '../parser';
import { clean } from '../solve';
import type { MObj, Vec2 } from '../types';
import { DEG_SUFFIX } from './shared';
import { graphing, type GraphingHandler } from './types';

/** Geometry: points, lines, circles, polygons and transformations. */

const runPoint: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const src = A[0].trim();
  let target = eng.obj(src);
  if (!target) { const g = eng.fn(src); target = { type: 'function', f: g.f, param: g.param, tex: '' }; }
  if (!canHostPoint(target)) throw new MathError('pointHost', [], 'Point needs a function, circle, line, segment, polygon or curve');
  const t = A.length > 1 ? eng.num(A[1]) : target.type === 'curve' ? target.t0 : 0;
  const q = pointAt(target, t);
  if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) throw new MathError('pointOutside', [], 'The point is outside the object');
  const p = { x: clean(q.x), y: clean(q.y) };
  return { value: { type: 'point', p, free: false, on: { src, target, t } }, display: eng.fp(p) };
};

const runLocus: GraphingHandler = ({ eng, A, need, reevaluate }) => {
  need(2);
  const qName = A[0].trim(), pName = A[1].trim();
  const nameOf = (o: MObj) => splitDefinition(o.input).name ?? o.name;
  const byName = new Map(eng.objs.map((o) => [nameOf(o), o]));
  if (!byName.has(qName)) throw new UndefinedSymbolError(qName);
  const pv = eng.values.get(pName);
  if (!pv) throw new UndefinedSymbolError(pName);
  if (pv.type !== 'point' || !pv.on) throw new MathError('locusMover', [pName, `${pName} = Point(c)`], `${pName} must be a point on an object, e.g. ${pName} = Point(c)`);
  const on = pv.on;
  // everything Q is built from (except other loci), re-evaluated with P moved along its object
  const deps = new Set<MObj>();
  const stack = [qName];
  while (stack.length) {
    const o = byName.get(stack.pop()!);
    if (!o || deps.has(o) || /\bLocus\s*\(/.test(o.input)) continue;
    deps.add(o);
    for (const w of o.input.match(/[A-Za-z]\w*/g) ?? []) if (byName.has(w)) stack.push(w);
  }
  const pObj = byName.get(pName)!, qObj = byName.get(qName)!;
  if (!deps.has(pObj)) throw new MathError('locusIndep', [qName, pName], `${qName} does not depend on ${pName}`);
  const [t0, t1] = paramRange(on.target);
  const N = 200;
  const pts: Vec2[] = [];
  for (let i = 0; i <= N; i++) {
    const t = t0 + ((t1 - t0) * i) / N;
    const moved = [...deps].map((o) => (o === pObj ? { ...o, input: `${pName} = Point(${on.src}, ${t})` } : o));
    const q = reevaluate(moved).find((r) => r.obj.id === qObj.id)?.value;
    pts.push(q?.type === 'point' ? q.p : { x: NaN, y: NaN });
  }
  if (!pts.some((p) => Number.isFinite(p.x))) throw new MathError('locusPoint', [qName], `${qName} must be a point`);
  return { value: { type: 'polyline', pts } };
};

const runSegment: GraphingHandler = ({ eng, A, need }) => {
  need(2); const a = eng.pt(A[0]), b = eng.pt(A[1]); return { value: { type: 'segment', a, b }, ...eng.dual((n) => `= ${n(dist(a, b))}`) };
};

const runLine: GraphingHandler = ({ eng, A, need }) => {
  need(2); const a = eng.pt(A[0]); const bv = eng.obj(A[1]); const l = bv && asLine(bv);
  const b = l ? { x: a.x + l.d.x, y: a.y + l.d.y } : eng.pt(A[1]);
  return { value: { type: 'line', a, b }, display: eng.lineEq(a, b) }; 
};

const runRay: GraphingHandler = ({ eng, A, need }) => {
  need(2); return { value: { type: 'ray', a: eng.pt(A[0]), b: eng.pt(A[1]) } };
};

const runVector: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  if (A.length === 1) {
    const v = eng.obj(A[0]);
    if (v?.type === 'point3d') return { value: { type: 'vector3d', a: { x: 0, y: 0, z: 0 }, b: v.p } };
    const b = eng.pt(A[0]);
    return { value: { type: 'vector', a: { x: 0, y: 0 }, b }, ...eng.ptDisplay(b) };
  }
  const va = eng.obj(A[0]), vb = eng.obj(A[1]);
  if (va?.type === 'point3d' || vb?.type === 'point3d') return { value: { type: 'vector3d', a: eng.pt3(A[0]), b: eng.pt3(A[1]) } };
  const a = eng.pt(A[0]), b = eng.pt(A[1]);
  return { value: { type: 'vector', a, b }, ...eng.ptDisplay(sub(b, a)) };
};

const runCircle: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  if (A.length >= 3) {
    const c = circleThrough(eng.pt(A[0]), eng.pt(A[1]), eng.pt(A[2]));
    if (!c) throw new MathError('collinear', [], 'Points are collinear');
    return { value: { type: 'circle', ...c }, display: eng.circleEq(c.c, c.r) };
  }
  const c = eng.pt(A[0]);
  const second = eng.obj(A[1]);
  // a slider radius may pass through negative values while animating
  const r = second?.type === 'point' ? dist(c, second.p) : Math.abs(eng.num(A[1]));
  return { value: { type: 'circle', c, r }, display: eng.circleEq(c, r) };
};

const runPolygon: GraphingHandler = ({ eng, A, need }) => {
  need(3);
  const pts = A.map((a) => eng.pt(a));
  return { value: { type: 'polygon', pts }, ...eng.dual((n) => `area = ${n(polygonArea(pts))}`) };
};

const runMidpoint: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  let p: Vec2;
  if (A.length === 1) { const v = eng.obj(A[0]); if (v?.type !== 'segment') throw new MathError('expectSegment', [], 'Expected a segment'); p = mid(v.a, v.b); }
  else p = mid(eng.pt(A[0]), eng.pt(A[1]));
  return { value: { type: 'point', p, free: false }, ...eng.ptDisplay(p) };
};

const runPerpendicular: GraphingHandler = ({ eng, A, need, lineOf, name }) => {
  need(2);
  const p = eng.pt(A[0]); const l = lineOf(A[1]);
  const d = name === 'Parallel' ? l.d : { x: -l.d.y, y: l.d.x };
  const b = { x: p.x + d.x, y: p.y + d.y };
  return { value: { type: 'line', a: p, b }, display: eng.lineEq(p, b) };
};

const runPerpendicularBisector: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const a = eng.pt(A[0]), b = eng.pt(A[1]); const m = mid(a, b); const d = sub(b, a);
  const e = { x: m.x - d.y, y: m.y + d.x };
  return { value: { type: 'line', a: m, b: e }, display: eng.lineEq(m, e) };
};

const runDistance: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const a = eng.pt(A[0]); const bv = eng.obj(A[1]);
  const l = bv && asLine(bv);
  const value = l ? dist(a, projectOnLine(a, l)) : dist(a, eng.pt(A[1]));
  return { value: { type: 'number', value }, ...eng.dual((n) => `= ${n(value)}`) };
};

const runAngle: GraphingHandler = ({ eng, A, need }) => {
  need(3);
  const a = eng.pt(A[0]), b = eng.pt(A[1]), c = eng.pt(A[2]);
  const value = angle(a, b, c);
  const deg = (value * 180) / Math.PI;
  // in degrees: "= 45°"; in radians: "= 0.7854 rad", exactly "= π/4"
  const exact = eng.deg ? () => `= ${toExact(deg)?.text ?? eng.f(deg)}°` : () => { const rad = toExact(value); return rad ? `= ${rad.text}` : `= ${eng.f(value)} rad`; };
  return { value: { type: 'angle', a, b, c, value }, display: eng.deg ? `= ${eng.f(deg)}°` : `= ${eng.f(value)} rad`, exact };
};

const runArea: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const v = eng.obj(A[0]);
  let value: number;
  if (v?.type === 'polygon') value = polygonArea(v.pts);
  else if (v?.type === 'circle') value = Math.PI * v.r ** 2;
  else if (A.length >= 3) value = polygonArea(A.map((a) => eng.pt(a)));
  else throw new MathError('areaNeeds', [], 'Area needs a polygon or circle');
  return { value: { type: 'number', value }, ...eng.dual((n) => `= ${n(value)}`) };
};

const runLength: GraphingHandler = ({ eng, A, need }) => {
  need(1);
  const v = eng.obj(A[0]);
  let value: number;
  if (v && (v.type === 'segment' || v.type === 'vector')) value = dist(v.a, v.b);
  else if (v?.type === 'circle') value = 2 * Math.PI * v.r;
  else if (v?.type === 'point') value = Math.hypot(v.p.x, v.p.y);
  else throw new MathError('lengthNeeds', [], 'Length needs a segment, vector or circle');
  return { value: { type: 'number', value }, ...eng.dual((n) => `= ${n(value)}`) };
};

const runSlope: GraphingHandler = ({ eng, A, need, lineOf }) => {
  need(1);
  const l = lineOf(A[0]);
  const value = l.d.y / l.d.x;
  return { value: { type: 'number', value }, ...eng.dual((n) => `= ${n(value)}`) };
};

const runReflect: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const p = eng.pt(A[0]); const m = eng.obj(A[1]);
  const l = m && asLine(m);
  const q = l ? projectOnLine(p, l) : eng.pt(A[1]);
  const r = { x: 2 * q.x - p.x, y: 2 * q.y - p.y };
  return { value: { type: 'point', p: r, free: false }, ...eng.ptDisplay(r) };
};

const runRotate: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  // 90° is already in radians (normalize made it 90*(pi/180)); a bare 90 is degrees in degree mode
  const degIn = DEG_SUFFIX.exec(A[1].trim());
  const p = eng.pt(A[0]);
  const th = degIn ? eng.num(degIn[1]) * Math.PI / 180 : eng.num(A[1]) * (eng.deg ? Math.PI / 180 : 1);
  const c = A[2] ? eng.pt(A[2]) : { x: 0, y: 0 };
  const dx = p.x - c.x, dy = p.y - c.y;
  const r = { x: clean(c.x + dx * Math.cos(th) - dy * Math.sin(th)), y: clean(c.y + dx * Math.sin(th) + dy * Math.cos(th)) };
  return { value: { type: 'point', p: r, free: false }, ...eng.ptDisplay(r) };
};

const runTranslate: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  const p = eng.pt(A[0]); const v = eng.obj(A[1]);
  const d = v?.type === 'vector' ? sub(v.b, v.a) : eng.pt(A[1]);
  const r = { x: p.x + d.x, y: p.y + d.y };
  return { value: { type: 'point', p: r, free: false }, ...eng.ptDisplay(r) };
};

export const GEOMETRY_COMMANDS = [
  graphing('Point', runPoint),
  graphing('Locus', runLocus),
  graphing('Segment', runSegment),
  graphing('Line', runLine),
  graphing('Ray', runRay),
  graphing('Vector', runVector),
  graphing('Circle', runCircle),
  graphing('Polygon', runPolygon),
  graphing('Midpoint', runMidpoint),
  graphing('Perpendicular', runPerpendicular),
  graphing('Parallel', runPerpendicular),
  graphing('PerpendicularBisector', runPerpendicularBisector),
  graphing('Distance', runDistance),
  graphing('Angle', runAngle),
  graphing('Area', runArea),
  graphing('Length', runLength),
  graphing('Slope', runSlope),
  graphing('Reflect', runReflect),
  graphing('Rotate', runRotate),
  graphing('Translate', runTranslate),
];
