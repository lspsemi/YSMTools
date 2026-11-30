// Trimmed web preview: Chinese only. The engine modules copied from the main
// app call tr() and currentLanguage(); this stub keeps their signatures
// (`{0}`, `{1}`… are replaced by the arguments) without the external .lang
// files or the saved language setting of the full app (第 47 节).
const BUILTIN_LANGUAGE = { code: 'zh-CN', name: '简体中文', nativeName: '简体中文', builtin: true };

export function currentLanguage() { return BUILTIN_LANGUAGE; }

export function tr(text, ...args) {
  if (!args.length) return text;
  return String(text).replace(/\{(\d+)\}/g, (match, index) => index < args.length ? String(args[index]) : match);
}
