# Waqt

A Windows system-tray prayer timer that helps you **pray on time** while working at your PC.

Waqt shows a countdown in the tray and in a small always-on-top "pill", plays a gentle tone when each prayer window opens and again before it closes, and lets you tick off each prayer. Prayer times are calculated offline, in your location's time zone.

> **Status:** early development. Milestones 1–2 of 13 are done (project scaffold; prayer-window calculations). Not ready for everyday use yet.

## Features (planned for v1)

- Prayer windows with a start **and** an end (Asr ends at the sunset forbidden band; Isha runs to Fajr, with reminders at the end of the first and second thirds of the night)
- Forbidden (makruh) bands, Tahajjud in the last third of the night
- Start tone, end tone, optional adhan; silent while the PC is locked or asleep
- Jumu'ah, Ramadan (suhoor/iftar) and mosque modes
- Hijri date with a manual ±day offset for local moon sighting
- Automatic location via the Windows location service, or pick a city offline
- Calm and 8-bit themes, light/dark

Targets **Windows 10** (should also run on Windows 11).

## Project layout

```
packages/core     Pure TypeScript prayer and reminder logic (no Tauri/DOM/OS imports), tested with Vitest
apps/desktop      Tauri v2 + React app: tray, pill, panel, settings
apps/mobile       Placeholder for a future phone app
assets/           Sounds, themes, offline city data
```

The full spec lives in [CLAUDE.md](CLAUDE.md).

## Development

Requirements: Node 22+, pnpm, Rust (MSVC toolchain), Visual Studio C++ build tools, WebView2 runtime.

```powershell
pnpm install
pnpm test        # core unit tests
pnpm dev         # run the desktop app
```

## Credits

- Prayer time calculations: [adhan-js](https://github.com/batoulapps/adhan-js) (MIT)
- Time zones: [Luxon](https://moment.github.io/luxon/) (MIT)

## License

[MIT](LICENSE)
