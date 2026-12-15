import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store/project';
import { isolate, textDir, useT } from '../i18n/i18n';
import { engineErrorText } from '../i18n/engineErrors';
import { previewOf } from '../math/preview';
import { Tex } from './StepsList';

/** Typeset after this pause in typing (ms): cheap, but not on every key of a fast typist. */
export const PREVIEW_DELAY = 120;
/** "Not readable yet" waits for a longer pause, so it does not nag in the middle of typing "x^2 +". */
export const HINT_DELAY = 700;

/** `value`, once it has stayed the same for `delay` ms (`initial` until then; by default the first value at once). */
function useSettled<T>(value: T, delay: number, initial: T = value): T {
  const [settled, setSettled] = useState(initial);
  useEffect(() => {
    if (Object.is(settled, value)) return;
    const h = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(h);
  }, [value, delay, settled]);
  return settled;
}

/**
 * How Matharium reads the input being typed, under the input (MathField's `preview`). The formula is drawn
 * left to right even in an Arabic layout; a hint that the input cannot be read yet is a muted sentence in the UI
 * language, never a red error, and it waits for a pause in typing. While typing, the last readable formula stays,
 * dimmed. No live region: the input points here with aria-describedby (the plain-text reading is in .sr-only),
 * so a screen reader reads it when asked or on focus, not on every keystroke.
 * `hintDelay` 0 shows a hint at once (tests).
 */
export function LivePreview({ input, id, hintDelay = HINT_DELAY }: { input: string; id: string; hintDelay?: number }) {
  const t = useT();
  const lang = useStore((s) => s.settings.lang);
  const fast = useSettled(input, PREVIEW_DELAY);
  // no hint straight away when the preview appears with the first character typed, e.g. "("
  const slow = useSettled(input, hintDelay, hintDelay > 0 ? '' : input);
  const p = useMemo(() => previewOf(fast), [fast]);
  const lastOk = useRef<{ tex: string; text: string } | null>(null);
  if (p.kind === 'ok') lastOk.current = p;

  const paused = slow === fast;
  // ok: readable; incomplete: not readable, typing has paused; stale: still typing, the last formula dimmed; pending: nothing yet
  let tex: string | undefined, text: string | undefined, hint: { message: string; hint?: string } | undefined, state = 'pending';
  if (p.kind === 'ok') {
    ({ tex, text } = p);
    state = 'ok';
  } else if (p.kind === 'incomplete' && paused) {
    ({ tex, text } = p);
    hint = engineErrorText(p.err, lang);
    state = 'incomplete';
  } else if (p.kind === 'incomplete' && lastOk.current) {
    tex = lastOk.current.tex;
    state = 'stale';
  }

  return (
    // a click here keeps the focus (and the caret) in the input
    <div className={`live-preview ${state}`} id={id} dir="ltr" data-state={state} onMouseDown={(e) => e.preventDefault()}>
      {tex && (
        <div aria-hidden="true">
          <Tex tex={tex} className="live-preview-tex" />
        </div>
      )}
      {text && state !== 'stale' && (
        <span className="sr-only">{t('preview.readAs').replace('{0}', lang === 'ar' ? isolate(text) : text)}</span>
      )}
      {hint && (
        <div className="live-preview-hint" dir={textDir(lang)}>
          {hint.message}{hint.hint && <> <span className="live-preview-fix">{hint.hint}</span></>}
        </div>
      )}
    </div>
  );
}
