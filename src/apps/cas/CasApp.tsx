import { useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE, useStore } from '../../store/project';
import { useT } from '../../i18n/i18n';
import { MathField } from '../../components/MathField';
import { Icon } from '../../components/Icons';
import { StepsList, Tex } from '../../components/StepsList';
import { Canvas2D } from '../../graph2d/Canvas2D';
import { parseExpr } from '../../math/compile';
import { polyCoefficients } from '../../math/exact';
import { derivativeSteps, factorSteps, solveSteps, systemSteps, type Step } from '../../math/steps';
import type { MObj } from '../../math/types';
import { useCasResults } from './client';
import { PreciseButton } from '../../components/PreciseButton';
import { CAS_COMMANDS, emptyCasData, migrateCasData, rowId, type CasData, type CasRow } from './data';
import { CAS_COMMAND_SPECS } from '../../math/commands/cas';
import { signature } from '../../math/commands';
import type { CasResult, StepsRef } from './engine';
import { announce, resultMessage } from '../../components/announce';
import './cas.css';

type T = (key: string) => string;
const sub = (s: string, v: string) => s.replace('{0}', v);
/** A text with {0}, {1}… replaced by left-to-right pieces of math (kept apart from Arabic text around them). */
const fill = (s: string, parts: string[]) =>
  s.split(/\{(\d)\}/).map((x, i) => (i % 2 ? <bdi key={i} dir="ltr"><code>{parts[+x]}</code></bdi> : x));

/** The current app's data, or fresh rows (not written until the first edit). */
function useCasData(): [CasData, (patch: Partial<CasData>) => void] {
  const raw = useStore((s) => s.data);
  const fresh = useRef<CasData | null>(null);
  // checked on every read, not only when a file is opened: a state of the wrong shape starts fresh rows, not a crash
  const checked = useMemo(() => (raw === undefined ? undefined : migrateCasData(raw)), [raw]);
  const data = checked ?? (fresh.current ??= emptyCasData());
  const update = (patch: Partial<CasData>) => {
    const st = useStore.getState().data;
    const cur = (st === undefined ? undefined : migrateCasData(st)) ?? data;
    useStore.getState().setData({ ...cur, ...patch });
  };
  return [data, update];
}

/** Steps of the phase-1 code for a CAS row (null: none for this input). */
function loadSteps(ref: StepsRef): Step[] | null {
  const p = (s: string) => parseExpr(s, {}, [ref.kind === 'system' ? 'x' : ref.v]);
  switch (ref.kind) {
    case 'solve': return solveSteps(p(ref.lhs), p(ref.rhs), ref.v);
    case 'system': return systemSteps(ref.eqs.map(([l, r]) => [parseExpr(l), parseExpr(r)]));
    case 'factor': { const poly = polyCoefficients(p(ref.expr), ref.v); return poly ? factorSteps(poly, ref.v) : null; }
    case 'derivative': return derivativeSteps(p(ref.expr), ref.v);
  }
}

/** What a screen reader hears when row `n` is entered: "Row n: result" or "Row n: error". Nothing for an empty row (null). */
export function casAnnouncement(r: CasResult | undefined, n: number, approx: boolean, t: T): string | null {
  if (!r || r.kind === 'empty') return null;
  if (r.kind === 'error') return resultMessage(sub(t('cas.row'), String(n)), errorText(r, t));
  const text = r.kind === 'bool' ? t(r.bool ? 'cas.true' : 'cas.false') : (approx && r.approxText ? r.approxText : r.text) ?? '';
  return text ? resultMessage(sub(t('cas.row'), String(n)), text) : null;
}

const QUICK = [
  { id: 'exact', label: '=', cmd: null },
  { id: 'approx', label: '≈', cmd: null },
  { id: 'solve', label: null, cmd: 'Solve' },
  { id: 'factor', label: null, cmd: 'Factor' },
  { id: 'expand', label: null, cmd: 'Expand' },
] as const;

export function CasApp() {
  const t = useT();
  const lang = useStore((s) => s.settings.lang);
  const [data, update] = useCasData();
  const digits = useStore((s) => s.settings.digits);
  const sigFigs = useStore((s) => s.settings.sigFigs);
  const exactDefault = useStore((s) => s.settings.exact);
  const keyboardOpen = useStore((s) => s.keyboardOpen);
  const rows = data.rows;
  const inputs = useMemo(() => rows.map((r) => r.input), [rows]);
  const { results, pending, precise, computePrecise } = useCasResults(inputs, digits, sigFigs);
  const [focusId, setFocusId] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  // the row entered (Enter or a quick button), read out once its result is in; ready: the result shown is for its input
  const say = useRef<{ id: string; ready: boolean } | null>(null);
  const trySay = () => {
    const s = say.current;
    if (!s) return;
    const i = rows.findIndex((r) => r.id === s.id);
    if (i < 0) { say.current = null; return; }
    if (pending[i]) { s.ready = true; return; }
    if (!s.ready || !results[i]) return;
    say.current = null;
    const msg = casAnnouncement(results[i], i + 1, rows[i].approx ?? !exactDefault, t);
    if (msg) announce(msg);
  };
  useEffect(trySay, [results, pending, rows]); // eslint-disable-line react-hooks/exhaustive-deps

  // the graph's tools would add objects the rows do not own
  useEffect(() => { useStore.getState().setTool('move'); }, []);

  // the rows with their dot on are the graph's objects
  const shown = useMemo(() => {
    const out: MObj[] = [];
    rows.forEach((row, i) => {
      const g = results[i]?.graph;
      if (!row.show || !g) return;
      const fn = /^([A-Za-z]\w*)\(x\) =/.exec(g)?.[1];
      out.push({ id: `cas-${row.id}`, name: fn ?? `r${i + 1}`, input: g, color: row.color ?? PALETTE[0], visible: true, fixed: true });
    });
    return out;
  }, [rows, results]);
  useEffect(() => {
    const cur = useStore.getState().objects;
    if (JSON.stringify(cur) !== JSON.stringify(shown)) useStore.setState({ objects: shown });
  }, [shown]);
  const split = shown.length > 0;

  const setRow = (id: string, patch: Partial<CasRow>) => update({ rows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const focusRow = (id: string) => setTimeout(() => {
    const el = document.querySelector<HTMLInputElement>(`[data-row="${id}"] input`);
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  });
  const next = (i: number) => {
    if (rows[i].input.trim()) { say.current = { id: rows[i].id, ready: true }; trySay(); }
    if (i < rows.length - 1) { focusRow(rows[i + 1].id); return; }
    if (!rows[i].input.trim()) return;
    const id = rowId();
    update({ rows: [...rows, { id, input: '' }] });
    setFocusId(id);
  };
  const remove = (id: string) => {
    const left = rows.filter((r) => r.id !== id);
    update({ rows: left.length ? left : [{ id: rowId(), input: '' }] });
  };
  const clearAll = () => {
    if (!window.confirm(t('cas.clearConfirm'))) return;
    const id = rowId();
    update({ rows: [{ id, input: '' }] });
    setFocusId(id);
  };
  const toggleShow = (row: CasRow) => {
    const used = new Set(rows.map((r) => r.color));
    const color = row.color ?? PALETTE.find((c) => !used.has(c)) ?? PALETTE[rows.filter((r) => r.color).length % PALETTE.length];
    setRow(row.id, { show: !row.show, color });
  };

  /** Quick buttons act on the row last focused (or the last row). */
  const quick = (q: (typeof QUICK)[number]) => {
    const row = rows.find((r) => r.id === current.current) ?? rows[rows.length - 1];
    const i = rows.indexOf(row);
    if (q.cmd) {
      const inner = row.input.trim() || (i > 0 ? '$' : '');
      if (!inner) { focusRow(row.id); return; }
      const already = new RegExp(`^\\s*${q.cmd}\\s*\\(`, 'i').test(inner);
      const input = already ? inner : `${q.cmd}(${inner})`;
      say.current = { id: row.id, ready: input === row.input };
      setRow(row.id, { input });
    } else {
      const patch: Partial<CasRow> = { approx: q.id === 'approx' };
      if (!row.input.trim() && i > 0) patch.input = '$';
      if (row.input.trim() || patch.input) say.current = { id: row.id, ready: !patch.input };
      setRow(row.id, patch);
    }
    focusRow(row.id);
  };

  return (
    <section className={`stage cas${split ? ' split' : ''}`} aria-label={t('app.cas.title')}>
      <div className="cas-side">
        <div className="cas-bar" role="toolbar" aria-label={t('cas.quick')}>
          {QUICK.map((q) => (
            <button key={q.id} className={`cas-quick ${q.label ? 'sym' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => quick(q)}
              title={t(`cas.quick.${q.id}`)} aria-label={t(`cas.quick.${q.id}`)}>
              {q.label ?? t(`cas.quick.${q.id}`)}
            </button>
          ))}
        </div>
        <div className="cas-scroll">
          <ol className="cas-rows">
            {rows.map((row, i) => {
              const r = results[i];
              const approx = row.approx ?? !exactDefault;
              const drawable = !!r?.graph;
              return (
                <li key={row.id} className={`cas-row${r?.kind === 'error' ? ' bad' : ''}`} data-row={row.id}
                  onFocusCapture={() => { current.current = row.id; }}>
                  <div className="cas-gutter">
                    <span className="cas-num" aria-hidden="true">{i + 1}</span>
                    <button className={`cas-dot${row.show ? ' on' : ''}`} style={{ '--dot': row.color ?? PALETTE[0] } as React.CSSProperties}
                      aria-pressed={!!row.show} disabled={!drawable && !row.show}
                      aria-label={sub(t(row.show ? 'cas.hideGraph' : 'cas.showGraph'), String(i + 1))}
                      title={drawable ? t(row.show ? 'cas.hideGraphShort' : 'cas.showGraphShort') : t('cas.cantDraw')}
                      onClick={() => toggleShow(row)} />
                  </div>
                  <div className="cas-body">
                    <MathField value={row.input} autoFocus={focusId === row.id} ariaLabel={sub(t('cas.row'), String(i + 1))} preview
                      placeholder={i === rows.length - 1 ? t('cas.placeholder') : undefined}
                      onChange={(v) => setRow(row.id, { input: v })} onSubmit={() => next(i)} />
                    <RowOutput r={r} busy={pending[i]} approx={approx} t={t} onToggle={() => setRow(row.id, { approx: !approx })}
                      preciseBusy={precise[i] && pending[i]} onPrecise={() => computePrecise(i)} />
                  </div>
                  {(rows.length > 1 || row.input) && (
                    <button className="icon-btn cas-del" aria-label={sub(t('cas.deleteRow'), String(i + 1))} title={t('cas.deleteRowShort')}
                      onClick={() => remove(row.id)}><Icon.close /></button>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="cas-actions">
            <button className="ghost-btn" onClick={clearAll}>{t('cas.clear')}</button>
          </div>
          <details className="cas-help cas-sigs">
            <summary>{t('cas.help.commands')} <bdi dir="ltr">{CAS_COMMANDS.join(', ')}</bdi></summary>
            <ul>
              {CAS_COMMAND_SPECS.map((c) => (
                <li key={c.name}>{c.sigs.map((sig, i) => <code key={i} dir="ltr">{signature(c.name, sig, lang)}</code>)}</li>
              ))}
            </ul>
          </details>
          <p className="cas-help">{fill(t('cas.help.refs'), ['$1', '$', 'f(x) := …'])}</p>
        </div>
      </div>
      {split && (
        <div className="cas-graph">
          <Canvas2D />
          <div className="view-ctrls">
            <button className="fab" onClick={() => useStore.getState().resetView()} aria-label={t('home')} title={t('home')}><Icon.home /></button>
            <button className="fab" onClick={() => useStore.getState().zoom(1.25)} aria-label={t('zoomIn')} title={t('zoomIn')}><Icon.zoomIn /></button>
            <button className="fab" onClick={() => useStore.getState().zoom(0.8)} aria-label={t('zoomOut')} title={t('zoomOut')}><Icon.zoomOut /></button>
          </div>
        </div>
      )}
      {!keyboardOpen && (
        <button className="fab kb-toggle" onClick={() => useStore.getState().setKeyboard(true)} aria-label={t('keyboard')} title={t('keyboard')}><Icon.keyboard /></button>
      )}
    </section>
  );
}

function errorText(r: CasResult, t: T) {
  const msg = t(`cas.err.${r.errCode}`);
  if (r.errCode === 'engine' && r.error) return `${msg} (${r.error})`;
  return sub(msg, r.arg ?? '');
}

function RowOutput({ r, busy, approx, t, onToggle, preciseBusy, onPrecise }: {
  r: CasResult | undefined; busy: boolean; approx: boolean; t: T; onToggle(): void; preciseBusy: boolean; onPrecise(): void;
}) {
  const [stepsOpen, setStepsOpen] = useState(false);
  const steps = r?.steps;
  const load = useMemo(() => (steps ? () => loadSteps(steps) : null), [steps]);
  // no live roles here: rows recompute while typing; the result or error is read out on Enter (casAnnouncement)
  if (!r) return busy ? <div className="cas-busy">{t('cas.working')}</div> : null;
  if (r.kind === 'empty') return null;
  if (r.kind === 'error') {
    return (
      <>
        <div className="cas-error">{errorText(r, t)}</div>
        {/* an integral cut off by the time limit: the worker computes the row again with a longer one */}
        {r.errCode === 'integralTimeLimit' && <PreciseButton className="cas-precise" busy={preciseBusy} onClick={onPrecise} />}
      </>
    );
  }
  const hasApprox = !!r.approxTex;
  const showApprox = approx && hasApprox;
  const text = r.kind === 'bool' ? t(r.bool ? 'cas.true' : 'cas.false') : (showApprox ? r.approxText : r.text) ?? '';
  return (
    <>
      {/* ltr as a whole: in Arabic a right-to-left line would put the arrow after the value */}
      <div className={`cas-result${busy ? ' stale' : ''}`} dir="ltr" data-text={text}>
        <span className="cas-arrow" aria-hidden="true">{showApprox ? '≈' : '→'}</span>
        {r.kind === 'bool' ? <bdi className="cas-bool">{text}</bdi> : <Tex tex={`\\displaystyle ${(showApprox ? r.approxTex : r.tex) ?? ''}`} className="cas-tex" />}
        {hasApprox && (
          <button className={`approx-btn ${approx ? 'on' : ''}`} aria-pressed={approx} aria-label={approx ? t('showExact') : t('showDecimal')}
            title={approx ? t('showExact') : t('showDecimal')} onClick={onToggle}>≈</button>
        )}
      </div>
      {load && (
        <button className={`steps-btn cas-steps ${stepsOpen ? 'on' : ''}`} aria-expanded={stepsOpen} onClick={() => setStepsOpen(!stepsOpen)}>
          {stepsOpen ? t('steps.hide') : t('steps.show')}
        </button>
      )}
      {load && stepsOpen && <StepsList load={load} />}
    </>
  );
}
