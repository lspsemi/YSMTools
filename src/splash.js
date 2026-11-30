// 启动窗口 page (第 105、107 节): splash.html. Lands like a tile tossed onto the desktop, among random Expressive shapes. The app logo on a Material 3 Expressive
// shape that keeps morphing (like the M3 Expressive loading indicator) with a
// fainter counter-rotating halo, the name and version, and a wavy progress bar
// that fills over the play time set in 设置 (1–20 s; the main window starts only
// after it). Shape color, halo and progress share one random hue per start (the
// same pastel rule as the logo underlay, 第 83 节).
// Desktop: transparent undecorated Tauri window (src-tauri/src/splash.rs), ended
// by its `finish` event; preview and browser page: end by themselves.
// i18n is loaded after the first frame, so the logo appears at once.
import './native-feel.js';
import './style.css';
import './splash.css';
import { logoSvg } from './app-logo.js';
import { morphable, morphTo, SHAPE_NAMES, shuffledMacarons, stepMorph, svgPath } from './expressive-shapes.js';
import { listenSplash } from './splash-link.js';

const isDesktop = '__TAURI_INTERNALS__' in window;
const query = new URLSearchParams(location.search);
const boot = window.__YSM_SPLASH__ || {};
const demo = boot.demo === true || query.has('demo');
const theme = boot.theme || query.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Exit animation length; splash.rs closes the window a little after it. */
const EXIT_MS = 420;

const html = document.documentElement;
html.classList.add('splash-page', isDesktop ? 'is-desktop' : 'is-browser');
html.dataset.theme = theme;
const hue = Math.random() * 360;
html.style.setProperty('--splash-hue', hue.toFixed(1));

// Shapes wide enough for the logo (no triangle / pill / diamond, like the underlay).
const SEQUENCE = ['softBurst', 'cookie9', 'pentagon', 'sunny', 'cookie4', 'flower', 'cookie12', 'gem', 'clover8', 'puffy'];
const start = Math.floor(Math.random() * SEQUENCE.length);

// The window is larger than the splash (760×860, transparent): the free space
// around it holds small Expressive shapes in random colors (see "bits" below).
const scene = document.createElement('div');
scene.className = 'splash-scene';
scene.innerHTML = `<div class="splash-floor" aria-hidden="true"><div class="splash-ground"><i class="splash-ground-badge"></i><i class="splash-ground-card"></i></div><div class="splash-ripple"><i class="splash-ripple-card"></i></div></div><div class="splash-bits" aria-hidden="true"></div>`;
document.body.append(scene);
const root = document.createElement('main');
root.className = 'splash';
root.innerHTML = `<div class="splash-badge" aria-hidden="true"><svg class="splash-halo" viewBox="-1 -1 2 2"><path/></svg><svg class="splash-shape" viewBox="-1 -1 2 2"><path/></svg>${logoSvg({ className: 'app-logo splash-logo' })}</div>
<section class="splash-card">
  <h1 class="splash-name"></h1>
  <p class="splash-version"></p>
  <svg class="splash-progress" viewBox="0 0 216 12" role="progressbar" aria-valuemin="0" aria-valuemax="100"><path class="splash-progress-track"/><path class="splash-progress-wave"/><circle class="splash-progress-stop" cx="214" cy="6" r="2"/></svg>
  <p class="splash-status" role="status"></p>
</section>`;
scene.append(root);

const $ = selector => root.querySelector(selector);
const shapePath = $('.splash-shape path'), haloPath = $('.splash-halo path');
const wave = $('.splash-progress-wave'), track = $('.splash-progress-track'), stop = $('.splash-progress-stop'), bar = $('.splash-progress');
const statusText = $('.splash-status');

// ---- bits: random Expressive shapes around the splash ----
// Laid out around the splash box (360×440, origin = its center) inside a
// 600×560 area (window 760×860), not over the badge or the card and not over each other.
// Each lands like the splash (tossed onto the desktop) a little later, and
// turns evenly at its own random speed (no springy quarter turns).
// Placement area 600×560; the window (760×860) leaves room for the toss (card 1.5× from 100 px lower, bits 1.5× from 40 px lower) so nothing is clipped.
const HALF_W = 300, HALF_H = 280, CARD = { left: -148, right: 148, top: -56, bottom: 204 }, BADGE = { x: 0, y: -104, r: 108 };
function placeBits() {
  const placed = [], radii = Array.from({ length: 12 }, () => 13 + Math.random() * 23).sort((a, b) => b - a);
  for (const r of radii) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const x = (Math.random() * 2 - 1) * (HALF_W - r - 8), y = (Math.random() * 2 - 1) * (HALF_H - r - 8);
      const dx = Math.max(CARD.left - x, 0, x - CARD.right), dy = Math.max(CARD.top - y, 0, y - CARD.bottom);
      if (Math.hypot(dx, dy) < r + 10) continue;
      if (Math.hypot(x - BADGE.x, y - BADGE.y) < BADGE.r + r + 10) continue;
      if (placed.some(bit => Math.hypot(bit.x - x, bit.y - y) < bit.r + r + 12)) continue;
      placed.push({ x, y, r });
      break;
    }
  }
  return placed;
}
// Macaron palette (soft pastels, user choice), shuffled so neighbours differ; the
// same colors in both themes (they read well on dark too).
const MACARONS = shuffledMacarons();
const bits = placeBits().map((spot, i) => {
  const name = SHAPE_NAMES[Math.floor(Math.random() * SHAPE_NAMES.length)];
  const element = document.createElement('div');
  element.className = 'splash-bit';
  const distance = Math.hypot(spot.x, spot.y) || 1;
  // Thrown in from further out, landing in order of distance (closest first).
  Object.assign(element.style, {
    left: `${(spot.x - spot.r).toFixed(1)}px`, top: `${(spot.y - spot.r).toFixed(1)}px`, width: `${(spot.r * 2).toFixed(1)}px`, height: `${(spot.r * 2).toFixed(1)}px`,
  });
  element.style.setProperty('--bit-color', MACARONS[i % MACARONS.length]);
  element.style.setProperty('--bit-dx', `${(spot.x / distance * 40).toFixed(1)}px`);
  element.style.setProperty('--bit-dy', `${(spot.y / distance * 40 - 20).toFixed(1)}px`);
  element.innerHTML = '<svg viewBox="-1 -1 2 2"><path/></svg>';
  scene.querySelector('.splash-bits').append(element);
  return { element, path: element.querySelector('path'), svg: element.querySelector('svg'), morph: morphable(name), offset: Math.random() * Math.PI * 2, bob: Math.random() * Math.PI * 2, distance,
    // 第 107 节（2026-11-30 改）: each bit turns evenly at its own random speed (0.35–1.4 rad/s).
    turn: 0.35 + Math.random() * 1.05 };
});

// ---- toss: thrown onto the desktop (第 107 节, third version, user's sketch 1 → 2 → 3) ----
// Starts close to the viewer (large) and fully transparent, below its place on
// screen; flies straight up the screen at constant speed while it falls toward
// the desktop like a horizontal throw (height z(u) = z0·(1 − u²): slow at
// first, faster near the desktop), so it shrinks and fades in until it lands
// fully opaque at its place (3). Then it sticks: dips a little into the
// desktop and springs back. No tilt. Sampled into Web Animations keyframes
// (fill: backwards, so nothing stays applied and the CSS exit still works).
const SAMPLES_TOSS = 14;
function tossPath(z0, y0) {
  return u => ({ y: y0 * (1 - u), z: z0 * (1 - u * u), opacity: u });
}
function tossFrames(path, land, pose, after) {
  const frames = [];
  for (let i = 0; i <= SAMPLES_TOSS; i++) {
    const u = i / SAMPLES_TOSS, p = path(u);
    frames.push({ offset: u * land, opacity: p.opacity, ...pose(p) });
  }
  return frames.concat(after);
}
const TOSS_MS = 820, TOSS_LAND = 0.72;
if (!still) {
  // perspective 1000 px: z0 333 px = 1.5× the landed size; starts 100 px lower.
  const cardPath = tossPath(333, 100);
  root.animate(tossFrames(cardPath, TOSS_LAND, p => ({
    transform: `perspective(1000px) translate3d(0,${p.y.toFixed(1)}px,${p.z.toFixed(1)}px)`,
  }), [
    { offset: 0.84, opacity: 1, transform: 'perspective(1000px) translate3d(0,0,-18px)' },
    { offset: 0.94, opacity: 1, transform: 'perspective(1000px) translate3d(0,0,4px)' },
    { offset: 1, opacity: 1, transform: 'perspective(1000px) translate3d(0,0,0)' },
  ]), { duration: TOSS_MS, fill: 'backwards', easing: 'linear' });
  // Shadow on the desktop: light from the upper left, so it sits down-right of the card and
  // spreads with height; it fades in with the card and is darkest at impact.
  const ground = scene.querySelector('.splash-ground'), rest = Number(getComputedStyle(ground).opacity);
  ground.animate(tossFrames(cardPath, TOSS_LAND, p => ({
    transform: `translate(${(p.z * 0.15).toFixed(1)}px,${(p.y + p.z * 0.3).toFixed(1)}px) scale(${(1 + p.z / 700).toFixed(3)})`,
    opacity: (p.opacity * rest * 1.6 * Math.max(0.3, 1 - p.z / 400)).toFixed(3),
  }), [
    { offset: 0.84, transform: 'translate(0,2px) scale(.98)', opacity: rest * 1.6 },
    { offset: 1, transform: 'none', opacity: rest },
  ]), { duration: TOSS_MS, fill: 'backwards', easing: 'linear' });
  scene.querySelector('.splash-ripple').style.animationDelay = `${TOSS_MS * TOSS_LAND}ms`;
  // Bits: the same throw, smaller (1.5× → 1×, from 40 px below), after the card, closest first.
  [...bits].sort((a, b) => a.distance - b.distance).forEach((bit, order) => {
    const delay = TOSS_MS * TOSS_LAND - 120 + order * 55, duration = 600, land = 0.74;
    bit.element.animate(tossFrames(tossPath(125, 40), land, p => ({
      transform: `translateY(${p.y.toFixed(1)}px) scale(${(1 + p.z / 250).toFixed(3)})`,
    }), [
      { offset: 0.86, opacity: 1, transform: 'scale(.9)' },
      { offset: 0.95, opacity: 1, transform: 'scale(1.03)' },
      { offset: 1, opacity: 1, transform: 'none' },
    ]), { duration, delay, fill: 'backwards', easing: 'linear' });
    bit.element.style.setProperty('--bit-ring', `${Math.round(delay + duration * land)}ms`);
  });
}

// Play time (设置 → 启动窗口 → 播放时长, 1–20 s): the progress bar fills over it.
const MAX_SECONDS = 20;
const requested = Number(boot.seconds ?? query.get('seconds') ?? 3);
const seconds = Number.isFinite(requested) ? Math.min(MAX_SECONDS, Math.max(1, requested)) : 3;
const startedAt = performance.now();

// ---- text (translated once i18n has loaded) ----
let tr = text => text;
let ready = false;
function showStatus() { statusText.textContent = ready ? tr('准备就绪') : tr('正在启动…'); }
import('./i18n.js').then(module => {
  tr = module.tr;
  $('.splash-name').textContent = tr('YSM工具');
  $('.splash-version').textContent = tr('版本 {0}', __APP_VERSION__);
  document.title = tr('YSM工具');
  showStatus();
  root.classList.add('has-text');
}).catch(() => {
  $('.splash-name').textContent = 'YSM Tools';
  $('.splash-version').textContent = `v${__APP_VERSION__}`;
  showStatus();
  root.classList.add('has-text');
});
function setReady() { if (!ready) { ready = true; showStatus(); } }

// ---- animation ----
const morph = morphable(SEQUENCE[start]);
const halo = morphable(SEQUENCE[(start + 3) % SEQUENCE.length]);
let index = start, nextMorph = still ? 0.9 : TOSS_MS * TOSS_LAND / 1000, spin = Math.random() * Math.PI * 2;
let progress = 0, amplitude = 3, phase = 0, leaving = false, last = performance.now(), age = 0;

function drawProgress() {
  const width = 216, gap = 4, end = Math.max(0, Math.min(1, progress)) * (width - 6);
  let d = `M0 6`;
  for (let x = 0; x <= end; x += 2) d += `L${x.toFixed(1)} ${(6 + Math.sin(x / 24 * Math.PI * 2 - phase) * amplitude).toFixed(2)}`;
  wave.setAttribute('d', end > 0 ? d : '');
  const trackStart = end + gap;
  track.setAttribute('d', trackStart < width - 2 ? `M${trackStart.toFixed(1)} 6L${width - 2} 6` : '');
  stop.style.opacity = progress >= 0.99 ? '0' : '1';
  bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; age += dt;
  // Shapes: morph to the next one every 0.9 s; the turn is even (no springy quarter turns, user's choice).
  if (!still && !leaving && age >= nextMorph) {
    nextMorph = age + 0.9;
    index = (index + 1) % SEQUENCE.length;
    morphTo(morph, SEQUENCE[index], false);
    morphTo(halo, SEQUENCE[(index + 3) % SEQUENCE.length], false);
    // Some bits change shape on the same beat.
    for (const bit of bits) if (Math.random() < 0.3) morphTo(bit.morph, SHAPE_NAMES[Math.floor(Math.random() * SHAPE_NAMES.length)], false);
  }
  stepMorph(morph, dt); stepMorph(halo, dt);
  if (!still) spin += dt * 0.7;
  shapePath.setAttribute('d', svgPath(morph.radii, morph.pop, spin));
  haloPath.setAttribute('d', svgPath(halo.radii, 1, -spin * 0.6));
  for (const bit of bits) {
    stepMorph(bit.morph, dt);
    if (!still) bit.offset += dt * bit.turn;
    bit.path.setAttribute('d', svgPath(bit.morph.radii, bit.morph.pop, bit.offset));
    if (!still) bit.svg.style.translate = `0 ${(Math.sin(age * 1.6 + bit.bob) * 3).toFixed(2)}px`;
  }
  // Progress: fills over the play time (gently eased); at the end (or on finish) it snaps to full.
  const f = Math.min(1, (now - startedAt) / 1000 / seconds);
  const goal = ready ? 1 : 1 - (1 - f) ** 1.6;
  if (f >= 1) setReady();
  progress += (goal - progress) * Math.min(1, dt * 10);
  // M3 wavy progress: the wave flattens when complete.
  amplitude += ((progress > 0.985 ? 0 : 3) - amplitude) * Math.min(1, dt * 8);
  if (!still) phase += dt * 6;
  drawProgress();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- finish ----
async function closeSelf() {
  if (isDesktop) { const { getCurrentWindow } = await import('@tauri-apps/api/window'); getCurrentWindow().close(); }
  else if (demo) window.close();
}
function leave() {
  if (leaving) return;
  setReady(); leaving = true;
  root.classList.add('is-leaving');
  scene.classList.add('is-leaving');
  // Desktop start-up: splash.rs closes the window; the preview closes itself.
  if (demo) setTimeout(closeSelf, EXIT_MS + 60);
}

// Desktop start-up: splash.rs ends the splash when the time is up (and creates the main window).
listenSplash(message => {
  if (message.type === 'finish') {
    setReady();
    // Let the bar reach the end before the exit.
    setTimeout(leave, still ? 0 : 160);
  }
});

// Preview and the browser page: end by themselves after the play time.
if (demo || !isDesktop) {
  setTimeout(() => { setReady(); setTimeout(leave, still ? 0 : 160); }, seconds * 1000);
  if (demo) scene.addEventListener('click', leave);
}

// The splash is fixed in the middle of the screen (user decision, 第 107 节): no dragging.
