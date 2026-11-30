// 模型详情 (model details) parsed from ysm.json metadata: name, tips, description,
// authors (with avatars from the pack), adapted mods, links and license.
// Kept as its own module so it can be plugged into another front end later:
//   root.innerHTML = detailsMarkup();
//   const {name, key} = renderModelDetails(root, ysmJson, avatarFiles, {modelText, packName});
// modelText(key, fallback) looks up the model's lang/<locale>.json (第 95 节);
// avatarFiles maps lower-case pack paths to File objects (model-package.js).
import { tr } from './i18n.js';
import { plainText, renderMinecraftText } from './minecraft-text.js';

const materialIcon=name=>`<span class="material-symbol-icon" aria-hidden="true">${name}</span>`;

export function detailsMarkup(){
  return `<header class="wp-details-head"><h1 class="wp-details-name" data-details="name"></h1><p class="subtitle" data-details="tips"></p></header>
    <section class="detail-section model-description-section" data-details="description-section"><div class="section-title"><h2>${materialIcon('description')} ${tr('模型说明')}</h2></div><p class="model-description-text" data-details="description"></p></section>
    <section class="detail-section"><div class="section-title"><h2>${materialIcon('group')} ${tr('作者')}</h2><span data-details="author-count"></span></div><div class="author-grid" data-details="authors"></div></section>
    <section class="detail-section" data-details="mods-section"><div class="section-title"><h2>${materialIcon('widgets')} ${tr('模组动作')}</h2><span data-details="mod-count"></span></div><div class="mod-grid" data-details="mods"></div></section>
    <section class="detail-section" data-details="links-section"><div class="section-title"><h2>${materialIcon('link')} ${tr('相关链接')}</h2></div><div class="link-grid" data-details="links"></div></section>
    <section class="license-card" data-details="license"><div class="license-symbol">${materialIcon('verified_user')}</div><div class="license-body"><div class="license-title"><h2 data-details="license-name">${tr('许可信息')}</h2><span>${tr('模型授权')}</span></div><p data-details="license-description"></p></div></section>`;
}

const safeExternalUrl=value=>{try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
const MOD_CATALOG=()=>({
  carryon:{title:tr('搬运'),subtitle:'Carry On'},
  tac:{title:tr('永恒枪械工坊'),subtitle:'Timeless and Classics Zero'},
  swem:{title:'SWEM',subtitle:'Star Worm Equestrian Mod'},
  parcool:{title:'ParCool',subtitle:'Parkour mod'},
  slashblade:{title:'SlashBlade',subtitle:'Slash Blade'},
  tlm:{title:tr('东方女仆'),subtitle:'Touhou Little Maid'},
});
let avatarObjectUrls=[];

/**
 * Fills the details markup. Returns the shown (localized) model name and the
 * key ysm.json names the model by (blank metadata.name → the pack file name).
 */
export function renderModelDetails(root,ysmJson,avatarFiles,{modelText=(key,fallback)=>fallback,packName='',emptyAuthorsText}={}){
  const part=name=>root.querySelector(`[data-details="${name}"]`);
  const raw=ysmJson?.metadata||{},rawAuthors=Array.isArray(raw.authors)?raw.authors:[],files=avatarFiles instanceof Map?avatarFiles:new Map();
  const metadata={...raw,name:modelText('metadata.name',raw.name),tips:modelText('metadata.tips',raw.tips)};
  const authors=rawAuthors.map((author,index)=>author&&typeof author==='object'?{...author,name:modelText(`metadata.authors.${index}.name`,author.name),role:modelText(`metadata.authors.${index}.role`,author.role),comment:modelText(`metadata.authors.${index}.comment`,author.comment)}:author).filter(Boolean);
  const key=(String(raw.name||'').trim()?raw.name:'')||packName||tr('未命名模型');
  const name=(String(metadata.name||'').trim()?metadata.name:'')||packName||tr('未命名模型');
  for(const url of avatarObjectUrls)URL.revokeObjectURL(url);avatarObjectUrls=[];

  const title=part('name');title.replaceChildren();renderMinecraftText(title,name);
  const info=metadata.extra_info??ysmJson?.extra_info??metadata.tips;
  const descriptionText=typeof info==='string'?info:Array.isArray(info)?info.map(item=>typeof item==='string'?item:item?.text||item?.description||'').filter(Boolean).join('\n'):info&&typeof info==='object'?String(info.text||info.description||info.content||''):'';
  const tips=part('tips');tips.replaceChildren();renderMinecraftText(tips,metadata.tips||descriptionText||tr('未提供模型说明'));
  const description=part('description');description.replaceChildren();if(descriptionText)renderMinecraftText(description,descriptionText);
  part('description-section').hidden=!descriptionText;

  const authorGrid=part('authors');authorGrid.replaceChildren();
  for(const author of authors){
    const card=document.createElement('article');card.className='author-card';
    const image=document.createElement('img');image.alt=author.name?tr('{0}的头像', plainText(author.name)):tr('作者头像');
    const avatarFile=files.get(String(author.avatar||'').replace(/^\.?\//,'').replace(/\\/g,'/').toLowerCase());
    if(avatarFile){const url=URL.createObjectURL(avatarFile);avatarObjectUrls.push(url);image.src=url;}else image.hidden=true;
    image.onerror=()=>{image.hidden=true;};
    const copy=document.createElement('div');copy.className='author-copy';
    const authorName=document.createElement('strong');renderMinecraftText(authorName,author.name||tr('未命名作者'));copy.append(authorName);
    if(author.comment){const comment=document.createElement('p');comment.className='author-comment';renderMinecraftText(comment,author.comment);copy.append(comment);}
    const role=document.createElement('span');role.className='role-tag';renderMinecraftText(role,author.role||tr('作者'));
    const contacts=document.createElement('div');contacts.className='author-contacts';
    for(const [platform,value] of Object.entries(author.contact||{})){const href=safeExternalUrl(value);if(!href)continue;const link=document.createElement('a');link.href=href;link.target='_blank';link.rel='noopener noreferrer';link.textContent=platform;link.title=`${plainText(author.name||tr('作者'))} · ${platform}`;contacts.append(link);}
    card.append(image,copy,role);if(contacts.childElementCount)card.append(contacts);authorGrid.append(card);
  }
  if(!authors.length){const empty=document.createElement('p');empty.className='author-empty';empty.textContent=emptyAuthorsText||tr('这个模型包没有提供作者信息。');authorGrid.append(empty);}
  part('author-count').textContent=authors.length?tr('{0} 位作者', authors.length):tr('模型未提供作者信息');

  const animationFiles=ysmJson?.files?.player?.animation||{},modGrid=part('mods');modGrid.replaceChildren();let supportedMods=0;
  for(const [modKey,definition] of Object.entries(MOD_CATALOG())){
    if(!animationFiles[modKey])continue;supportedMods++;
    const card=document.createElement('div');card.className='mod-card';
    const image=document.createElement('span');image.className='link-icon';image.innerHTML=materialIcon('extension');
    const copy=document.createElement('div'),modName=document.createElement('strong'),subtitle=document.createElement('span'),status=document.createElement('span');
    modName.textContent=definition.title;subtitle.textContent=definition.subtitle;copy.append(modName,subtitle);status.className='supported';status.innerHTML=`${materialIcon('check')} ${tr('已适配')}`;
    card.append(image,copy,status);modGrid.append(card);
  }
  part('mod-count').textContent=supportedMods?tr('已适配 {0} 个模组', supportedMods):tr('模型未提供适配动画');part('mods-section').hidden=!supportedMods;

  const linkGrid=part('links');linkGrid.replaceChildren();const links=metadata.link||{};
  for(const [linkKey,value] of [['home',links.home],['donate',links.donate]]){
    const href=safeExternalUrl(value);if(!href)continue;
    const link=document.createElement('a');link.href=href;link.target='_blank';link.rel='noopener noreferrer';
    const iconWrap=document.createElement('span');iconWrap.className=`link-icon${linkKey==='donate'?' pink':''}`;iconWrap.innerHTML=materialIcon(linkKey==='donate'?'favorite':'deployed_code');
    const copy=document.createElement('div'),linkName=document.createElement('strong'),desc=document.createElement('span');
    linkName.textContent=linkKey==='donate'?tr('支持作者'):tr('主页');desc.textContent=new URL(href).host;copy.append(linkName,desc);link.append(iconWrap,copy);link.insertAdjacentHTML('beforeend',materialIcon('open_in_new'));linkGrid.append(link);
  }
  part('links-section').hidden=!linkGrid.childElementCount;

  // License text comes only from the pack (metadata.license.type / desc).
  const license=metadata.license&&typeof metadata.license==='object'?metadata.license:{type:metadata.license};
  const licenseType=String(license.type??'').trim(),licenseDesc=String(license.desc??'').trim();
  const licenseName=part('license-name');licenseName.replaceChildren();renderMinecraftText(licenseName,licenseType);
  const licenseDescription=part('license-description');licenseDescription.replaceChildren();if(licenseDesc)renderMinecraftText(licenseDescription,licenseDesc);
  licenseDescription.hidden=!licenseDesc;part('license').hidden=!licenseType;
  return {name,key};
}
