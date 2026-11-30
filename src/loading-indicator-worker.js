// 第 110 节: draws the M3 Expressive loading indicators (第 108 节) and the
// import overlay's edge shapes (第 109 节) on OffscreenCanvases in this worker,
// so the morph keeps running while the main
// thread is busy building a model. The page keeps the slow CSS turn
// (compositor) and tells us sizes, colors and visibility (loading-indicator.js).
import { morphable, morphTo, SHAPE_NAMES, stepMorph, tracePath } from './expressive-shapes.js';

const SEQUENCE = ['softBurst', 'cookie9', 'pentagon', 'pill', 'sunny', 'cookie4', 'oval'];
const BEAT_MS = 650;
/** The canvas overhangs its box (style.css) so the morph's squash-and-stretch is not clipped. */
const OVERHANG = 1.3;
const items = new Map();
const raf = self.requestAnimationFrame ? cb => self.requestAnimationFrame(cb) : cb => setTimeout(cb, 16);
let running = false, last = 0, frames = 0;
// Wall-clock time, so every indicator shares one beat.
const clock = () => performance.timeOrigin + performance.now();

self.onmessage = ({ data }) => {
  if (data.type === 'add') {
    const now = clock(), beat = Math.floor(now / BEAT_MS);
    items.set(data.id, {
      canvas: data.canvas, ctx: data.canvas.getContext('2d'), deco: data.deco, offset: data.offset || 0,
      morph: morphable(data.deco ? data.shape : SEQUENCE[beat % SEQUENCE.length]), beat,
      color: data.color, width: data.width, height: data.height, visible: data.visible, shown: false,
    });
  } else if (data.type === 'remove') items.delete(data.id);
  // Tests (第 110 节): how many frames were drawn, e.g. while the main thread was blocked.
  else if (data.type === 'frames') { self.postMessage({ type: 'frames', frames }); return; }
  else if (data.type === 'state') {
    for (const s of data.items) {
      const item = items.get(s.id); if (!item) continue;
      Object.assign(item, { color: s.color, width: s.width, height: s.height, visible: s.visible });
    }
  }
  start();
};

function start() {
  if (running) return;
  running = true; last = clock();
  raf(frame);
}

function frame() {
  const now = clock(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  const beat = Math.floor(now / BEAT_MS);
  let active = 0;
  for (const [id, item] of items) {
    if (!item.visible || !item.width) continue;
    active++;
    if (item.beat !== beat) {
      item.beat = beat;
      if (!item.deco) morphTo(item.morph, SEQUENCE[beat % SEQUENCE.length], false);
      else if (Math.random() < 0.3) morphTo(item.morph, SHAPE_NAMES[Math.floor(Math.random() * SHAPE_NAMES.length)], false);
    }
    stepMorph(item.morph, dt);
    const { canvas, ctx } = item;
    if (canvas.width !== item.width || canvas.height !== item.height) { canvas.width = item.width; canvas.height = item.height; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const half = canvas.width / 2;
    ctx.setTransform(half / OVERHANG, 0, 0, half / OVERHANG, half, canvas.height / 2);
    ctx.beginPath();
    // Only the even CSS turn rotates them (no springy quarter turns, user's choice).
    tracePath(item.morph.radii, item.morph.pop, item.offset, ctx);
    ctx.fillStyle = item.color;
    ctx.fill();
    // The page shows its SVG until the first canvas frame is drawn (no blank frame).
    if (!item.shown) { item.shown = true; self.postMessage({ type: 'shown', id }); }
  }
  if (active) { frames++; raf(frame); }
  else running = false;
}
