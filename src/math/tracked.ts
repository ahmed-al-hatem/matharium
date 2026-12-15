/**
 * Text that remembers, for every character, where it came from in what the user typed, so a parse error
 * in the rewritten text (π → pi, ² → ^2, ٢ → 2, √x → sqrt(x) …) can point at the right place in the input.
 */
export interface Tracked {
  text: string;
  /** at[i] is the index in the original text of text[i]; at.length === text.length. */
  at: number[];
  /** Length of the original text (where a character added at the very end points). */
  end: number;
}

export const track = (s: string): Tracked => ({ text: s, at: Array.from({ length: s.length }, (_, i) => i), end: s.length });

/** Where the character at `i` came from; past the end, the end of the original. */
export const origin = (t: Tracked, i: number) => (i < t.at.length ? t.at[i] : t.end);

export function slice(t: Tracked, start: number, stop = t.text.length): Tracked {
  return { text: t.text.slice(start, stop), at: t.at.slice(start, stop), end: t.end };
}

export function concat(parts: Tracked[], end: number): Tracked {
  return { text: parts.map((p) => p.text).join(''), at: parts.flatMap((p) => p.at), end };
}

export function trim(t: Tracked): Tracked {
  const start = t.text.length - t.text.trimStart().length;
  return slice(t, start, start + t.text.trim().length);
}

/**
 * `String.replace` with a global regex, keeping track of positions. Character k of a replacement comes
 * from the matched character at the same relative place (so `pre + X` keeps `pre` where it was).
 * A string replacement is used literally ($ patterns are not supported).
 */
export function replace(t: Tracked, re: RegExp, rep: string | ((match: string, ...groups: string[]) => string)): Tracked {
  const parts: Tracked[] = [];
  let last = 0;
  for (const m of t.text.matchAll(re)) {
    const start = m.index!, len = m[0].length;
    const s = typeof rep === 'string' ? rep : rep(m[0], ...m.slice(1));
    parts.push(slice(t, last, start));
    parts.push({
      text: s,
      at: Array.from({ length: s.length }, (_, k) => origin(t, start + (len ? Math.min(Math.floor((k * len) / s.length), len - 1) : 0))),
      end: t.end,
    });
    last = start + len;
  }
  if (!parts.length) return t;
  parts.push(slice(t, last));
  return concat(parts, t.end);
}
