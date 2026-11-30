import { Hct, QuantizerCelebi, Score, SchemeTonalSpot, hexFromArgb } from '@material/material-color-utilities';

// Derives Material 3 color tokens from a model texture, weighted by the
// visible model surface each texel covers. Runs in a worker so
// decoding, quantizing and scheme generation never block model loading or
// the 3D view; the page only swaps the resulting CSS custom properties.

const SAMPLE_SIZE = 256;
// Weighted texels are expanded to about this many samples for the quantizer.
const WEIGHTED_SAMPLES = 200000;
// --md-sys-color-* tokens defined in style.css → DynamicScheme getters.
const TOKENS = {
  'primary': 'primary', 'on-primary': 'onPrimary', 'primary-container': 'primaryContainer', 'on-primary-container': 'onPrimaryContainer',
  'secondary': 'secondary', 'on-secondary': 'onSecondary', 'secondary-container': 'secondaryContainer', 'on-secondary-container': 'onSecondaryContainer',
  'tertiary': 'tertiary', 'tertiary-container': 'tertiaryContainer', 'on-tertiary-container': 'onTertiaryContainer',
  'error': 'error',
  'surface': 'surface', 'surface-container-lowest': 'surfaceContainerLowest', 'surface-container-low': 'surfaceContainerLow',
  'surface-container': 'surfaceContainer', 'surface-container-high': 'surfaceContainerHigh', 'surface-container-highest': 'surfaceContainerHighest',
  'on-surface': 'onSurface', 'on-surface-variant': 'onSurfaceVariant', 'outline': 'outline', 'outline-variant': 'outlineVariant',
  'inverse-surface': 'inverseSurface', 'inverse-on-surface': 'inverseOnSurface', 'inverse-primary': 'inversePrimary',
};

async function textureImage(blob) {
  const bitmap = await createImageBitmap(blob);
  // Skin textures are pixel art: sample without smoothing so colors stay pure.
  const scale = Math.min(1, SAMPLE_SIZE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height), context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingEnabled = false;
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { width, height, data: context.getImageData(0, 0, width, height).data };
}

const argb = (data, i) => (0xff000000 | (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) >>> 0;

// Unused texture space is transparent; only opaque texels describe the model.
function opaquePixels({ data }) {
  const pixels = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) pixels.push(argb(data, i));
  return pixels;
}

// Spreads each visible face's model-space area over the texels its UV rect
// covers, so a color counts as much as it shows on the model: hidden parts,
// spare expression frames and unused atlas space drop out, and a small UV
// region stretched over a large face counts for its size on the model.
function coveragePixels({ width, height, data }, coverage) {
  const weights = new Float64Array(width * height);
  for (let f = 0; f < coverage.length; f += 5) {
    const u0 = coverage[f] * width, v0 = coverage[f + 1] * height, u1 = coverage[f + 2] * width, v1 = coverage[f + 3] * height;
    // Faces thinner than a sample still land on the texel under their center.
    let x0 = Math.floor(u0), x1 = Math.ceil(u1), y0 = Math.floor(v0), y1 = Math.ceil(v1);
    if (x1 <= x0) { x0 = Math.floor((u0 + u1) / 2); x1 = x0 + 1; }
    if (y1 <= y0) { y0 = Math.floor((v0 + v1) / 2); y1 = y0 + 1; }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(width, x1); y1 = Math.min(height, y1);
    if (x1 <= x0 || y1 <= y0) continue;
    const weight = coverage[f + 4] / ((x1 - x0) * (y1 - y0));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) weights[y * width + x] += weight;
  }
  let total = 0;
  for (let p = 0; p < weights.length; p++) if (data[p * 4 + 3] < 128) weights[p] = 0; else total += weights[p];
  if (!(total > 0)) return [];
  // The quantizer counts repeated pixels; carry the rounding so small faces add up.
  const pixels = [], scale = WEIGHTED_SAMPLES / total;
  let carry = 0;
  for (let p = 0; p < weights.length; p++) {
    if (!weights[p]) continue;
    carry += weights[p] * scale;
    const count = Math.floor(carry), color = argb(data, p * 4);
    carry -= count;
    for (let n = 0; n < count; n++) pixels.push(color);
  }
  return pixels;
}

// Skin is not the model's color (第 90 节): light, low-chroma colors with a
// peach / pale-pink hue. They cover a large part of most characters (face,
// arms, legs) and, since Score groups colors by hue, would make the blush or
// lips red the seed. Pink hair sits at HCT hue < 12 and stays (pale skin pink
// is 16–18, peach and tan skin 50–67).
const SKIN = { hueMin: 12, hueMax: 75, chromaMax: 35, toneMin: 55 };
// Unless the model is nearly all skin, then skin is all there is to go by.
const SKIN_KEEP_RATIO = 0.1;
const skinCache = new Map();
function isSkin(color) {
  let skin = skinCache.get(color);
  if (skin === undefined) {
    const hct = Hct.fromInt(color);
    skin = hct.hue >= SKIN.hueMin && hct.hue <= SKIN.hueMax && hct.chroma < SKIN.chromaMax && hct.tone >= SKIN.toneMin;
    skinCache.set(color, skin);
  }
  return skin;
}
function withoutSkin(pixels) {
  const rest = pixels.filter(color => !isSkin(color));
  return rest.length >= pixels.length * SKIN_KEEP_RATIO ? rest : pixels;
}

async function texturePixels(blob, coverage) {
  const image = await textureImage(blob);
  const weighted = coverage?.length ? coveragePixels(image, coverage) : [];
  // No usable coverage (e.g. every face transparent): fall back to the whole texture.
  return withoutSkin(weighted.length ? weighted : opaquePixels(image));
}

// Score picks the hue well (how much of the model it covers) but returns the
// most saturated color of that hue, often a tiny highlight: a lilac dress
// became magenta, a plum one hot pink (第 90 节). The seed is the most common
// color within ±REPRESENTATIVE_HUE of the chosen hue instead.
const REPRESENTATIVE_HUE = 15, REPRESENTATIVE_MIN_CHROMA = 8;
const hueDistance = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
function representative(colors, pick) {
  const hue = Hct.fromInt(pick).hue;
  let best = pick, bestCount = -1;
  for (const [color, count] of colors) {
    const hct = Hct.fromInt(color);
    if (hct.chroma < REPRESENTATIVE_MIN_CHROMA || hueDistance(hct.hue, hue) > REPRESENTATIVE_HUE) continue;
    if (count > bestCount) { best = color; bestCount = count; }
  }
  return best;
}

function seedColor(pixels) {
  if (!pixels.length) return null;
  const colors = QuantizerCelebi.quantize(pixels, 128);
  const [scored] = Score.score(colors, { desired: 1, fallbackColorARGB: 0, filter: true });
  if (scored) return representative(colors, scored);
  // Mostly muted textures: fall back to the most suitable color if it still has some hue.
  const [any] = Score.score(colors, { desired: 1, fallbackColorARGB: 0, filter: false });
  return any && Hct.fromInt(any).chroma >= 8 ? representative(colors, any) : null;
}

// Material 3 Expressive's default scheme (Tonal Spot, 2025 spec): low-chroma
// surfaces and containers, so menus and panels stay calm (第 91 节; the
// Expressive scheme itself tints every surface and adds a yellow tertiary).
// Filled components get their own, lighter color in the light theme: the
// model color at tone 72 with a little more chroma (香草 → a light aqua blue),
// dark text on it; primary keeps its text-safe tone 40.
const FILL_TONE = 72, FILL_CHROMA_BOOST = 1.3, FILL_CHROMA_MAX = 60;
function tokens(seed, dark) {
  const source = Hct.fromInt(seed);
  const scheme = new SchemeTonalSpot(source, dark, 0, '2025');
  const result = Object.fromEntries(Object.entries(TOKENS).map(([name, getter]) => [name, hexFromArgb(scheme[getter])]));
  if (dark) {
    result['primary-fill'] = result.primary;
    result['on-primary-fill'] = result['on-primary'];
  } else {
    const chroma = Math.min(FILL_CHROMA_MAX, source.chroma * FILL_CHROMA_BOOST);
    result['primary-fill'] = hexFromArgb(Hct.from(source.hue, chroma, FILL_TONE).toInt());
    result['on-primary-fill'] = hexFromArgb(Hct.from(source.hue, Math.min(chroma, 16), 15).toInt());
  }
  return result;
}

self.onmessage = async ({ data: { id, blob, coverage } }) => {
  try {
    const seed = seedColor(await texturePixels(blob, coverage));
    self.postMessage({ id, seed: seed === null ? null : hexFromArgb(seed), light: seed === null ? null : tokens(seed, false), dark: seed === null ? null : tokens(seed, true) });
  } catch (error) {
    self.postMessage({ id, error: error?.message || String(error) });
  }
};
