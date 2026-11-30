// 轮盘搜索 window page (第 81 节): wheel-search.html. Built like the Molang 监视器
// window (molang-inspector-window.js, 第 61 节) and reuses its styles: desktop =
// undecorated transparent Tauri window with its own title bar, pin, resize edges
// and opacity slider; browser = popup. The viewer page (wheel-search.js) sends
// the index of every wheel entry; this page filters it and asks the viewer to
// open the wheel at a clicked result.
import './native-feel.js';
import './style.css';
import { tr } from './i18n.js';
import { readConfig } from './app-config.js';
import { isDesktop, openLink } from './molang-inspector-link.js';
import { addResizeEdges, CONNECTING, createSnackbar, setWindowState, windowStateHtml } from './tool-window.js';

const MIN_OPACITY=20,CHANNEL='ysm-wheel-search';
const KIND_ICONS={action:'play_arrow',audio:'music_note',folder:'folder',settings:'tune',preview:'image',missing:'block'};
const KIND_LABELS={action:tr('动作'),audio:tr('声音'),folder:tr('子分类'),settings:tr('设置面板'),preview:tr('封面动画'),missing:tr('模型没有对应动画')};
const icon=name=>`<span class="material-symbol-icon" aria-hidden="true">${name}</span>`;
const escapeHtml=text=>String(text).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));

const html=document.documentElement;
html.classList.add('molang-inspector-page',isDesktop?'is-desktop':'is-browser');
html.dataset.theme=readConfig('theme',null)||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
document.title=tr('轮盘搜索');

const root=document.createElement('main');
root.className='molang-inspector wheel-search';
root.innerHTML=`<header class="molang-inspector-header">${icon('manage_search')}<h1>${tr('轮盘搜索')}</h1>${isDesktop?`<button class="icon-button window-pin molang-inspector-pin" type="button" aria-pressed="false">${icon('push_pin')}</button><button class="icon-button molang-inspector-minimize" type="button" title="${tr('最小化')}" aria-label="${tr('最小化')}">${icon('remove')}</button><button class="icon-button molang-inspector-maximize" type="button" title="${tr('最大化')}" aria-label="${tr('最大化')}">${icon('crop_square')}</button>`:''}<button class="icon-button molang-inspector-close window-close" type="button" title="${tr('关闭')}" aria-label="${tr('关闭')}">${icon('close')}</button></header>
<form class="wheel-search-input" role="search" autocomplete="off">${icon('search')}<input class="wheel-search-query" type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" spellcheck="false" placeholder="${tr('搜索轮盘动作名称')}" aria-label="${tr('搜索轮盘动作名称')}" aria-controls="wheel-search-results"><button class="icon-button wheel-search-clear" type="button" title="${tr('清除')}" aria-label="${tr('清除')}" hidden>${icon('close')}</button></form>
<div class="molang-inspector-body">
  ${windowStateHtml()}
  <div class="wheel-search-count" aria-live="polite"></div>
  <ul class="wheel-search-results" id="wheel-search-results" role="listbox" aria-label="${tr('搜索结果')}"></ul>
</div>
<div class="molang-inspector-footer" role="group" aria-label="${tr('不透明度')}">${icon('opacity')}<label for="wheel-search-opacity">${tr('不透明度')}</label><input id="wheel-search-opacity" class="md-range" type="range" min="${MIN_OPACITY}" max="100" step="1" value="92"><output for="wheel-search-opacity">92%</output></div>`;
document.body.append(root);

const $=selector=>root.querySelector(selector);
const header=$('.molang-inspector-header'),form=$('.wheel-search-input'),queryInput=$('.wheel-search-query'),clearButton=$('.wheel-search-clear');
const results=$('.wheel-search-results'),windowState=$('.tool-window-state'),count=$('.wheel-search-count');
setWindowState(windowState,'loading',CONNECTING());
const opacityInput=$('#wheel-search-opacity'),opacityOutput=$('.molang-inspector-footer output');

const state={pinned:false,opacity:92,query:''};
// active = the highlighted result (aria-activedescendant): Enter opens it; focus stays in the search box.
let link=null,index={loaded:false,entries:[]},shown=[],active=-1,goneTimer=0,revealId=0;
const pending=new Set();
let applyPinned=null;
const tauriWindow=isDesktop?(await import('@tauri-apps/api/window')).getCurrentWindow():null;

const showMessage=createSnackbar(root);
const sendSettings=patch=>link?.send({type:'settings',patch});
function closeSelf(){if(tauriWindow)tauriWindow.close().catch(()=>{});else window.close();}

// ---- opacity (same as the Molang 监视器) ----
function applyOpacity(){
  opacityInput.value=String(state.opacity);
  opacityInput.style.setProperty('--fill',`${(state.opacity-MIN_OPACITY)/(100-MIN_OPACITY)*100}%`);
  opacityOutput.textContent=`${state.opacity}%`;
  root.style.opacity=String(state.opacity/100);
}
opacityInput.addEventListener('input',()=>{state.opacity=Number(opacityInput.value);applyOpacity();});
opacityInput.addEventListener('change',()=>sendSettings({opacity:state.opacity}));

// ---- desktop title bar, pin, resize edges, remembered bounds (as molang-inspector-window.js) ----
if(tauriWindow){
  const {invoke}=await import('@tauri-apps/api/core');
  const control=action=>invoke('window_control',{action}).catch(()=>false);
  const maximizeButton=$('.molang-inspector-maximize');
  const showMaximized=maximized=>{
    html.classList.toggle('is-maximized',!!maximized);
    const label=maximized?tr('向下还原'):tr('最大化');
    maximizeButton.title=label;maximizeButton.setAttribute('aria-label',label);
    maximizeButton.querySelector('.material-symbol-icon').textContent=maximized?'filter_none':'crop_square';
  };
  header.addEventListener('mousedown',event=>{
    if(event.button!==0||event.target.closest('button'))return;
    event.preventDefault();
    if(event.detail===2)control('toggle_maximize').then(showMaximized);
    else tauriWindow.startDragging().catch(()=>{});
  });
  const pinButton=$('.molang-inspector-pin');
  const showPinned=value=>{
    const label=value?tr('取消置顶'):tr('置顶');
    pinButton.setAttribute('aria-pressed',String(!!value));pinButton.title=label;pinButton.setAttribute('aria-label',label);
  };
  applyPinned=value=>invoke('window_pin',{pinned:!!value}).catch(()=>false).then(result=>{showPinned(result);return !!result;});
  showPinned(false);
  pinButton.addEventListener('click',()=>applyPinned(pinButton.getAttribute('aria-pressed')!=='true').then(value=>{state.pinned=value;sendSettings({pinned:value});}));
  $('.molang-inspector-minimize').addEventListener('click',()=>control('minimize'));
  maximizeButton.addEventListener('click',()=>control('toggle_maximize').then(showMaximized));
  addEventListener('resize',()=>control('is_maximized').then(showMaximized));
  addResizeEdges(root,tauriWindow);
  let boundsTimer=0;
  const reportBounds=()=>{clearTimeout(boundsTimer);boundsTimer=setTimeout(async()=>{
    try{
      const [position,size,scale]=await Promise.all([tauriWindow.outerPosition(),tauriWindow.innerSize(),tauriWindow.scaleFactor()]);
      if(!size.width||!size.height)return;
      link?.send({type:'bounds',x:Math.round(position.x/scale),y:Math.round(position.y/scale),width:Math.round(size.width/scale),height:Math.round(size.height/scale)});
    }catch{}
  },400);};
  tauriWindow.onMoved(reportBounds);tauriWindow.onResized(reportBounds);
}else{
  let lastBounds='';
  const reportBounds=()=>{
    const bounds={x:screenX,y:screenY,width:innerWidth,height:innerHeight},text=JSON.stringify(bounds);
    if(text===lastBounds||!innerWidth)return;
    lastBounds=text;link?.send({type:'bounds',...bounds});
  };
  setInterval(reportBounds,1000);addEventListener('pagehide',reportBounds);
}

// ---- search: every space-separated word must appear in the label, the key or the path ----
const fold=text=>String(text||'').toLowerCase();
function matches(entry,words){
  const text=`${fold(entry.label)}\n${fold(entry.id)}\n${fold(entry.pathText)}`;
  return words.every(word=>text.includes(word));
}
// Label hits first, then key hits, then path-only hits; wheel order within each.
function rank(entry,words){
  const label=fold(entry.label);
  if(words.every(word=>label.includes(word)))return label===words.join(' ')?0:label.startsWith(words[0])?1:2;
  return words.every(word=>fold(entry.id).includes(word))?3:4;
}
function pathMarkup(entry){
  const crumbs=entry.path.map(crumb=>`<span class="wheel-search-crumb">${crumb.html}</span>`).join('<span class="wheel-crumb-separator" aria-hidden="true">/</span>');
  return `${crumbs}<span class="wheel-search-page">${escapeHtml(tr('第 {0} / {1} 页',entry.page+1,entry.pageCount))}</span>`;
}
// 第 125 节: wrap the query words in <mark> inside the text nodes of an element.
function highlight(element,words){
  if(!words.length)return;
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT),nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    const text=node.nodeValue,lower=fold(text),ranges=[];
    for(const word of words){let at=lower.indexOf(word);while(at>=0){ranges.push([at,at+word.length]);at=lower.indexOf(word,at+word.length);}}
    if(!ranges.length)continue;
    ranges.sort((x,y)=>x[0]-y[0]);
    const merged=[];
    for(const range of ranges){const last=merged[merged.length-1];if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else merged.push([...range]);}
    const fragment=document.createDocumentFragment();let pos=0;
    for(const [from,to] of merged){
      if(from>pos)fragment.append(text.slice(pos,from));
      const mark=document.createElement('mark');mark.textContent=text.slice(from,to);fragment.append(mark);pos=to;
    }
    if(pos<text.length)fragment.append(text.slice(pos));
    node.replaceWith(fragment);
  }
}
function render(){
  const words=fold(state.query).split(/\s+/).filter(Boolean);
  clearButton.hidden=!queryInput.value;
  if(!index.loaded){
    results.innerHTML='';shown=[];count.textContent='';setActive(-1);
    setWindowState(windowState,'deployed_code',tr('未加载模型'));return;
  }
  shown=index.entries.map((entry,order)=>({entry,order})).filter(item=>!words.length||matches(item.entry,words));
  if(words.length)shown.sort((a,b)=>rank(a.entry,words)-rank(b.entry,words)||a.order-b.order);
  results.innerHTML=shown.map(({entry},i)=>{
    const kind=KIND_LABELS[entry.kind]||'',missing=entry.kind==='missing';
    return `<li class="wheel-search-result${missing?' is-missing':''}" id="wheel-search-option-${i}" role="option" aria-selected="false" data-index="${i}" title="${escapeHtml(tr('打开轮盘并定位到 {0}',entry.label))}">
      <span class="wheel-search-kind" title="${escapeHtml(kind)}" aria-label="${escapeHtml(kind)}">${icon(KIND_ICONS[entry.kind]||'radio_button_unchecked')}</span>
      <span class="wheel-search-text"><span class="wheel-search-label">${entry.html}</span>${entry.id!==entry.label&&!entry.id.startsWith('__')?`<code class="wheel-search-id">${escapeHtml(entry.id)}</code>`:''}${missing?`<span class="wheel-search-warning">${escapeHtml(kind)}</span>`:''}<span class="wheel-search-path">${pathMarkup(entry)}</span></span>
    </li>`;
  }).join('');
  for(const element of results.querySelectorAll('.wheel-search-label,.wheel-search-id'))highlight(element,words);
  count.textContent=index.entries.length?(words.length?tr('{0} 个结果',shown.length):tr('共 {0} 项',index.entries.length)):'';
  if(shown.length)setWindowState(windowState,null);
  else if(index.entries.length)setWindowState(windowState,'search_off',tr('没有匹配的轮盘动作'));
  else setWindowState(windowState,'radio_button_unchecked',tr('这个模型没有轮盘动作'));
  // Highlight the first result so it is clear what Enter opens.
  setActive(shown.length?0:-1,false);
}
function setActive(at,scroll=true){
  results.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
  active=at;
  const row=at>=0?results.children[at]:null;
  if(row){row.setAttribute('aria-selected','true');queryInput.setAttribute('aria-activedescendant',row.id);if(scroll)row.scrollIntoView({block:'nearest'});}
  else queryInput.removeAttribute('aria-activedescendant');
}
queryInput.addEventListener('input',()=>{state.query=queryInput.value;render();});
queryInput.addEventListener('change',()=>sendSettings({query:state.query}));
clearButton.addEventListener('click',()=>{queryInput.value='';state.query='';render();sendSettings({query:''});queryInput.focus();});

function reveal(item){
  const target=shown[Number(item.dataset.index)];if(!target||!link)return;
  setActive(Number(item.dataset.index));
  results.querySelectorAll('.is-revealed').forEach(row=>row.classList.remove('is-revealed'));
  item.classList.add('is-revealed');
  const {path,page,slot,id}=target.entry;
  const requestId=++revealId;pending.add(requestId);
  link.send({type:'reveal',id:requestId,entry:{path:path.slice(1).map(crumb=>crumb.id),page,slot,id}});
}
results.addEventListener('click',event=>{const item=event.target.closest('.wheel-search-result');if(item)reveal(item);});
// Combobox keys (focus stays in the box): ↑/↓, PageUp/PageDown, Ctrl+Home/End move the highlight; Enter opens it; Esc clears.
queryInput.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&queryInput.value){event.preventDefault();clearButton.click();return;}
  const last=shown.length-1,page=Math.max(1,Math.floor(results.parentElement.clientHeight/72));
  let to=null;
  if(event.key==='ArrowDown')to=Math.min(last,active+1);
  else if(event.key==='ArrowUp')to=Math.max(0,active-1);
  else if(event.key==='PageDown')to=Math.min(last,active+page);
  else if(event.key==='PageUp')to=Math.max(0,active-page);
  else if((event.ctrlKey||event.metaKey)&&event.key==='Home')to=0;
  else if((event.ctrlKey||event.metaKey)&&event.key==='End')to=last;
  if(to===null||last<0)return;
  event.preventDefault();setActive(to);
});
form.addEventListener('submit',event=>{event.preventDefault();const row=results.children[active];if(row)reveal(row);});

function applyTheme(received){
  html.dataset.theme=received.theme==='dark'?'dark':'light';
  let style=document.querySelector('#dynamic-color');
  if(!style){style=document.createElement('style');style.id='dynamic-color';document.head.append(style);}
  if(style.textContent!==received.css)style.textContent=received.css||'';
}

link=await openLink('window',received=>{
  switch(received.type){
    case 'init':
      clearTimeout(goneTimer);
      Object.assign(state,received.settings);queryInput.value=state.query;
      applyPinned?.(state.pinned);applyOpacity();applyTheme(received);render();break;
    case 'index':index={loaded:!!received.loaded,entries:Array.isArray(received.entries)?received.entries:[]};render();break;
    case 'revealed':
      if(!pending.delete(received.id))break;
      if(received.error)showMessage(received.error,true);
      break;
    case 'theme':applyTheme(received);break;
    case 'ping':link.send({type:'hello'});break;
    case 'close':closeSelf();break;
    case 'host-gone':clearTimeout(goneTimer);goneTimer=setTimeout(closeSelf,4000);break;
  }
},CHANNEL);
$('.molang-inspector-close').addEventListener('click',()=>{link.send({type:'closed'});closeSelf();});
addEventListener('pagehide',event=>{if(!event.persisted)link.send({type:'closed'});});
applyOpacity();
queryInput.focus();
link.send({type:'hello'});
