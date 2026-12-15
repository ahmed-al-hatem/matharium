import { useMemo } from 'react';
import {
  CONTINUOUS, DISCRETE, inverse, makeDist, ParamError, PARAMS, plotRange, probability, type Dist, type DistId, type ProbMode,
} from '../../math/distributions';
import { defaultParams, type DistState, type ProbData } from './data';
import { DistPlot } from './DistPlot';
import { fmtNum, fmtProb, NumField } from './NumField';
import { useNum } from '../../i18n/i18n';

type T = (key: string) => string;
type Update = (f: (d: ProbData) => ProbData) => void;

/** Round x to a step that is 1, 2 or 5 times a power of ten near `scale`. */
const roundTo = (x: number, scale: number) => {
  if (!Number.isFinite(x)) return x;
  const step = 10 ** Math.floor(Math.log10(scale > 0 ? scale : 1));
  return +(Math.round(x / step) * step).toPrecision(12);
};

/** Bounds a fresh distribution starts with: around its quartiles, rounded. */
export function defaultBounds(d: Dist): [number, number] {
  if (d.discrete) return [d.quantile(0.25), d.quantile(0.75)];
  const q1 = d.quantile(0.25), q3 = d.quantile(0.75);
  const scale = Number.isFinite(d.variance) && d.variance > 0 ? Math.sqrt(d.variance) : q3 - q1;
  let a = roundTo(q1, scale), b = roundTo(q3, scale);
  if (!(b > a)) { a = q1; b = q3; }
  return [a, b];
}

const MODES: { id: ProbMode; icon: string }[] = [
  { id: 'left', icon: 'M2 18 C6 18 7 6 12 6 L12 18 Z' },
  { id: 'interval', icon: 'M8 18 L8 8 C10 6 14 6 16 8 L16 18 Z' },
  { id: 'right', icon: 'M12 18 L12 6 C17 6 18 18 22 18 Z' },
];

export function DistributionTab({ data, update, t }: { data: ProbData; update: Update; t: T }) {
  const num = useNum();
  const s = data.dist;
  const params = s.params[s.id] ?? defaultParams(s.id);
  const defs = PARAMS[s.id];

  const made = useMemo((): { dist: Dist; error?: undefined } | { dist?: undefined; error: ParamError } => {
    try { return { dist: makeDist(s.id, params) }; } catch (e) {
      return { error: e instanceof ParamError ? e : new ParamError('prob.err.number') };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.id, params.join(',')]);
  const dist = made.dist;

  const setDist = (patch: Partial<DistState>) => update((d) => ({ ...d, dist: { ...d.dist, ...patch } }));

  const chooseDist = (id: DistId) => {
    const p = s.params[id] ?? defaultParams(id);
    let a = s.a, b = s.b;
    try { [a, b] = defaultBounds(makeDist(id, p)); } catch { /* keep the bounds */ }
    setDist({ id, a, b, overlay: s.overlay && DISCRETE.includes(id as never) });
  };
  const setParam = (i: number, v: number) => {
    const next = [...params];
    next[i] = v;
    setDist({ params: { ...s.params, [s.id]: next } });
  };

  const range = useMemo(() => (dist ? plotRange(dist) : ([0, 1] as [number, number])), [dist]);
  const p = dist ? probability(dist, s.mode, s.a, s.b) : NaN;
  const digits = data.digits;

  const snap = (x: number) => {
    if (!dist) return x;
    if (dist.discrete) return Math.round(x);
    const span = range[1] - range[0];
    const dec = Math.max(0, -Math.floor(Math.log10(span / 1000)));
    return +x.toFixed(Math.min(dec, 10));
  };
  const onDrag = (key: 'a' | 'b', x: number) => {
    x = snap(x);
    if (s.mode === 'interval') {
      if (key === 'a') setDist({ a: Math.min(x, s.b) }); else setDist({ b: Math.max(x, s.a) });
    } else setDist({ [key]: x });
  };
  const onProb = (v: number) => {
    if (!dist || s.mode === 'interval') return;
    const x = inverse(dist, s.mode, v);
    if (Number.isFinite(x)) setDist(s.mode === 'left' ? { b: x } : { a: x });
  };

  const handles = s.mode === 'left' ? [{ key: 'b' as const, x: s.b, label: t('prob.bound.b') }]
    : s.mode === 'right' ? [{ key: 'a' as const, x: s.a, label: t('prob.bound.a') }]
      : [{ key: 'a' as const, x: s.a, label: t('prob.bound.a') }, { key: 'b' as const, x: s.b, label: t('prob.bound.b') }];
  const shade: [number, number][] = s.mode === 'left' ? [[-Infinity, s.b]] : s.mode === 'right' ? [[s.a, Infinity]] : [[s.a, s.b]];
  const discrete = DISCRETE.includes(s.id as never);
  const boundField = (key: 'a' | 'b') => (
    <NumField className="field pp-bound" value={s[key]} aria-label={t(`prob.bound.${key}`)} data-bound={key}
      format={(v) => fmtNum(v, Math.max(digits, 4))}
      valid={(v) => !discrete || Number.isInteger(v)}
      onValue={(v) => setDist(s.mode === 'interval' ? (key === 'a' ? { a: Math.min(v, s.b) } : { b: Math.max(v, s.a) }) : { [key]: v })} />
  );

  return (
    <div className="pp-dist">
      <div className="pp-controls">
        <label className="pp-row">
          <span className="pp-label">{t('prob.distribution')}</span>
          <select className="field pp-select" value={s.id} onChange={(e) => chooseDist(e.target.value as DistId)} aria-label={t('prob.distribution')}>
            <optgroup label={t('prob.group.continuous')}>
              {CONTINUOUS.map((id) => <option key={id} value={id}>{t(`prob.dist.${id}`)}</option>)}
            </optgroup>
            <optgroup label={t('prob.group.discrete')}>
              {DISCRETE.map((id) => <option key={id} value={id}>{t(`prob.dist.${id}`)}</option>)}
            </optgroup>
          </select>
        </label>
        <div className="pp-params">
          {defs.map((d, i) => (
            <label key={`${s.id}-${d.key}`} className="pp-param" title={t(`prob.param.${d.key}`)}>
              <span className="pp-sym" dir="ltr">{d.symbol}</span>
              <NumField value={params[i]} onValue={(v) => setParam(i, v)} aria-label={`${d.symbol} — ${t(`prob.param.${d.key}`)}`} data-param={d.key} />
              <span className="pp-pname">{t(`prob.param.${d.key}`)}</span>
            </label>
          ))}
        </div>
        {made.error && (
          <p className="pp-error" role="alert">
            {made.error.param ? `${t(`prob.param.${made.error.param}`)}: ` : ''}{t(made.error.key)}
          </p>
        )}
        <div className="pp-modes" dir="ltr" role="radiogroup" aria-label={t('prob.mode')}>
          {MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={s.mode === m.id} className={s.mode === m.id ? 'active' : ''}
              title={t(`prob.mode.${m.id}`)} aria-label={t(`prob.mode.${m.id}`)} onClick={() => setDist({ mode: m.id })}>
              <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
                <path d="M2 18 C6 18 7 6 12 6 S18 18 22 18" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <path d={m.icon} fill="currentColor" opacity=".5" />
              </svg>
            </button>
          ))}
        </div>
        <div className="pp-result" dir="ltr">
          <span className="pp-p">P(</span>
          {s.mode !== 'left' && boundField('a')}
          {s.mode === 'interval' && <span className="pp-op">≤</span>}
          {s.mode === 'right' && <span className="pp-op">≤</span>}
          <span className="pp-x">X</span>
          {s.mode !== 'right' && <span className="pp-op">≤</span>}
          {s.mode !== 'right' && boundField('b')}
          <span className="pp-p">)</span>
          <span className="pp-op">=</span>
          {s.mode === 'interval' ? (
            <output className="pp-prob" aria-label={t('prob.probability')}>{dist ? num(fmtProb(p, digits)) : '—'}</output>
          ) : (
            <NumField className="field pp-prob" value={p} format={(v) => fmtProb(v, digits)} valid={(v) => v >= 0 && v <= 1}
              onValue={onProb} aria-label={t('prob.probability')} title={t('prob.inverseHint')} />
          )}
        </div>
        <div className="pp-options">
          <label className="check"><input type="checkbox" checked={s.cumulative} onChange={(e) => setDist({ cumulative: e.target.checked })} />{t('prob.cumulative')}</label>
          {discrete && (
            <label className="check"><input type="checkbox" checked={s.overlay} onChange={(e) => setDist({ overlay: e.target.checked })} />{t('prob.overlay')}</label>
          )}
          <label className="pp-digits">
            {t('prob.digits')}
            <select className="field" value={digits} onChange={(e) => update((d) => ({ ...d, digits: +e.target.value }))}>
              {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        {dist && (
          <p className="pp-moments muted" dir="ltr">
            μ = {Number.isFinite(dist.mean) ? num(fmtNum(dist.mean, 4)) : '—'} &nbsp; σ = {Number.isFinite(dist.variance) ? num(fmtNum(Math.sqrt(dist.variance), 4)) : '—'}
          </p>
        )}
      </div>
      {dist && (
        <div className="pp-view">
          <DistPlot dist={dist} range={range} cumulative={s.cumulative} shade={shade} handles={handles} onDrag={onDrag}
            overlay={discrete && s.overlay ? { mean: dist.mean, sd: Math.sqrt(dist.variance) } : null}
            label={`${t(`prob.dist.${s.id}`)} — ${t(s.cumulative ? 'prob.cdf' : discrete ? 'prob.pmf' : 'prob.pdf')}`} />
          {discrete && <PmfTable dist={dist} range={range} shade={shade} digits={digits} t={t} />}
        </div>
      )}
    </div>
  );
}

const MAX_ROWS = 400;

function PmfTable({ dist, range, shade, digits, t }: { dist: Dist; range: [number, number]; shade: [number, number][]; digits: number; t: T }) {
  const num = useNum();
  const rows: number[] = [];
  for (let k = Math.ceil(range[0]); k <= range[1] && rows.length < MAX_ROWS; k++) rows.push(k);
  return (
    <div className="pp-table-wrap">
      <table className="pp-table" dir="ltr" aria-label={t('prob.table')}>
        <thead><tr><th scope="col">k</th><th scope="col">P(X = k)</th><th scope="col">P(X ≤ k)</th></tr></thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k} className={shade.some(([a, b]) => k >= a - 1e-9 && k <= b + 1e-9) ? 'on' : ''}>
              <td>{num(String(k))}</td><td>{num(fmtProb(dist.pdf(k), digits))}</td><td>{num(fmtProb(dist.cdf(k), digits))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
