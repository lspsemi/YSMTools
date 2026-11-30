// Model language files (第 95 节): a model pack may ship lang/<locale>.json
// (Minecraft locale names: en_us, ja_jp, zh_cn…) mapping keys such as
// properties.extra_animation.<wheel key> to translated text. ModernYSM reads
// them in YSMFolderDeserializer and looks them up in
// ModelMetadataPresenter.getLocalizedModelString (key → text, default when
// the key is missing). The game picks the Minecraft language; the viewer picks
// the interface language. Like the game, with no file for that language it
// uses en_us, and with neither it keeps the model's own text. A key missing
// from the chosen file also keeps the model's own text (no en_us per key).
import { parseLenientJson } from './json.js';

// Interface language code → preferred Minecraft locale for that language.
const PREFERRED_LOCALE = { en: 'en_us', zh: 'zh_cn', ja: 'ja_jp', ko: 'ko_kr', ru: 'ru_ru', de: 'de_de', fr: 'fr_fr', es: 'es_es', pt: 'pt_br', it: 'it_it', uk: 'uk_ua', pl: 'pl_pl', tr: 'tr_tr', vi: 'vi_vn', th: 'th_th' };

// byPath (package path → File) → Map<locale, Map<key, text>>. Only string,
// number and boolean values are kept, like the game (JsonPrimitive).
export async function readModelLanguages(byPath) {
  const languages = new Map();
  for (const [path, file] of byPath) {
    const match = /^lang\/([^/]+)\.json$/i.exec(path);
    if (!match) continue;
    try {
      const json = parseLenientJson(await file.text()), strings = new Map();
      if (!json || typeof json !== 'object' || Array.isArray(json)) continue;
      for (const [key, value] of Object.entries(json)) if (value != null && typeof value !== 'object') strings.set(key, String(value));
      languages.set(match[1].toLowerCase(), strings);
    } catch { /* a broken file is skipped, as in the game */ }
  }
  return languages;
}

// The model's strings for an interface language code ('en', 'zh-CN', 'ja'…):
// that language's file, else en_us (ModelMetadataPresenter.DEFAULT_LOCALE),
// else null.
export function pickModelLanguage(languages, code) {
  const locale = pickModelLocale(languages?.keys?.() ?? [], code);
  return locale ? languages.get(locale) : null;
}

// The same choice over a list of locale names; null when none fits.
export function pickModelLocale(locales, code) {
  const list = [...locales].map(locale => String(locale).toLowerCase());
  if (!list.length) return null;
  const wanted = String(code || '').toLowerCase().replace(/-/g, '_'), base = wanted.split('_')[0];
  if (list.includes(wanted)) return wanted;
  const preferred = PREFERRED_LOCALE[base];
  if (preferred && list.includes(preferred)) return preferred;
  return list.find(locale => locale.split('_')[0] === base) ?? (list.includes('en_us') ? 'en_us' : null);
}
