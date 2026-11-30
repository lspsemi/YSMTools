// 轮盘搜索 (第 81 节), viewer side. Same kind of separate OS window as the
// Molang 监视器 (第 61 节): wheel-search.html + wheel-search-window.js, on the
// desktop a Tauri window (src-tauri/src/molang_inspector.rs wheel_search_open),
// in the browser a popup. This page owns the model, so it sends the window a
// flat index of every wheel entry (with its path and page) whenever the wheel
// changes; the window filters it locally and sends back the entry to reveal,
// and main.js opens the wheel there and flashes the sector.
import { tr } from './i18n.js';
import { isDesktop, openLink } from './molang-inspector-link.js';

export const DEFAULT_WHEEL_SEARCH={enabled:false,pinned:false,opacity:92,x:null,y:null,width:360,height:480,query:''};
const CHANNEL='ysm-wheel-search',POPUP_NAME='ysm-wheel-search',REFRESH_MS=500;

export function normalizeWheelSearch(value){
  const s={...DEFAULT_WHEEL_SEARCH,...(value&&typeof value==='object'?value:{})};
  s.enabled=s.enabled===true;
  s.pinned=s.pinned===true;
  s.opacity=Math.min(100,Math.max(20,Math.round(Number(s.opacity)||DEFAULT_WHEEL_SEARCH.opacity)));
  s.width=Math.max(280,Math.round(Number(s.width)||DEFAULT_WHEEL_SEARCH.width));
  s.height=Math.max(240,Math.round(Number(s.height)||DEFAULT_WHEEL_SEARCH.height));
  s.x=Number.isFinite(s.x)?Math.round(s.x):null;s.y=Number.isFinite(s.y)?Math.round(s.y):null;
  s.query=typeof s.query==='string'?s.query.slice(0,200):'';
  return s;
}

/**
 * `getIndex()` → {loaded, entries} (the same object while the wheel is
 * unchanged); `reveal(entry)` opens the wheel at the entry and returns an
 * error text or ''; `settings` is appSettings.wheelSearch; `save()` persists
 * it; `onClosed()` when the window was closed from its own close button;
 * `onBlocked()` when the browser blocked the popup.
 */
export function createWheelSearchHost({getIndex,reveal,settings,save,onClosed,onBlocked}){
  let link=null,linkPromise=null,open=false,connected=false,timer=0,popup=null,lastIndex=null;
  const ensureLink=()=>linkPromise??=openLink('host',receive,CHANNEL).then(value=>link=value);
  const send=message=>link?.send(message);
  const themeState=()=>({theme:document.documentElement.dataset.theme||'light',css:document.querySelector('#dynamic-color')?.textContent||''});
  function sendIndex(force=false){
    if(!open||!connected)return;
    const index=getIndex();
    if(index===lastIndex&&!force)return;
    lastIndex=index;send({type:'index',...index});
  }
  const sendInit=()=>{send({type:'init',settings:{pinned:settings.pinned,opacity:settings.opacity,query:settings.query},...themeState()});sendIndex(true);};
  const startTimer=()=>{clearInterval(timer);timer=setInterval(sendIndex,REFRESH_MS);};
  const themeObserver=new MutationObserver(()=>{if(open&&connected)send({type:'theme',...themeState()});});
  themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  themeObserver.observe(document.head,{childList:true,subtree:true,characterData:true});

  function receive(message){
    if(!open){if(message.type==='hello')send({type:'close'});return;}
    switch(message.type){
      case 'hello':connected=true;sendInit();startTimer();break;
      case 'settings':{
        const patch=message.patch||{};
        if('opacity'in patch)settings.opacity=patch.opacity;
        if('pinned'in patch)settings.pinned=patch.pinned===true;
        if(typeof patch.query==='string')settings.query=patch.query;
        Object.assign(settings,normalizeWheelSearch(settings));save();break;
      }
      case 'bounds':{
        const {x,y,width,height}=message;
        Object.assign(settings,normalizeWheelSearch({...settings,x,y,width,height}));save();break;
      }
      case 'reveal':{
        let error='';
        try{error=reveal(message.entry||{})||'';}catch(failure){console.error('Wheel search:',failure);error=String(failure?.message||failure);}
        send({type:'revealed',id:message.id,error});break;
      }
      case 'closed':
        open=false;connected=false;clearInterval(timer);popup=null;
        settings.enabled=false;save();onClosed?.();break;
    }
  }

  async function openWindow(){
    if(isDesktop){
      const {invoke}=await import('@tauri-apps/api/core');
      await invoke('wheel_search_open',{title:tr('轮盘搜索'),x:settings.x,y:settings.y,width:settings.width,height:settings.height});
      return;
    }
    if(popup&&!popup.closed){popup.focus();return;}
    send({type:'ping'});
    await new Promise(resolve=>setTimeout(resolve,250));
    if(connected||!open)return;
    const features=[`popup`,`width=${settings.width}`,`height=${settings.height}`];
    if(settings.x!==null&&settings.y!==null)features.push(`left=${settings.x}`,`top=${settings.y}`);
    popup=window.open('./wheel-search.html',POPUP_NAME,features.join(','));
    if(!popup){open=false;settings.enabled=false;save();onBlocked?.();}
  }
  addEventListener('pagehide',()=>{if(open)send({type:'host-gone'});});

  return {
    async setOpen(value){
      if(value===open)return;
      open=value;
      if(open){
        if(!isDesktop)popup=popup&&!popup.closed?popup:null;
        await ensureLink();
        try{await openWindow();}catch(error){console.error('Wheel search:',error);open=false;settings.enabled=false;save();onClosed?.();return;}
        if(open&&!connected)send({type:'ping'});
        return;
      }
      connected=false;clearInterval(timer);lastIndex=null;
      send({type:'close'});
      if(isDesktop){try{const {invoke}=await import('@tauri-apps/api/core');await invoke('wheel_search_close');}catch{}}
      else{popup?.close();popup=null;}
    },
  };
}
