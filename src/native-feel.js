// 第 120 节: make the app feel native rather than like a web page. Blocks the
// browser right-click menu and dragging images, links or selected text out of
// the window. Editable fields keep both (paste menu, dragging their own text).
// Text selection is blocked in style.css (第 99 节). Called once per window:
// main page, Molang 监视器, 轮盘搜索, 启动窗口.
const editable = target => !!target?.closest?.('input,textarea,[contenteditable]:not([contenteditable="false"])');

export function blockBrowserGestures(win = window) {
  if (win.__ysmNativeFeel) return;
  win.__ysmNativeFeel = true;
  win.addEventListener('contextmenu', event => { if (!editable(event.target)) event.preventDefault(); });
  win.addEventListener('dragstart', event => { if (!editable(event.target)) event.preventDefault(); });
}

blockBrowserGestures();
