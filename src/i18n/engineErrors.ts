import { COMMAND_BY_NAME, signature } from '../math/commands';
import type { EngineErr } from '../math/errors';
import { isolate, translate } from './strings';

function fill(template: string, args: string[], lang: 'en' | 'ar') {
  return template.replace(/\{(\d)\}/g, (_m, i: string) => {
    const v = args[+i] ?? '';
    // code such as √(x) or a*x keeps its order inside an Arabic sentence
    return lang === 'ar' ? isolate(v) : v;
  });
}

/** "Write it like this: Segment( <Point>, <Point 2> )": the first signature with enough arguments. */
function signatureText(name: string, n: number, lang: 'en' | 'ar') {
  const c = COMMAND_BY_NAME.get(name);
  if (!c) return undefined;
  const sig = c.sigs.find((s) => s.length >= n) ?? c.sigs[0];
  return signature(name, sig, lang);
}

/** The translated message, and how to fix the input when the engine can tell. */
export function engineErrorText(err: EngineErr, lang: 'en' | 'ar'): { message: string; hint?: string } {
  const key = err.code === 'needArgs' && err.args[1] === '1' ? 'graph.err.needArg' : `graph.err.${err.code}`;
  const message = fill(translate(lang, key), err.args, lang);
  const h = err.hint;
  if (!h) return { message };
  if (h.code === 'signature') {
    const sig = signatureText(h.args[0], Number(h.args[1]) || 0, lang);
    // Arabic signatures already isolate their placeholders
    return sig ? { message, hint: translate(lang, 'graph.hint.signature').replace('{0}', lang === 'ar' ? isolate(sig) : sig) } : { message };
  }
  return { message, hint: fill(translate(lang, `graph.hint.${h.code}`), h.args, lang) };
}

/** The error as one line of text in the UI language (message, then how to fix it), e.g. for a screen reader; `raw` when there is no code. */
export function engineErrorString(err: EngineErr | undefined, raw: string, lang: 'en' | 'ar'): string {
  if (!err) return raw;
  const { message, hint } = engineErrorText(err, lang);
  return hint ? `${message} ${hint}` : message;
}
