use std::{thread, time::Duration};

use tauri::{
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewWindow, WindowEvent,
};

/// Prefix for the pill's right-click menu item ids; the rest of the id is the action.
const PILL_MENU_PREFIX: &str = "pill:";

/// How often the frontend is told to recompute. Driving updates from Rust keeps time even
/// while the window is hidden (a hidden webview may slow its own timers).
const TICK_INTERVAL: Duration = Duration::from_secs(5);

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
        .invoke_handler(tauri::generate_handler![show_panel, quit_app, frontend_log, show_pill_menu])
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

            let handle = app.handle().clone();
            thread::spawn(move || loop {
                thread::sleep(TICK_INTERVAL);
                let _ = handle.emit("waqt://tick", ());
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
