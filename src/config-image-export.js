import { tr } from './i18n.js';
import { escapeXml, rasterize, textLine, wrapRuns } from './wheel-export.js';
// 模型配置图 (第 92 节): one landscape image per wheel settings panel, showing
// where the panel sits in the wheel (path) and the current value of every
// field, so a configuration can be shared as pictures. Field cards flow into
// up to COLUMNS columns (shortest column first). Pure SVG, rasterized like the
// wheel overview (wheel-export.js).

const WIDTH=1600,MARGIN=32,CARD_PAD=16,GAP=16,COLUMNS=4;

/**
 * One field card drawn at (0,0) with the given width; returns {svg, height}.
 * field: {type:'checkbox'|'range'|'radio', title, description,
 *   checked (checkbox), value/min/max (range), options:[label]/selected (radio)}
 */
function fieldCard(field,width,{theme,family,textRuns,measure}){
  const body=[],text=width-CARD_PAD*2,x=CARD_PAD;let cy=CARD_PAD;
  const add=(runs,size,options={},height=size+6)=>{cy+=height;body.push(textLine(runs,{x,y:cy-4,size,anchor:'start',fill:theme.onSurface,family,...options}));};
  for(const runs of wrapRuns(textRuns(field.title),text,measure,15))add(runs,15,{weight:600});
  cy+=6;
  if(field.type==='checkbox'){
    const by=cy+4;
    body.push(field.checked?`<rect x="${x}" y="${by}" width="18" height="18" rx="2" fill="${theme.primary}"/><path d="M ${x+4} ${by+9} l 4 4 l 7 -8" fill="none" stroke="${theme.onPrimary}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`:`<rect x="${x+1}" y="${by+1}" width="16" height="16" rx="2" fill="none" stroke="${theme.muted}" stroke-width="2"/>`);
    body.push(textLine([{text:field.checked?tr('开启'):tr('关闭')}],{x:x+28,y:by+14,size:14,anchor:'start',fill:field.checked?theme.primary:theme.muted,family,weight:600}));
    cy+=26;
  }else if(field.type==='range'){
    const x0=x+8,x1=width-CARD_PAD-80,ty=cy+14,span=field.max-field.min,ratio=span>0?Math.max(0,Math.min(1,(field.value-field.min)/span)):0,tx=x0+(x1-x0)*ratio;
    body.push(`<rect x="${x0}" y="${ty-2}" width="${x1-x0}" height="4" rx="2" fill="${theme.track}"/><rect x="${x0}" y="${ty-2}" width="${tx-x0}" height="4" rx="2" fill="${theme.primary}"/><circle cx="${tx}" cy="${ty}" r="9" fill="${theme.primary}"/>`);
    body.push(`<rect x="${x1+16}" y="${ty-13}" width="64" height="26" rx="13" fill="${theme.primaryContainer}"/>`+textLine([{text:String(field.value)}],{x:x1+48,y:ty+5,size:14,anchor:'middle',fill:theme.onPrimaryContainer,family,weight:700}));
    body.push(textLine([{text:String(field.min)}],{x:x0,y:ty+26,size:11,anchor:'start',fill:theme.muted,family,weight:400})+textLine([{text:String(field.max)}],{x:x1,y:ty+26,size:11,anchor:'end',fill:theme.muted,family,weight:400}));
    cy+=44;
  }else if(field.type==='radio'){
    field.options.forEach((option,index)=>{
      const selected=index===field.selected,lines=wrapRuns(textRuns(option),text-30,measure,14),cyc=cy+12;
      body.push(`<circle cx="${x+10}" cy="${cyc}" r="8" fill="none" stroke="${selected?theme.primary:theme.muted}" stroke-width="2"/>${selected?`<circle cx="${x+10}" cy="${cyc}" r="4.5" fill="${theme.primary}"/>`:''}`);
      lines.forEach((runs,i)=>body.push(textLine(runs,{x:x+30,y:cy+17+i*20,size:14,anchor:'start',fill:selected?theme.onSurface:theme.muted,family,weight:selected?700:400})));
      cy+=Math.max(24,lines.length*20)+4;
    });
  }
  if(field.description){cy+=4;for(const runs of wrapRuns(textRuns(field.description),text,measure,12))add(runs,12,{fill:theme.muted,weight:400},17);}
  cy+=CARD_PAD;
  return {height:cy,svg:`<rect width="${width}" height="${cy}" rx="16" fill="${theme.card}"/>${body.join('')}`};
}

/** section: {path:[label...], name, fields:[field]}; labels may contain Minecraft formatting codes. */
function sectionSvg(section,{title,theme,family,textRuns,measure}){
  const parts=[],line=(runs,x,y,size,options={})=>parts.push(textLine(runs,{x,y,size,anchor:'start',fill:theme.onSurface,family,...options}));
  const full=WIDTH-MARGIN*2;let y=MARGIN-4;
  // Header: model name and panel name on the left, wheel path under them.
  for(const runs of wrapRuns([...textRuns(title),{text:'  ·  ',fill:theme.muted},...textRuns(section.name)],full,measure,22)){y+=30;line(runs,MARGIN,y,22,{weight:700});}
  const path=section.path.flatMap((label,index)=>[...(index?[{text:' / '}]:[]),...textRuns(label)]);
  for(const runs of wrapRuns(path,full,measure,13)){y+=20;line(runs,MARGIN,y,13,{fill:theme.muted,weight:400});}
  y+=12;parts.push(`<rect x="${MARGIN}" y="${y}" width="${full}" height="1" fill="${theme.outline}"/>`);y+=GAP+4;
  // Cards: shortest column first, in field order.
  const columns=Math.max(1,Math.min(COLUMNS,section.fields.length)),width=(full-GAP*(columns-1))/columns,heights=Array(columns).fill(y);
  for(const field of section.fields){
    const card=fieldCard(field,width,{theme,family,textRuns,measure}),column=heights.indexOf(Math.min(...heights));
    parts.push(`<g transform="translate(${MARGIN+column*(width+GAP)} ${heights[column]})">${card.svg}</g>`);
    heights[column]+=card.height+GAP;
  }
  if(!section.fields.length){y+=20;line([{text:tr('此选项没有可调节的设置')}],MARGIN,y,13,{fill:theme.muted,weight:400});heights[0]=y+GAP;}
  const height=Math.ceil(Math.max(...heights)-GAP+MARGIN);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}"><rect width="100%" height="100%" fill="${escapeXml(theme.background)}"/>${parts.join('')}</svg>`;
  return {svg,height};
}

/** Renders each section as its own PNG; resolves to [{blob, width, height, name}]. */
export async function renderConfigImages({title,sections,theme,family,textRuns,scale=2}){
  const ctx=document.createElement('canvas').getContext('2d');
  const measure=text=>{ctx.font=`500 10px ${family}`;return ctx.measureText(text).width;};
  const images=[];
  for(const section of sections){
    const {svg,height}=sectionSvg(section,{title,theme,family,textRuns,measure});
    images.push({...await rasterize(svg,WIDTH,height,scale,'image/png'),name:section.name});
  }
  return images;
}
