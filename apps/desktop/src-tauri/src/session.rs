//! Knows whether the PC is locked or asleep, so Waqt stays silent then (spec §5, rule 7).
//!
//! Windows tells a window about lock/unlock (WTS session notifications, after
//! `WTSRegisterSessionNotification`) and about sleep/wake (`WM_POWERBROADCAST`, which only
//! top-level windows receive). So a small invisible top-level window, never shown, listens on its
//! own thread.

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;

#[derive(Default)]
pub struct SessionState {
    locked: AtomicBool,
    asleep: AtomicBool,
}

#[derive(Clone, Copy, Serialize)]
pub struct SessionSnapshot {
    pub locked: bool,
    pub asleep: bool,
}

#[derive(Clone, Copy, Debug)]
pub enum SessionChange {
    Lock,
    Unlock,
    Suspend,
    Resume,
}

impl SessionState {
    pub fn snapshot(&self) -> SessionSnapshot {
        SessionSnapshot {
            locked: self.locked.load(Ordering::SeqCst),
            asleep: self.asleep.load(Ordering::SeqCst),
        }
    }

    /// No sounds while locked or asleep.
    pub fn quiet(&self) -> bool {
        let s = self.snapshot();
        s.locked || s.asleep
    }

    pub fn apply(&self, change: SessionChange) {
        match change {
            SessionChange::Lock => self.locked.store(true, Ordering::SeqCst),
            SessionChange::Unlock => self.locked.store(false, Ordering::SeqCst),
            SessionChange::Suspend => self.asleep.store(true, Ordering::SeqCst),
            SessionChange::Resume => self.asleep.store(false, Ordering::SeqCst),
        }
    }
}

#[cfg(windows)]
pub use win::watch;

#[cfg(not(windows))]
pub fn watch(_on_change: impl Fn(SessionChange) + Send + Sync + 'static) {}

#[cfg(windows)]
mod win {
    use std::{sync::OnceLock, thread, time::Duration};

    use windows::{
        core::w,
        Win32::{
            Foundation::{HWND, LPARAM, LRESULT, WPARAM},
            System::{
                LibraryLoader::GetModuleHandleW,
                RemoteDesktop::{WTSRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION},
            },
            UI::WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
                TranslateMessage, MSG, PBT_APMRESUMEAUTOMATIC, PBT_APMRESUMESUSPEND, PBT_APMSUSPEND,
                WINDOW_EX_STYLE, WM_POWERBROADCAST, WM_WTSSESSION_CHANGE, WNDCLASSW, WS_EX_TOOLWINDOW,
                WS_OVERLAPPED, WTS_SESSION_LOCK, WTS_SESSION_UNLOCK,
            },
        },
    };

    use super::SessionChange;

    type Handler = Box<dyn Fn(SessionChange) + Send + Sync>;
    static HANDLER: OnceLock<Handler> = OnceLock::new();

    /// Start listening (once). `on_change` runs on the watcher thread.
    pub fn watch(on_change: impl Fn(SessionChange) + Send + Sync + 'static) {
        if HANDLER.set(Box::new(on_change)).is_err() {
            return;
        }
        thread::Builder::new()
            .name("waqt-session".into())
            .spawn(|| unsafe { run() })
            .expect("start session watcher");
    }

    unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        let change = match (msg, wparam.0 as u32) {
            (WM_WTSSESSION_CHANGE, WTS_SESSION_LOCK) => Some(SessionChange::Lock),
            (WM_WTSSESSION_CHANGE, WTS_SESSION_UNLOCK) => Some(SessionChange::Unlock),
            (WM_POWERBROADCAST, PBT_APMSUSPEND) => Some(SessionChange::Suspend),
            // Windows sends "automatic" on every wake and "suspend" too when a person woke it.
            (WM_POWERBROADCAST, PBT_APMRESUMEAUTOMATIC | PBT_APMRESUMESUSPEND) => Some(SessionChange::Resume),
            _ => None,
        };
        if let (Some(change), Some(handler)) = (change, HANDLER.get()) {
            handler(change);
        }
        if msg == WM_POWERBROADCAST {
            return LRESULT(1); // TRUE: never object to sleeping
        }
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }

    unsafe fn run() {
        let Ok(module) = (unsafe { GetModuleHandleW(None) }) else {
            eprintln!("[session] no module handle; lock detection off");
            return;
        };
        let class = w!("WaqtSessionWatcher");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(wndproc),
            hInstance: module.into(),
            lpszClassName: class,
            ..Default::default()
        };
        if unsafe { RegisterClassW(&wc) } == 0 {
            eprintln!("[session] couldn't register window class; lock detection off");
            return;
        }
        // Top-level (not message-only) so it also receives the sleep/wake broadcast. Never shown.
        let hwnd = match unsafe {
            CreateWindowExW(
                WINDOW_EX_STYLE(WS_EX_TOOLWINDOW.0),
                class,
                w!("Waqt session watcher"),
                WS_OVERLAPPED,
                0,
                0,
                0,
                0,
                None,
                None,
                Some(module.into()),
                None,
            )
        } {
            Ok(h) => h,
            Err(e) => {
                eprintln!("[session] couldn't create watcher window: {e}; lock detection off");
                return;
            }
        };

        // Right after sign-in (autostart) the session service may not be ready yet: retry a while.
        let mut registered = false;
        for _ in 0..60 {
            if unsafe { WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION) }.is_ok() {
                registered = true;
                break;
            }
            thread::sleep(Duration::from_secs(2));
        }
        eprintln!(
            "[session] watching {}",
            if registered { "lock/unlock and sleep/wake" } else { "sleep/wake only (lock registration failed)" }
        );

        let mut msg = MSG::default();
        while unsafe { GetMessageW(&mut msg, None, 0, 0) }.as_bool() {
            unsafe {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}
