//! Title-bar commands of the undecorated windows (main window, Molang 监视器,
//! 轮盘搜索). The 独立窗口 (toolbar / cover pop-outs) were removed (第 124 节);
//! only these shared commands are left in this file.

/// Custom title bars of the undecorated windows (main window, Molang 监视器, 轮盘搜索) act on
/// the calling window. Returns whether the window is maximized afterwards.
#[tauri::command]
pub fn window_control(window: tauri::Window, action: String) -> Result<bool, String> {
  let result = match action.as_str() {
    "minimize" => window.minimize(),
    "toggle_maximize" => {
      if window.is_maximized().unwrap_or(false) {
        window.unmaximize()
      } else {
        window.maximize()
      }
    }
    "close" => window.close(),
    "start_dragging" => window.start_dragging(),
    "is_maximized" => Ok(()),
    _ => return Err(format!("unknown action {action}")),
  };
  result.map_err(|error| error.to_string())?;
  Ok(window.is_maximized().unwrap_or(false))
}

/// 置顶 (图钉) button of the Molang 监视器 / 轮盘搜索 title bars: `pinned` sets
/// always-on-top on the calling window, `None` only reads it. Returns the state.
#[tauri::command]
pub fn window_pin(window: tauri::Window, pinned: Option<bool>) -> Result<bool, String> {
  if let Some(pinned) = pinned {
    window.set_always_on_top(pinned).map_err(|error| error.to_string())?;
  }
  Ok(window.is_always_on_top().unwrap_or(false))
}
