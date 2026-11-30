// Shared M3e shell pieces of the tool windows (第 125 节): Molang 监视器
// (molang-inspector-window.js) and 轮盘搜索 (wheel-search-window.js).
// - snackbar: transient feedback floating above the opacity bar (no layout jump);
// - resize edges: invisible 8-way resize zones of the undecorated desktop window;
// - window state: centred loading indicator / empty state with an icon.
import { tr } from './i18n.js';
import { loadingIndicatorHtml } from './loading-indicator.js';

const icon=name=>`<span class="material-symbol-icon" aria-hidden="true">${name}</span>`;

/** Snackbar inside `root`; returns show(text, error). */
export function createSnackbar(root){
  const bar=document.createElement('div');
  bar.className='tool-snackbar';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');
  bar.innerHTML=`${icon('info')}<span class="tool-snackbar-text"></span>`;
  root.append(bar);
  const glyph=bar.querySelector('.material-symbol-icon'),label=bar.querySelector('.tool-snackbar-text');
  let timer=0;
  return (text,error=false)=>{
    clearTimeout(timer);
    if(!text){bar.classList.remove('is-visible');return;}
    label.textContent=text;glyph.textContent=error?'error':'check_circle';
    bar.classList.toggle('is-error',error);bar.classList.add('is-visible');
    timer=setTimeout(()=>bar.classList.remove('is-visible'),error?4000:2000);
  };
}

const EDGES=[['n','North'],['s','South'],['e','East'],['w','West'],['ne','NorthEast'],['nw','NorthWest'],['se','SouthEast'],['sw','SouthWest']];
/** Desktop only: resize from every edge and corner (replaces the old corner grip). */
export function addResizeEdges(root,tauriWindow){
  if(!tauriWindow)return;
  for(const [side,direction] of EDGES){
    const zone=document.createElement('span');
    zone.className=`tool-resize tool-resize-${side}`;zone.setAttribute('aria-hidden','true');
    zone.addEventListener('mousedown',event=>{
      if(event.button!==0)return;
      event.preventDefault();tauriWindow.startResizeDragging(direction).catch(()=>{});
    });
    root.append(zone);
  }
}

/** Markup of the centred state block (connecting / empty). */
export const windowStateHtml=()=>`<div class="tool-window-state" role="status"><div class="tool-window-state-visual"></div><p class="tool-window-state-text"></p></div>`;
/**
 * Shows the state block: kind 'loading' = M3e loading indicator, otherwise a
 * Material Symbol name; null hides it.
 */
export function setWindowState(element,kind,text=''){
  if(!kind){element.hidden=true;element.dataset.kind='';return;}
  element.hidden=false;
  if(element.dataset.kind!==kind){
    element.dataset.kind=kind;
    element.querySelector('.tool-window-state-visual').innerHTML=kind==='loading'?loadingIndicatorHtml():`<span class="tool-window-state-icon">${icon(kind)}</span>`;
  }
  element.querySelector('.tool-window-state-text').textContent=text;
}
export const CONNECTING=()=>tr('正在连接…');
