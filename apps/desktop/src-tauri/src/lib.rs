mod audio;
mod location;
mod session;

use std::{sync::Arc, thread, time::Duration};

use tauri::{
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent,
};

use audio::{Audio, Clip};
use session::{SessionChange, SessionSnapshot, SessionState};

/// Shared by the commands: the audio thread and whether the PC is locked/asleep.
struct AppState {
    audio: Audio,
    session: Arc<SessionState>,
}

/// Prefix for the pill's right-click menu item ids; the rest of the id is the action.
const PILL_MENU_PREFIX: &str = "pill:";

/// How often the background loop runs (it keeps the pill on top each time).
const LOOP_INTERVAL: Duration = Duration::from_secs(1);
/// The frontend is told to recompute every this many loops (5 s). Driving updates from Rust
/// keeps time even while the window is hidden (a hidden webview may slow its own timers).
const TICK_EVERY_LOOPS: u32 = 5;

/// The taskbar is also an always-on-top window: clicking it (or its clock) brings it above the
/// pill, hiding a pill parked on the taskbar. Re-assert the pill's place at the top of the
/// always-on-top group, without activating it or moving it.
#[cfg(windows)]
fn keep_pill_on_top(app: &AppHandle) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
    };
    let Some(pill) = app.get_webview_window("pill") else { return };
    if !pill.is_visible().unwrap_or(false) {
        return;
    }
    let Ok(hwnd) = pill.hwnd() else { return };
    // Window handles can't cross threads directly; pass the raw value and act on the UI thread.
    let raw = hwnd.0 as isize;
    let _ = app.run_on_main_thread(move || unsafe {
        let _ = SetWindowPos(
            HWND(raw as *mut core::ffi::c_void),
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        );
    });
}

#[cfg(not(windows))]
fn keep_pill_on_top(_app: &AppHandle) {}

/// Show and focus the main (panel) window.
fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn show_panel(app: AppHandle) {
    show_main_window(&app);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// The pill's right-click menu, built here rather than in the pill's JavaScript: the pill window
/// can't normally take focus, and a Windows popup menu needs its window to be in front to deliver
/// clicks reliably. So the pill is made focusable just while the menu is open.
#[tauri::command]
fn show_pill_menu(window: WebviewWindow) -> Result<(), String> {
    let app = window.app_handle();
    let item = |id: &str, text: &str| MenuItem::with_id(app, format!("{PILL_MENU_PREFIX}{id}"), text, true, None::<&str>);
    let menu = Menu::with_items(
        app,
        &[
            &item("hide-hour", "Hide for 1 hour").map_err(|e| e.to_string())?,
            &item("hide-next-prayer", "Hide until the next prayer").map_err(|e| e.to_string())?,
            &item("turn-off", "Turn off the pill").map_err(|e| e.to_string())?,
            &PredefinedMenuItem::separator(app).map_err(|e| e.to_string())?,
            &item("open", "Open Waqt").map_err(|e| e.to_string())?,
        ],
    )
    .map_err(|e| e.to_string())?;

    let _ = window.set_focusable(true);
    let _ = window.set_focus();
    let result = window.popup_menu(&menu).map_err(|e| e.to_string());
    let _ = window.set_focusable(false);
    result
}

/// Menu clicks from the pill's right-click menu: "open" is handled here, everything else is
/// forwarded to the main window, which owns the pill's logic.
fn on_app_menu_event(app: &AppHandle, event: MenuEvent) {
    let Some(action) = event.id().as_ref().strip_prefix(PILL_MENU_PREFIX) else { return };
    eprintln!("[pill-menu] {action}");
    if action == "open" {
        show_main_window(app);
    } else {
        let _ = app.emit("waqt://pill-action", action.to_string());
    }
}

/// Play a sound: `start`, `end` or `chime` (built in), or `file` with a path (the user's adhan).
/// Returns false, without playing, while the PC is locked or asleep.
#[tauri::command]
async fn play_sound(state: State<'_, AppState>, kind: String, path: Option<String>) -> Result<bool, String> {
    if state.session.quiet() {
        return Ok(false);
    }
    let clip = match (kind.as_str(), path) {
        ("start", _) => Clip::Builtin(audio::START),
        ("end", _) => Clip::Builtin(audio::END),
        ("chime", _) => Clip::Builtin(audio::CHIME),
        ("file", Some(p)) => Clip::File(p.into()),
        _ => return Err(format!("unknown sound '{kind}'")),
    };
    state.audio.play(clip).map(|_| true)
}

/// Ask the Windows location service where the PC is (can take a few seconds).
#[tauri::command]
async fn locate() -> Result<location::Position, String> {
    tauri::async_runtime::spawn_blocking(location::locate)
        .await
        .map_err(|e| e.to_string())?
}

/// Play a sound sent as raw bytes (a theme's own start/end/chime). Same rules as play_sound.
#[tauri::command]
async fn play_sound_bytes(state: State<'_, AppState>, request: tauri::ipc::Request<'_>) -> Result<bool, String> {
    if state.session.quiet() {
        return Ok(false);
    }
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw sound bytes".into());
    };
    if bytes.len() > 5 * 1024 * 1024 {
        return Err("sound too large".into());
    }
    state.audio.play(Clip::Bytes(bytes.clone())).map(|_| true)
}

#[tauri::command]
fn stop_sound(state: State<'_, AppState>) {
    state.audio.stop();
}

#[tauri::command]
fn session_state(state: State<'_, AppState>) -> SessionSnapshot {
    state.session.snapshot()
}

/// Write Waqt's live state to `%APPDATA%\Waqt\state.json` for add-ons (spec §11).
/// Atomic: written to a temporary file first, then renamed over the old one, so a reader never
/// sees a half-written file. Returns the file's path.
#[tauri::command]
fn write_state(app: AppHandle, json: String) -> Result<String, String> {
    if json.len() > 64 * 1024 {
        return Err("state too large".into());
    }
    let dir = app.path().data_dir().map_err(|e| e.to_string())?.join("Waqt");
    std::fs::create_dir_all(&dir).map_err(|e| format!("can't create {}: {e}", dir.display()))?;
    let path = dir.join("state.json");
    let tmp = dir.join("state.json.tmp");
    std::fs::write(&tmp, json.as_bytes()).map_err(|e| format!("can't write {}: {e}", tmp.display()))?;
    // On Windows, rename replaces an existing file in one step.
    std::fs::rename(&tmp, &path).map_err(|e| format!("can't replace {}: {e}", path.display()))?;
    Ok(path.display().to_string())
}

/// Open one of the About page's links in the default browser. Only these fixed addresses can
/// be opened, so the window can never be used to launch anything else.
#[tauri::command]
fn open_link(id: String) -> Result<(), String> {
    let url = match id.as_str() {
        "repo" => "https://github.com/m-firoz/waqt",
        "adhan" => "https://github.com/batoulapps/adhan-js",
        "luxon" => "https://moment.github.io/luxon/",
        "geonames" => "https://www.geonames.org/",
        "tauri" => "https://tauri.app/",
        "react" => "https://react.dev/",
        "rodio" => "https://github.com/RustAudio/rodio",
        "symphonia" => "https://github.com/pdeljanov/Symphonia",
        "silkscreen" => "https://github.com/googlefonts/silkscreen",
        "sqlite" => "https://sqlite.org/copyright.html",
        "webview2" => "https://developer.microsoft.com/microsoft-edge/webview2/",
        _ => return Err(format!("unknown link '{id}'")),
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Lets the (often hidden) window report status and errors to the terminal/log.
#[tauri::command]
fn frontend_log(level: String, message: String) {
    eprintln!("[frontend:{level}] {message}");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // Must be the first plugin: a second launch just brings the running Waqt's panel forward.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }));
    }

    builder
        // SQLite storage. The schema is created/upgraded from TypeScript (src/storage/schema.ts).
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            show_panel,
            quit_app,
            frontend_log,
            show_pill_menu,
            play_sound,
            play_sound_bytes,
            stop_sound,
            session_state,
            locate,
            write_state,
            open_link
        ])
        .on_menu_event(on_app_menu_event)
        .setup(|app| {
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ))?;

            // The tray. Its live icon, tooltip and full menu are set from TypeScript
            // (src/tray/trayController.ts); this minimal menu is only a fallback.
            let open_i = MenuItem::with_id(app, "open", "Open Waqt", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_i, &quit_i])?;

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Waqt")
                .menu(&menu)
                // Left-click opens the panel; the menu is on right-click only.
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;

            // Sounds and lock/sleep detection. Locking or sleeping also stops a sound mid-play.
            let session = Arc::new(SessionState::default());
            app.manage(AppState { audio: Audio::start(), session: session.clone() });
            let handle = app.handle().clone();
            session::watch(move |change| {
                session.apply(change);
                if matches!(change, SessionChange::Lock | SessionChange::Suspend) {
                    handle.state::<AppState>().audio.stop();
                }
                eprintln!("[session] {change:?}");
                let _ = handle.emit("waqt://session", session.snapshot());
            });

            // Network changes (new Wi-Fi etc.) are a hint to look up the location again.
            let handle = app.handle().clone();
            location::watch_network(move || {
                let _ = handle.emit("waqt://network", ());
            });

            // Development aid: WAQT_SOUND_TEST=1 plays the three built-in sounds at startup.
            #[cfg(debug_assertions)]
            if std::env::var("WAQT_SOUND_TEST").is_ok_and(|v| v == "1") {
                let state = app.state::<AppState>();
                for clip in [audio::START, audio::END, audio::CHIME] {
                    if let Err(e) = state.audio.play(Clip::Builtin(clip)) {
                        eprintln!("[audio] test failed: {e}");
                    }
                }
                eprintln!("[audio] sound test queued");
            }

            let handle = app.handle().clone();
            thread::spawn(move || {
                let mut n: u32 = 0;
                loop {
                    thread::sleep(LOOP_INTERVAL);
                    keep_pill_on_top(&handle);
                    n = n.wrapping_add(1);
                    if n % TICK_EVERY_LOOPS == 0 {
                        let _ = handle.emit("waqt://tick", ());
                    }
                }
            });
            Ok(())
        })
        // Closing the panel hides it; Waqt keeps running in the tray. Quit is in the tray menu.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
