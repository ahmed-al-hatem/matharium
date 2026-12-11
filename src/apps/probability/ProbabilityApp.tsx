import { useCallback, useMemo, useRef, type KeyboardEvent } from 'react';
import { useStore } from '../../store/project';
import { useT } from '../../i18n/i18n';
import { Icon } from '../../components/Icons';
import { DEFAULT_DATA, migrateProbData, type ProbData, type ProbTab } from './data';
import { DistributionTab } from './DistributionTab';
import { StatsTab } from './StatsTab';
import './probability.css';

const TABS: ProbTab[] = ['dist', 'stats'];

const readData = (raw: unknown): ProbData => (raw === undefined ? DEFAULT_DATA : migrateProbData(raw));

/** The probability calculator: distributions with shaded probabilities, and tests / intervals. */
export function ProbabilityApp() {
  const t = useT();
  // checked on every read, not only when a file is opened: a state of the wrong shape becomes defaults, not a crash
  const raw = useStore((s) => s.data);
  const data = useMemo(() => readData(raw), [raw]);
  const update = useCallback((f: (d: ProbData) => ProbData) => {
    const st = useStore.getState();
    st.setData(f(readData(st.data)));
  }, []);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (tab: ProbTab) => update((d) => ({ ...d, tab }));
  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.indexOf(data.tab);
    const rtl = document.documentElement.dir === 'rtl';
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, Home: -i, End: TABS.length - 1 - i }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const j = (i + next + TABS.length) % TABS.length;
    select(TABS[j]);
    tabRefs.current[j]?.focus();
  };

  return (
    <section className="stage prob-app" aria-label={t('app.probability.title')}>
      <div className="prob-head">
        <div className="tabs" role="tablist" aria-label={t('app.probability.title')} onKeyDown={onTabKey}>
          {TABS.map((id, i) => (
            <button key={id} ref={(el) => { tabRefs.current[i] = el; }} role="tab" id={`ptab-${id}`} aria-controls={`ppanel-${id}`}
              aria-selected={data.tab === id} tabIndex={data.tab === id ? 0 : -1} className={data.tab === id ? 'active' : ''} onClick={() => select(id)}>
              {t(`prob.tab.${id}`)}
            </button>
          ))}
        </div>
        <div className="stage-gear">
          <button className="icon-btn" onClick={() => useStore.getState().openSettings('general')} aria-label={t('settings')} title={t('settings')}><Icon.gear /></button>
        </div>
      </div>
      <div className="prob-body" role="tabpanel" id={`ppanel-${data.tab}`} aria-labelledby={`ptab-${data.tab}`}>
        {data.tab === 'dist' ? <DistributionTab data={data} update={update} t={t} /> : <StatsTab data={data} update={update} t={t} />}
      </div>
    </section>
  );
}
