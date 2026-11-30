//! Molang 监视器 (第 61 节): a separate OS window that the viewer page streams
//! Molang values to over Tauri events. Undecorated and transparent, so the
//! page's opacity slider fades the whole window. Not owned by the main window
//! (第 62 节): it stays up when the main window is minimized and has its own
//! taskbar button; closing the main window exits the app.

use crate::launch::{browser_args, ActiveLaunchOptions};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "molang-inspector";

/// 轮盘搜索 (第 81 节): the same kind of window, its own page.
pub const WHEEL_SEARCH_LABEL: &str = "wheel-search";

/// Opens a tool window (or focuses it when it already exists). Position and
/// size are logical pixels; no position = centered.
async fn open_tool_window(
  app: AppHandle,
  launch_options: crate::launch::LaunchOptions,
  label: &str,
  page: &str,
  title: String,
  x: Option<f64>,
  y: Option<f64>,
  width: f64,
  height: f64,
) -> Result<(), String> {
  if let Some(window) = app.get_webview_window(label) {
    let _ = window.unminimize();
    window.show().map_err(|error| error.to_string())?;
    let _ = window.set_focus();
    return Ok(());
  }
  let mut builder = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(page.into()))
    .title(title)
    .inner_size(width.max(280.0), height.max(240.0))
    .min_inner_size(280.0, 240.0)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .resizable(true)
    .disable_drag_drop_handler();
  builder = match (x, y) {
    (Some(x), Some(y)) => builder.position(x, y),
    _ => builder.center(),
  };
  if let Some(args) = browser_args(launch_options) {
    builder = builder.additional_browser_args(&args);
  }
  builder.build().map_err(|error| error.to_string())?;
  Ok(())
}

/// Must be async: creating a window from a synchronous command deadlocks on Windows.
#[tauri::command]
pub async fn molang_inspector_open(
  app: AppHandle,
  active: State<'_, ActiveLaunchOptions>,
  title: String,
  x: Option<f64>,
  y: Option<f64>,
  width: f64,
  height: f64,
) -> Result<(), String> {
  open_tool_window(app, active.0, LABEL, "molang-inspector.html", title, x, y, width, height).await
}

#[tauri::command]
pub fn molang_inspector_close(app: AppHandle) {
  if let Some(window) = app.get_webview_window(LABEL) {
    let _ = window.close();
  }
}

#[tauri::command]
pub async fn wheel_search_open(
  app: AppHandle,
  active: State<'_, ActiveLaunchOptions>,
  title: String,
  x: Option<f64>,
  y: Option<f64>,
  width: f64,
  height: f64,
) -> Result<(), String> {
  open_tool_window(app, active.0, WHEEL_SEARCH_LABEL, "wheel-search.html", title, x, y, width, height).await
}

#[tauri::command]
pub fn wheel_search_close(app: AppHandle) {
  if let Some(window) = app.get_webview_window(WHEEL_SEARCH_LABEL) {
    let _ = window.close();
  }
}
