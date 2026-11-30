//! 启动窗口 (第 105 节): a small transparent window with the app logo on a
//! morphing Material 3 Expressive shape, played for a set time before the
//! main window starts. Switched on/off and timed in 设置 → 窗口 → 启动窗口
//! (`settings.splashWindow`, default on; `settings.splashSeconds`, 1–20 s,
//! default 3, in `Config/settings.json`); read here before any window exists,
//! so a change takes effect on the next start.
//!
//! Flow (user decision): only the splash is created at start-up. When its time
//! is up the main window is created (and shown as without the splash), the
//! splash plays its exit on top of it and is closed. The main window does not
//! exist while the splash plays. A second start of the app or closing the
//! splash ends it early.

use crate::launch::{browser_args, LaunchOptions};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "splash";
const EVENT: &str = "ysm-splash";
pub const DEFAULT_SECONDS: f64 = 3.0;
pub const MAX_SECONDS: f64 = 20.0;
const MIN_SECONDS: f64 = 1.0;
/// Time the splash page has for its exit animation (src/splash.js EXIT_MS + margin).
const EXIT: Duration = Duration::from_millis(650);

/// True while the splash plays and the main window is not created yet.
pub struct SplashPending {
  pending: AtomicBool,
  options: Mutex<LaunchOptions>,
}

/// What the splash needs from `Config/settings.json` before the page exists.
pub struct StartupSettings {
  pub enabled: bool,
  pub seconds: f64,
  theme: Option<String>,
}

pub fn clamp_seconds(seconds: f64) -> f64 {
  if seconds.is_finite() { seconds.clamp(MIN_SECONDS, MAX_SECONDS) } else { DEFAULT_SECONDS }
}

pub fn startup_settings() -> StartupSettings {
  let config: Option<serde_json::Value> = crate::config::config_read().and_then(|text| serde_json::from_str(&text).ok());
  let setting = |name: &str| config.as_ref().and_then(|config| config.get("settings")).and_then(|settings| settings.get(name)).cloned();
  let enabled = setting("splashWindow").and_then(|value| value.as_bool()).unwrap_or(true);
  let seconds = clamp_seconds(setting("splashSeconds").and_then(|value| value.as_f64()).unwrap_or(DEFAULT_SECONDS));
  let theme = config
    .as_ref()
    .and_then(|config| config.get("theme"))
    .and_then(|value| value.as_str())
    .filter(|theme| matches!(*theme, "light" | "dark"))
    .map(str::to_owned);
  StartupSettings { enabled, seconds, theme }
}

fn build(app: &AppHandle, options: LaunchOptions, theme: Option<&str>, seconds: f64, demo: bool) -> tauri::Result<()> {
  // The page reads this before its module runs: theme without a flash, the
  // progress time, demo = 设置里的“预览” (closes itself).
  let boot = serde_json::json!({ "theme": theme, "seconds": seconds, "demo": demo });
  let mut builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("splash.html".into()))
    .title("YSM工具")
    .inner_size(760.0, 860.0)
    // Positioned by `center_on_screen` before it is shown (see there).
    .visible(false)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .resizable(false)
    .maximizable(false)
    .disable_drag_drop_handler()
    .initialization_script(&format!("window.__YSM_SPLASH__={boot};"));
  // One WebView2 environment per process: same arguments as every window (第 61 节).
  if let Some(args) = browser_args(options) {
    builder = builder.additional_browser_args(&args);
  }
  let window = builder.build()?;
  center_on_screen(&window);
  window.show()?;
  Ok(())
}

/// Puts the splash in the middle of the primary monitor's work area (第 107 节).
/// The builder's `.center()` was off to the left (and up) on scaled displays:
/// it centers before the window has its real (scaled) size. Here the window
/// already exists, so its outer size is in physical pixels like the work area.
/// A window larger than the work area is still centered (its transparent
/// margins go off screen, the splash itself stays in the middle).
fn center_on_screen(window: &tauri::WebviewWindow) {
  let monitor = window.primary_monitor().ok().flatten().or_else(|| window.current_monitor().ok().flatten());
  let (Some(monitor), Ok(size)) = (monitor, window.outer_size()) else { return };
  let area = monitor.work_area();
  let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
  let y = area.position.y + (area.size.height as i32 - size.height as i32) / 2;
  let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
}

/// At start-up: shows the splash when it is switched on and starts its timer.
/// Returns false when there is no splash (the caller creates the main window).
pub fn open_at_start(app: &tauri::App, options: LaunchOptions) -> bool {
  let settings = startup_settings();
  let shown = settings.enabled && build(app.handle(), options, settings.theme.as_deref(), settings.seconds, false).is_ok();
  app.manage(SplashPending { pending: AtomicBool::new(shown), options: Mutex::new(options) });
  if shown {
    let handle = app.handle().clone();
    let seconds = settings.seconds;
    std::thread::spawn(move || {
      std::thread::sleep(Duration::from_secs_f64(seconds));
      finish(&handle);
    });
  }
  shown
}

/// Ends the splash: creates the main window, lets the splash play its exit on
/// top of it, then closes the splash. Only the first call while the splash is
/// playing acts.
pub fn finish(app: &AppHandle) {
  let Some(state) = app.try_state::<SplashPending>() else { return };
  if !state.pending.swap(false, Ordering::SeqCst) {
    return;
  }
  let options = *state.options.lock().unwrap();
  let splash = app.get_webview_window(LABEL);
  // Above the new main window while it fades out, so the hand-over is one motion.
  if let Some(splash) = &splash {
    let _ = splash.set_always_on_top(true);
    let _ = splash.emit_to(LABEL, EVENT, serde_json::json!({ "type": "finish" }));
  }
  if let Err(error) = crate::launch::create_main_window(app, options) {
    eprintln!("无法创建主窗口：{error}");
    app.exit(1);
    return;
  }
  if let Some(splash) = splash {
    std::thread::spawn(move || {
      std::thread::sleep(EXIT);
      let _ = splash.close();
    });
  }
}

/// 设置 → 预览: opens the splash in demo mode for `seconds` (it closes itself).
/// Async: creating a window from a synchronous command deadlocks on Windows.
#[tauri::command]
pub async fn splash_preview(
  app: AppHandle,
  active: State<'_, crate::launch::ActiveLaunchOptions>,
  theme: Option<String>,
  seconds: Option<f64>,
) -> Result<(), String> {
  if let Some(window) = app.get_webview_window(LABEL) {
    let _ = window.set_focus();
    return Ok(());
  }
  let seconds = clamp_seconds(seconds.unwrap_or(DEFAULT_SECONDS));
  build(&app, active.0, theme.as_deref(), seconds, true).map_err(|error| error.to_string())
}
