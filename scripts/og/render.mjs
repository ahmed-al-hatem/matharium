#!/usr/bin/env node
/**
 * Renders the link-preview card (1200x630) that chat apps show when someone shares Matharium:
 *
 *   public/og/card.png  the still card every app shows (WhatsApp, LinkedIn, X, Facebook, Slack, …)
 *   public/og/card.gif  the same card with the curves drawing themselves; Telegram and Discord play it
 *
 * Usage: `npm run og` (needs ffmpeg built with librsvg on PATH; no npm packages).
 * The words, the Caveat wordmark included, are outlines from scripts/og/text.json (see text.py), so no font has to be installed.
 *
 * Every frame is an SVG string computed here and rasterised by ffmpeg, so the motion is exact and the
 * same on every machine: the timing below is the whole animation.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(root, 'public', 'og');
const text = JSON.parse(readFileSync(join(here, 'text.json'), 'utf8'));

// --- the design: colours are the app's tokens (src/styles/app.css) --------------------------------
const W = 1200;
const H = 630;
const C = {
  bg: '#0D0E0D',
  line: 'rgba(120,121,120,0.24)',
  axis: 'rgba(120,121,120,0.55)',
  white: '#F5F5F5',
  equation: '#C4C5C4',
  muted: '#909190',
  coral: '#E45B45',
  teal: '#6DC4AA',
  mustard: '#E1B549',
};

/** The graph: origin and scale on the card, in px per unit. */
const O = { x: 900, y: 330 };
const UNIT = 48;
const X_MIN = (680 - O.x) / UNIT; // curves start under the fade, so they appear to come from behind the text
const X_MAX = (W + 20 - O.x) / UNIT;
const curves = [
  { color: C.coral, f: (x) => 2 * Math.sin(1.1 * x), start: 1.45, end: 3.25 },
  { color: C.teal, f: (x) => 0.12 * x * x - 2.4, start: 1.9, end: 3.7 },
];

// --- the timeline, in seconds ---------------------------------------------------------------------
const FPS = 20;
// A loop that starts and ends on the finished card, so an app that shows only the first frame still shows the card:
// hold, fade the curves, a breath of empty grid, draw them again, the crossing pops in, hold until the loop restarts.
const DURATION = 5.0;
const FADE_OUT = [0.9, 1.3];
const DOTS_IN = [3.7, 4.0];
const STILL_AT = 0; // the frame saved as card.png: everything drawn, at rest (the same as the GIF's first frame)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const progress = (t, [a, b]) => clamp((t - a) / (b - a));
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const easeOutBack = (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
const px = (x) => O.x + x * UNIT;
const py = (y) => O.y - y * UNIT;
const n = (v) => Math.round(v * 10) / 10;

/** Dense samples of a curve with their running arc length, so a partial curve grows at a steady speed. */
function sample(f) {
  const pts = [];
  let len = 0;
  for (let i = 0; i <= 600; i++) {
    const x = X_MIN + ((X_MAX - X_MIN) * i) / 600;
    const p = { x: px(x), y: py(f(x)) };
    if (pts.length) len += Math.hypot(p.x - pts.at(-1).x, p.y - pts.at(-1).y);
    pts.push({ ...p, len });
  }
  return pts;
}
const sampled = curves.map((c) => ({ ...c, pts: sample(c.f) }));

/** The part of a sampled curve up to fraction p of its length, and the point where the pen is. */
function partial(pts, p) {
  const target = pts.at(-1).len * p;
  const kept = [];
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].len <= target) { kept.push(pts[i]); continue; }
    const a = pts[i - 1];
    const b = pts[i];
    const k = (target - a.len) / (b.len - a.len);
    kept.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    break;
  }
  return kept;
}
const d = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join('');

/** Where the two curves cross, on the visible part of the graph. */
function intersections() {
  const [a, b] = curves;
  const h = (x) => a.f(x) - b.f(x);
  const found = [];
  const step = 0.01;
  for (let x = X_MIN; x < X_MAX; x += step) {
    if (Math.sign(h(x)) !== Math.sign(h(x + step))) {
      let lo = x;
      let hi = x + step;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (Math.sign(h(mid)) === Math.sign(h(lo))) lo = mid; else hi = mid; }
      const xm = (lo + hi) / 2;
      if (px(xm) > 800) found.push({ x: px(xm), y: py(a.f(xm)) }); // only where the text fade has ended
    }
  }
  return found;
}
const dots = intersections();

// --- the static layers ----------------------------------------------------------------------------
function grid() {
  const lines = [];
  for (let x = O.x % UNIT; x <= W; x += UNIT) lines.push(`M${n(x)} 0V${H}`);
  for (let y = O.y % UNIT; y <= H; y += UNIT) lines.push(`M0 ${n(y)}H${W}`);
  return `<path d="${lines.join('')}" stroke="${C.line}" stroke-width="1"/>` +
    `<path d="M0 ${O.y}H${W}M${O.x} 0V${H}" stroke="${C.axis}" stroke-width="1.5"/>`;
}

/** Words from text.json at a font size, left edge x and baseline y. */
function words(key, size, x, y, fill) {
  const t = text[key];
  const s = size / t.upm;
  return `<path transform="translate(${x} ${y}) scale(${n(s * 1000) / 1000})" d="${t.d}" fill="${fill}"/>`;
}

/** The wordmark as the app's top bar draws it (Caveat, the "a" in coral), at a font size, left edge x and baseline y. */
function wordmark(size, x, y) {
  const w = text.wordmark;
  const s = n((size / w.upm) * 1000) / 1000;
  const runs = w.runs.map((r) => `<path transform="translate(${r.x} 0)" d="${r.d}" fill="${C[r.colour]}"/>`).join('');
  return `<g transform="translate(${x} ${y}) scale(${s})">${runs}</g>`;
}

/** The app icon (public/icon.svg), drawn at size px with its top-left corner at x, y. */
function logo(x, y, size) {
  const icon = readFileSync(join(root, 'public', 'icon.svg'), 'utf8')
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<svg[^>]*>/, '')
    .replace('</svg>', '')
    // a raised tile, so the icon reads as an app icon on the card's own dark background
    .replace(/<rect([^>]*)fill="#0D0E0D"\/>/, '<rect$1fill="#151615" stroke="rgba(120,121,120,0.45)" stroke-width="6"/>');
  return `<g transform="translate(${x} ${y}) scale(${size / 512})">${icon}</g>`;
}

const LEFT = 76;
const staticBack = `
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${grid()}`;
// the fade sits over the curves, so they seem to come out from behind the words
const staticFront = `
  <rect width="${W}" height="${H}" fill="url(#fade)"/>
  ${logo(LEFT, 106, 112)}
  ${wordmark(140, LEFT - 6, 346)}
  ${words('tagline', 36, LEFT, 416, C.equation)}
  ${words('apps', 24, LEFT, 478, C.muted)}`;
const defs = `
  <defs>
    <radialGradient id="glow" cx="0.78" cy="0.42" r="0.62">
      <stop offset="0" stop-color="#1b2622" stop-opacity="1"/>
      <stop offset="1" stop-color="${C.bg}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="${C.bg}" stop-opacity="1"/>
      <stop offset="0.55" stop-color="${C.bg}" stop-opacity="0.97"/>
      <stop offset="0.69" stop-color="${C.bg}" stop-opacity="0"/>
    </linearGradient>
    <filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="7"/></filter>
    <filter id="halo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="9"/></filter>
  </defs>`;

// --- one frame ------------------------------------------------------------------------------------
function frame(t) {
  // before the fade the curves are the previous pass, fully drawn; after it they draw again
  const redrawn = t >= FADE_OUT[1];
  const fade = redrawn ? 1 : 1 - easeInOut(progress(t, FADE_OUT));
  let drawn = '';
  for (const c of sampled) {
    const p = redrawn ? easeInOut(progress(t, [c.start, c.end])) : 1;
    if (p <= 0) continue;
    const pts = partial(c.pts, p);
    const path = d(pts);
    drawn += `<g opacity="${n(fade * 100) / 100}">` +
      `<path d="${path}" fill="none" stroke="${c.color}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.35" filter="url(#soft)"/>` +
      `<path d="${path}" fill="none" stroke="${c.color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (p < 1) { // the pen: a bright tip with a halo while the curve is being drawn
      const tip = pts.at(-1);
      drawn += `<circle cx="${n(tip.x)}" cy="${n(tip.y)}" r="16" fill="${c.color}" opacity="0.45" filter="url(#halo)"/>` +
        `<circle cx="${n(tip.x)}" cy="${n(tip.y)}" r="6.5" fill="${C.white}"/>`;
    }
    drawn += '</g>';
  }
  const pop = redrawn ? easeOutBack(progress(t, DOTS_IN)) : 1;
  if (pop > 0) {
    for (const p of dots) {
      const r = 9 * pop;
      drawn += `<g opacity="${n(fade * 100) / 100}"><circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(r * 2.2)}" fill="${C.mustard}" opacity="0.3" filter="url(#halo)"/>` +
        `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(r)}" fill="${C.mustard}" stroke="${C.bg}" stroke-width="3"/></g>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}${staticBack}${drawn}${staticFront}</svg>`;
}

// --- render ---------------------------------------------------------------------------------------
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const work = mkdtempSync(join(tmpdir(), 'matharium-og-'));
try {
  mkdirSync(out, { recursive: true });
  const count = Math.round(DURATION * FPS);
  for (let i = 0; i < count; i++) writeFileSync(join(work, `f${String(i).padStart(3, '0')}.svg`), frame(i / FPS));
  writeFileSync(join(work, 'still.svg'), frame(STILL_AT));

  ffmpeg(['-c:v', 'librsvg', '-i', join(work, 'still.svg'), '-frames:v', '1', '-compression_level', '9', join(out, 'card.png')]);
  // one palette for the whole loop keeps colours steady between frames; the diff mode re-encodes only what moved
  ffmpeg([
    '-framerate', String(FPS), '-c:v', 'librsvg', '-i', join(work, 'f%03d.svg'),
    '-vf', 'split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    '-loop', '0', join(out, 'card.gif'),
  ]);
  for (const f of ['card.png', 'card.gif']) console.log(`${f}: ${(statSync(join(out, f)).size / 1024).toFixed(0)} KB`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
