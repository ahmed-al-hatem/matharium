/**
 * The landing page's scroll scene (docs/LANDING.md), ported from the approved Claude Design boards.
 *
 * The HTML carries the design's markup; every value that moves is a binding: `data-b` (attributes and style
 * properties, as `[kind, name, template]` with `{key}` placeholders), `data-t` (text) and `data-click` (a handler).
 * `render()` computes all keys from the scroll position, and `apply()` writes only the ones that changed.
 *
 * The page carries no math library: the curves, the triangle, the surface and the normal curve are drawn here with
 * plain arithmetic, and the formulas in the background are text.
 */
import { MCP_CONFIG, MCPB_URL, REMOTE_MCP_URL, agentPrompt, claudeCodeCommand, codexCommand, cursorLink, lmStudioLink, vscodeLink } from '../io/mcpLinks';

type Out = Record<string, unknown>;
type Binding = { el: Element; kind: 'a' | 's'; name: string; tpl: string; last?: string };
interface StepInfo { pin: boolean; q: number; e: number; x: number; oy: number }
interface State {
  step: string; scene: string; p: number; info: Record<string, StepInfo>; rm: boolean; narrow: boolean; scrolled: boolean;
  attract: string | null; attractP: number; copied: string | null; openQ: number;
}

const APPS = ['graphing', 'geometry', '3d', 'cas', 'probability', 'scientific'] as const;
const STEPS = ['intro', 'graphing', 'geometry', '3d', 'cas', 'probability', 'scientific', 'ai', 'ar', 'install', 'oss', 'faq', 'final'];
// steps full of text and controls: the background drawing stays faint behind them
const DENSE = new Set(['ai', 'ar', 'install', 'oss', 'faq']);
const MINH: Record<string, string> = { intro: '100vh', ai: 'auto', ar: 'auto', install: 'auto', oss: 'auto', faq: 'auto', final: '90vh' };
const NAMES: Record<string, Record<string, string>> = {
  en: { graphing: 'Graphing', geometry: 'Geometry', '3d': '3D Graphing', cas: 'CAS', probability: 'Probability', scientific: 'Scientific' },
  ar: { graphing: 'الرسم البياني', geometry: 'الهندسة', '3d': 'الرسم ثلاثي الأبعاد', cas: 'الجبر الرمزي', probability: 'الاحتمالات', scientific: 'العلمية' },
};
const TEXT = {
  en: { copy: 'Copy', copied: 'Copied', copyCfg: 'Copy config', copyPrompt: 'Copy prompt', cont: 'Continue: ' },
  ar: { copy: 'نسخ', copied: 'تم النسخ', copyCfg: 'نسخ الإعداد', copyPrompt: 'نسخ الطلب', cont: 'تابِع: ' },
};

const root = document.querySelector<HTMLElement>('.mh-root');
const lang = (root?.dataset.lang === 'ar' ? 'ar' : 'en') as 'en' | 'ar';
const RTL = document.documentElement.dir === 'rtl';
const T = TEXT[lang];

// ---------- bindings ----------

const bindings: Binding[] = [];
const texts: { el: Element; key: string; last?: string }[] = [];
for (const el of document.querySelectorAll('[data-b]')) {
  for (const [kind, name, tpl] of JSON.parse(el.getAttribute('data-b')!) as [Binding['kind'], string, string][]) bindings.push({ el, kind, name, tpl });
}
for (const el of document.querySelectorAll('[data-t]')) texts.push({ el, key: el.getAttribute('data-t')! });

let out: Out = {};
const fill = (tpl: string) => tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(out[k] ?? ''));

function apply() {
  for (const b of bindings) {
    const v = fill(b.tpl);
    if (v === b.last) continue;
    b.last = v;
    if (b.kind === 'a') b.el.setAttribute(b.name, v);
    else (b.el as HTMLElement).style.setProperty(b.name, v);
  }
  for (const t of texts) {
    const v = String(out[t.key] ?? '');
    if (v !== t.last) { t.last = v; t.el.textContent = v; }
  }
}

document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest?.('[data-click]');
  const fn = el && out[el.getAttribute('data-click')!];
  if (typeof fn === 'function') fn();
});

// ---------- state ----------

const st: State = { step: 'intro', scene: 'graphing', p: 0, info: {}, rm: false, narrow: false, scrolled: false, attract: null, attractP: 0, copied: null, openQ: 0 };
let queued = 0;
function setState(patch: Partial<State>) {
  Object.assign(st, patch);
  if (!queued) queued = requestAnimationFrame(() => { queued = 0; out = render(); apply(); });
}

/** The first frame is drawn at once, so nothing waits for an animation frame to appear. */
function renderNow() {
  if (queued) { cancelAnimationFrame(queued); queued = 0; }
  out = render(); apply();
}

const rmq = matchMedia('(prefers-reduced-motion: reduce)');
const steps = [...document.querySelectorAll<HTMLElement>('[data-mh-step]')];

let lastKey = '';
function measure(force: boolean) {
  const vh = innerHeight || 900, w = innerWidth || 1440;
  const rm = rmq.matches, narrow = w < 760;
  const cl = (v: number) => Math.max(0, Math.min(1, v)), rd = (v: number) => Math.round(v * 200) / 200;
  let step = 'intro', scene = 'graphing', p = 0;
  const info: Record<string, StepInfo> = {};
  for (const el of steps) {
    const r = el.getBoundingClientRect(), id = el.dataset.mhStep!;
    const col = el.querySelector<HTMLElement>('[data-mh-col]');
    // a step is held in place (and comes from the depth) when it fits on one screen
    const pin = !rm && !!col && col.offsetHeight <= vh - 150;
    const o: StepInfo = { pin, q: 0, e: 1, x: 1, oy: 0 };
    if (pin) {
      o.q = rd(cl(-r.top / Math.max(1, r.height - vh)));
      if (r.top <= 1 && r.bottom >= vh - 1) { step = id; scene = el.dataset.mhScene!; p = o.q; }
    } else {
      o.e = rd(cl((vh - r.top) / (vh * 0.55)));
      o.x = rd(cl(r.bottom / (vh * 0.45)));
      o.oy = Math.round(vh / 2 - r.top);
      if (r.top <= vh * 0.5 && r.bottom > vh * 0.5) {
        step = id; scene = el.dataset.mhScene!;
        p = rd(cl((vh * 0.5 - r.top) / Math.max(1, r.height)));
      }
    }
    info[id] = o;
  }
  const first = steps[0] ? steps[0].getBoundingClientRect().top : 0, scrolled = first < -12;
  const key = `${step}|${scene}|${p}|${JSON.stringify(info)}|${rm}|${narrow}|${scrolled}`;
  if (!force && key === lastKey) return;
  lastKey = key;
  setState({ step, scene, p, info, rm, narrow, scrolled });
}

// ---------- the idle tour: after 4 s with no input on the first screen, the background alone shows the six apps ----------

let idleT = 0, attractRaf = 0;
function armIdle() { clearTimeout(idleT); idleT = window.setTimeout(startAttract, 4000); }
function startAttract() {
  if (st.rm || st.step !== 'intro' || st.scrolled || attractRaf) return;
  let t0 = 0;
  const tick = (now: number) => {
    if (!t0) t0 = now;
    const el = (now - t0) / 5000, i = Math.floor(el) % 6, q = Math.round((el - Math.floor(el)) * 60) / 60;
    if (st.attract !== APPS[i] || st.attractP !== q) setState({ attract: APPS[i], attractP: q });
    attractRaf = requestAnimationFrame(tick);
  };
  attractRaf = requestAnimationFrame(tick);
}
function stopAttract() {
  if (attractRaf) { cancelAnimationFrame(attractRaf); attractRaf = 0; }
  if (st.attract) setState({ attract: null, attractP: 0 });
}

// ---------- actions ----------

let glide = 0;
// where a step reads best: a held step at the middle of its hold (fully in focus), any other step
// with its content just under the header, not at its padding and not mid-way through the step before
function focusTop(el: HTMLElement): number {
  const sc = document.scrollingElement || document.documentElement;
  const top = sc.scrollTop + el.getBoundingClientRect().top;
  if (st.info[el.dataset.mhStep!]?.pin) return Math.round(top + (el.offsetHeight - innerHeight) / 2);
  const grid = el.firstElementChild as HTMLElement | null, col = el.querySelector<HTMLElement>('[data-mh-col]');
  const head = document.querySelector('header')?.offsetHeight ?? 68;
  return Math.max(0, Math.round(top + (grid?.offsetTop ?? 0) + (col?.offsetTop ?? 0) - head - 24));
}
function glideTo(el: HTMLElement) {
  // glide, so the depth entrances and the background change play on the way
  const sc = document.scrollingElement || document.documentElement;
  const target = focusTop(el);
  cancelAnimationFrame(glide);
  if (st.rm) { sc.scrollTop = target; return; }
  const from = sc.scrollTop, dist = target - from, dur = Math.min(1600, Math.max(600, Math.abs(dist) * 0.35));
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  let t0 = 0;
  const tick = (now: number) => {
    if (!t0) t0 = now;
    const k = Math.min(1, (now - t0) / dur);
    sc.scrollTop = from + dist * ease(k);
    // the steps above may change their hold while we pass them: aim again at the end
    if (k >= 1) { glide = 0; const t = focusTop(el); if (Math.abs(t - sc.scrollTop) > 2) sc.scrollTop = t; return; }
    glide = requestAnimationFrame(tick);
  };
  glide = requestAnimationFrame(tick);
}
function pick(id: string) {
  const el = document.getElementById(`mh-${id}-${lang}`);
  if (el) glideTo(el);
}
// links to a part of the page (header, footer, the logo) land on the step composed, like the app dots
function stepOf(hash: string): HTMLElement | null {
  const t = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
  return t ? t.closest<HTMLElement>('[data-mh-step]') : null;
}
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]');
  const el = a && stepOf(a.getAttribute('href')!);
  if (!a || !el) return;
  e.preventDefault();
  if (location.hash !== a.getAttribute('href')) history.pushState(null, '', a.getAttribute('href'));
  glideTo(el);
});

function copy(text: string, key: string) {
  navigator.clipboard?.writeText(text).then(() => setState({ copied: key }), () => { /* clipboard not allowed */ });
}

// ---------- what every binding shows ----------

function render(): Out {
  const rm = st.rm, narrow = st.narrow, info = st.info;
  let scene = st.scene;
  const step = st.step;
  const p = rm ? 1 : st.p;
  // while the visitor rests on the first screen, the background alone tours the six apps
  let bs = step, bp = p;
  if (st.attract && !rm) { scene = st.attract; bs = st.attract; bp = st.attractP; }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const cl = (v: number) => Math.max(0, Math.min(1, v));
  const minus = (v: number, d: number) => (v < -0.0005 ? '\u2212' : '') + Math.abs(v).toFixed(d);
  const CX = narrow ? 720 : RTL ? 460 : 980, CY = 450;
  const o: Out = {};
  let i: number, x: number;

  // Graphing: f(x) = 2 sin(ax) and g(x) = 0.12x² − 2.4; scrolling through the Graphing step sweeps a
  const a = bs === 'graphing' && !rm ? 0.6 + 1.4 * bp : 1.1;
  const U = 64, OX = narrow ? 704 : RTL ? 576 : 832, OY = 398;
  const f = (v: number) => 2 * Math.sin(a * v), g = (v: number) => 0.12 * v * v - 2.4;
  let d = '';
  const x0 = -OX / U, x1 = (1440 - OX) / U;
  for (i = 0; i <= 160; i++) { x = x0 + (x1 - x0) * i / 160; d += (i ? 'L' : 'M') + r1(OX + x * U) + ' ' + r1(OY - f(x) * U); }
  let td = '';
  for (i = 0; i <= 120; i++) { x = -8.7 + 17.4 * i / 120; td += (i ? 'L' : 'M') + r1(OX + x * U) + ' ' + r1(OY - g(x) * U); }
  let root: number | null = null;
  if (RTL) { for (x = Math.max(-8.6, -OX / U); x < 0; x += 0.002) { if ((f(x) - g(x)) * (f(x + 0.002) - g(x + 0.002)) <= 0) { root = x; break; } } }
  else { for (x = Math.min(8.6, (1440 - OX) / U); x > 0; x -= 0.002) { if ((f(x) - g(x)) * (f(x - 0.002) - g(x - 0.002)) <= 0) { root = x; break; } } }
  const dx = root == null ? -60 : r1(OX + root * U), dy = root == null ? -60 : r1(OY - f(root) * U);
  o.coralPath = d; o.tealPath = td; o.dotX = dx; o.dotY = dy;
  o.labelX = dx > 1250 ? dx - 170 : dx + 22; o.labelY = dy < 50 ? dy + 36 : dy - 18;
  o.dotLabel = root == null ? '' : `(${minus(root, 2)}, ${minus(f(root), 2)})`;
  o.axisH = `M0 ${OY}H1440`; o.axisV = `M${OX} 0V900`;
  let tk = '';
  for (i = -13; i <= 10; i++) if (i) tk += `M${OX + i * U} ${OY - 6}V${OY + 6}`;
  for (i = -6; i <= 7; i++) if (i) tk += `M${OX - 6} ${OY - i * U}H${OX + 6}`;
  o.ticksG = tk;
  for (const n of [-6, -4, -2, 2, 4, 6, 8]) o['gx' + (n < 0 ? 'm' + -n : n)] = OX + n * U;
  o.gxy = OY + 28; o.gyx = OX - 12; o.gy2 = OY - 2 * U + 6; o.gym2 = OY + 2 * U + 6; o.gy4 = OY - 4 * U + 6; o.gym4 = OY + 4 * U + 6;

  // Geometry: a triangle whose corners move with scroll, with its circumcircle and perpendicular bisectors
  const t = (bs === 'geometry' && !rm ? bp : 0.3) * Math.PI * 2;
  const A = [CX - 30 + 110 * Math.cos(t), CY - 200 + 40 * Math.sin(t)];
  const B = [CX - 240 + 30 * Math.sin(t * 1.3), CY + 160];
  const C = [CX + 230 + 50 * Math.cos(t * 0.8), CY + 130 + 30 * Math.sin(t)];
  const D = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
  const a2 = A[0] * A[0] + A[1] * A[1], b2 = B[0] * B[0] + B[1] * B[1], c2 = C[0] * C[0] + C[1] * C[1];
  const O = [(a2 * (B[1] - C[1]) + b2 * (C[1] - A[1]) + c2 * (A[1] - B[1])) / D, (a2 * (C[0] - B[0]) + b2 * (A[0] - C[0]) + c2 * (B[0] - A[0])) / D];
  const R = Math.hypot(A[0] - O[0], A[1] - O[1]);
  const mid = (P: number[], Q: number[]) => [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
  o.bisPath = [mid(A, B), mid(B, C), mid(C, A)].map((M) => `M${r1(M[0])} ${r1(M[1])}L${r1(O[0])} ${r1(O[1])}`).join('');
  o.triPath = `M${r1(A[0])} ${r1(A[1])}L${r1(B[0])} ${r1(B[1])}L${r1(C[0])} ${r1(C[1])}Z`;
  o.cirX = r1(O[0]); o.cirY = r1(O[1]); o.cirR = r1(R);
  o.ax = r1(A[0]); o.ay = r1(A[1]); o.bx = r1(B[0]); o.by = r1(B[1]); o.cx = r1(C[0]); o.cy = r1(C[1]);
  o.alx = r1(A[0] - 6); o.aly = r1(A[1] - 18); o.blx = r1(B[0] - 30); o.bly = r1(B[1] + 30); o.clx = r1(C[0] + 14); o.cly = r1(C[1] + 30);
  o.olx = r1(O[0] + 12); o.oly = r1(O[1] - 12);
  o.radPath = [A, B, C].map((P) => `M${r1(O[0])} ${r1(O[1])}L${r1(P[0])} ${r1(P[1])}`).join('');

  // 3D: z = sin(x) cos(y), turning as you scroll through the 3D step (the thin green wireframe)
  const th = 0.6 + (bs === '3d' && !rm ? bp : 0.25) * 1.5, ct = Math.cos(th), sn = Math.sin(th);
  const pr = (px: number, py: number) => { const X = px * ct - py * sn, Y = px * sn + py * ct, z = Math.sin(px) * Math.cos(py); return r1(CX + X * 62) + ' ' + r1(CY + 40 + Y * 28 - z * 80); };
  let w3 = '';
  for (let j = -3; j <= 3.001; j += 0.5) {
    let s1 = '', s2 = '';
    for (let k = -3; k <= 3.001; k += 0.25) { s1 += (s1 ? 'L' : 'M') + pr(j, k); s2 += (s2 ? 'L' : 'M') + pr(k, j); }
    w3 += s1 + s2;
  }
  o.wirePath = w3;

  // CAS and Scientific: real results appear one line at a time as you scroll
  const reveal = (id: string, n: number) => (idx: number) => (rm || bs !== id ? 1 : r1(cl(bp * (n + 0.6) - idx)));
  const cas = reveal('cas', 3), sci = reveal('scientific', 4);
  o.cas1 = cas(0); o.cas2 = cas(1); o.cas3 = cas(2);
  o.sci1 = sci(0); o.sci2 = sci(1); o.sci3 = sci(2); o.sci4 = sci(3);

  // Probability: the standard normal curve, with the area between −z and z growing as you scroll
  const z = bs === 'probability' && !rm ? 0.3 + 2.6 * bp : 1.96;
  const pdf = (v: number) => Math.exp(-v * v / 2) / Math.sqrt(2 * Math.PI);
  const px = (v: number) => r1(CX + v * 72), py = (v: number) => r1(CY + 150 - pdf(v) * 600);
  let nd = '', ad = `M${px(-z)} ${CY + 150}`;
  for (i = 0; i <= 120; i++) { x = -4 + 8 * i / 120; nd += (i ? 'L' : 'M') + px(x) + ' ' + py(x); }
  for (i = 0; i <= 60; i++) { x = -z + 2 * z * i / 60; ad += 'L' + px(x) + ' ' + py(x); }
  ad += `L${px(z)} ${CY + 150}Z`;
  const erf = (v: number) => { const s = v < 0 ? -1 : 1; v = Math.abs(v); const tt = 1 / (1 + 0.3275911 * v); const y = 1 - (((((1.061405429 * tt - 1.453152027) * tt) + 1.421413741) * tt - 0.284496736) * tt + 0.254829592) * tt * Math.exp(-v * v); return s * y; };
  o.normPath = nd; o.areaPath = ad; o.probBase = `M${px(-4.2)} ${CY + 150}H${px(4.2)}`;
  o.probLabel = `P(\u2212${z.toFixed(2)} < Z < ${z.toFixed(2)}) = ${erf(z / Math.SQRT2).toFixed(3)}`;
  o.probX = CX;
  let pt = '';
  for (i = -3; i <= 3; i++) { pt += `M${px(i)} ${CY + 150}V${CY + 160}`; o['pl' + (i < 0 ? 'm' + -i : i)] = px(i); }
  o.plY = CY + 184; o.probTicks = pt;
  o.zLines = `M${px(-z)} ${CY + 150}V${py(-z)}M${px(z)} ${CY + 150}V${py(z)}`;
  o.probY = CY + 236;

  // Final: y = sin(x) draws itself across the screen
  let fd = '';
  for (i = 0; i <= 160; i++) { x = -8 + 16 * i / 160; fd += (i ? 'L' : 'M') + r1(720 + x * 90) + ' ' + r1(450 - Math.sin(x) * 110); }
  o.finPath = fd; o.finDash = rm ? 0 : r1(1 - cl(step === 'final' ? p * 1.8 : scene === 'final' ? 1 : 0));
  o.casX = CX; o.c1y = CY - 140; o.c2y = CY - 20; o.c3y = CY + 100;

  // Scientific: the unit circle; the angle opens as you scroll, with its real sine and cosine
  const deg = bs === 'scientific' && !rm ? 10 + 70 * bp : 30, rad = deg * Math.PI / 180, UR = narrow ? 140 : 170, UX = CX, UY = CY + 40;
  const PX = UX + UR * Math.cos(rad), PY = UY - UR * Math.sin(rad);
  o.ucX = UX; o.ucY = UY; o.ucR = UR;
  o.ucAxes = `M${UX - UR - 40} ${UY}H${UX + UR + 40}M${UX} ${UY - UR - 40}V${UY + UR + 40}`;
  o.ucRay = `M${UX} ${UY}L${r1(PX)} ${r1(PY)}`;
  o.ucSin = `M${r1(PX)} ${UY}V${r1(PY)}`;
  o.ucCos = `M${UX} ${UY}H${r1(PX)}`;
  const ar0 = 46;
  o.ucArc = `M${UX + ar0} ${UY}A${ar0} ${ar0} 0 0 0 ${r1(UX + ar0 * Math.cos(rad))} ${r1(UY - ar0 * Math.sin(rad))}`;
  o.ucPX = r1(PX); o.ucPY = r1(PY);
  const dr = Math.round(deg);
  o.ucSinLabel = `sin ${dr}\u00b0 = ${Math.sin(dr * Math.PI / 180).toFixed(4)}`;
  o.ucCosLabel = `cos ${dr}\u00b0 = ${Math.cos(dr * Math.PI / 180).toFixed(4)}`;
  o.ucL1y = UY + UR + 86; o.ucL2y = UY + UR + 122;
  o.s1y = CY - 250; o.sciX1 = CX - 250; o.sciX3 = CX + 250;

  // which scene is showing: the one in view grows slightly; the others wait behind (smaller) or ahead (larger)
  const ORD = ['graphing', 'geometry', '3d', 'cas', 'probability', 'scientific', 'rest', 'final'];
  const ci = ORD.indexOf(scene);
  for (const s of ['graphing', 'geometry', '3d', 'cas', 'probability', 'scientific', 'final']) {
    o['sc_' + s] = scene === s ? (DENSE.has(step) ? 0.22 : 1) : 0;
    const si = ORD.indexOf(s);
    o['ss_' + s] = rm ? 1 : scene === s ? Math.round((1 + 0.1 * bp) * 1000) / 1000 : si < ci ? 1.25 : 0.82;
  }
  o.gridO = scene === 'final' ? 0.6 : 1;

  // steps come from the depth: they grow out of the background, sharpen, then pass the camera
  const sm = (v: number) => { v = cl(v); return v * v * (3 - 2 * v); };
  const last = STEPS[STEPS.length - 1];
  STEPS.forEach((s, idx) => {
    const fi = info[s] || { pin: false, q: 0, e: 1, x: 1, oy: 0 }, prev = idx > 0 ? (info[STEPS[idx - 1]] || ({} as StepInfo)) : null;
    let op = 1, sc = 1, bl = 0, org = '50% 50%';
    if (rm) {
      o['h_' + s] = 'auto'; o['mt_' + s] = '0px'; o['pos_' + s] = 'relative'; o['mh_' + s] = MINH[s] ?? 'auto'; o['pb_' + s] = 'clamp(64px, 9cqi, 112px)';
    } else if (fi.pin) {
      o['h_' + s] = s === 'intro' || s === last ? '170vh' : '230vh';
      o['mt_' + s] = !prev ? '0px' : prev.pin ? '-100vh' : '-50vh';
      o['pos_' + s] = 'sticky'; o['mh_' + s] = '100vh'; o['pb_' + s] = '88px 64px';
      const inP = s === 'intro' ? 1 : sm(fi.q / 0.3), outP = s === last ? 0 : sm((fi.q - 0.72) / 0.28);
      op = inP * (1 - outP); sc = 0.55 + 0.45 * inP + 0.5 * outP; bl = (1 - inP) * 10 + outP * 8;
    } else {
      o['h_' + s] = 'auto'; o['mt_' + s] = '0px'; o['pos_' + s] = 'relative'; o['mh_' + s] = MINH[s] ?? 'auto'; o['pb_' + s] = 'clamp(64px, 9cqi, 112px)';
      op = fi.e * fi.x; sc = (0.86 + 0.14 * fi.e) * (1 + 0.12 * (1 - fi.x)); bl = (1 - fi.e) * 6 + (1 - fi.x) * 5;
      org = `50% ${fi.oy}px`;
    }
    o['o_' + s] = Math.round(op * 100) / 100;
    o['tf_' + s] = rm ? 'none' : `scale(${Math.round(sc * 1000) / 1000})`;
    o['fl_' + s] = rm || bl < 0.2 ? 'none' : `blur(${r1(bl)}px)`;
    o['org_' + s] = org;
    o['pe_' + s] = op > 0.5 ? 'auto' : 'none';
    o['z_' + s] = String(idx + 1);
  });

  // the app dots: white is where you are, the rest are gray
  const cur = APPS.indexOf(bs as (typeof APPS)[number]), after = STEPS.indexOf(step) > STEPS.indexOf('scientific');
  const pos = cur >= 0 ? cur : after ? 6 : -1;
  APPS.forEach((s, idx) => {
    const on = idx === pos;
    o['pick_' + s] = () => pick(s);
    o['dc_' + s] = on ? '#F5F5F5' : '#6E6F6E';
    o['ds_' + s] = 8;
    o['ac_' + s] = on ? 'step' : 'false';
  });
  o.railTrans = 'none';
  o.sceneTrans = rm ? 'none' : 'opacity .7s ease, transform .45s ease-out';

  // one primary button at a time: the header's shows once the hero's own button has left the screen
  const introQ = (info.intro || ({} as StepInfo)).q || 0, showCta = step !== 'intro' || introQ >= 0.6;
  o.hdrCtaO = showCta ? 1 : 0; o.hdrCtaVis = showCta ? 'visible' : 'hidden';
  o.hdrCtaHidden = showCta ? 'false' : 'true'; o.hdrCtaTab = showCta ? '0' : '-1';
  o.hdrCtaTrans = rm ? 'none' : 'opacity .25s ease, visibility .25s';

  // questions: one open at a time, opening and closing smoothly
  const openQ = st.openQ;
  for (let n = 0; n < 5; n++) {
    const on = openQ === n;
    o['fx_' + n] = on ? 'true' : 'false'; o['fh_' + n] = on ? 'false' : 'true';
    o['fr_' + n] = on ? '1fr' : '0fr'; o['fo_' + n] = on ? 1 : 0; o['fc_' + n] = on ? 180 : 0;
    o['faq_' + n] = () => setState({ openQ: openQ === n ? -1 : n });
  }
  o.faqTrans = rm ? 'none' : 'grid-template-rows .26s ease, opacity .26s ease, transform .26s ease';

  // the header sits in the scene: clear at the top, a light tint once you scroll
  o.hdrBg = st.scrolled ? 'linear-gradient(rgba(13,14,13,0.72), rgba(13,14,13,0))' : 'transparent';
  o.hdrBlur = st.scrolled ? 'blur(6px)' : 'none';
  o.hdrTrans = rm ? 'none' : 'background .4s ease';

  o.codeLabel = st.copied === 'code' ? T.copied : T.copy;
  o.codexLabel = st.copied === 'codex' ? T.copied : T.copy;
  o.cfgLabel = st.copied === 'cfg' ? T.copied : T.copyCfg;
  o.copyCode = () => copy(claudeCodeCommand(), 'code');
  o.copyCodex = () => copy(codexCommand(), 'codex');
  o.copyCfg = () => copy(MCP_CONFIG, 'cfg');
  // as in the app's Connect dialog: a ready request that the agent follows to install the server itself
  o.codePromptLabel = st.copied === 'codePrompt' ? T.copied : T.copyPrompt;
  o.codexPromptLabel = st.copied === 'codexPrompt' ? T.copied : T.copyPrompt;
  o.copyCodePrompt = () => copy(agentPrompt('claudeCode', lang), 'codePrompt');
  o.copyCodexPrompt = () => copy(agentPrompt('codex', lang), 'codexPrompt');
  return o;
}

// ---------- the parts that are not the scroll scene ----------

/** The install links come from the same place as the app's Connect dialog, so the two never disagree. */
function wireMcp() {
  const href: Record<string, string> = { mcpb: MCPB_URL, cursor: cursorLink(), vscode: vscodeLink(), lmstudio: lmStudioLink() };
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-mcp]')) a.href = href[a.dataset.mcp!] ?? a.href;
  if (!REMOTE_MCP_URL) return;
  // the hosted server is live: Claude on the web and phone and ChatGPT copy its address
  for (const s of document.querySelectorAll<HTMLElement>('[data-mcp-soon]')) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mh-mini'; b.textContent = T.copy;
    b.style.cssText = 'min-height: 36px; padding: 0 12px; border-radius: 6px; border: 1px solid rgba(120,121,120,0.4); background: #1d1e1d; color: #DCDCDC; font: inherit; font-size: 13px; cursor: pointer';
    b.addEventListener('click', () => navigator.clipboard?.writeText(REMOTE_MCP_URL).then(() => { b.textContent = T.copied; }, () => { /* not allowed */ }));
    const row = s.parentElement;
    if (row) row.style.opacity = '1';
    s.replaceWith(b);
  }
}

/** Someone with saved work sees which app the hero's button opens. */
function continueLabel() {
  try {
    const raw = localStorage.getItem('matharium.autosave');
    const mode = raw ? (JSON.parse(raw) as { project?: { mode?: string; objects?: unknown[] } }).project?.mode : undefined;
    const btn = document.querySelector(`#mh-intro-${lang} [data-open-app]`);
    const label = btn?.firstChild;
    if (mode && NAMES[lang][mode] && label?.nodeType === Node.TEXT_NODE) label.textContent = T.cont + NAMES[lang][mode];
  } catch { /* storage unavailable or not ours */ }
}

interface InstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<unknown> }

/**
 * "Install app": the browser's own install prompt where it offers one (Chrome, Edge, Android). Without one (iPhone,
 * Firefox, or already installed), the button opens the calculator, which has its own install button.
 */
function wireInstall() {
  let deferred: InstallPromptEvent | null = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; });
  const btn = document.querySelector<HTMLAnchorElement>(`#mh-install-${lang} .mh-btn`);
  btn?.addEventListener('click', (e) => {
    if (!deferred) return;
    e.preventDefault();
    void deferred.prompt();
    deferred = null;
  });
}

/**
 * After the page has loaded, the service worker saves the calculator for offline use (about 4.4 MB), so the app opens
 * at once and the install prompt is offered. With Data Saver on, this waits until the calculator itself is opened.
 */
function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const go = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => { /* offline copy is optional here */ });
  const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  const later = () => (idle ? idle(go, { timeout: 4000 }) : setTimeout(go, 2000));
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
}

/** The language links remember the choice, so the calculator opens in the same language. */
function wireLanguage() {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('.mh-lang')) {
    a.addEventListener('click', () => { try { localStorage.setItem('matharium.lang', a.lang === 'ar' ? 'ar' : 'en'); } catch { /* ignore */ } });
  }
  // opening the calculator from the Arabic page opens it in Arabic (from the English page, a saved choice stays)
  if (lang !== 'ar') return;
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href*="app/"]')) {
    a.addEventListener('click', () => { try { localStorage.setItem('matharium.lang', 'ar'); } catch { /* ignore */ } });
  }
}

// ---------- start ----------

const isLanding = steps.length > 0;
if (isLanding) {
  const onScroll = () => {
    if (attractRaf) { stopAttract(); armIdle(); }
    measure(false);
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => measure(true));
  rmq.addEventListener?.('change', () => measure(true));
  for (const ev of ['mousemove', 'pointerdown', 'wheel', 'keydown', 'touchstart']) {
    document.addEventListener(ev, () => { stopAttract(); armIdle(); }, { passive: true });
  }
  measure(true);
  renderNow();
  measure(true); // again, now that the steps have their scroll heights
  renderNow();
  armIdle();
  continueLabel();
  wireMcp();
  wireInstall();
  // a link to a section (#connect from the README) lands after the layout above it has settled
  const land = () => {
    const el = stepOf(location.hash);
    if (!el) return;
    measure(true);
    (document.scrollingElement || document.documentElement).scrollTop = focusTop(el);
  };
  if (location.hash.length > 1) requestAnimationFrame(() => requestAnimationFrame(land));
  addEventListener('popstate', land);
} else {
  // the privacy page: only the header changes as you scroll
  const onScroll = () => {
    const main = document.querySelector('main');
    const scrolled = main ? main.getBoundingClientRect().top < -12 : scrollY > 12;
    if (scrolled !== st.scrolled) setState({ scrolled });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  renderNow();
}
wireLanguage();
registerServiceWorker();
