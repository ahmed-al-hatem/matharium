/**
 * One shared, visually hidden live region for screen readers. Results of a submitted input are
 * passed to announce(); it is not called while typing, so nothing is read out on every keystroke.
 * The region itself is rendered once, empty, when the app mounts (<LiveRegion /> in App.tsx): a region
 * inserted together with its first message is often missed by screen readers.
 */

/** The DOM this needs (a subset of Document, so tests can pass a stand-in). */
export interface AnnounceDoc {
  getElementById(id: string): { textContent: string | null } | null;
  createElement(tag: 'div'): { id: string; className: string; textContent: string | null; setAttribute(name: string, value: string): void };
  body: { appendChild(node: unknown): unknown };
}

export const LIVE_REGION_ID = 'mth-live';
/** The attributes of the region, shared by <LiveRegion /> and the fallback below. */
export const LIVE_REGION_ATTRS = { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' } as const;
/** Delay between clearing the region and writing the message, so the same message twice is read twice. */
export const ANNOUNCE_DELAY = 60;

let timer: ReturnType<typeof setTimeout> | undefined;

/** The region App rendered at mount; only created here if it is missing (e.g. a component rendered on its own). */
function region(doc: AnnounceDoc) {
  const found = doc.getElementById(LIVE_REGION_ID);
  if (found) return found;
  const el = doc.createElement('div');
  el.id = LIVE_REGION_ID;
  el.className = 'sr-only';
  for (const [k, v] of Object.entries(LIVE_REGION_ATTRS)) el.setAttribute(k, v);
  doc.body.appendChild(el);
  return el;
}

/** Reads `message` out politely (after what the screen reader is saying now). A newer message replaces one not yet read. */
export function announce(message: string, doc: AnnounceDoc | undefined = typeof document === 'undefined' ? undefined : document) {
  const text = message.replace(/\s+/g, ' ').trim();
  if (!doc || !text) return;
  const el = region(doc);
  el.textContent = '';
  if (timer !== undefined) clearTimeout(timer);
  timer = setTimeout(() => { el.textContent = text; timer = undefined; }, ANNOUNCE_DELAY);
}

/** "label: value", or "label value" when the value already starts with "=" or "≈" (e.g. "a = 2 + 3 = 5"). */
export function resultMessage(label: string, value: string) {
  const v = value.trim();
  if (!v) return label.trim();
  return /^[=≈]/.test(v) ? `${label.trim()} ${v}` : `${label.trim()}: ${v}`;
}
