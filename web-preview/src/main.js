// YSM web preview: a trimmed copy of the full viewer that runs in the browser
// only. It keeps the 3D preview, the walk / run / jump main states, the action
// wheel (with its settings panels), centre view, reset pose, fullscreen and
// the model details page. Everything else of the full app (cover, settings,
// library, 操控模式, lighting, held items, exports, Molang tools…) is left out.
// The rendering engine files are unchanged copies of the full app's src/.
import './style.css';
import './preview.css';
import { modelArchiveKind, readModelArchive, prepareModelPackage } from './model-package.js';
import { createImportProgress, nextPaint } from './import-progress.js';
import { pickModelLanguage } from './model-lang.js';
import { tr, currentLanguage } from './i18n.js';
import { minecraftTextHtml, minecraftTextSvg, plainText, renderMinecraftText } from './minecraft-text.js';
import { detailsMarkup, renderModelDetails } from './model-details.js';

const materialIcon=name=>`<span class="material-symbol-icon" aria-hidden="true">${name}</span>`;
const iconButton=(id,icon,label,extra='')=>`<button class="icon-button" id="${id}" type="button" title="${label}" aria-label="${label}" ${extra}>${materialIcon(icon)}</button>`;

document.documentElement.dataset.theme='light';
document.querySelector('#app').innerHTML=`
  <header class="wp-header">
    <span class="wp-brand">${materialIcon('view_in_ar')}<strong>${tr('YSM 预览')}</strong></span>
    <span class="wp-model-name" id="model-name"></span>
    <div class="wp-header-actions">
      <button class="md-button tonal" id="details-button" type="button" disabled>${materialIcon('info')} ${tr('详情')}</button>
    </div>
  </header>
  <main class="wp-main">
    <div class="viewer-shell" id="viewer-shell"><div id="viewport">
      <canvas id="scene" aria-label="${tr('三维模型预览，拖动旋转，滚轮缩放')}" hidden></canvas>
      <div class="loading-state" id="loading-state"></div>
      <div class="action-wheel" id="action-wheel" role="menu" aria-label="${tr('选择模型动作')}" hidden></div>
      <div class="viewport-hint">${materialIcon('mouse')} ${tr('拖动旋转')} <span>·</span> ${tr('滚轮缩放')} <span>·</span> ${tr('右键平移')}</div>
    </div>
    <div class="viewer-tools">
      ${iconButton('pose-walk','directions_walk',tr('走'))}${iconButton('pose-run','directions_run',tr('跑'))}${iconButton('pose-jump','arrow_upward',tr('跳'))}
      ${iconButton('action-wheel-button','donut_large',tr('动作轮盘'),'aria-haspopup="menu" aria-expanded="false"')}
      <button class="wheel-close-button" id="action-wheel-close" type="button" aria-label="${tr('关闭动作轮盘')}" title="${tr('关闭轮盘')}" hidden>${materialIcon('close')}</button>
      ${iconButton('center-view-button','filter_center_focus',tr('居中视角'))}${iconButton('reset-pose-button','restart_alt',tr('重置姿势'))}${iconButton('fullscreen-button','fullscreen',tr('全屏'))}
    </div></div>
  </main>
  <dialog class="viewer-sheet" id="viewer-sheet" aria-labelledby="viewer-sheet-title"><header class="viewer-sheet-header"><h2 id="viewer-sheet-title">${tr('详情')}</h2><button class="icon-button" id="viewer-sheet-close" type="button" title="${tr('关闭')}" aria-label="${tr('关闭')}">${materialIcon('close')}</button></header><div class="viewer-sheet-body"><div id="details-panel" class="details-panel">${detailsMarkup()}</div></div></dialog>
  <div class="toast" id="toast" role="status" aria-live="polite" hidden></div>`;

const $=selector=>document.querySelector(selector);
let viewer=null,viewerPromise=null,modelBusy=false,modelLang=null,toastTimer=0,toastExitTimer=0;

function toast(message,{duration=3200}={}){
  const el=$('#toast');clearTimeout(toastTimer);clearTimeout(toastExitTimer);
  const host=document.querySelector('dialog[open]:modal')||document.body;if(el.parentElement!==host)host.append(el);
  el.textContent=message;el.hidden=false;el.classList.remove('is-visible');
  requestAnimationFrame(()=>el.classList.add('is-visible'));
  toastTimer=setTimeout(()=>{el.classList.remove('is-visible');toastExitTimer=setTimeout(()=>{el.hidden=true;},260);},duration);
}
// 第 95 节: the model's lang/<locale>.json strings, falling back to the model's own text.
function modelText(key,fallback){return modelLang?.get(key)??fallback;}

// ---------- 详情 ----------
const detailsPanel=$('#details-panel'),detailsSheet=$('#viewer-sheet');
function showDetails(metadata,avatarFiles,packName){
  const details=renderModelDetails(detailsPanel,metadata,avatarFiles,{modelText,packName}),{name}=details;
  const label=$('#model-name');label.replaceChildren();renderMinecraftText(label,name);
  document.title=tr('{0} · YSM 预览', plainText(name)||tr('YSM 模型'));
  return details;
}
$('#details-button').onclick=()=>{if(!detailsSheet.open){detailsSheet.showModal();detailsSheet.querySelector('.viewer-sheet-body').scrollTop=0;}};
$('#viewer-sheet-close').onclick=()=>detailsSheet.close();
detailsSheet.addEventListener('click',event=>{if(event.target===detailsSheet)detailsSheet.close();});

// ---------- 模型加载 ----------
const importProgress=createImportProgress($('#loading-state'));
const EMPTY_STATE=()=>`<strong>${tr('未加载模型')}</strong><span>${tr('等待通过接口加载模型')}</span>`;
function setModelBusy(busy){modelBusy=busy;}
function showEmptyModel(){
  closeActionWheel();$('#action-wheel').replaceChildren();
  $('#scene').hidden=true;const loading=$('#loading-state');loading.hidden=false;loading.innerHTML=EMPTY_STATE();
  $('#model-name').replaceChildren();$('#details-button').disabled=true;if(detailsSheet.open)detailsSheet.close();
  document.title=tr('YSM 预览');showMainState('');
}
function endImportProgress(){
  if(!importProgress.active)return;importProgress.finish();
  const loading=$('#loading-state');if(viewer?.root)loading.hidden=true;else{loading.hidden=false;loading.innerHTML=EMPTY_STATE();}
}
function ensureViewer(){
  viewerPromise??=import('./viewer.js').then(({ModelViewer})=>new ModelViewer($('#scene'),$('#viewport'),()=>{}));
  return viewerPromise;
}
function releaseViewer(){const previous=viewer;viewer=null;viewerPromise=null;modelLang=null;showEmptyModel();previous?.dispose();}

/** Loads a model from a path → File map (folder, unpacked ZIP or decrypted YSM). */
async function loadImportedModel(byPath,sourceName,packName=''){
  if(modelBusy)throw new Error(tr('模型正在处理，请稍候'));
  if(!importProgress.active)importProgress.start('folder',packName);
  let prepared;
  try{prepared=await prepareModelPackage(byPath);}catch(error){endImportProgress();throw error;}
  const {metadata,avatarFiles,files}=prepared;
  setModelBusy(true);
  try{
    releaseViewer();importProgress.refresh();
    viewer=await ensureViewer();
    viewer.onAnimationEnd=()=>{if(!MAIN_STATES.includes(viewer.animationName))setMainState('idle');syncActionWheelPlaying();};
    modelLang=pickModelLanguage(prepared.languages,currentLanguage().code);
    await viewer.loadFiles(files,{onProgress:(step,done,total)=>importProgress.step(step,done,total)});
    const details=showDetails(metadata,avatarFiles,packName);$('#details-button').disabled=false;
    $('#scene').hidden=false;viewer.setActive(true);syncMainStateButtons();showMainState(viewer.animationName);
    importProgress.step('build',1,1);importProgress.finish();$('#loading-state').hidden=true;
    if(viewer.hasVectorKeyframes)toast(tr('{0}导入成功，但它的关键帧使用了 "vector" 写法：ModernYSM 会加载失败，游戏中无法使用此模型', sourceName),{duration:9000});
    else toast(tr('{0}导入成功', sourceName));
    window.dispatchEvent(new CustomEvent('ysm-preview:load',{detail:{name:details.name,key:details.key}}));
    return {name:details.name,key:details.key,hasVectorKeyframes:!!viewer.hasVectorKeyframes};
  }catch(error){releaseViewer();throw error;}
  finally{endImportProgress();setModelBusy(false);}
}
// The archive as bytes; a Blob/File is read in chunks so the progress bar follows it.
async function archiveBytes(source,onProgress){
  if(source instanceof ArrayBuffer)return source;
  if(ArrayBuffer.isView(source))return source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);
  if(!(source instanceof Blob))throw new TypeError(tr('loadArchive 只接受 Blob、File、ArrayBuffer 或 Uint8Array'));
  if(!source.stream)return source.arrayBuffer();
  const reader=source.stream().getReader(),chunks=[];let loaded=0;
  for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(value);loaded+=value.length;onProgress(loaded,source.size);}
  const bytes=new Uint8Array(loaded);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes.buffer;
}
// Unzipping and decrypting report no progress: estimated from the size.
const UNPACK_MS_PER_MB={ysm:350,zip:40};
/** Loads a ZIP or encrypted YSM (kind decided by the file header, not the name). */
async function loadModelArchive(source,name=''){
  if(modelBusy)throw new Error(tr('模型正在处理，请稍候'));
  name=String(name||source?.name||'').replace(/\.(?:zip|ysm)$/i,'');
  const guess=/\.ysm$/i.test(source?.name||'')?'ysm':'zip';
  importProgress.start(guess,name);setModelBusy(true);
  let byPath,kind;
  try{
    const bytes=await archiveBytes(source,(loaded,total)=>importProgress.step('read',loaded,total));
    importProgress.step('read',1,1);
    kind=modelArchiveKind(bytes);
    if(!kind)throw new Error(tr('不是 ZIP 或 YSM 模型'));
    if(kind!==guess){importProgress.start(kind,name);importProgress.step('read',1,1);}
    importProgress.creep('unpack',Math.max(500,bytes.byteLength/(1<<20)*(UNPACK_MS_PER_MB[kind]||100)));
    byPath=await readModelArchive(bytes);
    importProgress.step('unpack',1,1);await nextPaint();
  }catch(error){endImportProgress();throw error;}
  finally{setModelBusy(false);}
  return loadImportedModel(byPath,kind==='zip'?tr('模型压缩包'):tr('加密 YSM 模型'),name);
}
// Every public load shows failures in the snackbar and still rejects for the caller.
const reportErrors=load=>async(...args)=>{try{return await load(...args);}catch(error){console.error(error);toast(tr('加载出错：{0}', error.message||tr('模型无效')));throw error;}};
// Path → File map; paths are relative to the model folder (ysm.json at the root).
function toFileMap(files){
  // model-package.js reads File.name (e.g. *.ysmgeo), so every entry becomes a File named after its path.
  if(files instanceof Map)return new Map([...files].map(([path,file])=>{path=String(path).replaceAll('\\','/').replace(/^\.?\//,'');return [path,file instanceof File?file:new File([file],path.split('/').pop())];}));
  if(files&&typeof files==='object')return toFileMap(new Map(Object.entries(files)));
  throw new TypeError(tr('loadFiles 需要 Map 或 {路径: 文件} 对象'));
}

// ---------- 主动作：走 / 跑 / 跳 ----------
// AnimationRegister: the main slot plays each state's clip by its fixed name
// and never substitutes another clip (第 22 节).
const MAIN_STATES=['idle','walk','run','jump'];
function needViewer(){if(modelBusy||!viewer?.root){toast(modelBusy?tr('模型正在处理，请稍候'):tr('请先导入模型'));return false;}return true;}
// A state is offered only when the model has its clip or a script reads ctrl.<state>.
function syncMainStateButtons(){
  const animations=viewer?.animations||{},scripts=viewer?.root?JSON.stringify([viewer.controllerDefinitions,animations],(key,value)=>value instanceof Map?[...value]:value):'';
  for(const kind of ['walk','run','jump'])$(`#pose-${kind}`).hidden=!!viewer?.root&&!animations[kind]&&!new RegExp(`\\bctrl\\.${kind}\\b`).test(scripts);
}
function showMainState(name){for(const kind of ['walk','run','jump'])$(`#pose-${kind}`).classList.toggle('active',name===kind);}
function setMainState(name,{once=false}={}){viewer.setAnimation(name,{once});showMainState(name);syncActionWheelPlaying();}
for(const kind of ['walk','run','jump'])$(`#pose-${kind}`).onclick=()=>{if(needViewer())setMainState(kind);};
$('#center-view-button').onclick=()=>{if(needViewer())viewer.reset();};
$('#reset-pose-button').onclick=()=>{if(needViewer())setMainState('idle');};

// ---------- 全屏 (browser Fullscreen API on the 3D view) ----------
$('#fullscreen-button').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await $('#viewer-shell').requestFullscreen();}
  catch{toast(tr('当前浏览器不支持全屏预览'));}
};
document.addEventListener('fullscreenchange',()=>{
  const full=!!document.fullscreenElement,button=$('#fullscreen-button'),label=full?tr('退出全屏'):tr('全屏');
  button.innerHTML=materialIcon(full?'fullscreen_exit':'fullscreen');button.title=label;button.setAttribute('aria-label',label);
  if(!$('#action-wheel').hidden)positionWheelClose();
});

// ---------- 动作轮盘 (ModernAnimationRouletteScreen, 第 6、22 节) ----------
// A key starting with "#" opens that classify sub-wheel, a value starting with
// "#" adds a gear for that settings group, any other key plays the clip of
// that name. Labels and colour codes are never used to find clips.
const WHEEL_PREVIEW_ANIMATION='__ysm_preview_card_animation__',WHEEL_RETURN='#return';
let actionWheelPage=0,actionWheelPath=[],actionWheelSettings=null;
const wheelEscape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const wheelKeyText=(id,fallback)=>modelText(`properties.extra_animation.${id}`,fallback);
const getWheelGroup=id=>{const key=String(id).replace(/^#/,'');return viewer?.customAnimationGroups?.find(group=>String(group.id)===key);};
const getWheelForm=id=>viewer?.customAnimationButtons?.find(button=>String(button.id)===String(id));
const wheelGroupName=id=>wheelKeyText(`#${String(id).replace(/^#/,'')}`,getWheelGroup(id)?.name||id);
const wheelFormName=form=>form?modelText(`properties.extra_animation_buttons.${form.id}.name`,form.name??form.id):'';
const localizedFormFields=form=>(Array.isArray(form?.config_forms)?form.config_forms:[]).map((field,index)=>{
  const prefix=`properties.extra_animation_buttons.${form.id}.config_forms.${index}`;
  return {...field,title:modelText(`${prefix}.title`,field.title),description:modelText(`${prefix}.description`,field.description),displayLabels:Object.keys(field.labels||{}).map((label,i)=>modelText(`${prefix}.labels.${i}`,label))};
});
function getWheelEntries(path=actionWheelPath){
  if(path.length){const group=viewer.customAnimationGroups.find(item=>String(item.id)===path.at(-1));return Object.entries(group?.extra_animation||{}).map(([id,label])=>({id,label:plainText(label)?String(label):id}));}
  const entries=Object.entries(viewer?.customAnimationSlots||{}).map(([id,label])=>({id,label:plainText(label)?String(label):id}));
  if(viewer?.previewAnimationName&&viewer.animations?.[viewer.previewAnimationName])entries.push({id:WHEEL_PREVIEW_ANIMATION,label:tr('封面动画')});
  return entries;
}
const wheelEntryGroup=entry=>entry.id.startsWith('#')?getWheelGroup(entry.id):undefined;
const wheelEntryForm=entry=>{const label=String(entry.label??'');return label.startsWith('#')?getWheelForm(label.slice(1)):undefined;};
function wheelEntryStyledLabel(entry){
  const form=wheelEntryForm(entry),raw=form&&form.name!=null?String(form.name):String(entry.label??'');
  return entry.id===WHEEL_PREVIEW_ANIMATION||!plainText(raw)?raw:String(wheelKeyText(entry.id,raw));
}
function wheelEntryAnimation(entry){
  if(entry.id===WHEEL_PREVIEW_ANIMATION)return viewer.previewAnimationName;
  return !entry.id.startsWith('#')&&viewer.animations?.[entry.id]?entry.id:'';
}
// Settings panel fields (MolangOption): range, checkbox and radio rows.
function radioSettingIndex(path,count){return Math.max(0,Math.min(count-1,Math.round(viewer.getMolangValue(path))));}
function wheelFieldsHtml(form){
  return localizedFormFields(form).map((field,index)=>{
    const plainTitle=wheelEscape(plainText(field.title)||tr('设置 {0}', index+1)),title=minecraftTextHtml(plainText(field.title)?field.title:tr('设置 {0}', index+1)),description=minecraftTextHtml(field.description||''),path=wheelEscape(field.value||'');
    if(field.type==='range'){
      const min=Number(field.min??0),max=Number(field.max??1),step=Number(field.step??0.01),current=Number(viewer.getMolangValue(path));
      const value=Number.isFinite(current)&&current>=min&&current<=max?current:min,fill=max>min?Math.max(0,Math.min(100,(value-min)/(max-min)*100)):0;
      return `<label class="wheel-setting range-setting"><span>${title}</span><output class="range-value-current">${value}</output><div class="material-slider" style="--range-fill:${fill}%;--thumb-position:${fill}%"><div class="material-slider-track"><span class="material-slider-inactive"></span><span class="material-slider-active"></span></div><input class="material-slider-input" type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-wheel-value="${path}" aria-label="${plainTitle}"><div class="material-slider-thumb"><div class="range-value-indicator-container"><output class="range-value-bubble" aria-hidden="true"><span class="range-value-bubble-text">${value}</span></output></div><span class="material-slider-thumb-knob"></span></div></div>${description?`<small>${description}</small>`:''}</label>`;
    }
    if(field.type==='checkbox')return `<label class="wheel-setting check-setting"><input type="checkbox" data-wheel-value="${path}" aria-label="${plainTitle}" ${viewer.getMolangValue(path)>0?'checked':''}><span>${title}</span>${description?`<small>${description}</small>`:''}</label>`;
    if(field.type==='radio'){
      const options=Object.entries(field.labels||{}),selected=radioSettingIndex(path,options.length);
      return `<fieldset class="wheel-setting radio-setting" data-wheel-radio="${path}"><legend>${title}</legend><div>${options.map(([label,expr],i)=>`<label><input type="radio" name="wheel-radio-${index}" data-wheel-expression="${wheelEscape(expr)}" ${i===selected?'checked':''}><span>${minecraftTextHtml(field.displayLabels[i]??label)}</span></label>`).join('')}</div>${description?`<small>${description}</small>`:''}</fieldset>`;
    }
    return '';
  }).join('');
}
function syncWheelSettings(container){
  container.querySelectorAll('input[type="checkbox"][data-wheel-value]').forEach(input=>{input.checked=viewer.getMolangValue(input.dataset.wheelValue)>0;});
  container.querySelectorAll('input[type="range"][data-wheel-value]').forEach(input=>{
    const value=viewer.getMolangValue(input.dataset.wheelValue);if(value<Number(input.min)||value>Number(input.max)||Number(input.value)===value)return;
    input.value=String(value);input.dispatchEvent(new Event('input'));
  });
  container.querySelectorAll('[data-wheel-radio]').forEach(fieldset=>{const inputs=fieldset.querySelectorAll('input[type="radio"]'),selected=inputs[radioSettingIndex(fieldset.dataset.wheelRadio,inputs.length)];if(selected)selected.checked=true;});
}
function bindWheelFields(container){
  container.querySelectorAll('[data-wheel-value]').forEach(input=>{
    if(input.type==='range'){
      const slider=input.closest('.material-slider');
      input.addEventListener('pointerdown',()=>slider.classList.add('is-adjusting'));
      input.addEventListener('focus',()=>slider.classList.add('is-adjusting'));
      input.addEventListener('blur',()=>slider.classList.remove('is-adjusting'));
      input.addEventListener('pointerup',()=>setTimeout(()=>slider.classList.remove('is-adjusting'),450));
      const syncSlider=()=>{const ratio=(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min)||1);slider.style.setProperty('--range-fill',`${ratio*100}%`);slider.style.setProperty('--thumb-position',`${4+ratio*Math.max(0,slider.clientWidth-8)}px`);slider.querySelector('.range-value-bubble-text').textContent=input.value;};
      syncSlider();input.addEventListener('input',syncSlider);
    }
    input.addEventListener('input',()=>{const value=input.type==='checkbox'?(input.checked?1:0):Number(input.value);if(viewer.setMolangVariable(input.dataset.wheelValue,value)){const current=input.closest('.range-setting')?.querySelector('.range-value-current');if(current)current.textContent=String(value);}});
  });
  // RadioOptionRow.setPending runs the picked option's script even when it is
  // already selected, so listen to click; the script may set other fields too.
  container.querySelectorAll('[data-wheel-expression]').forEach(input=>input.addEventListener('click',()=>{if(viewer.executeMolang(input.dataset.wheelExpression))syncWheelSettings(container);}));
}
function renderWheelSettings(form){
  const wheel=$('#action-wheel');actionWheelSettings=form;
  wheel.innerHTML=`<section class="wheel-settings" aria-label="${wheelEscape(plainText(wheelFormName(form)))}"><header><strong>${minecraftTextHtml(wheelFormName(form))}</strong><button type="button" data-wheel-settings-close aria-label="${tr('关闭设置')}">${materialIcon('close')}</button></header><div class="wheel-settings-fields">${wheelFieldsHtml(form)||`<p>${tr('此选项没有可调节的设置')}</p>`}</div></section>`;
  wheel.querySelector('[data-wheel-settings-close]').onclick=()=>{actionWheelSettings=null;renderActionWheel();};
  bindWheelFields(wheel);
}
function fitActionWheelControls(){
  const controls=$('#action-wheel .action-wheel-controls'),breadcrumbs=controls?.querySelector('.wheel-breadcrumbs');if(!controls||!breadcrumbs||controls.closest('[hidden]'))return;
  const style=getComputedStyle(controls),children=[...controls.children],gaps=(Number.parseFloat(style.gap)||0)*Math.max(0,children.length-1),fixed=children.filter(child=>child!==breadcrumbs).reduce((width,child)=>width+child.getBoundingClientRect().width,0)+gaps+(Number.parseFloat(style.paddingLeft)||0)+(Number.parseFloat(style.paddingRight)||0)+2;
  const available=Math.max(0,window.innerWidth-20),pathWidth=Math.min(breadcrumbs.scrollWidth,Math.max(0,available-fixed));
  breadcrumbs.style.maxWidth=`${pathWidth}px`;controls.style.width=`${Math.min(available,fixed+pathWidth)}px`;breadcrumbs.scrollLeft=breadcrumbs.scrollWidth;
}
// keepFrame: a page turn swaps the sectors inside the existing SVG so the
// wheel's entry animation does not replay.
function renderActionWheel({keepFrame=false}={}){
  const wheel=$('#action-wheel');if(actionWheelSettings){renderWheelSettings(actionWheelSettings);return;}
  const entries=getWheelEntries(),pageSize=8,pageCount=Math.max(1,Math.ceil(entries.length/pageSize));actionWheelPage=Math.min(actionWheelPage,pageCount-1);
  const pageEntries=entries.slice(actionWheelPage*pageSize,(actionWheelPage+1)*pageSize),polar=(radius,angle)=>[120+Math.cos(angle)*radius,120+Math.sin(angle)*radius],gearButtons=[];
  const sectors=Array.from({length:8},(_,index)=>{
    const start=-Math.PI/2-Math.PI/8+index*Math.PI/4,end=start+Math.PI/4,[ix,iy]=polar(36,start),[ox,oy]=polar(110.4,start),[ex,ey]=polar(110.4,end),[fx,fy]=polar(36,end),[tx,ty]=polar(82.8,(start+end)/2),entry=pageEntries[index];
    const d=`M ${ix} ${iy} L ${ox} ${oy} A 110.4 110.4 0 0 1 ${ex} ${ey} L ${fx} ${fy} A 36 36 0 0 0 ${ix} ${iy} Z`;
    if(!entry)return `<g class="wheel-sector-empty"><path d="${d}"/></g>`;
    const styledLabel=wheelEntryStyledLabel(entry),displayLabel=plainText(styledLabel)||entry.id,label=wheelEscape(displayLabel),form=wheelEntryForm(entry),group=wheelEntryGroup(entry),isPreviewAnimation=entry.id===WHEEL_PREVIEW_ANIMATION,animation=isPreviewAnimation?viewer.previewAnimationName:wheelEntryAnimation(entry);
    const isReturn=entry.id===WHEEL_RETURN,isFolder=!isReturn&&(!!group||entry.id.startsWith('#')),isMissing=!isReturn&&!isFolder&&!animation,hint=isReturn?(actionWheelPath.length?tr('返回上一级'):tr('停止动作')):isFolder?tr('进入子目录'):animation?tr('播放 {0}', displayLabel):tr('模型没有对应动画');
    const [gx,gy]=polar(48,(start+end)/2);
    if(form)gearButtons.push(`<button type="button" class="wheel-sector-gear-button" data-wheel-settings="${wheelEscape(form.id)}" style="left:${gx/240*100}%;top:${gy/240*100}%" aria-label="${tr('{0} 设置', label)}" title="${tr('{0} 设置', label)}">${materialIcon('settings')}</button>`);
    const isPlaying=animation&&viewer.animationName===animation,desc=plainText(modelText(`properties.extra_animation.${entry.id}.desc`,''));
    return `<g class="wheel-sector${isFolder||isReturn?' wheel-sector-folder':''}${isPreviewAnimation?' wheel-sector-preview':''}${isPlaying?' is-playing':''}${isMissing?' is-missing':''}" role="menuitem" tabindex="0" data-wheel-entry="${wheelEscape(entry.id)}" data-wheel-animation="${wheelEscape(animation||'')}" aria-label="${label}，${wheelEscape(hint)}"${isMissing?' aria-disabled="true"':''}${isPlaying?' aria-current="true"':''}><title>${label} · ${wheelEscape(hint)}${desc?`\n${wheelEscape(desc)}`:''}</title><path d="${d}"/><text x="${tx}" y="${ty+3}" text-anchor="middle">${minecraftTextSvg(styledLabel)}</text></g>`;
  }).join('');
  const breadcrumbs=[{id:'',label:tr('根目录')},...actionWheelPath.map(id=>({id:String(id),label:wheelGroupName(id)}))];
  const breadcrumbMarkup=breadcrumbs.map((crumb,index)=>{
    const label=plainText(crumb.label)||String(crumb.id||tr('根目录')),isCurrent=index===breadcrumbs.length-1,content=minecraftTextHtml(crumb.label||label),aria=wheelEscape(label);
    return `${index?'<span class="wheel-crumb-separator" aria-hidden="true">/</span>':''}${isCurrent?`<span class="wheel-crumb is-current" aria-current="location" aria-label="${aria}" title="${aria}">${content}</span>`:`<button type="button" class="wheel-crumb" data-wheel-depth="${index-1}" aria-label="${tr('返回{0}', aria)}" title="${tr('返回{0}', aria)}">${content}</button>`}`;
  }).join('');
  const controls=pageCount>1||actionWheelPath.length?`<div class="action-wheel-controls"><nav class="wheel-breadcrumbs" aria-label="${tr('动作轮盘路径')}">${breadcrumbMarkup}</nav><button type="button" id="wheel-prev" aria-label="${tr('上一页')}" ${actionWheelPage===0?'disabled':''}>${materialIcon('chevron_left')}</button><span class="wheel-page-indicator" title="${tr('滚动鼠标滚轮翻页')}">${actionWheelPage+1} / ${pageCount}</span><button type="button" id="wheel-next" aria-label="${tr('下一页')}" ${actionWheelPage>=pageCount-1?'disabled':''}>${materialIcon('chevron_right')}</button></div>`:'';
  const empty=entries.length?'':`<div class="action-wheel-empty">${tr('没有可用的额外动作')}</div>`;
  const svg=keepFrame&&wheel.querySelector(':scope>.action-wheel-svg');
  if(svg){
    const focused=document.activeElement?.id;svg.innerHTML=sectors;
    wheel.querySelectorAll(':scope>.action-wheel-controls,:scope>.wheel-sector-gear-button,:scope>.action-wheel-empty').forEach(element=>element.remove());
    svg.insertAdjacentHTML('beforebegin',controls);svg.insertAdjacentHTML('afterend',`${gearButtons.join('')}${empty}`);
    if(focused==='wheel-prev'||focused==='wheel-next')(wheel.querySelector(`#${focused}:not(:disabled)`)||wheel.querySelector('#wheel-prev:not(:disabled),#wheel-next:not(:disabled)'))?.focus();
  }else wheel.innerHTML=`${controls}<svg class="action-wheel-svg" viewBox="0 0 240 240" role="menu" aria-label="${tr('额外动作')}">${sectors}</svg>${gearButtons.join('')}${empty}`;
  fitActionWheelControls();
  wheel.querySelectorAll('[data-wheel-entry]').forEach(item=>{
    const activate=()=>{
      const id=item.dataset.wheelEntry,entry=entries.find(value=>value.id===id);
      if(id===WHEEL_RETURN){if(actionWheelPath.length){actionWheelPath.pop();actionWheelPage=0;renderActionWheel();}else setMainState('idle');return;}
      if(id.startsWith('#')){const group=wheelEntryGroup(entry);if(group){actionWheelPath.push(String(group.id));actionWheelPage=0;renderActionWheel();}else toast(tr('模型没有 {0} 子分类', id));return;}
      const animation=wheelEntryAnimation(entry);
      if(animation){viewer.setAnimation(animation,{once:true});showMainState('');syncActionWheelPlaying();return;}
      toast(tr('模型没有 {0} 动画', id));
    };
    item.onclick=activate;item.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();activate();}};
  });
  wheel.querySelectorAll('[data-wheel-settings]').forEach(item=>{const open=event=>{event.stopPropagation();const form=getWheelForm(item.dataset.wheelSettings);if(form)renderWheelSettings(form);};item.onclick=open;item.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open(event);}};});
  wheel.querySelectorAll('[data-wheel-depth]').forEach(item=>item.addEventListener('click',()=>{const depth=Number(item.dataset.wheelDepth);actionWheelPath=depth<0?[]:actionWheelPath.slice(0,depth+1);actionWheelPage=0;renderActionWheel();}));
  wheel.querySelector('#wheel-prev')?.addEventListener('click',()=>{actionWheelPage--;renderActionWheel({keepFrame:true});});
  wheel.querySelector('#wheel-next')?.addEventListener('click',()=>{actionWheelPage++;renderActionWheel({keepFrame:true});});
}
// Playing an action only moves the highlight; the wheel elements stay.
function syncActionWheelPlaying(){
  const wheel=$('#action-wheel');if(wheel.hidden||actionWheelSettings)return;
  wheel.querySelectorAll('[data-wheel-entry]').forEach(item=>{
    const playing=!!item.dataset.wheelAnimation&&viewer?.animationName===item.dataset.wheelAnimation;
    item.classList.toggle('is-playing',playing);if(playing)item.setAttribute('aria-current','true');else item.removeAttribute('aria-current');
  });
}
// The close badge sits on the wheel button's top-right corner.
function positionWheelClose(){const toolbar=$('.viewer-tools').getBoundingClientRect(),button=$('#action-wheel-button').getBoundingClientRect(),close=$('#action-wheel-close');close.style.right=`${Math.max(0,toolbar.right-button.right-6)}px`;close.style.top=`${button.top-toolbar.top-6}px`;}
function openActionWheel(){renderActionWheel();$('#action-wheel').hidden=false;fitActionWheelControls();$('#action-wheel-button').setAttribute('aria-expanded','true');positionWheelClose();$('#action-wheel-close').hidden=false;}
function closeActionWheel(){$('#action-wheel').hidden=true;$('#action-wheel-button').setAttribute('aria-expanded','false');$('#action-wheel-close').hidden=true;actionWheelPath=[];actionWheelPage=0;actionWheelSettings=null;}
$('#action-wheel-button').onclick=()=>{if(!needViewer())return;if(!$('#action-wheel').hidden)closeActionWheel();else openActionWheel();};
$('#action-wheel-close').onclick=closeActionWheel;
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#action-wheel').hidden&&!detailsSheet.open){closeActionWheel();$('#action-wheel-button').focus();}});
// Mouse wheel over the open action wheel turns its pages (第 22.5 节).
let wheelScrollDelta=0,wheelScrollReset=0;
$('#viewport').addEventListener('wheel',event=>{
  if($('#action-wheel').hidden||actionWheelSettings||!viewer)return;
  event.preventDefault();event.stopPropagation();
  if(Math.abs(event.deltaY)<Math.abs(event.deltaX))return;
  clearTimeout(wheelScrollReset);wheelScrollReset=setTimeout(()=>{wheelScrollDelta=0;},200);
  wheelScrollDelta+=event.deltaMode===0?event.deltaY:event.deltaY*40;
  if(Math.abs(wheelScrollDelta)<50)return;
  const pageCount=Math.max(1,Math.ceil(getWheelEntries().length/8)),page=Math.min(pageCount-1,Math.max(0,actionWheelPage+Math.sign(wheelScrollDelta)));wheelScrollDelta=0;
  if(page!==actionWheelPage){actionWheelPage=page;renderActionWheel({keepFrame:true});}
},{capture:true,passive:false});
window.addEventListener('resize',()=>{fitActionWheelControls();if(!$('#action-wheel').hidden)positionWheelClose();});

showEmptyModel();

// Public API (web-preview/README.md). Models are loaded only from code.
window.ysmPreview=Object.freeze({
  loadFiles:reportErrors((files,name='')=>loadImportedModel(toFileMap(files),tr('模型'),name)),
  loadArchive:reportErrors((source,name='')=>loadModelArchive(source,name)),
  loadUrl:reportErrors(async(url,name='')=>{
    const response=await fetch(url);if(!response.ok)throw new Error(tr('下载失败（HTTP {0}）', response.status));
    const blob=await response.blob();
    return loadModelArchive(blob,name||decodeURIComponent(new URL(url,location.href).pathname.split('/').pop()||''));
  }),
  unload(){if(modelBusy)throw new Error(tr('模型正在处理，请稍候'));releaseViewer();window.dispatchEvent(new CustomEvent('ysm-preview:unload'));},
  playMainState(state){if(!['idle','walk','run','jump'].includes(state))throw new RangeError(tr('主状态只能是 idle、walk、run、jump'));if(viewer?.root)setMainState(state);},
  openActionWheel(){if(viewer?.root&&$('#action-wheel').hidden)openActionWheel();},
  closeActionWheel,
  centerView(){viewer?.root&&viewer.reset();},
  openDetails(){if(viewer?.root)$('#details-button').click();},
  get loaded(){return !!viewer?.root;},
  get busy(){return modelBusy;},
  get viewer(){return viewer;},
});
window.dispatchEvent(new CustomEvent('ysm-preview:ready'));
