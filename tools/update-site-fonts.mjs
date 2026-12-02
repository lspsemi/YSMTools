// Self-hosts the distribution site's text fonts (第 157 节), so the site never loads from
// fonts.googleapis.com (often unreachable in mainland China):
//   - Google Sans Flex, subset to printable ASCII plus the other Latin/punctuation characters
//     in index.html and changelog.json; axes wdth/wght/ROND only (opsz is left out: it
//     triples the file size, ~450 KB vs ~140 KB);
//   - Resource Han Rounded CN (源样圆体, OFL, github.com/CyanoHao/Resource-Han-Rounded) for all
//     Chinese text (第 159 节): Regular 400, Medium 500, Bold 600..800, each subset to the CJK
//     characters in index.html and changelog.json. The 38 MB release archive is cached in the
//     OS temp folder; needs 7-Zip and Python fontTools + brotli (pip install fonttools brotli).
// Writes site/assets/fonts/google-sans-flex.woff2, resource-han-rounded-*.woff2 and fonts.css.
// Run after changing Chinese text on the site or the changelog:  node tools/update-site-fonts.mjs
import { readFile, writeFile, mkdir, access, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../site/', import.meta.url);
const out = new URL('assets/fonts/', root);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const html = await readFile(new URL('index.html', root), 'utf8');

async function css(query) {
  const res = await fetch(`https://fonts.googleapis.com/css2?${query}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Google Fonts ${res.status}: ${await res.text()}`);
  return res.text();
}
async function woff2(url, file) {
  const font = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (font.subarray(0, 4).toString() !== 'wOF2') throw new Error(`${file} is not WOFF2`);
  await writeFile(new URL(file, out), font);
  console.log(`${file}: ${font.length} bytes`);
}
// Each @font-face block of a Google Fonts response.
const faces = text => [...text.matchAll(/@font-face\s*\{[^}]*\}/g)]
  .map(m => ({ rule: m[0], url: m[0].match(/url\((https:[^)]+)\)/)[1] }));
function single(list, name) {
  if (list.length !== 1) throw new Error(`Expected one ${name} face, got ${list.length}`);
  return list[0];
}

const rules = [];

// Google Sans Flex. Page uses wdth 100..120, wght 400..850, ROND 0..100.
const changelog = await readFile(new URL('changelog.json', root), 'utf8');
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
// Non-ASCII Latin letters and punctuation (U+00A0..U+2BFF) found in the page and the changelog.
const latin = [...new Set(ascii + (html + changelog).replace(/[^ -⯿]/g, ""))].sort().join("");
const gsf = single(faces(await css(`family=Google+Sans+Flex:wdth,wght,ROND@100..120,400..850,0..100&text=${encodeURIComponent(latin)}&display=swap`)), 'Google Sans Flex');
await woff2(gsf.url, 'google-sans-flex.woff2');
rules.push(`/* Google Sans Flex, ${[...latin].length} characters */\n` + gsf.rule.replace(gsf.url, 'google-sans-flex.woff2'));

// Chinese text anywhere on the page (markup, page script, changelog): CJK + full-width punctuation.
const chars = [...new Set((html + changelog).match(/[　-〿㐀-鿿＀-￯]/g) || [])].sort().join('');
const RHR = 'https://github.com/CyanoHao/Resource-Han-Rounded/releases/download/v0.990/RHR-CN-0.990.7z';
const cache = join(tmpdir(), 'ysm-site-fonts');
await mkdir(cache, { recursive: true });
const archive = join(cache, 'RHR-CN-0.990.7z');
if (!await access(archive).then(() => true, () => false)) {
  console.log('Downloading Resource Han Rounded CN (38 MB)...');
  await writeFile(archive, Buffer.from(await (await fetch(RHR)).arrayBuffer()));
}
const sevenZip = ['C:\\Program Files\\7-Zip\\7z.exe', '7z'].find(x => { try { execFileSync(x, ['i'], { stdio: 'ignore' }); return true; } catch { return false; } });
if (!sevenZip) throw new Error('7-Zip not found');
const charFile = join(cache, 'chars.txt');
await writeFile(charFile, chars);
for (const [style, weight] of [['Regular', '400'], ['Medium', '500'], ['Bold', '600 800']]) {
  const ttf = `ResourceHanRoundedCN-${style}.ttf`;
  execFileSync(sevenZip, ['e', '-y', `-o${cache}`, archive, ttf], { stdio: 'ignore' });
  const file = `resource-han-rounded-${style.toLowerCase()}.woff2`;
  execFileSync('python', ['-m', 'fontTools.subset', join(cache, ttf), `--text-file=${charFile}`,
    '--flavor=woff2', "--layout-features=*", `--output-file=${fileURLToPath(new URL(file, out))}`]);
  console.log(`${file}: ${(await readFile(new URL(file, out))).length} bytes`);
  rules.push([`/* Resource Han Rounded CN ${style}, ${[...chars].length} characters */`, '@font-face {',
    "  font-family: 'YSM Rounded SC';", '  font-style: normal;', `  font-weight: ${weight};`,
    '  font-display: swap;', `  src: url(${file}) format('woff2');`, '}'].join('\n'));
}
// Earlier builds used Noto Sans SC; remove its file if it is still there.
await unlink(new URL('noto-sans-sc.woff2', out)).catch(() => {});

await writeFile(new URL('fonts.css', out),
  '/* Generated by tools/update-site-fonts.mjs. Do not edit by hand. */\n' + rules.join('\n') + '\n');
console.log(`fonts.css: ${rules.length} faces, ${[...chars].length} Chinese characters`);
