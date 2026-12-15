import { useMemo } from 'react';
import { plotRange } from '../../math/distributions';
import {
  chi2Gof, chi2Independence, InputError, PROCEDURES, prop1, prop2, tMean1, tMean2, zMean1, zMean2,
  type Alt, type InferenceResult, type ProcId,
} from '../../math/inference';
import type { ProbData, StatsState } from './data';
import { DistPlot } from './DistPlot';
import { fmtNum, fmtProb, NumField } from './NumField';
import { useNum } from '../../i18n/i18n';

type T = (key: string) => string;
type Update = (f: (d: ProbData) => ProbData) => void;

/** The summary fields each procedure asks for, as [field, symbol]. */
const FIELDS: Partial<Record<ProcId, [string, string][]>> = {
  zMean1: [['mean', 'x̄'], ['sd', 'σ'], ['n', 'n'], ['mu0', 'μ₀']],
  tMean1: [['mean', 'x̄'], ['sd', 's'], ['n', 'n'], ['mu0', 'μ₀']],
  zMean2: [['mean1', 'x̄₁'], ['sd1', 'σ₁'], ['n1', 'n₁'], ['mean2', 'x̄₂'], ['sd2', 'σ₂'], ['n2', 'n₂']],
  tMean2: [['mean1', 'x̄₁'], ['sd1', 's₁'], ['n1', 'n₁'], ['mean2', 'x̄₂'], ['sd2', 's₂'], ['n2', 'n₂']],
  prop1: [['x', 'x'], ['n', 'n'], ['p0', 'p₀']],
  prop2: [['x1', 'x₁'], ['n1', 'n₁'], ['x2', 'x₂'], ['n2', 'n₂']],
};

/** Null and alternative hypotheses as text, e.g. ["μ = 5", "μ ≠ 5"]. */
function hypotheses(proc: ProcId, alt: Alt, v: Record<string, number>): [string, string] | null {
  const op = { ne: '≠', lt: '<', gt: '>' }[alt];
  switch (proc) {
    case 'zMean1': case 'tMean1': return [`μ = ${fmtNum(v.mu0)}`, `μ ${op} ${fmtNum(v.mu0)}`];
    case 'zMean2': case 'tMean2': return ['μ₁ = μ₂', `μ₁ ${op} μ₂`];
    case 'prop1': return [`p = ${fmtNum(v.p0)}`, `p ${op} ${fmtNum(v.p0)}`];
    case 'prop2': return ['p₁ = p₂', `p₁ ${op} p₂`];
    default: return null;
  }
}

function run(s: StatsState): InferenceResult {
  const v = s.values, { alt, level } = s;
  switch (s.proc) {
    case 'zMean1': return zMean1({ mean: v.mean, sd: v.sd, n: v.n, mu0: v.mu0, alt, level });
    case 'tMean1': return tMean1({ mean: v.mean, sd: v.sd, n: v.n, mu0: v.mu0, alt, level });
    case 'zMean2': return zMean2({ mean1: v.mean1, sd1: v.sd1, n1: v.n1, mean2: v.mean2, sd2: v.sd2, n2: v.n2, alt, level });
    case 'tMean2': return tMean2({ mean1: v.mean1, sd1: v.sd1, n1: v.n1, mean2: v.mean2, sd2: v.sd2, n2: v.n2, alt, level, pooled: s.pooled });
    case 'prop1': return prop1({ x: v.x, n: v.n, p0: v.p0, alt, level });
    case 'prop2': return prop2({ x1: v.x1, n1: v.n1, x2: v.x2, n2: v.n2, alt, level });
    case 'chi2Ind': return chi2Independence(s.table, level);
    case 'chi2Gof': return chi2Gof(s.observed, s.expected, level);
  }
}

export function StatsTab({ data, update, t }: { data: ProbData; update: Update; t: T }) {
  const num = useNum();
  const s = data.stats;
  const set = (patch: Partial<StatsState>) => update((d) => ({ ...d, stats: { ...d.stats, ...patch } }));
  const isChi = s.proc === 'chi2Ind' || s.proc === 'chi2Gof';
  const digits = data.digits;

  const out = useMemo((): { r: InferenceResult; error?: undefined } | { r?: undefined; error: string } => {
    try { return { r: run(s) }; } catch (e) { return { error: e instanceof InputError ? e.key : 'prob.err.number' }; }
  }, [s]);
  const r = out.r;

  const range = useMemo((): [number, number] => {
    if (!r) return [0, 1];
    let [a, b] = r.statName === 'χ²' ? plotRange(r.dist) : [-4, 4];
    if (r.statName === 'χ²') a = 0;
    if (Number.isFinite(r.stat)) { a = Math.min(a, r.stat - 0.5); b = Math.max(b, r.stat + 0.5); }
    return [a, b];
  }, [r]);
  const shade: [number, number][] = r
    ? [...(r.critical.lo !== undefined ? [[-Infinity, r.critical.lo] as [number, number]] : []),
      ...(r.critical.hi !== undefined ? [[r.critical.hi, Infinity] as [number, number]] : [])]
    : [];
  const hyp = hypotheses(s.proc, s.alt, s.values);
  const alpha = 1 - s.level;

  const setCell = (i: number, j: number, v: number) => set({ table: s.table.map((row, a) => (a === i ? row.map((x, b) => (b === j ? v : x)) : row)) });
  const resize = (dr: number, dc: number) => {
    const rows = Math.min(10, Math.max(2, s.table.length + dr)), cols = Math.min(10, Math.max(2, s.table[0].length + dc));
    set({ table: Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => s.table[i]?.[j] ?? 0)) });
  };
  const resizeGof = (d: number) => {
    const k = Math.min(20, Math.max(2, s.observed.length + d));
    set({ observed: Array.from({ length: k }, (_, i) => s.observed[i] ?? 0), expected: Array.from({ length: k }, (_, i) => s.expected[i] ?? 1) });
  };

  return (
    <div className="pp-stats">
      <div className="pp-controls">
        <label className="pp-row">
          <span className="pp-label">{t('prob.procedure')}</span>
          <select className="field pp-select" value={s.proc} onChange={(e) => set({ proc: e.target.value as ProcId })} aria-label={t('prob.procedure')}>
            {PROCEDURES.map((id) => <option key={id} value={id}>{t(`prob.proc.${id}`)}</option>)}
          </select>
        </label>

        {!isChi && (
          <div className="pp-params">
            {FIELDS[s.proc]!.map(([key, sym]) => (
              <label key={`${s.proc}-${key}`} className="pp-param" title={t(`prob.field.${key}`)}>
                <span className="pp-sym" dir="ltr">{sym}</span>
                <NumField value={s.values[key]} onValue={(v) => set({ values: { ...s.values, [key]: v } })} aria-label={`${sym} — ${t(`prob.field.${key}`)}`} data-field={key} />
                <span className="pp-pname">{t(`prob.field.${key}`)}</span>
              </label>
            ))}
          </div>
        )}

        {s.proc === 'chi2Ind' && (
          <div className="pp-grid-edit">
            <div className="pp-table-wrap">
              <table className="pp-table pp-input" dir="ltr" aria-label={t('prob.observed')}>
                <tbody>
                  {s.table.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) => (
                        <td key={j}><NumField className="field" value={v} valid={(x) => x >= 0} onValue={(x) => setCell(i, j, x)}
                          aria-label={`${t('prob.row')} ${i + 1}, ${t('prob.col')} ${j + 1}`} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pp-size">
              <span>{t('prob.rows')}</span>
              <button className="pp-mini" onClick={() => resize(-1, 0)} aria-label={`${t('prob.rows')} −`}>−</button>
              <span dir="ltr">{s.table.length}</span>
              <button className="pp-mini" onClick={() => resize(1, 0)} aria-label={`${t('prob.rows')} +`}>+</button>
              <span>{t('prob.cols')}</span>
              <button className="pp-mini" onClick={() => resize(0, -1)} aria-label={`${t('prob.cols')} −`}>−</button>
              <span dir="ltr">{s.table[0].length}</span>
              <button className="pp-mini" onClick={() => resize(0, 1)} aria-label={`${t('prob.cols')} +`}>+</button>
            </div>
          </div>
        )}

        {s.proc === 'chi2Gof' && (
          <div className="pp-grid-edit">
            <div className="pp-table-wrap">
              <table className="pp-table pp-input" dir="ltr">
                <tbody>
                  {(['observed', 'expected'] as const).map((line) => (
                    <tr key={line}>
                      <th scope="row">{t(`prob.${line}`)}</th>
                      {s[line].map((v, j) => (
                        <td key={j}><NumField className="field" value={v} valid={(x) => (line === 'observed' ? x >= 0 : x > 0)}
                          onValue={(x) => set({ [line]: s[line].map((y, b) => (b === j ? x : y)) })}
                          aria-label={`${t(`prob.${line}`)} ${j + 1}`} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pp-size">
              <span>{t('prob.categories')}</span>
              <button className="pp-mini" onClick={() => resizeGof(-1)} aria-label={`${t('prob.categories')} −`}>−</button>
              <span dir="ltr">{s.observed.length}</span>
              <button className="pp-mini" onClick={() => resizeGof(1)} aria-label={`${t('prob.categories')} +`}>+</button>
            </div>
            <p className="muted pp-note">{t('prob.expectedHint')}</p>
          </div>
        )}

        <div className="pp-options">
          {!isChi && (
            <label className="pp-digits">
              {t('prob.alternative')}
              <select className="field" value={s.alt} onChange={(e) => set({ alt: e.target.value as Alt })} aria-label={t('prob.alternative')}>
                <option value="ne">≠</option><option value="lt">&lt;</option><option value="gt">&gt;</option>
              </select>
            </label>
          )}
          <label className="pp-digits">
            {t('prob.level')}
            <NumField className="field pp-level" value={s.level} valid={(v) => v > 0 && v < 1} onValue={(v) => set({ level: v })} aria-label={t('prob.level')} />
          </label>
          {s.proc === 'tMean2' && (
            <label className="check"><input type="checkbox" checked={s.pooled} onChange={(e) => set({ pooled: e.target.checked })} />{t('prob.pooled')}</label>
          )}
        </div>
        {hyp && <p className="pp-hyp" dir="ltr">H₀: {num(hyp[0])} &nbsp;&nbsp; H₁: {num(hyp[1])}</p>}
        {out.error && <p className="pp-error" role="alert">{t(out.error)}</p>}
      </div>

      {r && (
        <div className="pp-view">
          <table className="pp-table pp-results" aria-label={t('prob.results')}>
            <tbody>
              <tr><th scope="row">{t('prob.statistic')}</th><td dir="ltr" data-out="stat">{r.statName} = {num(fmtNum(r.stat, digits))}</td></tr>
              {r.df !== undefined && <tr><th scope="row">{t('prob.df')}</th><td dir="ltr" data-out="df">{num(fmtNum(r.df, digits))}</td></tr>}
              <tr><th scope="row">{t('prob.pValue')}</th><td dir="ltr" data-out="p">{num(fmtProb(r.p, digits))}</td></tr>
              {r.estimate !== undefined && <tr><th scope="row">{t('prob.estimate')}</th><td dir="ltr">{num(fmtNum(r.estimate, digits))}</td></tr>}
              {r.se !== undefined && <tr><th scope="row">{t('prob.se')}</th><td dir="ltr">{num(fmtNum(r.se, digits))}</td></tr>}
              {r.ci && (
                <tr><th scope="row">{t('prob.interval')} <bdi dir="ltr">({num(`${fmtNum(s.level * 100, 2)}%`)})</bdi></th>
                  <td dir="ltr" data-out="ci">{num(`[${fmtNum(r.ci[0], digits)}, ${fmtNum(r.ci[1], digits)}]`)}</td></tr>
              )}
              <tr><th scope="row">{t('prob.decision')} <bdi dir="ltr">(α = {num(fmtNum(alpha, 4))})</bdi></th>
                <td className="pp-decision" data-out="decision">{t(r.p < alpha ? 'prob.reject' : 'prob.keep')}</td></tr>
            </tbody>
          </table>
          {s.proc === 'chi2Ind' && r.expected && (
            <div className="pp-table-wrap">
              <table className="pp-table" dir="ltr" aria-label={t('prob.expected')}>
                <caption>{t('prob.expected')}</caption>
                <tbody>{r.expected.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j}>{num(fmtNum(v, Math.min(digits, 4)))}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          <DistPlot dist={r.dist} range={range} shade={shade} marker={{ x: r.stat, label: r.statName }}
            label={`${t('prob.criticalRegion')} — ${r.statName}`} />
          <p className="muted pp-note">{t('prob.criticalNote')}</p>
        </div>
      )}
    </div>
  );
}
