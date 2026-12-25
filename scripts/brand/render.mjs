#!/usr/bin/env node
/**
 * Draws Matharium's logo files and the icons the site serves, from one description of the mark.
 *
 *   brand/logo/   the sources: the symbol (app icon), its small-size version, the bare mark, a one-colour mark,
 *                 the wordmark and the lockups (symbol beside or above the wordmark) for dark and light backgrounds
 *   public/       icon.svg, favicon.svg, favicon.ico, pwa-64/192/512, maskable-icon-512, apple-touch-icon-180
 *
 * Usage: `npm run brand` (needs ffmpeg built with librsvg on PATH; no npm packages). The wordmark comes from the
 * outlines in scripts/og/text.json, so no font has to be installed. Rules for using the logo: brand/README.md.
 *
 * mcp/src/icon.ts inlines public/icon.svg and public/pwa-64x64.png; after a change here, update it too
 * (mcp/test/listing.test.ts fails until it matches).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const logoDir = join(root, 'brand', 'logo');
const pub = join(root, 'public');
const text = JSON.parse(readFileSync(join(root, 'scripts', 'og', 'text.json'), 'utf8'));

// the app's tokens (src/styles/app.css)
const C = { bg: '#0D0E0D', coral: '#E45B45', teal: '#6DC4AA', gold: '#E1B549', white: '#F5F5F5', ink: '#141514', paper: '#F4F3EF' };

// --- the mark: the first app icon without its axes (approved 2026-12-25) ----------------------------
// two curves that cross once, and the crossing point. Coordinates are in the 512x512 icon square.
const CORAL_PATH = 'M88 384C150 120 220 110 264 230s110 130 160-102';
const TEAL_PATH = 'M88 300c60 70 130 70 176-20s110-140 160-110';
const CROSS = { x: 264, y: 230 };

/** The mark in colour. `small` thickens the strokes and the point so it still reads at 16 and 32 px. */
function mark(small = false) {
  const w = small ? 48 : 30;
  const r = small ? 32 : 20;
  return `<g fill="none" stroke-linecap="round"><path d="${CORAL_PATH}" stroke="${C.coral}" stroke-width="${w}"/>` +
    `<path d="${TEAL_PATH}" stroke="${C.teal}" stroke-width="${w}"/></g>` +
    `<circle cx="${CROSS.x}" cy="${CROSS.y}" r="${r}" fill="${C.gold}"/>`;
}

/** The mark in one colour: one curve heavier than the other, and a clear ring round the point, so the parts stay apart. */
function markMono(color = 'currentColor') {
  return `<mask id="ring"><rect width="512" height="512" fill="#fff"/><circle cx="${CROSS.x}" cy="${CROSS.y}" r="32" fill="#000"/></mask>` +
    `<g fill="none" stroke-linecap="round" mask="url(#ring)"><path d="${CORAL_PATH}" stroke="${color}" stroke-width="36"/>` +
    `<path d="${TEAL_PATH}" stroke="${color}" stroke-width="16"/></g>` +
    `<circle cx="${CROSS.x}" cy="${CROSS.y}" r="20" fill="${color}"/>`;
}

const tile = (inner) => `<rect width="512" height="512" rx="112" fill="${C.bg}"/>${inner}`;
const svg = (inner, w = 512, h = w) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n  ${inner}\n</svg>\n`;
const n = (v) => Math.round(v * 100) / 100;

/** The wordmark (Caveat, the "a" in coral) at a font size, left edge x and baseline y. */
function wordmark(size, x, y, letters) {
  const w = text.wordmark;
  const s = n(size / w.upm);
  const fill = { white: letters, coral: C.coral };
  const runs = w.runs.map((r) => `<path transform="translate(${r.x} 0)" d="${r.d}" fill="${fill[r.colour]}"/>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${s})">${runs}</g>`;
}
const wordWidth = (size) => (text.wordmark.width * size) / text.wordmark.upm;

/** The symbol scaled to size at x, y; on a dark background the tile is left out, on a light one it stays. */
const placed = (inner, x, y, size) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 512)})">${inner}</g>`;

// --- brand/logo -------------------------------------------------------------------------------------
const sources = {
  'symbol.svg': svg(tile(mark())),
  'symbol-small.svg': svg(tile(mark(true))),
  'mark.svg': svg(mark()),
  'mark-mono.svg': svg(markMono()),
};
{
  // wordmark alone: 120 px letters, height 1.2 em
  const size = 120;
  const w = Math.ceil(wordWidth(size)) + 20;
  sources['wordmark-on-dark.svg'] = svg(wordmark(size, 10, 96, C.white), w, 130);
  sources['wordmark-on-light.svg'] = svg(wordmark(size, 10, 96, C.ink), w, 130);
  // horizontal lockup: the symbol as tall as the letters' x-height band, then the wordmark
  const sym = 110;
  const hw = sym + 24 + Math.ceil(wordWidth(size)) + 10;
  sources['lockup-horizontal-on-dark.svg'] = svg(placed(mark(), 0, 10, sym) + wordmark(size, sym + 24, 98, C.white), hw, 130);
  sources['lockup-horizontal-on-light.svg'] = svg(placed(tile(mark()), 0, 10, sym) + wordmark(size, sym + 24, 98, C.ink), hw, 130);
  // stacked lockup: symbol above the wordmark, centred
  const sw = Math.ceil(wordWidth(80)) + 20;
  const sx = (sw - 120) / 2;
  sources['lockup-stacked-on-dark.svg'] = svg(placed(mark(), sx, 0, 120) + wordmark(80, 10, 196, C.white), sw, 216);
  sources['lockup-stacked-on-light.svg'] = svg(placed(tile(mark()), sx, 0, 120) + wordmark(80, 10, 196, C.ink), sw, 216);
}
mkdirSync(logoDir, { recursive: true });
for (const [f, body] of Object.entries(sources)) writeFileSync(join(logoDir, f), body);

// --- public: what browsers and installs use ---------------------------------------------------------
writeFileSync(join(pub, 'icon.svg'), sources['symbol.svg']);
writeFileSync(join(pub, 'favicon.svg'), sources['symbol-small.svg']);

const work = mkdtempSync(join(tmpdir(), 'matharium-brand-'));
const png = (body, size, dest) => {
  const src = join(work, `${size}-${Math.random().toString(36).slice(2)}.svg`);
  writeFileSync(src, body);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-c:v', 'librsvg', '-width', String(size), '-height', String(size),
    '-i', src, '-frames:v', '1', '-compression_level', '9', dest], { stdio: 'inherit' });
  return readFileSync(dest);
};
// full-bleed square, the mark inside the middle 80% (the maskable safe zone) and a little smaller still
const fullBleed = (scale) => svg(`<rect width="512" height="512" fill="${C.bg}"/>` +
  `<g transform="translate(256 256) scale(${scale}) translate(-256 -247)">${mark()}</g>`);
try {
  png(sources['symbol.svg'], 64, join(pub, 'pwa-64x64.png'));
  png(sources['symbol.svg'], 192, join(pub, 'pwa-192x192.png'));
  png(sources['symbol.svg'], 512, join(pub, 'pwa-512x512.png'));
  png(fullBleed(0.7), 512, join(pub, 'maskable-icon-512x512.png'));
  png(fullBleed(0.78), 180, join(pub, 'apple-touch-icon-180x180.png'));
  // favicon.ico: 16 and 32 from the small version, 48 from the normal one; PNG entries (Vista and later)
  const entries = [[16, true], [32, true], [48, false]].map(([s, small]) =>
    ({ s, data: png(small ? sources['symbol-small.svg'] : sources['symbol.svg'], s, join(work, `ico-${s}.png`)) }));
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach((e, i) => {
    const o = 6 + 16 * i;
    head.writeUInt8(e.s, o); head.writeUInt8(e.s, o + 1); head.writeUInt8(0, o + 2); head.writeUInt8(0, o + 3);
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(e.data.length, o + 8); head.writeUInt32LE(offset, o + 12);
    offset += e.data.length;
  });
  writeFileSync(join(pub, 'favicon.ico'), Buffer.concat([head, ...entries.map((e) => e.data)]));
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(`brand/logo: ${Object.keys(sources).length} files; public: icon.svg, favicon.svg, favicon.ico and 5 PNG icons`);
