//! The Windows location service (built into Windows 10/11, Wi-Fi positioning, no third-party
//! service), and a "network changed" signal so Waqt can look again after moving.
//! Works only when Windows' location setting and "Let desktop apps access your location" are on;
//! otherwise `locate` fails and the app keeps its saved location.

use serde::Serialize;

#[derive(Clone, Copy, Serialize)]
pub struct Position {
    pub lat: f64,
    pub lng: f64,
    /// Metres.
    pub accuracy: f64,
}

#[cfg(windows)]
pub fn locate() -> Result<Position, String> {
    use windows::{
        Devices::Geolocation::{GeolocationAccessStatus, Geolocator},
        Foundation::TimeSpan,
    };
    let fail = |what: &str, e: windows::core::Error| format!("{what}: {}", e.message());

    // Desktop apps may be refused here when "Let desktop apps access your location" is off.
    if let Ok(status) = Geolocator::RequestAccessAsync().and_then(|op| op.join()) {
        if status == GeolocationAccessStatus::Denied {
            return Err("location access is off in Windows settings".into());
        }
    }
    let locator = Geolocator::new().map_err(|e| fail("location service unavailable", e))?;
    // Accept a reading up to 10 minutes old; give up after 30 s. (TimeSpan is in 100 ns units.)
    let max_age = TimeSpan { Duration: 10 * 60 * 10_000_000 };
    let timeout = TimeSpan { Duration: 30 * 10_000_000 };
    let pos = locator
        .GetGeopositionAsyncWithAgeAndTimeout(max_age, timeout)
        .and_then(|op| op.join())
        .map_err(|e| fail("no position", e))?;
    let coord = pos.Coordinate().map_err(|e| fail("no coordinate", e))?;
    let point = coord.Point().and_then(|p| p.Position()).map_err(|e| fail("no point", e))?;
    Ok(Position {
        lat: point.Latitude,
        lng: point.Longitude,
        accuracy: coord.Accuracy().unwrap_or(f64::NAN),
    })
}

#[cfg(not(windows))]
pub fn locate() -> Result<Position, String> {
    Err("location service not available on this system".into())
}

/// Call `on_change` whenever Windows reports a network change (e.g. joined a different Wi-Fi).
#[cfg(windows)]
pub fn watch_network(on_change: impl Fn() + Send + 'static) {
    use windows::Networking::Connectivity::{NetworkInformation, NetworkStatusChangedEventHandler};
    let handler = NetworkStatusChangedEventHandler::new(move |_| {
        on_change();
        Ok(())
    });
    match NetworkInformation::NetworkStatusChanged(&handler) {
        Ok(_) => eprintln!("[location] watching network changes"),
        Err(e) => eprintln!("[location] can't watch network changes: {}", e.message()),
    }
}

#[cfg(not(windows))]
pub fn watch_network(_on_change: impl Fn() + Send + 'static) {}
