import { COMMAND_BY_NAME, signature } from '../math/commands';
import type { EngineErr } from '../math/errors';
import { translate } from './i18n';

/** Left-to-right isolate, so code such as √(x) or a*x keeps its order inside an Arabic sentence. */
const ltr = (s: string) => `⁦${s}⁩`;

function fill(template: string, args: string[], lang: 'en' | 'ar') {
  return template.replace(/\{(\d)\}/g, (_m, i: string) => {
    const v = args[+i] ?? '';
    return lang === 'ar' ? ltr(v) : v;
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
    return sig ? { message, hint: translate(lang, 'graph.hint.signature').replace('{0}', lang === 'ar' ? ltr(sig) : sig) } : { message };
  }
  return { message, hint: fill(translate(lang, `graph.hint.${h.code}`), h.args, lang) };
}
