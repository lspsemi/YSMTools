// 轮盘搜索 window page (第 81 节): wheel-search.html. Built like the Molang 监视器
// window (molang-inspector-window.js, 第 61 节) and reuses its styles: desktop =
// undecorated transparent Tauri window with its own title bar, pin, resize grip
// and opacity slider; browser = popup. The viewer page (wheel-search.js) sends
// the index of every wheel entry; this page filters it and asks the viewer to
// open the wheel at a clicked result.
import './style.css';
import { tr } from './i18n.js';
import { readConfig } from './app-config.js';
import { isDesktop, openLink } from './molang-inspector-link.js';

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
<form class="molang-inspector-input wheel-search-input" role="search" autocomplete="off">${icon('search')}<input class="wheel-search-query" type="search" spellcheck="false" placeholder="${tr('搜索轮盘动作名称')}" aria-label="${tr('搜索轮盘动作名称')}" aria-controls="wheel-search-results"></form>
<p class="molang-inspector-message" role="status" hidden></p>
<div class="molang-inspector-body">
  <div class="wheel-search-count" aria-live="polite"></div>
  <ul class="molang-inspector-list wheel-search-results" id="wheel-search-results" role="listbox" aria-label="${tr('搜索结果')}"></ul>
  <p class="molang-inspector-empty wheel-search-empty">${tr('正在连接…')}</p>
</div>
<div class="molang-inspector-footer" role="group" aria-label="${tr('不透明度')}">${icon('opacity')}<label for="wheel-search-opacity">${tr('不透明度')}</label><input id="wheel-search-opacity" class="md-range" type="range" min="${MIN_OPACITY}" max="100" step="1" value="92"><output for="wheel-search-opacity">92%</output><span class="molang-inspector-grip" aria-hidden="true"></span></div>`;
document.body.append(root);

const $=selector=>root.querySelector(selector);
const header=$('.molang-inspector-header'),form=$('.wheel-search-input'),queryInput=$('.wheel-search-query'),message=$('.molang-inspector-message');
const results=$('.wheel-search-results'),empty=$('.wheel-search-empty'),count=$('.wheel-search-count');
const opacityInput=$('#wheel-search-opacity'),opacityOutput=$('.molang-inspector-footer output');

const state={pinned:false,opacity:92,query:''};
let link=null,index={loaded:false,entries:[]},shown=[],messageTimer=0,goneTimer=0,revealId=0;
const pending=new Set();
let applyPinned=null;
const tauriWindow=isDesktop?(await import('@tauri-apps/api/window')).getCurrentWindow():null;

const showMessage=(text,error=false)=>{
  clearTimeout(messageTimer);message.textContent=text;message.classList.toggle('is-error',error);message.hidden=!text;
  if(text)messageTimer=setTimeout(()=>{message.hidden=true;},error?4000:2000);
};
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

// ---- desktop title bar, pin, resize grip, remembered bounds (as molang-inspector-window.js) ----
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
  $('.molang-inspector-grip').addEventListener('mousedown',event=>{
    if(event.button!==0)return;
    event.preventDefault();tauriWindow.startResizeDragging('SouthEast').catch(()=>{});
  });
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
function render(){
  const words=fold(state.query).split(/\s+/).filter(Boolean);
  if(!index.loaded){
    results.innerHTML='';shown=[];count.textContent='';
    empty.textContent=tr('未加载模型');empty.hidden=false;return;
  }
  shown=index.entries.map((entry,order)=>({entry,order})).filter(item=>!words.length||matches(item.entry,words));
  if(words.length)shown.sort((a,b)=>rank(a.entry,words)-rank(b.entry,words)||a.order-b.order);
  results.innerHTML=shown.map(({entry},i)=>{
    const kind=KIND_LABELS[entry.kind]||'';
    return `<li class="molang-inspector-row wheel-search-result${entry.kind==='missing'?' is-missing':''}" role="option" tabindex="-1" data-index="${i}" title="${escapeHtml(tr('打开轮盘并定位到 {0}',entry.label))}">
      <span class="wheel-search-kind" title="${escapeHtml(kind)}" aria-label="${escapeHtml(kind)}">${icon(KIND_ICONS[entry.kind]||'radio_button_unchecked')}</span>
      <span class="wheel-search-text"><span class="wheel-search-label">${entry.html}</span>${entry.id!==entry.label&&!entry.id.startsWith('__')?`<code class="wheel-search-id">${escapeHtml(entry.id)}</code>`:''}<span class="wheel-search-path">${pathMarkup(entry)}</span></span>
    </li>`;
  }).join('');
  count.textContent=index.entries.length?(words.length?tr('{0} 个结果',shown.length):tr('共 {0} 项',index.entries.length)):'';
  empty.textContent=index.entries.length?tr('没有匹配的轮盘动作'):tr('这个模型没有轮盘动作');
  empty.hidden=shown.length>0;
}
queryInput.addEventListener('input',()=>{state.query=queryInput.value;render();});
queryInput.addEventListener('change',()=>sendSettings({query:state.query}));

function reveal(item){
  const target=shown[Number(item.dataset.index)];if(!target||!link)return;
  results.querySelectorAll('.is-selected').forEach(row=>row.classList.remove('is-selected'));
  item.classList.add('is-selected');
  const {path,page,slot,id}=target.entry;
  const requestId=++revealId;pending.add(requestId);
  link.send({type:'reveal',id:requestId,entry:{path:path.slice(1).map(crumb=>crumb.id),page,slot,id}});
}
results.addEventListener('click',event=>{const item=event.target.closest('.wheel-search-result');if(item)reveal(item);});
results.addEventListener('keydown',event=>{
  const item=event.target.closest('.wheel-search-result');if(!item)return;
  const rows=[...results.children],at=rows.indexOf(item);
  if(event.key==='Enter'||event.key===' '){event.preventDefault();reveal(item);}
  else if(event.key==='ArrowDown'){event.preventDefault();rows[at+1]?.focus();}
  else if(event.key==='ArrowUp'){event.preventDefault();(rows[at-1]||queryInput).focus();}
});
queryInput.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();results.firstElementChild?.focus();}});
// Enter in the search box reveals the first result.
form.addEventListener('submit',event=>{event.preventDefault();const first=results.firstElementChild;if(first)reveal(first);});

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
