// Material 3 Expressive style shape library shared by the 关于 easter egg (第 73 节)
// and the logo underlay (src/app-logo.js, 第 83 节).

// ---- Shape library ----------------------------------------------------------
// Every shape is star-shaped around its center, so it is stored as SAMPLES radii at
// evenly spaced angles (max radius 1). Morphing = interpolating two radius arrays.

export const SAMPLES = 144;
export const TAU = Math.PI * 2;

function smooth(radii, passes) {
  let r = radii;
  for (let p = 0; p < passes; p++) r = r.map((v, i) => 0.25 * r[(i + SAMPLES - 1) % SAMPLES] + 0.5 * v + 0.25 * r[(i + 1) % SAMPLES]);
  return r;
}
function sampled(fn, passes = 0) {
  let r = Array.from({ length: SAMPLES }, (_, i) => fn((i / SAMPLES) * TAU));
  r = smooth(r, passes);
  const max = Math.max(...r);
  return r.map(v => v / max);
}
const polygon = (n, offset = -Math.PI / 2) => t => {
  const seg = TAU / n, a = (((t - offset) % seg) + seg) % seg;
  return Math.cos(Math.PI / n) / Math.cos(a - Math.PI / n);
};
const superellipse = (a, b, p) => t => ((Math.abs(Math.cos(t)) / a) ** p + (Math.abs(Math.sin(t)) / b) ** p) ** (-1 / p);
const wave = (n, depth) => t => 1 - depth + depth * Math.cos(n * t);
const star = (n, depth) => t => { const f = ((t * n) / TAU) % 1; return 1 - depth * (1 - Math.abs(f - 0.5) * 2); };
const clover = (n, depth) => t => 1 - depth + depth * Math.abs(Math.cos((n * t) / 2)) ** 0.7;

export const SHAPES = {
  circle: sampled(() => 1),
  square: sampled(superellipse(1, 1, 4.5)),
  pill: sampled(superellipse(1, 0.58, 3.2)),
  oval: sampled(superellipse(1, 0.72, 2)),
  triangle: sampled(polygon(3), 14),
  diamond: sampled(polygon(4, 0), 10),
  pentagon: sampled(polygon(5), 10),
  gem: sampled(polygon(6), 8),
  cookie4: sampled(wave(4, 0.1), 1),
  cookie6: sampled(wave(6, 0.08), 1),
  cookie7: sampled(wave(7, 0.07), 1),
  cookie9: sampled(wave(9, 0.06), 1),
  cookie12: sampled(wave(12, 0.05), 1),
  clover4: sampled(clover(4, 0.32), 3),
  clover8: sampled(clover(8, 0.2), 3),
  sunny: sampled(star(8, 0.12), 3),
  verySunny: sampled(star(8, 0.24), 3),
  burst: sampled(star(12, 0.2), 2),
  softBurst: sampled(star(10, 0.14), 6),
  flower: sampled(clover(8, 0.28), 5),
  puffy: sampled(wave(5, 0.13), 2),
};
export const SHAPE_NAMES = Object.keys(SHAPES);
/** Macaron palette (soft pastels) for decorative shapes: 启动窗口 (第 107 节), import overlay (第 109 节). */
export const MACARON_COLORS = ['#F8C8D4', '#FBD9B9', '#FCEDB0', '#D9EDB4', '#BFE6D2', '#BCE3EE', '#C3D3F4', '#D9C8F0', '#EFC6E6', '#F6CFC0', '#E3E8B8', '#C9E9E1'];
/** The palette in random order (distinct colors for up to 12 shapes). */
export function shuffledMacarons() {
  const colors = MACARON_COLORS.slice();
  for (let i = colors.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [colors[i], colors[j]] = [colors[j], colors[i]]; }
  return colors;
}

// Morph state: from → to radii with a spring progress (overshoot = the Expressive wobble).
export const MORPH_TIME = 0.7;
export const spring = t => (t >= 1 ? 1 : 1 - Math.exp(-7 * t) * Math.cos(9.5 * t));
export function morphable(name) {
  return { name, radii: SHAPES[name].slice(), from: SHAPES[name], to: SHAPES[name], age: MORPH_TIME, pop: 1 };
}
export function morphTo(m, name, still) {
  m.name = name; m.from = m.radii.slice(); m.to = SHAPES[name];
  m.age = still ? MORPH_TIME : 0;
  if (still) m.radii = m.to.slice();
}
export function stepMorph(m, dt) {
  if (m.age >= MORPH_TIME) return false;
  m.age = Math.min(MORPH_TIME, m.age + dt);
  const f = spring(m.age / MORPH_TIME);
  for (let i = 0; i < SAMPLES; i++) m.radii[i] = m.from[i] + (m.to[i] - m.from[i]) * f;
  // A short squash-and-stretch bump while morphing.
  m.pop = 1 + 0.12 * Math.exp(-6 * m.age) * Math.sin(14 * m.age);
  return true;
}
export function radiusAt(radii, angle) {
  const f = ((((angle % TAU) + TAU) % TAU) / TAU) * SAMPLES, i = Math.floor(f) % SAMPLES;
  return radii[i] + (radii[(i + 1) % SAMPLES] - radii[i]) * (f - Math.floor(f));
}
export function tracePath(radii, scale, rot, target) {
  for (let i = 0; i < SAMPLES; i++) {
    const t = (i / SAMPLES) * TAU + rot, r = radii[i] * scale;
    const x = Math.cos(t) * r, y = Math.sin(t) * r;
    if (target) i ? target.lineTo(x, y) : target.moveTo(x, y);
  }
  target?.closePath();
}
export function svgPath(radii, scale, rot) {
  let d = '';
  for (let i = 0; i < SAMPLES; i++) {
    const t = (i / SAMPLES) * TAU + rot, r = radii[i] * scale;
    d += `${i ? 'L' : 'M'}${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`;
  }
  return d + 'Z';
}
