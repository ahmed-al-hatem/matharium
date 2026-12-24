import { useCallback } from 'react';
import { useStore } from '../store/project';
import { localizeNumerals, numeralsOf, type Numerals } from './numerals';
import { translate } from './strings';

// the strings and the helpers that need no React live in strings.ts
export { isolate, textDir, translate } from './strings';

export function useT() {
  const lang = useStore((s) => s.settings.lang);
  return useCallback((key: string) => translate(lang, key), [lang]);
}

/** The digit style in effect (see numeralsOf: Arabic-Indic digits only in the Arabic interface). */
export function useNumerals(): Numerals {
  return useStore((s) => numeralsOf(s.settings));
}

/** A function that shows a formatted number or result line in the chosen digit style (display only). */
export function useNum() {
  const numerals = useNumerals();
  return useCallback((s: string) => localizeNumerals(s, numerals), [numerals]);
}
