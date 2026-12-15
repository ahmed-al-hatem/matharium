import { useStore } from '../store/project';
import { engineErrorText } from '../i18n/engineErrors';
import type { EngineErr } from '../math/errors';

/** An engine error in the UI language, with how to fix the input; `raw` is shown when there is no code. */
export function EngineErrorText({ err, raw }: { err?: EngineErr; raw?: string }) {
  const lang = useStore((s) => s.settings.lang);
  if (!err) return <>{raw}</>;
  const { message, hint } = engineErrorText(err, lang);
  return (
    <>
      <span className="err-msg">{message}</span>
      {hint && <>{' '}<span className="err-hint">{hint}</span></>}
    </>
  );
}
