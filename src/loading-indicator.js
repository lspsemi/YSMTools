// Material 3 Expressive loading indicator (第 108 节), like Android's
// `ContainedLoadingIndicator`: a shape in a round primary-container that
// keeps morphing through 7 Expressive shapes (soft burst → 9-sided cookie →
// pentagon → pill → sunny → 4-sided cookie → oval) while the whole shape
// turns evenly (第 110 节: no springy quarter turns, user's choice).
// Split so it never freezes while the main thread builds a model (第 106、110 节):
// the slow turn is a CSS `transform` animation on an HTML box (compositor);
// the morph is drawn by a worker on an OffscreenCanvas
// (loading-indicator-worker.js), whose frames reach the screen without the
// main thread. The markup starts as an SVG; without OffscreenCanvas it stays
// one, updated by a shared requestAnimationFrame loop here (pauses during
// long tasks).
import { morphable, morphTo, SHAPE_NAMES, shuffledMacarons, stepMorph, svgPath } from './expressive-shapes.js';

const SEQUENCE = ['softBurst', 'cookie9', 'pentagon', 'pill', 'sunny', 'cookie4', 'oval'];
/** One morph per beat (Android: 650 ms); the CSS turn takes 7 beats (style.css .m3-loading-spin). */
const BEAT_MS = 650;
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const initial = svgPath(morphable(SEQUENCE[0]).radii, 1, 0);

/** Markup of one indicator; `extraClass` e.g. 'is-compact' (32 px). */
export function loadingIndicatorHtml(extraClass = '') {
  queueMicrotask(startLoadingIndicators);
  return `<div class="m3-loading ${extraClass}" aria-hidden="true"><div class="m3-loading-spin"><svg viewBox="-1 -1 2 2"><path d="${initial}"/></svg></div></div>`;
}

/**
 * 第 109 节: macaron-colored random Expressive shapes on the edges of the 3D
 * view while a model is imported (an absolutely positioned, clipped layer for
 * the overlay). Each shape's center lies exactly on an edge of the pane, so
 * part of it is hidden outside; sizes vary a lot (56–170 px). They turn at a
 * constant random speed each (the CSS turn only) and about 30% of
 * them change shape on each beat. Spread evenly around the border (with
 * jitter) so they do not pile up; positions are percentages of the pane.
 */
export function loadingDecorHtml(count = 12) {
  queueMicrotask(startLoadingIndicators);
  const colors = shuffledMacarons(), ASPECT = 1.6, perimeter = 2 * (ASPECT + 1), start = Math.random() * perimeter;
  const shapes = [];
  for (let i = 0; i < count; i++) {
    // Walk the border clockwise from the top left: top, right, bottom, left (lengths ASPECT, 1, ASPECT, 1).
    const s = (start + (i + 0.15 + Math.random() * 0.7) * perimeter / count) % perimeter;
    let x, y;
    if (s < ASPECT) { x = s / ASPECT; y = 0; }
    else if (s < ASPECT + 1) { x = 1; y = s - ASPECT; }
    else if (s < 2 * ASPECT + 1) { x = 1 - (s - ASPECT - 1) / ASPECT; y = 1; }
    else { x = 0; y = 1 - (s - 2 * ASPECT - 1); }
    // Big and small mixed: every third one large.
    const size = i % 3 === 0 ? 120 + Math.random() * 50 : 56 + Math.random() * 56;
    shapes.push({ x: x * 100, y: y * 100, size, name: SHAPE_NAMES[Math.floor(Math.random() * SHAPE_NAMES.length)] });
  }
  return `<div class="m3-loading-decor" aria-hidden="true">${shapes.map((spot, i) => `<div class="m3-deco" style="left:${spot.x.toFixed(1)}%;top:${spot.y.toFixed(1)}%;width:${spot.size.toFixed(0)}px;height:${spot.size.toFixed(0)}px;--deco-color:${colors[i % colors.length]};--deco-delay:${(i * 45)}ms"><div class="m3-loading-spin" style="${decoSpinStyle()}"><svg viewBox="-1 -1 2 2"><path data-shape="${spot.name}" data-offset="${(Math.random() * 6.28).toFixed(2)}" d="${svgPath(morphable(spot.name).radii, 1, 0)}"/></svg></div></div>`).join('')}</div>`;
}

// Each edge shape turns evenly at its own random speed (6–18 s a turn), starting anywhere in its turn.
function decoSpinStyle() {
  const seconds = 6 + Math.random() * 12;
  return `animation-duration:${seconds.toFixed(2)}s;animation-delay:-${(Math.random() * seconds).toFixed(2)}s`;
}

let running = false, last = 0;
const states = new WeakMap();

/** (Re)starts the shared loop; it stops by itself when no indicator is visible. */
export function startLoadingIndicators() {
  if (still || typeof requestAnimationFrame !== 'function') return;
  if (offscreen) { upgradeToWorker(); return; }
  if (running) return;
  running = true; last = performance.now();
  requestAnimationFrame(frame);
}

// ---- Worker drawing (第 110 节) ----
const offscreen = !still && typeof Worker === 'function' && typeof HTMLCanvasElement === 'function' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype;
let worker = null, nextId = 1, housekeeping = 0;
const frameWaiters = [];
/** Tests: frames the worker has drawn so far (null without the worker). */
export function loadingIndicatorFrames() { return worker ? new Promise(resolve => { frameWaiters.push(resolve); worker.postMessage({ type: 'frames' }); }) : Promise.resolve(null); }
/** id → { canvas, svg, sent } for canvases handed to the worker. */
const drawn = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./loading-indicator-worker.js', import.meta.url), { type: 'module' });
  // The SVG stays under the canvas until the worker drew its first frame.
  worker.onmessage = ({ data }) => { if (data.type === 'shown') drawn.get(data.id)?.svg.remove(); else if (data.type === 'frames') frameWaiters.shift()?.(data.frames); };
  return worker;
}

function canvasState(canvas) {
  const scale = devicePixelRatio || 1, visible = canvas.checkVisibility?.() ?? true;
  return { width: Math.round(canvas.clientWidth * scale), height: Math.round(canvas.clientHeight * scale), color: getComputedStyle(canvas).color, visible };
}

function upgradeToWorker() {
  for (const svg of document.querySelectorAll('.m3-loading svg:not([data-offscreen]), .m3-deco svg:not([data-offscreen])')) {
    svg.dataset.offscreen = '';
    const path = svg.querySelector('path'), deco = path.dataset.shape != null;
    const canvas = document.createElement('canvas');
    svg.parentElement.append(canvas);
    const id = nextId++, state = canvasState(canvas);
    let target;
    try { target = canvas.transferControlToOffscreen(); } catch { canvas.remove(); continue; }
    drawn.set(id, { canvas, svg, sent: JSON.stringify(state) });
    getWorker().postMessage({ type: 'add', id, canvas: target, deco, shape: path.dataset.shape, offset: Number(path.dataset.offset) || 0, ...state }, [target]);
  }
  // The page only reports sizes, colors (theme / dynamic color) and visibility;
  // a busy main thread delays these updates, not the drawing.
  if (drawn.size && !housekeeping) housekeeping = setInterval(syncWorker, 400);
}

function syncWorker() {
  const changed = [];
  for (const [id, item] of drawn) {
    if (!item.canvas.isConnected) { drawn.delete(id); worker.postMessage({ type: 'remove', id }); continue; }
    const state = canvasState(item.canvas), key = JSON.stringify(state);
    if (key !== item.sent) { item.sent = key; changed.push({ id, ...state }); }
  }
  if (changed.length) worker.postMessage({ type: 'state', items: changed });
  if (!drawn.size) { clearInterval(housekeeping); housekeeping = 0; }
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const beat = Math.floor(now / BEAT_MS);
  let visible = 0;
  for (const path of document.querySelectorAll('.m3-loading path, .m3-deco path')) {
    if (!path.closest('.m3-loading, .m3-deco').checkVisibility?.()) continue;
    visible++;
    const deco = path.dataset.shape != null;
    let state = states.get(path);
    if (!state) { state = { beat, morph: morphable(deco ? path.dataset.shape : SEQUENCE[beat % SEQUENCE.length]), offset: Number(path.dataset.offset) || 0 }; states.set(path, state); }
    // All indicators (and the edge shapes) share the clock, so they morph in step.
    if (state.beat !== beat) {
      state.beat = beat;
      if (!deco) morphTo(state.morph, SEQUENCE[beat % SEQUENCE.length], false);
      else if (Math.random() < 0.3) morphTo(state.morph, SHAPE_NAMES[Math.floor(Math.random() * SHAPE_NAMES.length)], false);
    }
    stepMorph(state.morph, dt);
    // Only the even CSS turn rotates them (no springy quarter turns, user's choice).
    path.setAttribute('d', svgPath(state.morph.radii, state.morph.pop, state.offset));
  }
  if (visible) requestAnimationFrame(frame);
  else running = false;
}
