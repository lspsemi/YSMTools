// 启动窗口 (第 105 节): the splash page's link to splash.rs, and the 设置 preview.
// Desktop: splash.rs sends the Tauri event `ysm-splash` {type:'finish'} when the
// play time is up (the main window is created at that moment). Browser (dev
// server): a BroadcastChannel of the same name; nothing sends on it, the page
// ends by itself.
const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const SPLASH_CHANNEL = 'ysm-splash';

/** 设置 → 启动窗口 → 预览: the splash in demo mode for `seconds`, closing itself afterwards. */
export async function previewSplash(theme, seconds) {
  if (isDesktop) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke('splash_preview', { theme, seconds });
  }
  const left = Math.round(screenX + (outerWidth - 760) / 2), top = Math.round(screenY + (outerHeight - 860) / 2);
  window.open(`./splash.html?demo=1&theme=${theme}&seconds=${seconds}`, 'ysm-splash', `popup,width=760,height=860,left=${left},top=${top}`);
}

/** Splash page: `onMessage({type})` for every message from splash.rs. */
export async function listenSplash(onMessage) {
  if (isDesktop) {
    const { listen } = await import('@tauri-apps/api/event');
    return listen(SPLASH_CHANNEL, event => onMessage(event.payload || {}));
  }
  const channel = new BroadcastChannel(SPLASH_CHANNEL);
  channel.onmessage = event => onMessage(event.data || {});
  return () => channel.close();
}
