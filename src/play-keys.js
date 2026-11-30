// 操控模式 key display (设置 → 操控 → 按键显示): keycaps docked to the middle of the left edge of
// the 3D view, laid out like the distribution site's key illustration
// (site/index.html #keys), that light up while the key or mouse button is held.
// It only listens (passive, capture phase) and never blocks a key; play-control.js
// and main.js still handle every key themselves.
import { tr } from './i18n.js';

// One row = cells; null is an empty slot of one unit. [code(s), label, width, caption]
const ROWS=()=>[
  [['F1','F1'],null,['F5','F5'],null,['KeyH','H'],['KeyK','K']],
  [null,['KeyW','W'],null,null,['KeyZ','Z'],['KeyL','L']],
  [['KeyA','A'],['KeyS','S'],['KeyD','D'],null,['KeyX','X'],null],
  [[['ShiftLeft','ShiftRight'],'Shift',1.6,tr('潜行')],['Space','Space',2.8,tr('跳跃 / 飞行')],[['AltLeft','AltRight'],'Alt',1.6,tr('动作')]],
];

export function createPlayKeys(viewport){
  const root=document.createElement('div');
  root.className='play-keys';root.id='play-keys';root.hidden=true;root.setAttribute('aria-hidden','true');
  const cell=item=>{
    if(!item)return '<span class="play-key ghost"></span>';
    const [codes,label,width=1,caption]=item;
    return `<span class="play-key" data-codes="${[].concat(codes).join(' ')}" style="--w:${width}">${caption?`<span>${label}<small>${caption}</small></span>`:label}</span>`;
  };
  root.innerHTML=`<div class="play-keys-board">${ROWS().map(row=>`<div class="play-keys-row">${row.map(cell).join('')}</div>`).join('')}</div>`
    +`<div class="play-keys-mouse"><span class="play-key" data-codes="Mouse0">${tr('左键')}</span><span class="play-key" data-codes="Mouse2">${tr('右键')}</span><span class="play-keys-mouse-body"></span></div>`;
  viewport.append(root);
  const keyOf=new Map();
  for(const element of root.querySelectorAll('[data-codes]'))for(const code of element.dataset.codes.split(' '))keyOf.set(code,element);
  const held=new Set();let active=false;
  const set=(code,on)=>{
    const element=keyOf.get(code);if(!element)return;
    if(on)held.add(code);else held.delete(code);
    // Shift/Alt have two codes; the cap stays lit while either is held.
    element.classList.toggle('on',element.dataset.codes.split(' ').some(item=>held.has(item)));
  };
  const reset=()=>{held.clear();for(const element of keyOf.values())element.classList.remove('on');};
  document.addEventListener('keydown',event=>{if(active)set(event.code,true);},true);
  document.addEventListener('keyup',event=>{if(active)set(event.code,false);},true);
  document.addEventListener('mousedown',event=>{if(active)set(`Mouse${event.button}`,true);},true);
  document.addEventListener('mouseup',event=>{if(active)set(`Mouse${event.button}`,false);},true);
  window.addEventListener('blur',reset);
  return {
    // Shown only while 操控模式 is on and the setting is enabled.
    setActive(on){on=!!on;if(on===active)return;active=on;root.hidden=!on;reset();},
  };
}
