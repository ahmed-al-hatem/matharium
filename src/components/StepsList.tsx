import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useStore } from '../store/project';
import { formatNote, type Step } from '../math/steps';
import { useT } from '../i18n/i18n';

export function Tex({ tex, className = 'alg-tex' }: { tex: string; className?: string }) {
  const html = useMemo(() => {
    try { return katex.renderToString(tex, { throwOnError: false, strict: false }); } catch { return tex; }
  }, [tex]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A worked solution from the phase-1 steps code (algebra rows and CAS rows). `load` runs once per change of it. */
export function StepsList({ load }: { load: () => Step[] | null }) {
  const t = useT();
  const lang = useStore((s) => s.settings.lang);
  const steps = useMemo(() => { try { return load(); } catch { return null; } }, [load]);
  if (!steps?.length) return <div className="alg-note">{t('steps.none')}</div>;
  return (
    <ol className="steps-list" onClick={(e) => e.stopPropagation()}>
      {steps.map((s, i) => (
        <li key={i}>
          <Tex tex={s.tex} className="step-tex" />
          <div className="step-note">{formatNote(s, t, lang === 'ar' ? '، ' : ', ')}</div>
        </li>
      ))}
    </ol>
  );
}
