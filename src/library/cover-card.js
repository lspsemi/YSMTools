import { tr, currentLanguage } from '../i18n.js';
import { pickModelLocale } from '../model-lang.js';
import { readConfig } from '../app-config.js';
// The 52:90 character cover (第 112 节) shared by the library grid, its detail list and the
// viewer's quick model switcher, plus the saved library order the switcher
// follows. Styles are in library.css.

export const icon=name=>`<span class="material-symbol-icon" aria-hidden="true">${name}</span>`;
export const escapeText=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// 第 95 节: the stored per-locale strings (info.i18n) for the interface language;
// same choice as the viewer (that language, else en_us, else the model's own text).
function modelTranslation(model){const i18n=model?.info?.i18n;if(!i18n)return null;const locale=pickModelLocale(Object.keys(i18n),currentLanguage().code);return locale?i18n[locale]:null;}
export const modelName=model=>modelTranslation(model)?.name||model.name;
// info with tips and authors in the interface language (null when not read yet).
export function modelInfo(model){
  const info=model?.info,t=modelTranslation(model);if(!info||!t)return info||null;
  return {...info,tips:t.tips??info.tips,authors:info.authors?.map(author=>{const local=t.authors?.[author.index];return local?{...author,name:local.name||author.name,role:local.role??author.role}:author;})};
}
const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
export const sorters={recent:(a,b)=>b.importedAt-a.importedAt,name:(a,b)=>collator.compare(modelName(a),modelName(b)),size:(a,b)=>b.size-a.size};
// View settings of the library page, saved in Config/settings.json (第 51 节).
export function readSavedView(){const view=readConfig('libraryView');return view&&typeof view==='object'?view:{};}

// The cover button: a name placeholder until the image arrives (revealCover).
// attributes: e.g. 'data-action="open" aria-label="…"'.
export function coverButtonHtml(model,attributes,hover=tr('{0} 查看', icon('view_in_ar'))){
  return `<button class="library-cover" type="button" ${attributes}>
          <span class="library-cover-placeholder">${icon('person')}<span>${escapeText(modelName(model))}</span></span>
          <img alt="" decoding="async" hidden>
          <span class="library-cover-caption" hidden>${escapeText(modelName(model))}</span>
          <span class="library-cover-hover">${hover}</span>
        </button>`;
}
export function revealCover(img,url){
  if(!url||!img)return;
  img.onload=()=>{img.hidden=false;img.previousElementSibling.hidden=true;if(img.nextElementSibling?.classList.contains('library-cover-caption'))img.nextElementSibling.hidden=false;};img.src=url;
}
