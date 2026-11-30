import { tr } from './i18n.js';
import { loadingDecorHtml, loadingIndicatorHtml, startLoadingIndicators } from './loading-indicator.js';
// Import progress for the viewer: an M3 Expressive wavy linear progress
// indicator (第 108 节) with the
// current step, shown in the 3D view's loading overlay. One import is split
// into weighted steps; a step reports real counts where it has them (JSON
// files parsed, textures decoded) and otherwise creeps toward its end over an
// estimated time (unzip / decrypt run in a worker without progress events).

// [key, label, weight] per source. Weights follow measured times: decrypting
// a .ysm dominates, folder imports start at parsing.
const PLANS={
  ysm:[['read',tr('读取文件'),5],['unpack',tr('解密 YSM 模型'),55],['parse',tr('解析模型与动画'),25],['textures',tr('加载贴图'),5],['build',tr('构建模型'),10]],
  zip:[['read',tr('读取文件'),5],['unpack',tr('解压 ZIP'),15],['parse',tr('解析模型与动画'),50],['textures',tr('加载贴图'),10],['build',tr('构建模型'),20]],
  folder:[['parse',tr('解析模型与动画'),65],['textures',tr('加载贴图'),15],['build',tr('构建模型'),20]],
};

// Under the bar: the M3 Expressive loading indicator (第 108 节, replaces the
// hourglass of 第 71/106 节). Also used next to the library's cover-generation
// progress (`loadingIndicatorHtml('is-compact')`).
export { loadingIndicatorHtml };

/**
 * @param {HTMLElement} element the overlay to render into
 * @returns progress controller: start(kind, name), step(key, done?, total?),
 *   creep(key, estimateMs), finish()
 */
export function createImportProgress(element){
  let plan=null,name='',current=-1,fraction=0,shown=0,creepTimer=0;
  const stop=()=>{clearInterval(creepTimer);creepTimer=0;};
  // The host may replace the overlay's content meanwhile (unloading the old
  // model resets it), so the markup is rebuilt when missing.
  function ensureMarkup(){
    element.hidden=false;
    startLoadingIndicators();
    if(element.querySelector('.import-progress'))return;
    element.innerHTML=`${loadingDecorHtml()}<strong class="import-progress-title"></strong><div class="import-progress" role="progressbar" aria-label="${tr('导入进度')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="import-progress-active"><div class="import-progress-wave"></div><div class="import-progress-flat"></div></div><div class="import-progress-track"></div><div class="import-progress-stop"></div></div><div class="import-progress-meta"><span class="import-progress-step"></span><span class="import-progress-percent"></span></div>${loadingIndicatorHtml()}`;
    element.querySelector('.import-progress-title').textContent=name?tr('正在导入 {0}', name):tr('正在导入模型');
  }
  function render(){
    if(!plan)return;
    ensureMarkup();
    const before=plan.slice(0,current).reduce((sum,[, ,weight])=>sum+weight,0),total=plan.reduce((sum,[, ,weight])=>sum+weight,0);
    // Never move backwards (a later step can start before an estimate caught up).
    shown=Math.max(shown,Math.min(1,(before+plan[current][2]*fraction)/total));
    const percent=Math.round(shown*100);
    const bar=element.querySelector('.import-progress');
    bar.setAttribute('aria-valuenow',String(percent));
    bar.style.setProperty('--progress',shown.toFixed(4));
    // Android flattens the wave once the bar is full.
    bar.classList.toggle('is-complete',shown>=0.995);
    element.querySelector('.import-progress-step').textContent=tr('第 {0} / {1} 步 · {2}', current+1, plan.length, plan[current][1]);
    element.querySelector('.import-progress-percent').textContent=`${percent}%`;
  }
  return {
    start(kind,modelName){
      // 第 110 节: a running import (the header switched the plan) keeps its
      // markup, so the wave, indicator and edge shapes run on without a restart.
      const running=Boolean(plan);
      stop();plan=PLANS[kind]||PLANS.folder;name=modelName;current=0;fraction=0;shown=0;
      if(!running)element.replaceChildren();
      render();
      element.querySelector('.import-progress-title').textContent=name?tr('正在导入 {0}', name):tr('正在导入模型');
    },
    get active(){return Boolean(plan);},
    // Re-renders after the host replaced the overlay's content.
    refresh:render,
    // Moves to `key` (steps the plan does not have are ignored) and sets its
    // completed share from done/total.
    step(key,done=0,total=1){
      if(!plan)return;
      const index=plan.findIndex(([item])=>item===key);if(index<0||index<current)return;
      if(index!==current){stop();current=index;fraction=0;}
      fraction=total>0?Math.min(1,done/total):0;render();
    },
    // For a step without progress events: 1 - e^(-t/estimate), so it slows
    // down instead of stopping at an exact guess.
    creep(key,estimateMs){
      this.step(key,0,1);if(!plan||plan[current][0]!==key)return;
      const started=performance.now();stop();
      creepTimer=setInterval(()=>{fraction=0.95*(1-Math.exp(-(performance.now()-started)/Math.max(300,estimateMs)));render();},120);
    },
    finish(){stop();plan=null;},
  };
}

// Lets the browser paint the progress before a long synchronous step. Falls
// back to a timeout when frames are not running (hidden window).
export function nextPaint(){
  return new Promise(resolve=>{const timer=setTimeout(resolve,50);requestAnimationFrame(()=>setTimeout(()=>{clearTimeout(timer);resolve();},0));});
}
