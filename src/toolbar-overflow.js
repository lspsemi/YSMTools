// Toolbar overflow menu (第 115 节): an M3 menu under the trailing ⋮ button that
// holds the secondary actions (截图, 导出轮盘图片, 卸载模型). The items keep
// their ids, so the handlers main.js sets on them still run; the menu closes
// after an item is chosen.
export function setupToolbarOverflow(root) {
  const button = root.querySelector('#toolbar-more-button');
  const menu = root.querySelector('#toolbar-overflow-menu');
  let timer;
  const closeMs = () => (document.documentElement.classList.contains('motion-overshoot') ? 200 : 100); // 第 85 节
  const items = () => [...menu.querySelectorAll('[role=menuitem]:not([hidden]):not(:disabled)')];
  const isOpen = () => !menu.hidden && !menu.classList.contains('is-closing');

  function close(focusButton = false) {
    button.setAttribute('aria-expanded', 'false');
    if (focusButton) button.focus();
    if (menu.hidden) return;
    menu.classList.add('is-closing');
    clearTimeout(timer);
    timer = setTimeout(() => { menu.hidden = true; menu.classList.remove('is-closing'); }, closeMs());
  }
  function open() {
    clearTimeout(timer);
    menu.classList.remove('is-closing');
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    items()[0]?.focus();
  }

  button.addEventListener('click', () => (isOpen() ? close() : open()));
  menu.addEventListener('click', event => { if (event.target.closest('[role=menuitem]')) close(); });
  root.addEventListener('keydown', event => {
    if (!isOpen()) return;
    if (event.key === 'Escape') { event.stopPropagation(); close(true); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const list = items();
    if (!list.length) return;
    const index = list.indexOf(document.activeElement);
    list[(index + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus();
    event.preventDefault();
  });
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) close(); });
  return { close };
}
