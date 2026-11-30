// 关于 page easter egg (第 73 节): clicking the logo gives it a random new color
// (and morphs the shape under it, 第 83 节);
// after 10 clicks a toast congratulates the user, after 20 every click opens a
// Material 3 Expressive shape egg: a big morphing shape with an icon in the middle,
// soft pastel shapes floating over the (transparent) page. Hovering a shape morphs it
// into another one, tapping the big one also recolors it, a long press releases a
// bag of shapes, and every shape can be dragged and flung. Colors are random every
// time it opens. Closing it toasts "go load a model".
// The count lives for one app run: sessionStorage survives the reload done by a
// language switch but is cleared when the app (or the browser tab) closes.

import { TAU, SHAPE_NAMES, morphable, morphTo, stepMorph, radiusAt, tracePath, svgPath } from './expressive-shapes.js';
import { restyleUnderlay } from './app-logo.js';

const COUNT_KEY = 'ysm-about-logo-clicks';
const FOUND_AT = 10, EGG_AT = 20;
let memoryCount = 0;

function readCount() {
  try { return Number(sessionStorage.getItem(COUNT_KEY)) || 0; } catch { return memoryCount; }
}
function writeCount(value) {
  memoryCount = value;
  try { sessionStorage.setItem(COUNT_KEY, String(value)); } catch { /* memory only */ }
}

// A light palette for one hue, the same roles as the --ysm-logo-* base tokens.
function paletteFor(hue) {
  return {
    primary: `oklch(0.48 0.19 ${hue})`,
    'inverse-primary': `oklch(0.84 0.11 ${hue})`,
    outline: `oklch(0.55 0.03 ${hue})`,
    'outline-variant': `oklch(0.83 0.04 ${hue})`,
    'surface-container-lowest': '#ffffff',
    'surface-container-low': `oklch(0.96 0.02 ${hue})`,
  };
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rand = (min, max) => min + Math.random() * (max - min);
const pickOther = (list, current) => { let v; do v = list[Math.floor(Math.random() * list.length)]; while (list.length > 1 && v === current); return v; };

const ICONS = ['music_note', 'sports_esports', 'photo_camera', 'palette', 'data_object', 'stacks', 'favorite', 'star', 'bolt', 'eco', 'pets', 'rocket_launch', 'cake', 'local_florist', 'auto_awesome', 'view_in_ar', 'brush', 'emoji_nature', 'icecream', 'celebration', 'mood', 'diamond', 'spa', 'toys'];

// Pastel container tones (soft blue, butter yellow, mint, peach…) and their dark
// "on container" icon color. Hues step by the golden angle so neighbours differ.
let nextHue = Math.random() * 360;
function shapeColor(hue, deep = false) {
  if (hue === undefined) { hue = nextHue; nextHue = (nextHue + 137.508 + rand(-12, 12)) % 360; }
  const l = deep ? rand(0.84, 0.87) : rand(0.88, 0.93), c = rand(0.07, 0.1), h = hue.toFixed(0);
  return { hue, fill: `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h})`, on: `oklch(0.3 0.08 ${h})` };
}

function drawShape(ctx, s) {
  const r = (s.size / 2) * s.morph.pop;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.save(); ctx.rotate(s.rot);
  ctx.shadowColor = 'rgb(0 0 0 / .12)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
  ctx.fillStyle = s.color.fill;
  ctx.beginPath(); tracePath(s.morph.radii, r, 0, ctx); ctx.fill();
  ctx.restore();
  // The icon stays upright, like the icons on Material 3 Expressive shape tiles.
  ctx.fillStyle = s.color.on;
  ctx.font = `${Math.round(s.size * 0.36)}px "Material Symbols Outlined"`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s.icon, 0, 0);
  ctx.restore();
}

let openEgg = null;

/** Opens the shape egg growing out of `origin`; `onClose` runs once it is gone. */
function openShapeEgg(origin, { tr, onClose }) {
  if (openEgg) return;
  const still = reducedMotion();
  const heroColor = shapeColor(undefined, true);
  const hero = { morph: morphable(pickOther(SHAPE_NAMES)), rot: 0, icon: pickOther(ICONS) };
  const dialog = document.createElement('dialog');
  dialog.className = 'shape-egg';
  dialog.setAttribute('aria-label', tr('形状彩蛋'));
  dialog.style.setProperty('--shape-hue', heroColor.hue.toFixed(0));
  dialog.style.setProperty('--shape-origin', `${origin.x}px ${origin.y}px`);
  dialog.innerHTML = `
    <canvas class="shape-egg-field" aria-hidden="true"></canvas>
    <div class="shape-egg-stage">
      <button class="shape-egg-hero" type="button" aria-label="${tr('形状，点击变换，长按放出更多形状')}">
        <svg viewBox="-1.15 -1.15 2.3 2.3" aria-hidden="true"><path class="shape-egg-hero-path" fill="${heroColor.fill}"/></svg>
        <span class="material-symbol-icon shape-egg-hero-icon" aria-hidden="true" style="color:${heroColor.on}">${hero.icon}</span>
      </button>
      <p class="shape-egg-hint">${tr('长按图形')}</p>
    </div>
    <button class="shape-egg-close" type="button" aria-label="${tr('关闭')}"><span class="material-symbol-icon" aria-hidden="true">close</span></button>`;
  document.body.append(dialog);
  dialog.showModal();
  openEgg = dialog;

  const canvas = dialog.querySelector('.shape-egg-field');
  const ctx = canvas.getContext('2d');
  const heroButton = dialog.querySelector('.shape-egg-hero');
  const heroPath = dialog.querySelector('.shape-egg-hero-path');
  const heroIcon = dialog.querySelector('.shape-egg-hero-icon');
  const stage = dialog.querySelector('.shape-egg-stage');
  let dpr = 1, width = 0, height = 0;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2); width = innerWidth; height = innerHeight;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  };

  // Floating shapes: each drifts at its own base velocity; a fling eases back to it.
  const shapes = [];
  const makeShape = burst => {
    const size = rand(56, 120), drift = still ? 0 : rand(18, 52), dir = rand(-Math.PI * 0.85, -Math.PI * 0.15);
    const bx = Math.cos(dir) * drift, by = Math.sin(dir) * drift;
    const out = rand(0, TAU), speed = burst ? rand(500, 1100) : 0;
    const baseSpin = still ? 0 : rand(-0.5, 0.5);
    return {
      x: burst ? width / 2 : rand(0, width), y: burst ? height / 2 : rand(0, height), size,
      rot: rand(0, TAU), baseSpin, spin: burst ? rand(-6, 6) : baseSpin, bx, by,
      vx: bx + Math.cos(out) * speed, vy: by + Math.sin(out) * speed,
      color: shapeColor(), icon: pickOther(ICONS), morph: morphable(pickOther(SHAPE_NAMES)),
    };
  };
  const addShapes = (count, burst) => { for (let i = 0; i < count; i++) shapes.push(makeShape(burst)); };
  resize();
  addShapes(12, false);

  // Exact hit test against the shape's current outline.
  const pick = (x, y) => {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const s = shapes[i], dx = x - s.x, dy = y - s.y;
      const dist = Math.hypot(dx, dy), r = (s.size / 2) * s.morph.pop;
      if (dist <= r && dist <= radiusAt(s.morph.radii, Math.atan2(dy, dx) - s.rot) * r) return s;
    }
    return null;
  };
  const reshape = (m, still) => morphTo(m, pickOther(SHAPE_NAMES, m.name), still);

  // Grab and fling; hovering a shape morphs it.
  let grabbed = null, lastMove = null, hovered = null;
  canvas.addEventListener('pointerdown', event => {
    const s = pick(event.clientX, event.clientY);
    if (!s) return;
    grabbed = s; shapes.push(shapes.splice(shapes.indexOf(s), 1)[0]);
    lastMove = { x: event.clientX, y: event.clientY, t: performance.now() };
    s.vx = s.vy = 0;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (grabbed) {
      const now = performance.now(), dt = Math.max((now - lastMove.t) / 1000, 1 / 240);
      grabbed.vx = (event.clientX - lastMove.x) / dt; grabbed.vy = (event.clientY - lastMove.y) / dt;
      grabbed.x = event.clientX; grabbed.y = event.clientY;
      lastMove = { x: event.clientX, y: event.clientY, t: now };
      return;
    }
    const s = event.pointerType === 'mouse' ? pick(event.clientX, event.clientY) : null;
    canvas.style.cursor = s ? 'grab' : '';
    if (s && s !== hovered) reshape(s.morph, still);
    hovered = s;
  });
  canvas.addEventListener('pointerleave', () => { hovered = null; });
  const release = () => {
    if (!grabbed) return;
    const speed = Math.hypot(grabbed.vx, grabbed.vy), max = 2400;
    if (speed > max) { grabbed.vx *= max / speed; grabbed.vy *= max / speed; }
    if (performance.now() - lastMove.t > 80) { grabbed.vx = grabbed.bx; grabbed.vy = grabbed.by; }
    if (!still) grabbed.spin = grabbed.vx / 300;
    grabbed = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  let raf = 0, last = performance.now();
  const frame = now => {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    const ease = 1 - Math.exp(-1.6 * dt);
    for (const s of shapes) {
      stepMorph(s.morph, dt);
      if (s === grabbed) continue;
      s.vx += (s.bx - s.vx) * ease; s.vy += (s.by - s.vy) * ease;
      s.spin += (s.baseSpin - s.spin) * ease;
      s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.spin * dt;
      const m = s.size;
      if (s.x < -m) s.x += width + 2 * m; else if (s.x > width + m) s.x -= width + 2 * m;
      if (s.y < -m) s.y += height + 2 * m; else if (s.y > height + m) s.y -= height + 2 * m;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const s of shapes) drawShape(ctx, s);
    // The hero turns slowly and morphs in the same loop.
    stepMorph(hero.morph, dt);
    if (!still) hero.rot += 0.18 * dt;
    heroPath.setAttribute('d', svgPath(hero.morph.radii, hero.morph.pop, hero.rot));
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  addEventListener('resize', resize);

  // Hero: hover morphs it, a tap morphs + recolors + swaps the icon, a long press opens the bag.
  let pressTimer = 0, longPressed = false, bagOpen = false;
  const recolorHero = () => {
    const next = shapeColor((heroColor.hue + rand(60, 300)) % 360, true);
    Object.assign(heroColor, next);
    dialog.style.setProperty('--shape-hue', next.hue.toFixed(0));
    heroPath.setAttribute('fill', next.fill);
    heroIcon.style.color = next.on;
    hero.icon = pickOther(ICONS, hero.icon); heroIcon.textContent = hero.icon;
  };
  const openBag = () => {
    if (bagOpen) return;
    bagOpen = true;
    stage.classList.add('is-gone');
    addShapes(28, !still);
    dialog.querySelector('.shape-egg-close').focus();
  };
  heroButton.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse' && !bagOpen) reshape(hero.morph, still); });
  heroButton.addEventListener('pointerdown', () => {
    longPressed = false;
    heroButton.classList.add('is-pressed');
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { longPressed = true; heroButton.classList.remove('is-pressed'); openBag(); }, 550);
  });
  const cancelPress = () => { clearTimeout(pressTimer); heroButton.classList.remove('is-pressed'); };
  heroButton.addEventListener('pointerup', cancelPress);
  heroButton.addEventListener('pointerleave', cancelPress);
  heroButton.addEventListener('pointercancel', cancelPress);
  heroButton.addEventListener('contextmenu', event => event.preventDefault());
  heroButton.addEventListener('click', () => {
    if (longPressed || bagOpen) return;
    reshape(hero.morph, still);
    recolorHero();
  });
  heroButton.addEventListener('keydown', event => { if (event.key === ' ' && event.shiftKey) { event.preventDefault(); openBag(); } });

  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    const finish = () => {
      cancelAnimationFrame(raf); clearTimeout(pressTimer);
      removeEventListener('resize', resize);
      dialog.close(); dialog.remove(); openEgg = null;
      onClose?.();
    };
    if (still) finish();
    else { dialog.classList.add('is-closing'); setTimeout(finish, 260); }
  };
  dialog.querySelector('.shape-egg-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  heroButton.focus();
}

/** Wires the easter egg to the 关于 page logo button. */
export function setupAboutEasterEgg(button, { toast, tr }) {
  let hue = null;
  button.addEventListener('click', () => {
    // A hue at least 60° away from the current one, so every click visibly changes.
    const next = hue === null ? Math.random() * 360 : (hue + 60 + Math.random() * 240) % 360;
    hue = next;
    for (const [name, value] of Object.entries(paletteFor(Math.round(next)))) button.style.setProperty(`--ysm-logo-${name}`, value);
    button.classList.add('is-recolored');
    // The Expressive shape under the logo morphs and recolors too (第 83 节).
    restyleUnderlay(button.querySelector('.logo-badge'), next);
    button.classList.remove('is-bouncing'); void button.offsetWidth; button.classList.add('is-bouncing');

    const count = readCount() + 1;
    writeCount(count);
    if (count > EGG_AT) {
      const rect = button.getBoundingClientRect();
      openShapeEgg({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, {
        tr, onClose: () => { toast(tr('别点啦，快去加载模型吧。')); button.focus(); },
      });
    } else if (count === FOUND_AT + 1) toast(tr('恭喜你发现了彩蛋'));
  });
}
