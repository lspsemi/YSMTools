//! Remembers the main window's size and position (第 93 节): `Config/window.json`
//! next to `Config/settings.json`. Only the windowed (normal) state is kept:
//! the Win32 placement's normal rectangle in workspace coordinates, which is
//! the windowed size even while maximized. Maximized is not restored (user
//! decision; restoring it through SetWindowPlacement/tao sometimes opened the
//! window minimized). Tauri's own size/position calls are not used: an
//! undecorated window reports an inner size that `set_size` does not
//! reproduce, and events during a maximize report the maximized bounds as
//! normal ones. Restored when the window is created; saved when it closes.
//! Not saved while the window is fullscreen (第 64 节): the last normal
//! placement seen before is kept.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, WebviewWindow, Window, WindowEvent};

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
  left: i32,
  top: i32,
  right: i32,
  bottom: i32,
}

/// The last placement seen while the window was not fullscreen.
pub struct CurrentWindowState(Mutex<Option<WindowState>>);

fn file() -> Option<PathBuf> {
  let exe = std::env::current_exe().ok()?;
  Some(exe.parent()?.join("Config").join("window.json"))
}

pub fn load() -> Option<WindowState> {
  let data = std::fs::read(file()?).ok()?;
  let state: WindowState = serde_json::from_slice(&data).ok()?;
  (state.right - state.left >= 200 && state.bottom - state.top >= 150).then_some(state)
}

fn save(state: &WindowState) {
  let Some(path) = file() else { return };
  let Ok(text) = serde_json::to_string(state) else { return };
  if let Some(dir) = path.parent() {
    let _ = std::fs::create_dir_all(dir);
  }
  let temp = path.with_extension("json.tmp");
  if std::fs::write(&temp, text).is_ok() {
    let _ = std::fs::rename(&temp, &path);
  }
}

#[cfg(windows)]
mod placement {
  use super::WindowState;
  use windows::Win32::Foundation::{HWND, RECT};
  use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowPlacement, SetWindowPlacement, SW_HIDE, WINDOWPLACEMENT,
  };

  fn hwnd<R: tauri::Runtime>(window: &tauri::Window<R>) -> Option<HWND> {
    window.hwnd().ok().map(|handle| HWND(handle.0 as _))
  }

  pub fn read<R: tauri::Runtime>(window: &tauri::Window<R>) -> Option<WindowState> {
    let mut placement = WINDOWPLACEMENT { length: std::mem::size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
    unsafe { GetWindowPlacement(hwnd(window)?, &mut placement) }.ok()?;
    let rect = placement.rcNormalPosition;
    Some(WindowState { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
  }

  /// Sets the normal rectangle without showing the window (showing goes through Tauri, which tracks visibility).
  /// Windows moves a window that would be completely off screen (an unplugged monitor) back onto one.
  pub fn apply<R: tauri::Runtime>(window: &tauri::Window<R>, state: &WindowState) -> bool {
    let Some(hwnd) = hwnd(window) else { return false };
    let placement = WINDOWPLACEMENT {
      length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
      showCmd: SW_HIDE.0 as u32,
      rcNormalPosition: RECT { left: state.left, top: state.top, right: state.right, bottom: state.bottom },
      ..Default::default()
    };
    unsafe { SetWindowPlacement(hwnd, &placement) }.is_ok()
  }
}

#[cfg(not(windows))]
mod placement {
  use super::WindowState;
  pub fn read<R: tauri::Runtime>(_: &tauri::Window<R>) -> Option<WindowState> {
    None
  }
  pub fn apply<R: tauri::Runtime>(_: &tauri::Window<R>, _: &WindowState) -> bool {
    false
  }
}

/// Applies the saved placement to the (still hidden) main window, then shows it.
pub fn restore(window: &WebviewWindow, saved: Option<WindowState>) {
  if let Some(state) = saved {
    placement::apply(&window.as_ref().window(), &state);
  }
  let _ = window.show();
  let _ = window.set_focus();
  *window.state::<CurrentWindowState>().0.lock().unwrap() = placement::read(&window.as_ref().window()).or(saved);
}

pub fn manage(app: &tauri::App) {
  app.manage(CurrentWindowState(Mutex::new(None)));
}

fn remember(window: &Window) {
  if window.is_fullscreen().unwrap_or(false) {
    return;
  }
  if let Some(state) = placement::read(window) {
    *window.state::<CurrentWindowState>().0.lock().unwrap() = Some(state);
  }
}

/// Main-window events: track the placement; save it when the window closes.
pub fn on_event(window: &Window, event: &WindowEvent) {
  match event {
    WindowEvent::Moved(_) | WindowEvent::Resized(_) => remember(window),
    WindowEvent::CloseRequested { .. } => {
      remember(window);
      if let Some(state) = *window.state::<CurrentWindowState>().0.lock().unwrap() {
        save(&state);
      }
    }
    _ => {}
  }
}
