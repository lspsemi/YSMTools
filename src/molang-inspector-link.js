// Molang 监视器 (第 61 节): message link between the viewer page (role 'host')
// and the inspector window (role 'window'). Desktop: Tauri events, which reach
// every window of the app. Browser (dev server): a BroadcastChannel between the
// page and its popup. Messages are plain objects with a `type`.
export const isDesktop=typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window;
const CHANNEL='ysm-molang-inspector';

/**
 * Starts listening; `onMessage(message)` gets only the other side's messages.
 * `channel`: the event / BroadcastChannel name (轮盘搜索 uses its own, 第 81 节).
 */
export async function openLink(role,onMessage,channel=CHANNEL){
  const receive=message=>{if(message&&typeof message==='object'&&message.role!==role)onMessage(message);};
  if(isDesktop){
    const {emit,listen}=await import('@tauri-apps/api/event');
    const unlisten=await listen(channel,event=>receive(event.payload));
    return {send:message=>{emit(channel,{...message,role}).catch(()=>{});},close:unlisten};
  }
  const broadcast=new BroadcastChannel(channel);
  broadcast.onmessage=event=>receive(event.data);
  return {send:message=>broadcast.postMessage({...message,role}),close:()=>broadcast.close()};
}

const PATH_SCOPES={v:'v',variable:'v',ctrl:'ctrl',ysm:'ysm',q:'q',query:'q'};
/**
 * A lockable variable path (第 66 节) such as `v.speed`, `query.is_in_water` or
 * `v.roaming.size` → {scope, keys, path} with the short scope name, or null.
 */
export function parseMolangPath(text){
  const match=/^\s*([A-Za-z]+)((?:\.[A-Za-z_]\w*)+)\s*$/.exec(String(text??''));
  const scope=match&&PATH_SCOPES[match[1].toLowerCase()];if(!scope)return null;
  const keys=match[2].slice(1).split('.');
  return {scope,keys,path:`${scope}.${keys.join('.')}`};
}
