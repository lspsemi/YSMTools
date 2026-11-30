// Interactive packaging for 打包软件.bat (see docs/maintenance/10-release.md and 82-package-script-node.md).
// The logic lives here, not in the .bat: cmd misreads UTF-8 batch files with Chinese text after
// a goto (it jumps into the middle of a later line), so the .bat is kept ASCII-only and just runs this.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (command, opts = {}) => spawnSync(command, { cwd: root, shell: true, stdio: 'inherit', ...opts });
const quiet = command => spawnSync(command, { cwd: root, shell: true, encoding: 'utf8' });
const fail = message => { console.error(message); process.exit(1); };

// One shared reader so piped answers are not lost between questions; EOF counts as Enter.
const rl = createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
async function ask(question) {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  if (done) process.stdout.write('\n');
  return done ? '' : value.trim();
}
// Y/N question; Enter takes the default.
async function confirm(question, def) {
  for (;;) {
    const answer = (await ask(`${question} ${def ? '[Y/n]' : '[y/N]'}：`)).toLowerCase();
    if (!answer) return def;
    if (answer === 'y' || answer === 'yes') return true;
    if (answer === 'n' || answer === 'no') return false;
  }
}

if (quiet('where npm').status !== 0) fail('未找到 npm，请先安装 Node.js：https://nodejs.org/');
if (quiet('where cargo').status !== 0) fail('未找到 cargo，请先安装 Rust：https://rustup.rs/');

if (!existsSync(join(root, 'node_modules'))) {
  console.log('首次运行，正在安装依赖…');
  if (run('npm ci').status !== 0) fail('依赖安装失败');
}

// The exe cannot be overwritten while the app is running.
if (/ysm-preview\.exe/i.test(quiet('tasklist /fi "imagename eq ysm-preview.exe"').stdout || '')) {
  console.log('检测到 YSM工具 正在运行，打包前需要关闭它。');
  if (!await confirm('现在关闭它吗', true)) fail('已取消。');
  quiet('taskkill /im ysm-preview.exe /f');
}

// Version: Enter = last part + 1, "=" = keep; tools/set-version.js validates and writes all five fields.
const setVersion = arg => quiet(`node tools/set-version.js ${arg}`);
const current = setVersion('').stdout.trim();
const next = setVersion('--next').stdout.trim();
let changed = false;
console.log(`\n当前版本：${current}`);
for (;;) {
  const input = await ask(`请输入新版本号（直接回车 = ${next}，输入 = 保持 ${current} 不变）：`);
  if (input === '=') break;
  const target = input || next;
  if (!/^[\d.]+$/.test(target)) { console.log(`版本号格式不对：${target}（应为 主.次.修订，例如 1.0.15）`); continue; }
  const result = setVersion(target);
  process.stdout.write(result.stdout); process.stderr.write(result.stderr);
  if (result.status === 0) { changed = true; break; }
}

// The manual shows the version, so regenerating defaults to yes only when the version changed.
const pdf = join(root, 'docs', 'YSM预览器使用说明.pdf');
if (existsSync(pdf)) console.log(`使用说明上次生成于 ${statSync(pdf).mtime.toLocaleString('zh-CN')}`);
if (await confirm('重新生成使用说明吗', changed)) {
  console.log('正在重新生成使用说明…');
  // A failure here does not stop packaging.
  if (run('npm run manual').status !== 0) console.log('（使用说明生成失败，继续打包；之后可双击 生成使用说明.bat 重试）');
} else console.log('跳过使用说明。');

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const out = join(root, 'src-tauri', 'target', 'release');
const nsis = join(out, 'bundle', 'nsis');
const installers = () => existsSync(nsis) ? readdirSync(nsis).filter(f => f.endsWith(`_${version}_x64-setup.exe`)) : [];

if (installers().length) {
  console.log(`已存在 ${version} 版本的安装包，继续打包会覆盖它。`);
  console.log('（如需保留旧安装包，请选 N，重新运行本脚本并输入更高的版本号）');
  if (!await confirm('仍然覆盖并继续吗', true)) fail('已取消。');
}

rl.close();
console.log(`正在打包 ${version} …（首次编译 Rust 需要几分钟）`);
if (run('npm run package').status !== 0) fail('\n打包失败，请查看上面的错误信息。');

// Only the installer is a product (docs §84): Cargo always links target/release/ysm-preview.exe
// for the bundler, so delete it afterwards and nobody hands out a portable exe by mistake.
// The next build simply links it again.
for (const name of ['ysm-preview.exe', 'ysm-preview.pdb']) {
  try { rmSync(join(out, name), { force: true }); }
  catch (error) { console.log(`（无法删除 ${name}：${error.message}）`); }
}

console.log('\n打包完成：');
for (const f of installers()) console.log(`  安装包：${join(nsis, f)}`);
spawn('explorer', [nsis], { detached: true, stdio: 'ignore' }).unref();
