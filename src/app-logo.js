// App logo (第 49、83 节): the silhouette of the old oblique box, a hexagon with one
// diagonal gradient (white → light → inverse-primary), tinted from the interface
// palette. Colors come from the --ysm-logo-* custom properties in style.css. They
// copy the LIGHT scheme only (dynamic-color.js refreshes them from the model's light
// palette), so the logo stays light in the dark theme too. The favicon is the same
// drawing with the colors resolved, redrawn whenever the palette changes.
// In the app the logo sits on a larger Material 3 Expressive shape (logoBadge()):
// shape, angle and pastel color are picked at random every time the app starts;
// on the 关于 page every click morphs it into another shape and color.

import { SHAPES, morphable, morphTo, stepMorph, svgPath } from './expressive-shapes.js';

export const LOGO_PALETTE_EVENT = 'ysm-palette-change';

const VIEW_BOX = '-6 -6 510 490';
const HEXAGON = '5,3 283,3 493,213 493,473 215,473 5,263';
const GRADIENT = { x1: 5, y1: 3, x2: 493, y2: 473, stops: [['0', 'fill-0'], ['0.5', 'fill-1'], ['1', 'fill-2']] };
let serial = 0;

function svgMarkup(color, { idPrefix, className = '', stroke = 'var(--ysm-logo-stroke)', strokeWidth = 1.5, scaleStroke = false, title = '' }) {
  const { x1, y1, x2, y2, stops } = GRADIENT;
  const gradient = `<linearGradient id="${idPrefix}-fill" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([offset, token]) => `<stop offset="${offset}" style="stop-color:${color(token)}"/>`).join('')}</linearGradient>`;
  // Inline logos keep a hairline at any size; the favicon scales its stroke with the drawing.
  const effect = scaleStroke ? '' : ' vector-effect="non-scaling-stroke"';
  const label = title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW_BOX}"${className ? ` class="${className}"` : ''} ${label}><defs>${gradient}</defs><polygon points="${HEXAGON}" fill="url(#${idPrefix}-fill)" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"${effect}/></svg>`;
}

/** Inline logo that follows the palette live through CSS variables. */
export function logoSvg({ className = 'app-logo', title = '' } = {}) {
  return svgMarkup(token => `var(--ysm-logo-${token})`, { idPrefix: `ysm-logo-${++serial}`, className, title });
}

/** Standalone SVG with the current colors baked in (for the favicon or files). */
export function resolvedLogoSvg() {
  const style = getComputedStyle(document.documentElement);
  const value = name => style.getPropertyValue(`--ysm-logo-${name}`).trim();
  return svgMarkup(value, { idPrefix: 'logo', stroke: value('stroke'), strokeWidth: 12, scaleStroke: true });
}

// ---- Expressive underlay ------------------------------------------------------
// Shapes wide enough to sit under the hexagon (no triangle / pill / diamond).
const UNDERLAY_SHAPES = Object.keys(SHAPES).filter(name => !['triangle', 'pill', 'diamond'].includes(name));
const randomItem = (list, not) => { let v; do v = list[Math.floor(Math.random() * list.length)]; while (list.length > 1 && v === not); return v; };
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
/** A pastel M3 container tone; always light, like the logo itself. */
const underlayColor = hue => `oklch(0.9 0.075 ${Math.round(hue)})`;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function randomUnderlay(notShape, avoidHues = []) {
  let hue, tries = 0;
  do hue = Math.random() * 360; while (++tries < 50 && avoidHues.some(h => h !== null && hueGap(h, hue) < 60));
  return { name: randomItem(UNDERLAY_SHAPES, notShape), hue, rot: Math.random() * Math.PI * 2 };
}

// Picked once per app start (a language switch reloads the page and picks again).
const launchUnderlays = [];
const underlayState = new WeakMap();

/** The logo on a larger random Expressive shape. `slot` keeps one random pick per place. */
export function logoBadge({ slot = 0, className = 'logo-badge', title = '' } = {}) {
  const pick = launchUnderlays[slot] ||= randomUnderlay();
  return `<span class="${className}" data-underlay="${pick.name}" data-underlay-hue="${pick.hue.toFixed(1)}" data-underlay-rot="${pick.rot.toFixed(3)}"><svg class="logo-underlay" viewBox="-1 -1 2 2" aria-hidden="true"><path d="${svgPath(SHAPES[pick.name], 1, pick.rot)}" style="fill:${underlayColor(pick.hue)}"/></svg>${logoSvg({ title })}</span>`;
}

/**
 * Morphs a badge's underlay into another random shape, angle and color (≥ 60° hue
 * away from both its current color and `avoidHue`, e.g. the logo's new hue).
 */
export function restyleUnderlay(badge, avoidHue = null) {
  const path = badge?.querySelector('.logo-underlay path');
  if (!path) return;
  let state = underlayState.get(badge);
  if (!state) {
    state = { morph: morphable(badge.dataset.underlay), hue: Number(badge.dataset.underlayHue), rot: Number(badge.dataset.underlayRot), from: 0, frame: 0 };
    underlayState.set(badge, state);
  }
  const next = randomUnderlay(state.morph.name, [state.hue, avoidHue]);
  const still = reducedMotion();
  morphTo(state.morph, next.name, still);
  // Turn a little (never a full spin) so the change reads as one springy motion.
  state.from = state.rot; state.to = state.rot + (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.8);
  state.hue = next.hue;
  badge.dataset.underlay = next.name;
  path.style.fill = underlayColor(next.hue);
  cancelAnimationFrame(state.frame);
  const draw = () => path.setAttribute('d', svgPath(state.morph.radii, state.morph.pop, state.rot));
  if (still) { state.rot = state.to; draw(); return; }
  let last = performance.now(), age = 0;
  const tick = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; age += dt;
    const moving = stepMorph(state.morph, dt);
    const f = Math.min(1, age / 0.7), ease = 1 - (1 - f) ** 3;
    state.rot = state.from + (state.to - state.from) * ease;
    draw();
    if (moving || f < 1) state.frame = requestAnimationFrame(tick);
  };
  state.frame = requestAnimationFrame(tick);
}

function updateFavicon() {
  let link = document.querySelector('link[rel~=icon]');
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.append(link); }
  link.type = 'image/svg+xml';
  link.href = `data:image/svg+xml,${encodeURIComponent(resolvedLogoSvg())}`;
}

/** Draws the favicon now and again after every palette change. */
export function setupLogoFavicon() {
  updateFavicon();
  // The event fires right after the new colors are in place, so they resolve synchronously.
  window.addEventListener(LOGO_PALETTE_EVENT, updateFavicon);
}
