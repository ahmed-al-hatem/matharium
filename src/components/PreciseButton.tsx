import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/i18n';
import { computePrecise } from '../math/preciseIntegral';

/**
 * "Compute more precisely" under a definite integral that the time limit cut off. While its computation runs the
 * button says so, is disabled and marked busy (a second press cannot start a second run).
 */
export function PreciseButton({ busy, onClick, className = '' }: { busy: boolean; onClick(): void; className?: string }) {
  const t = useT();
  return (
    <button className={`steps-btn precise-btn ${className}`} disabled={busy} aria-busy={busy} title={t('integral.morePreciseHint')}
      onClick={(e) => { e.stopPropagation(); if (!busy) onClick(); }}>
      {busy ? t('integral.computing') : t('integral.morePrecise')}
    </button>
  );
}

/**
 * The button of a Graphing / Geometry / 3D row. The longer computation runs on this thread (the integrand is a
 * compiled function of the row and the objects it uses), so it starts only on a press, after the busy state has been
 * drawn; when it finishes the rows are evaluated again and show its result in place of the cut-off one.
 */
export function RowPreciseButton({ retry }: { retry: string }) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = () => {
    setBusy(true);
    // two frames: the first paints "Computing…", the computation then starts in the next task
    requestAnimationFrame(() => setTimeout(() => {
      try { computePrecise(retry); } finally { if (alive.current) setBusy(false); }
    }, 0));
  };
  return <PreciseButton busy={busy} onClick={run} />;
}
