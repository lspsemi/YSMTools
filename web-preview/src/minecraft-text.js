// Minecraft § formatting codes (colours, bold, italic, underline, strike,
// §x hex colours) for model names, wheel labels and details text. Same rules
// as the full app's main.js.
const minecraftColors={0:'#000000',1:'#0000aa',2:'#00aa00',3:'#00aaaa',4:'#aa0000',5:'#aa00aa',6:'#ffaa00',7:'#aaaaaa',8:'#555555',9:'#5555ff',a:'#55ff55',b:'#55ffff',c:'#ff5555',d:'#ff55ff',e:'#ffff55',f:'#ffffff'};

export function minecraftTextRuns(value){
  const format={color:null,bold:false,italic:false,underline:false,strike:false},runs=[];let buffer='';
  const flush=()=>{if(buffer){runs.push({text:buffer,...format});buffer='';}};
  const reset=()=>{format.color=null;format.bold=false;format.italic=false;format.underline=false;format.strike=false;};
  const source=String(value??'');
  for(let i=0;i<source.length;i++){
    if(source[i]!=='§'||i+1>=source.length){buffer+=source[i];continue;}
    const hex=/^§x(?:§[0-9a-f]){6}/i.exec(source.slice(i));
    if(hex){flush();format.color='#'+[...hex[0].matchAll(/§([0-9a-f])/gi)].map(item=>item[1]).join('');format.bold=false;format.italic=false;format.underline=false;format.strike=false;i+=hex[0].length-1;continue;}
    const code=source[i+1].toLowerCase();if(!/[0-9a-fk-or]/.test(code)){buffer+=source[i];continue;}flush();i++;
    if(minecraftColors[code]){reset();format.color=minecraftColors[code];}
    else if(code==='r')reset();
    else if(code==='l')format.bold=true;else if(code==='o')format.italic=true;else if(code==='n')format.underline=true;else if(code==='m')format.strike=true;
  }
  flush();return runs;
}

export const escapeText=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
// Minecraft draws text with a 1px shadow in the same hue at 25% brightness.
export const minecraftShadow=color=>{const hex=/^#([0-9a-f]{6})$/i.exec(color);if(!hex)return '';const value=Number.parseInt(hex[1],16);return `1px 1px 0 rgb(${(value>>16&255)>>2},${(value>>8&255)>>2},${(value&255)>>2})`;};
const runStyle=run=>[run.color?`color:${run.color};--mc-shadow:${minecraftShadow(run.color)}`:'',run.bold?'font-weight:700':'',run.italic?'font-style:italic':'',run.underline||run.strike?`text-decoration:${[run.underline?'underline':'',run.strike?'line-through':''].filter(Boolean).join(' ')}`:''].filter(Boolean).join(';');
export const minecraftTextHtml=value=>minecraftTextRuns(value).map(run=>{const style=runStyle(run);return `<span${style?` style="${style}"`:''}>${escapeText(run.text)}</span>`;}).join('');
export const minecraftTextSvg=value=>minecraftTextRuns(value).map(run=>{const style=runStyle(run);return `<tspan${style?` style="${style.replaceAll('color:','fill:')}"`:''}>${escapeText(run.text)}</tspan>`;}).join('');
/** The text without formatting codes. */
export const plainText=value=>minecraftTextRuns(value).map(run=>run.text).join('').trim();

/** Appends the formatted text to an element as styled spans. */
export function renderMinecraftText(target,value){
  for(const run of minecraftTextRuns(value)){
    const span=document.createElement('span');span.className='minecraft-title-text';span.textContent=run.text;
    if(run.color){span.style.color=run.color;span.style.setProperty('--mc-shadow',minecraftShadow(run.color));}
    if(run.bold)span.style.fontWeight='700';if(run.italic)span.style.fontStyle='italic';
    if(run.underline||run.strike)span.style.textDecoration=[run.underline?'underline':'',run.strike?'line-through':''].filter(Boolean).join(' ');
    target.append(span);
  }
}
