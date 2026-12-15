import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useStore } from '../store/project';
import { formatNote, type Step } from '../math/steps';
import { useNum, useNumerals, useT } from '../i18n/i18n';
import { localizeHtml } from '../i18n/numerals';

/** TeX typeset by KaTeX, its digits in the chosen style (localizeHtml: the layout and the MathML keep 0-9). */
export function Tex({ tex, className = 'alg-tex' }: { tex: string; className?: string }) {
  const numerals = useNumerals();
  const html = useMemo(() => {
    try { return localizeHtml(katex.renderToString(tex, { throwOnError: false, strict: false }), numerals); } catch { return tex; }
  }, [tex, numerals]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A worked solution from the phase-1 steps code (algebra rows and CAS rows). `load` runs once per change of it. */
export function StepsList({ load }: { load: () => Step[] | null }) {
  const t = useT();
  const num = useNum();
  const lang = useStore((s) => s.settings.lang);
  const steps = useMemo(() => { try { return load(); } catch { return null; } }, [load]);
  if (!steps?.length) return <div className="alg-note">{t('steps.none')}</div>;
  return (
    <ol className="steps-list" onClick={(e) => e.stopPropagation()}>
      {steps.map((s, i) => (
        <li key={i}>
          <Tex tex={s.tex} className="step-tex" />
          <div className="step-note">{num(formatNote(s, t, lang === 'ar' ? '، ' : ', '))}</div>
        </li>
      ))}
    </ol>
  );
}
