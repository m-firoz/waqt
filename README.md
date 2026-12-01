# Waqt

A Windows system-tray prayer timer that helps you **pray on time** while working at your PC.

Waqt shows a countdown in the tray and in a small always-on-top "pill", plays a gentle tone when each prayer window opens and again before it closes, and lets you tick off each prayer. Prayer times are calculated offline, in your location's time zone.

> **Status:** version 1.0.0. **[Download the installer](https://github.com/m-firoz/waqt/releases/latest)**

## Features

- Prayer windows with a start **and** an end (Asr ends at the sunset forbidden band; Isha runs to Fajr, with reminders at the end of the first and second thirds of the night)
- Forbidden (makruh) bands, Tahajjud in the last third of the night
- Start tone, end tone, optional adhan; silent while the PC is locked or asleep
- Jumu'ah, Ramadan (suhoor/iftar) and mosque modes
- Hijri date with a manual ±day offset for local moon sighting
- Automatic location via the Windows location service, or pick a city offline
- Calm and 8-bit themes, light/dark/follow Windows
- A private week-by-week prayer log (no streaks, nothing marked "missed")
- `%APPDATA%\Waqt\state.json` with the live state, for add-ons

Targets **Windows 10** (should also run on Windows 11).

## Project layout

```
packages/core     Pure TypeScript prayer and reminder logic (no Tauri/DOM/OS imports), tested with Vitest
apps/desktop      Tauri v2 + React app: tray, pill, panel, settings
apps/mobile       Placeholder for a future phone app
assets/           Sounds, themes, offline city data
```

The full spec lives in [CLAUDE.md](CLAUDE.md).

## Install

Works on Windows 10 and 11 (64-bit).

1. Go to the **[latest release](https://github.com/m-firoz/waqt/releases/latest)** and download
   `Waqt_<version>_x64-setup.exe` (under **Assets**).
2. Double-click it. Windows may show **"Windows protected your PC"**, because the installer isn't
   code-signed (that costs money). Click **More info** → **Run anyway**.
3. Click through the installer. It installs just for you: no administrator password needed.
4. Waqt starts in the **system tray** (bottom-right, near the clock; it may be under the **^** arrow).
   Click it to open the schedule.
5. The first time, Waqt tries to find your location. If it can't, it asks you to pick your city.
   For automatic location, turn on Windows **Settings → Privacy → Location** and
   **"Allow desktop apps to access your location"**.

Waqt starts with Windows (you can turn that off in Settings). To remove it, use
**Settings → Apps** in Windows and uninstall "Waqt". It needs no internet connection.

To build the installer yourself, see Development; it's written to
`apps/desktop/src-tauri/target/release/bundle/nsis/`.

## Development

Requirements: Node 22+, pnpm, Rust (MSVC toolchain), Visual Studio C++ build tools, WebView2 runtime.

```powershell
pnpm install
pnpm test        # core unit tests
pnpm dev         # run the desktop app
pnpm build       # release build + NSIS installer
```

## Credits

- Prayer time calculations: [adhan-js](https://github.com/batoulapps/adhan-js) (MIT)
- Time zones: [Luxon](https://moment.github.io/luxon/) (MIT)
- City data: [GeoNames](https://www.geonames.org/) (CC BY 4.0)
- App framework: [Tauri](https://tauri.app/) (MIT/Apache-2.0), UI: [React](https://react.dev/) (MIT)
- Sound: [rodio](https://github.com/RustAudio/rodio) (MIT/Apache-2.0) with [Symphonia](https://github.com/pdeljanov/Symphonia) decoders (MPL-2.0)
- Storage: [SQLite](https://sqlite.org/) (public domain)
- 8-bit theme font: [Silkscreen](https://github.com/googlefonts/silkscreen) (SIL OFL 1.1)
- All sounds were made for Waqt (MIT). The app icon was provided by the project's author.

## License

[MIT](LICENSE)
