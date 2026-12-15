import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Dist } from '../../math/distributions';
import { fmtNum } from './NumField';
import { useNum } from '../../i18n/i18n';

export interface Handle { key: 'a' | 'b'; x: number; label: string }

interface Props {
  dist: Dist;
  range: [number, number];
  /** plot F(x) instead of the density / mass */
  cumulative?: boolean;
  /** x-intervals whose probability is shaded */
  shade: [number, number][];
  /** draggable bounds */
  handles?: Handle[];
  onDrag?(key: 'a' | 'b', x: number, done: boolean): void;
  /** a vertical marker (the test statistic) */
  marker?: { x: number; label: string };
  /** normal curve drawn over a discrete distribution */
  overlay?: { mean: number; sd: number } | null;
  label: string;
  /** step of the keyboard arrows on a handle */
  step?: number;
}

const M = { l: 46, r: 18, t: 18, b: 30 };

/** 1, 2 or 5 times a power of ten, giving about `count` ticks over [a, b]. */
export function niceTicks(a: number, b: number, count: number): number[] {
  const raw = (b - a) / Math.max(1, count);
  if (!(raw > 0) || !Number.isFinite(raw)) return [a];
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  return out;
}

const normalPdf = (m: number, s: number) => (x: number) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
const normalCdfApprox = (m: number, s: number) => (x: number) => {
  // a smooth curve only (drawing): Abramowitz–Stegun 7.1.26 is plenty at screen resolution
  const z = (x - m) / (s * Math.SQRT2), t = 1 / (1 + 0.3275911 * Math.abs(z));
  const e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return 0.5 * (1 + (z >= 0 ? e : -e));
};

/**
 * The density or mass of a distribution with shaded probability, draggable bounds and an optional marker.
 * The plot is always left-to-right (math axes), also in Arabic.
 */
export function DistPlot({ dist, range, cumulative = false, shade, handles = [], onDrag, marker, overlay, label, step }: Props) {
  const num = useNum();
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 640, h: 300 });
  const [dragging, setDragging] = useState<'a' | 'b' | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.max(200, Math.round(e.contentRect.width));
      setSize({ w, h: Math.round(Math.min(340, Math.max(200, w * 0.5))) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const [x0, x1] = range;
  const iw = w - M.l - M.r, ih = h - M.t - M.b;
  const sx = (x: number) => M.l + ((x - x0) / (x1 - x0)) * iw;
  const xOf = (px: number) => x0 + ((px - M.l) / iw) * (x1 - x0);

  const plot = useMemo(() => {
    const N = Math.min(600, Math.max(120, iw));
    const f = cumulative ? (x: number) => dist.cdf(x) : (x: number) => dist.pdf(x);
    let ymax = 1;
    const ks: number[] = [];
    let ys: number[] = [];
    if (dist.discrete) {
      for (let k = Math.ceil(x0); k <= Math.floor(x1); k++) ks.push(k);
      ys = ks.map((k) => (cumulative ? dist.cdf(k) : dist.pdf(k)));
      if (!cumulative) ymax = Math.max(...ys, overlay ? normalPdf(overlay.mean, overlay.sd)(overlay.mean) : 0, 1e-12);
    } else {
      for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N; ks.push(x); ys.push(f(x)); }
      if (!cumulative) {
        // densities can be infinite at an edge (χ² with 1 df, beta(½, ½)): cap the axis at a few times the typical height
        const finite = ys.filter((y) => Number.isFinite(y)).sort((a, b) => a - b);
        const typical = finite[Math.floor(finite.length * 0.9)] ?? 1;
        ymax = Math.max(1e-12, Math.min(finite[finite.length - 1] ?? 1, typical * 4));
      }
    }
    return { ks, ys, ymax: ymax * 1.08 };
  }, [dist, x0, x1, iw, cumulative, overlay]);

  const sy = (y: number) => M.t + ih - (Math.min(y, plot.ymax) / plot.ymax) * ih;
  const inShade = (x: number) => shade.some(([a, b]) => x >= a - 1e-9 && x <= b + 1e-9);

  // ---------- shapes ----------
  let curve = '';
  const fills: string[] = [];
  let bars: JSX.Element[] = [];
  if (dist.discrete) {
    const n = plot.ks.length;
    const bw = Math.max(1, Math.min(iw / Math.max(1, x1 - x0) * 0.8, 40));
    if (cumulative) {
      curve = plot.ks.map((k, i) => `${i ? 'L' : 'M'}${sx(k).toFixed(1)},${sy(plot.ys[i]).toFixed(1)}H${sx(i < n - 1 ? plot.ks[i + 1] : x1).toFixed(1)}`).join('');
    }
    bars = plot.ks.map((k, i) => {
      const on = inShade(k);
      if (cumulative) return <circle key={k} cx={sx(k)} cy={sy(plot.ys[i])} r={on ? 3.5 : 2.5} className={on ? 'pp-dot on' : 'pp-dot'} />;
      return <rect key={k} x={sx(k) - bw / 2} y={sy(plot.ys[i])} width={bw} height={Math.max(0, sy(0) - sy(plot.ys[i]))} className={on ? 'pp-bar on' : 'pp-bar'} />;
    });
  } else {
    curve = plot.ks.map((x, i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(Number.isFinite(plot.ys[i]) ? plot.ys[i] : plot.ymax).toFixed(1)}`).join('');
    if (!cumulative) for (const [a, b] of shade) {
      const lo = Math.max(a, x0), hi = Math.min(b, x1);
      if (!(hi > lo)) continue;
      const n = Math.max(2, Math.ceil(((hi - lo) / (x1 - x0)) * 300));
      let d = `M${sx(lo).toFixed(1)},${sy(0).toFixed(1)}`;
      for (let i = 0; i <= n; i++) {
        const x = lo + ((hi - lo) * i) / n, y = dist.pdf(x);
        d += `L${sx(x).toFixed(1)},${sy(Number.isFinite(y) ? y : plot.ymax).toFixed(1)}`;
      }
      fills.push(`${d}L${sx(hi).toFixed(1)},${sy(0).toFixed(1)}Z`);
    }
  }
  let over = '';
  if (overlay && overlay.sd > 0) {
    const g = cumulative ? normalCdfApprox(overlay.mean, overlay.sd) : normalPdf(overlay.mean, overlay.sd);
    const N = 240;
    for (let i = 0; i <= N; i++) { const x = x0 - 0.5 + ((x1 - x0 + 1) * i) / N; over += `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(g(x)).toFixed(1)}`; }
  }

  const xt = niceTicks(x0, x1, Math.max(2, Math.floor(iw / 70)));
  const yt = niceTicks(0, plot.ymax / 1.08, 4);

  // ---------- dragging ----------
  const toX = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect();
    let x = xOf(((clientX - r.left) / r.width) * w);
    x = Math.min(x1, Math.max(x0, x));
    return dist.discrete ? Math.round(x) : x;
  };
  const down = (key: 'a' | 'b') => (e: PointerEvent) => {
    if (!onDrag) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDragging(key);
  };
  const move = (e: PointerEvent) => { if (dragging && onDrag) onDrag(dragging, toX(e.clientX), false); };
  const up = (e: PointerEvent) => { if (dragging && onDrag) { onDrag(dragging, toX(e.clientX), true); setDragging(null); } };
  const kstep = step ?? (dist.discrete ? 1 : +((x1 - x0) / 100).toPrecision(1));
  const key = (hd: Handle) => (e: KeyboardEvent) => {
    if (!onDrag) return;
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!d) return;
    e.preventDefault();
    const x = Math.min(x1, Math.max(x0, +(hd.x + d * kstep).toPrecision(12)));
    onDrag(hd.key, dist.discrete ? Math.round(x) : x, true);
  };

  return (
    <div className="pp-plot" ref={wrap} dir="ltr">
      <svg ref={svg} viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={label}
        onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {yt.map((y) => <line key={`gy${y}`} x1={M.l} x2={w - M.r} y1={sy(y)} y2={sy(y)} className="pp-grid" />)}
        {fills.map((d, i) => <path key={i} d={d} className="pp-fill" />)}
        {bars}
        {curve && <path d={curve} className="pp-curve" />}
        {over && <path d={over} className="pp-overlay" />}
        <line x1={M.l} x2={w - M.r} y1={sy(0)} y2={sy(0)} className="pp-axis" />
        {xt.map((x) => (
          <g key={`x${x}`} className="pp-tick">
            <line x1={sx(x)} x2={sx(x)} y1={sy(0)} y2={sy(0) + 4} />
            <text x={sx(x)} y={h - 10} textAnchor="middle">{num(fmtNum(x, 4))}</text>
          </g>
        ))}
        {yt.map((y) => <text key={`y${y}`} x={M.l - 6} y={sy(y) + 4} textAnchor="end" className="pp-tick">{num(fmtNum(y, 4))}</text>)}
        {marker && Number.isFinite(marker.x) && (
          <g className="pp-marker">
            <line x1={sx(Math.min(x1, Math.max(x0, marker.x)))} x2={sx(Math.min(x1, Math.max(x0, marker.x)))} y1={M.t} y2={sy(0)} />
            <text x={sx(Math.min(x1, Math.max(x0, marker.x)))} y={M.t - 4} textAnchor="middle">{marker.label}</text>
          </g>
        )}
        {handles.filter((hd) => Number.isFinite(hd.x)).map((hd) => {
          const px = sx(Math.min(x1, Math.max(x0, hd.x)));
          return (
            <g key={hd.key} className={`pp-handle${dragging === hd.key ? ' drag' : ''}`} data-handle={hd.key}
              role="slider" tabIndex={0} aria-label={hd.label} aria-valuemin={x0} aria-valuemax={x1} aria-valuenow={hd.x}
              aria-valuetext={fmtNum(hd.x, 4)} onPointerDown={down(hd.key)} onKeyDown={key(hd)}>
              <rect x={px - 14} y={M.t} width={28} height={ih + 12} className="pp-hit" />
              <line x1={px} x2={px} y1={M.t} y2={sy(0)} />
              <circle cx={px} cy={sy(0)} r={8} />
              <text x={px} y={sy(0) + 4} textAnchor="middle">{hd.key}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
