# YSM 网页预览器（精简版）· 接口说明

只在浏览器中运行的 YSM 模型预览器。页面上**没有**导入按钮和拖放导入，模型只能通过下面的 JavaScript 接口加载。

页面自带的功能：3D 预览（拖动旋转、滚轮缩放、右键平移）、走 / 跑 / 跳、动作轮盘（子分类、翻页、齿轮设置面板）、居中视角、重置姿势（归位）、全屏、模型详情。

## 运行

```sh
# 在主仓库根目录
npm run web-preview          # http://127.0.0.1:5181

# 单独拷出本文件夹后
npm install
npm run dev                  # 开发服务器
npm run build                # 输出到 dist/，可放到任意静态服务器
```

`public/ysm-parser/`（加密 YSM 解析 WebAssembly）和 `public/fonts/`（图标字体）必须随页面一起部署。

## 接口：`window.ysmPreview`

页面脚本加载完成后挂在 `window.ysmPreview` 上，并触发 `ysm-preview:ready` 事件。用 `<iframe>` 嵌入时通过 `iframe.contentWindow.ysmPreview` 调用（需同源）。

### 加载模型

三个加载函数都返回 Promise：

- 成功时得到 `{ name, key, hasVectorKeyframes }`。
- 失败时 Promise 被拒绝（reject），同时页面底部会显示错误提示。
- 正在加载时再次调用会直接失败（`busy` 为 `true`）。
- 加载新模型会先卸载当前模型。

| 返回字段 | 含义 |
|---|---|
| `name` | 显示名（已按模型语言文件本地化，可能含 `§` 格式码） |
| `key` | `ysm.json` 中的 `metadata.name`，为空时用传入的 `name` |
| `hasVectorKeyframes` | 模型使用了 `{"vector": …}` 关键帧，游戏（ModernYSM）中会加载失败 |

#### `loadArchive(source, name?)`

加载 ZIP 压缩包或加密 `.ysm` 模型。格式按文件头判断，与扩展名无关。

- `source`：`File` / `Blob` / `ArrayBuffer` / `Uint8Array`（或其他 TypedArray）。
- `name`：可选，模型包名称（`metadata.name` 为空时显示它）。不传时取 `File.name` 去掉扩展名。

```js
const file = input.files[0];
const info = await ysmPreview.loadArchive(file);

const bytes = await (await fetch('/models/a.ysm')).arrayBuffer();
await ysmPreview.loadArchive(bytes, '模型 A');
```

#### `loadUrl(url, name?)`

下载后按 `loadArchive` 加载，`name` 默认取 URL 的文件名。跨域地址需要服务器允许 CORS。

```js
await ysmPreview.loadUrl('/models/a.zip');
```

#### `loadFiles(files, name?)`

加载已解开的模型文件夹。

- `files`：`Map<路径, File|Blob|ArrayBuffer|Uint8Array>`，或普通对象 `{ 路径: 文件 }`。
- 路径相对模型根目录（`ysm.json` 所在目录），用 `/` 分隔，例如 `ysm.json`、`models/main.json`、`textures/default.png`。`\` 会转成 `/`，开头的 `./` 或 `/` 会去掉。

```js
await ysmPreview.loadFiles(new Map([
  ['ysm.json', ysmJsonBlob],
  ['models/main.json', mainModelBlob],
  ['textures/default.png', textureBlob],
  // … 动画、控制器、音效、头像等
]), '我的模型');
```

### 其他操作

| 接口 | 说明 |
|---|---|
| `unload()` | 卸载当前模型，回到空白状态；加载中调用会抛错 |
| `playMainState(state)` | 切换主动作：`'idle'`、`'walk'`、`'run'`、`'jump'`；未加载模型时什么也不做，其他值抛 `RangeError` |
| `openActionWheel()` / `closeActionWheel()` | 打开 / 关闭动作轮盘 |
| `centerView()` | 视角回到正面居中 |
| `openDetails()` | 打开模型详情面板 |
| `loaded` | 只读，是否已加载模型 |
| `busy` | 只读，是否正在加载 |
| `viewer` | 只读，内部 `ModelViewer` 实例（未加载时为 `null`）。属于内部对象，不保证兼容 |

### 事件（在 `window` 上触发）

| 事件 | `event.detail` | 时机 |
|---|---|---|
| `ysm-preview:ready` | — | 接口可用 |
| `ysm-preview:load` | `{ name, key }` | 模型加载完成 |
| `ysm-preview:unload` | — | 调用 `unload()` 后 |

```js
window.addEventListener('ysm-preview:load', event => console.log('已加载', event.detail.name));
```

## 单独使用详情页

详情页的解析和渲染在 `src/model-details.js` 中，不依赖本页面的其他代码：

```js
import { detailsMarkup, renderModelDetails } from './model-details.js';

root.innerHTML = detailsMarkup();
const { name, key } = renderModelDetails(root, ysmJson, avatarFiles, {
  modelText: (key, fallback) => fallback, // 模型语言文件查找，没有时直接返回 fallback
  packName: '模型包名',
});
```

- `ysmJson`：解析后的 `ysm.json` 对象。
- `avatarFiles`：`Map<小写路径, File>`，存放作者头像。
- 样式使用 `src/style.css` 中的 `.detail-section`、`.author-card` 等类名。

`src/model-package.js` 的 `prepareModelPackage(byPath)` 可以从文件 Map 中得到 `metadata`（即 `ysmJson`）和 `avatarFiles`。

## 说明

- `src/style.css` 由主仓库的 `tools/prune-web-preview-css.cjs` 从主程序样式精简生成，只保留本页面用得到的规则，不要手动往里补主程序的样式。
- 渲染引擎（`viewer.js`、`ysm-controller.js`、`ysm-animation.js`、`molang.js` 等）是主程序 `src/` 的原样拷贝，主程序修复后需要重新复制。维护记录见主仓库 `docs/maintenance/102-web-preview.md`。
- 界面只有中文；模型自带的 `lang/zh_cn.json` 会用于轮盘、名称和详情。
- 许可证：GPL-3.0-or-later。
