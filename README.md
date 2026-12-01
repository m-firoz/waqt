# Waqt

A Windows system-tray prayer timer that helps you **pray on time** while working at your PC.

Waqt shows a countdown in the tray and in a small always-on-top "pill", plays a gentle tone when each prayer window opens and again before it closes, and lets you tick off each prayer. Prayer times are calculated offline, in your location's time zone.

> **Status:** all 13 v1 milestones are done. Version 0.1.0, being tried out before a 1.0 release.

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

Build the installer (see Development), then run
`apps/desktop/src-tauri/target/release/bundle/nsis/Waqt_<version>_x64-setup.exe`.
It installs for your Windows user only (no administrator rights needed), adds Waqt to the Start menu
and starts it with Windows (can be turned off in Settings). The installer isn't code-signed yet, so
Windows SmartScreen may ask you to confirm ("More info" → "Run anyway").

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
