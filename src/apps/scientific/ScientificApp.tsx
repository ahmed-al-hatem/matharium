import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useStore } from '../../store/project';
import { useNum, useT } from '../../i18n/i18n';
import { MathField } from '../../components/MathField';
import { Icon } from '../../components/Icons';
import { download, baseName } from '../../io/fileio';
import { fmt } from '../../math/solve';
import { toExact } from '../../math/exact';
import { evaluateRows, exportCsv, exportText, tableValues, type RowResult } from './calc';
import { stats1, stats2, type StatLine } from './stats2';
import { emptyData, migrateSciData, rowId, type SciData, type SciRow } from './data';
import { announce, resultMessage } from '../../components/announce';
import './scientific.css';

type Tab = 'calc' | 'table' | 'stats';
type T = (key: string) => string;
type Fmt = (v: number) => string;

/** The current app's data, or a fresh history (not written until the first edit). */
function useSciData(): [SciData, (patch: Partial<SciData>) => void] {
  const raw = useStore((s) => s.data);
  const fresh = useRef<SciData | null>(null);
  // checked on every read, not only when a file is opened: a state of the wrong shape starts a fresh history, not a crash
  const checked = useMemo(() => (raw === undefined ? undefined : migrateSciData(raw)), [raw]);
  const data = checked ?? (fresh.current ??= emptyData());
  const update = (patch: Partial<SciData>) => {
    const st = useStore.getState().data;
    const cur = (st === undefined ? undefined : migrateSciData(st)) ?? data;
    useStore.getState().setData({ ...cur, ...patch });
  };
  return [data, update];
}

const sub = (s: string, v: string) => s.replace('{0}', v);

function errorText(r: RowResult, t: T) {
  if (r.errCode === 'undef' || r.errCode === 'unknownFn') return sub(t(`sci.err.${r.errCode}`), r.symbol ?? '');
  if (r.errCode) return t(`sci.err.${r.errCode}`);
  return r.error ?? '';
}

/** What a row shows as its result (also what the export writes). */
function resultText(r: RowResult, approx: boolean): string {
  if (r.kind === 'number' || r.kind === 'list') return r.exact && !approx ? r.exact : r.display ?? '';
  if (r.kind === 'function') return r.display ?? '';
  return '';
}

/** What a screen reader hears when row `n` is entered: "Row n = result" or "Row n: error". Nothing for an empty row or a table (null). */
export function sciAnnouncement(r: RowResult | undefined, n: number, approx: boolean, t: T): string | null {
  if (!r) return null;
  const row = sub(t('sci.row'), String(n));
  if (r.kind === 'error') return resultMessage(row, errorText(r, t));
  if (r.kind === 'number' || r.kind === 'list') { const text = resultText(r, approx); return text ? resultMessage(row, `= ${text}`) : null; }
  if (r.kind === 'function') return resultMessage(row, sub(t('sci.defined'), r.display ?? ''));
  return null;
}

/** Lists typed in the statistics fields: "1, 2, 3", "{1, 2, 3}" or one number per line. */
function parseList(src: string): number[] | null {
  const parts = src.replace(/[{}]/g, ' ').split(/[\s,;،]+/).filter(Boolean);
  if (!parts.length) return null;
  const xs = parts.map((p) => Number(p.replace(/[−–]/g, '-')));
  return xs.every(Number.isFinite) ? xs : null;
}

export function ScientificApp() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('calc');
  const angle = useStore((s) => s.settings.angle);
  const keyboardOpen = useStore((s) => s.keyboardOpen);
  return (
    <section className="stage sci" aria-label={t('app.scientific.title')}>
      <div className="sci-bar">
        <div className="sci-tabs" role="tablist">
          {(['calc', 'table', 'stats'] as const).map((id) => (
            <button key={id} role="tab" id={`sci-tab-${id}`} aria-selected={tab === id} aria-controls={`sci-pane-${id}`}
              className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{t(`sci.tab.${id}`)}</button>
          ))}
        </div>
        <button className="sci-angle" onClick={() => useStore.getState().openSettings('general')}
          title={t('angleUnit')} aria-label={`${t('angleUnit')}: ${t(`angle.${angle}`)}`}>
          {angle === 'deg' ? 'DEG' : 'RAD'}
        </button>
      </div>
      <div className="sci-scroll" role="tabpanel" id={`sci-pane-${tab}`} aria-labelledby={`sci-tab-${tab}`}>
        {tab === 'calc' && <CalcPane t={t} />}
        {tab === 'table' && <TablePane t={t} />}
        {tab === 'stats' && <StatsPane t={t} />}
      </div>
      {!keyboardOpen && (
        <button className="fab kb-toggle" onClick={() => useStore.getState().setKeyboard(true)} aria-label={t('keyboard')} title={t('keyboard')}><Icon.keyboard /></button>
      )}
    </section>
  );
}

function useEvalOpts() {
  const angle = useStore((s) => s.settings.angle);
  const digits = useStore((s) => s.settings.digits);
  const sigFigs = useStore((s) => s.settings.sigFigs);
  return useMemo(() => ({ angle, digits, sigFigs }), [angle, digits, sigFigs]);
}

function CalcPane({ t }: { t: T }) {
  const [data, update] = useSciData();
  const opts = useEvalOpts();
  const exactDefault = useStore((s) => s.settings.exact);
  const [focusId, setFocusId] = useState<string | null>(null);
  const rows = data.rows;
  const { results } = useMemo(() => evaluateRows(rows, opts), [rows, opts]);

  // keep the random numbers a row drew, so other edits do not reshuffle them
  useEffect(() => {
    if (results.some((r, i) => r.rnd && !rows[i].rnd)) {
      update({ rows: rows.map((row, i) => (results[i]?.rnd && !row.rnd ? { ...row, rnd: results[i].rnd } : row)) });
    }
  });

  const setRow = (id: string, patch: Partial<SciRow>) => update({ rows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const focusRow = (id: string) => setTimeout(() => {
    const el = document.querySelector<HTMLInputElement>(`[data-row="${id}"] input`);
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  });
  const next = (i: number) => {
    const msg = sciAnnouncement(results[i], i + 1, rows[i].approx ?? !exactDefault, t);
    if (msg) announce(msg);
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
    if (!window.confirm(t('sci.clearConfirm'))) return;
    const id = rowId();
    update({ rows: [{ id, input: '' }] });
    setFocusId(id);
  };
  const exportRows = () => rows.map((r, i) => ({ input: r.input, result: resultText(results[i], r.approx ?? !exactDefault) }))
    .filter((r) => r.input.trim());
  const save = (kind: 'txt' | 'csv') => {
    const out = exportRows();
    const text = kind === 'txt' ? exportText(out) : exportCsv(out);
    download(new Blob([text], { type: kind === 'txt' ? 'text/plain' : 'text/csv' }), `${baseName()}-calculator.${kind}`);
  };

  return (
    <>
      <ol className="sci-rows">
        {rows.map((row, i) => {
          const r = results[i];
          const approx = row.approx ?? !exactDefault;
          return (
            <li key={row.id} className={`sci-row${r.kind === 'error' ? ' bad' : ''}`} data-row={row.id}>
              <span className="sci-num" aria-hidden="true">{i + 1})</span>
              <div className="sci-body">
                <MathField value={row.input} autoFocus={focusId === row.id} ariaLabel={sub(t('sci.row'), String(i + 1))}
                  placeholder={i === rows.length - 1 ? t('sci.placeholder') : undefined}
                  onChange={(v) => setRow(row.id, { input: v, rnd: undefined })} onSubmit={() => next(i)} />
                <RowOutput r={r} approx={approx} t={t} opts={opts} onToggle={() => setRow(row.id, { approx: !approx })} />
              </div>
              {(rows.length > 1 || row.input) && (
                <button className="icon-btn sci-del" aria-label={sub(t('sci.deleteRow'), String(i + 1))} title={t('sci.deleteRowShort')}
                  onClick={() => remove(row.id)}><Icon.close /></button>
              )}
            </li>
          );
        })}
      </ol>
      <div className="sci-actions">
        <button className="ghost-btn" onClick={() => save('txt')}><Icon.download />{t('sci.exportText')}</button>
        <button className="ghost-btn" onClick={() => save('csv')}><Icon.download />CSV</button>
        <button className="ghost-btn" onClick={clearAll}>{t('sci.clear')}</button>
      </div>
    </>
  );
}

function RowOutput({ r, approx, t, opts, onToggle }: { r: RowResult; approx: boolean; t: T; opts: { digits: number; sigFigs: boolean }; onToggle(): void }) {
  const num = useNum();
  if (r.kind === 'empty') return null;
  // no live role: rows are evaluated on every keystroke; the error is read out on Enter (sciAnnouncement)
  if (r.kind === 'error') return <div className="sci-error">{errorText(r, t)}</div>;
  if (r.kind === 'function') return <div className="sci-note">{sub(t('sci.defined'), num(r.display ?? ''))}</div>;
  if (r.kind === 'stats') return <StatTable lines={r.lines!} t={t} f={(v) => (approx ? null : toExact(v)?.text) ?? fmt(v, opts.digits, opts.sigFigs)} />;
  const text = resultText(r, approx);
  return (
    // ltr as a whole: in Arabic a right-to-left line would move the "=" after the value ("3 =")
    <div className="sci-result" dir="ltr">
      <span className="eq">=</span><bdi className="sci-value" dir="ltr">{num(text)}</bdi>
      {r.exact && (
        <button className={`approx-btn ${approx ? 'on' : ''}`} aria-pressed={approx} aria-label={approx ? t('showExact') : t('showDecimal')}
          title={approx ? t('showExact') : t('showDecimal')} onClick={onToggle}>≈</button>
      )}
    </div>
  );
}

function StatTable({ lines, t, f }: { lines: StatLine[]; t: T; f: Fmt }) {
  const num = useNum();
  return (
    <table className="values sci-stats">
      <tbody>
        {lines.map((l) => (
          <tr key={l.id}><th scope="row">{t(`sci.stat.${l.id}`)}</th><td dir="ltr">{Number.isNaN(l.value) ? '—' : num(f(l.value))}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

function NumField({ label, value, onChange, step = 'any', min }: { label: string; value: number; onChange(v: number): void; step?: string; min?: number }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { if (Number(draft) !== value) setDraft(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const bad = draft.trim() === '' || !Number.isFinite(Number(draft));
  return (
    <label>{label}
      <input className="field" type="number" step={step} min={min} value={draft} aria-invalid={bad || undefined}
        onChange={(e) => { setDraft(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}

function TablePane({ t }: { t: T }) {
  const num = useNum();
  const [data, update] = useSciData();
  const opts = useEvalOpts();
  const cfg = data.table;
  const set = (patch: Partial<SciData['table']>) => update({ table: { ...cfg, ...patch } });
  const { scope } = useMemo(() => evaluateRows(data.rows, opts), [data.rows, opts]);
  const out = useMemo(() => {
    if (!cfg.fn.trim()) return null;
    try { return { rows: tableValues(cfg.fn, cfg.start, cfg.step, cfg.count, scope, opts.angle) }; } catch (e) {
      const r = (e as { symbol?: string }).symbol !== undefined
        ? sub(t((e as { isFunction?: boolean }).isFunction ? 'sci.err.unknownFn' : 'sci.err.undef'), (e as { symbol: string }).symbol)
        : (e as { code?: string }).code === 'args' ? t('sci.err.step') : (e as Error).message;
      return { error: r };
    }
  }, [cfg, scope, opts, t]);
  const f = (v: number) => (Number.isNaN(v) ? '—' : fmt(v, opts.digits, opts.sigFigs));
  const saveCsv = () => {
    if (!out?.rows) return;
    const csv = ['x,f(x)', ...out.rows.map((r) => `${r.x},${Number.isFinite(r.y) ? r.y : ''}`)].join('\r\n') + '\r\n';
    download(new Blob([csv], { type: 'text/csv' }), `${baseName()}-table.csv`);
  };
  return (
    <div className="sci-pane">
      <label className="sci-fn">
        <span>f(x) =</span>
        <MathField value={cfg.fn} onChange={(v) => set({ fn: v })} onSubmit={() => { if (out?.error) announce(out.error); }} placeholder={t('sci.table.placeholder')} ariaLabel={t('sci.table.fn')} />
      </label>
      <div className="table-cfg">
        <NumField label={t('table.start')} value={cfg.start} onChange={(v) => set({ start: v })} />
        <NumField label={t('table.step')} value={cfg.step} onChange={(v) => set({ step: v })} />
        <NumField label={t('sci.table.count')} value={cfg.count} step="1" min={1} onChange={(v) => set({ count: Math.max(1, Math.min(200, Math.round(v))) })} />
      </div>
      {!out && <p className="empty-hint">{t('sci.table.empty')}</p>}
      {/* recomputed on every keystroke, so no live role: read out on Enter in the f(x) field */}
      {out?.error && <div className="sci-error">{out.error}</div>}
      {out?.rows && (
        <>
          <table className="values sci-values">
            <thead><tr><th>x</th><th>f(x)</th></tr></thead>
            <tbody>{out.rows.map((r) => <tr key={r.x}><td dir="ltr">{num(f(r.x))}</td><td dir="ltr">{num(f(r.y))}</td></tr>)}</tbody>
          </table>
          <div className="sci-actions"><button className="ghost-btn" onClick={saveCsv}><Icon.download />CSV</button></div>
        </>
      )}
    </div>
  );
}

function StatsPane({ t }: { t: T }) {
  const [data, update] = useSciData();
  const opts = useEvalOpts();
  const s = data.stats;
  const set = (patch: Partial<SciData['stats']>) => update({ stats: { ...s, ...patch } });
  const errorId = useId();
  const xs = parseList(s.xs), ys = s.ys.trim() ? parseList(s.ys) : null;
  let lines: StatLine[] | null = null, error = '';
  if (s.xs.trim() && !xs) error = t('sci.err.listX');
  else if (s.ys.trim() && !ys) error = t('sci.err.listY');
  else if (xs) {
    try { lines = ys ? stats2(xs, ys) : stats1(xs); } catch { error = t('sci.err.sameLength'); }
  }
  const errorProps = error ? { 'aria-invalid': true, 'aria-describedby': errorId, onBlur: () => announce(error) } : {};
  return (
    <div className="sci-pane">
      <label className="sci-list">{t('sci.stats.x')}
        <textarea className="field" rows={2} dir="ltr" value={s.xs} onChange={(e) => set({ xs: e.target.value })} placeholder="1, 2, 3, 4" {...errorProps} />
      </label>
      <label className="sci-list">{t('sci.stats.y')}
        <textarea className="field" rows={2} dir="ltr" value={s.ys} onChange={(e) => set({ ys: e.target.value })} placeholder={t('sci.stats.yHint')} {...errorProps} />
      </label>
      {!s.xs.trim() && <p className="empty-hint">{t('sci.stats.empty')}</p>}
      {/* checked on every keystroke, so no live role: the fields point to it, and it is read out when a field is left */}
      {error && <div className="sci-error" id={errorId}>{error}</div>}
      {lines && (
        <>
          <h2 className="sci-h">{t(ys ? 'sci.stats.two' : 'sci.stats.one')}</h2>
          <StatTable lines={lines} t={t} f={(v) => fmt(v, opts.digits, opts.sigFigs)} />
          {ys && <p className="sci-note">{t('sci.stats.line')}</p>}
        </>
      )}
    </div>
  );
}
