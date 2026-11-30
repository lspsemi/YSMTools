// Usage (repo root, after copying src/style.css to web-preview/src/style.css):
//   node tools/prune-web-preview-css.cjs web-preview
// See docs/maintenance/102-web-preview.md.
// Removes CSS rules whose selectors can never match in web-preview.
// A simple selector survives if every class / id it names appears as a token
// in the page's JS or HTML, it does not require a state the page never sets
// (dark theme, dynamic colour, root classes), and functional pseudo-classes
// (:is/:where/:has) keep at least one satisfiable alternative (:not is ignored).
const fs=require('fs'),path=require('path');
const postcss=require(path.resolve('node_modules/postcss'));
const root=process.argv[2]||"web-preview",cssPath=path.join(root,'src/style.css');
const sources=[path.join(root,'index.html'),...fs.readdirSync(path.join(root,'src')).filter(f=>f.endsWith('.js')).map(f=>path.join(root,'src',f))];
const tokens=new Set();for(const f of sources)for(const m of fs.readFileSync(f,'utf8').matchAll(/[A-Za-z_][\w-]*/g))tokens.add(m[0]);
// Attribute states the trimmed page never has.
const NEVER=[/\[data-theme=["']?dark/,/\[data-dynamic-color/];
function splitTop(s,sep=','){const out=[];let depth=0,cur='',q=null;for(const ch of s){if(q){cur+=ch;if(ch===q)q=null;continue;}if(ch==='"'||ch==="'"){q=ch;cur+=ch;continue;}if(ch==='('||ch==='[')depth++;if(ch===')'||ch===']')depth--;if(ch===sep&&!depth){out.push(cur);cur='';continue;}cur+=ch;}out.push(cur);return out.map(x=>x.trim()).filter(Boolean);}
function ok(sel){
  if(NEVER.some(r=>r.test(sel)))return false;
  // functional pseudo-classes
  let rest='';
  for(let i=0;i<sel.length;i++){
    const m=/^:(is|where|has|not|matches|-webkit-any)\(/.exec(sel.slice(i));
    if(m){let depth=1,j=i+m[0].length;for(;j<sel.length&&depth;j++){if(sel[j]==='(')depth++;else if(sel[j]===')')depth--;}const inner=sel.slice(i+m[0].length,j-1);
      if(m[1]!=='not'&&!splitTop(inner).some(alt=>ok(alt.replace(/^[>+~]\s*/,''))))return false;
      i=j-1;continue;}
    // skip attribute selectors and other pseudo args
    if(sel[i]==='['){const j=sel.indexOf(']',i);rest+=' ';i=j;continue;}
    if(sel[i]==='('){let depth=1,j=i+1;for(;j<sel.length&&depth;j++){if(sel[j]==='(')depth++;else if(sel[j]===')')depth--;}i=j-1;continue;}
    rest+=sel[i];
  }
  for(const m of rest.matchAll(/([.#])((?:\\.|[\w-])+)/g)){const name=m[2].replace(/\\/g,'');if(!tokens.has(name))return false;}
  return true;
}
const original=fs.readFileSync(cssPath,"utf8"),css=postcss.parse(original);
let removedRules=0,trimmedSelectors=0;
css.walkRules(rule=>{
  if(rule.parent?.type==='atrule'&&/keyframes$/i.test(rule.parent.name))return;
  const sels=splitTop(rule.selector),keep=sels.filter(ok);
  if(!keep.length){rule.remove();removedRules++;return;}
  if(keep.length!==sels.length){rule.selector=keep.join(',');trimmedSelectors+=sels.length-keep.length;}
});
// Empty at-rules, unused keyframes, comments.
const usedAnimations=new Set();
css.walkDecls(/^animation(-name)?$/i,decl=>{for(const m of decl.value.matchAll(/[A-Za-z_][\w-]*/g))usedAnimations.add(m[0]);});
let removedKeyframes=0;
css.walkAtRules(/keyframes$/i,at=>{if(!usedAnimations.has(at.params.trim())){at.remove();removedKeyframes++;}});
let changed=true;while(changed){changed=false;css.walkAtRules(at=>{if(at.nodes&&!at.nodes.length){at.remove();changed=true;}});}
css.walkComments(c=>c.remove());
const out=css.toString().replace(/\n\s*\n+/g,'\n').trimStart();
fs.writeFileSync(cssPath,out);
console.log({removedRules,trimmedSelectors,removedKeyframes,before:original.length,after:out.length});
