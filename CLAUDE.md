# Waqt — Project Spec

Waqt is a Windows desktop prayer timer that lives in the system tray. Its single goal: help the user **pray on time** while working at their PC. It does this through a tray countdown, a small always-on-top "pill" window, gentle sounds, and a per-prayer "I've prayed" check-off.

This file is the source of truth for every session. Read it fully before making changes. If something here is ambiguous or conflicts with what you find in library docs, stop and ask rather than guess.

---

## 1. Ground rules for working on this repo

- **Verify, don't assume.** Before using any library/plugin API (Tauri, adhan-js, SQLite plugin, etc.), check its current official docs or source. APIs change; do not code from memory.
- **FOSS first.** Prefer free and open-source dependencies (or at minimum free tiers with clear terms). Flag any dependency that isn't, before adding it. (Approved non-FOSS: Microsoft WebView2 runtime. Approved open data: GeoNames, CC BY.)
- **Target OS: Windows 10** (the user will not upgrade to Windows 11). Everything must work on Windows 10. Do not rely on Windows 11-only features (e.g. the Widgets Board). It should also run on Windows 11 (same APIs), but is only tested on Windows 10.
- **Offline-first.** Prayer times are calculated locally. v1 needs no network at all (location comes from the Windows location service plus a bundled city list — see Section 6).
- **Keep the core pure.** All prayer/reminder logic lives in `packages/core` with no Tauri, DOM, storage or OS imports, so it can be reused by a future phone PWA.
- **Test the core.** Every core function gets unit tests (Vitest). Prayer-window and reminder-state logic must be tested across edge cases (midnight crossover, DST/time zone changes, Fridays, Ramadan, locked PC, sleep/wake, very short windows).
- Work milestone by milestone (Section 12). At the end of each milestone, summarise what was done and what's next.
- **Keep the public GitHub repo up to date:** https://github.com/m-firoz/waqt (MIT). At the end of each milestone (and after any other agreed change), commit and push to `origin main`. Commits use the GitHub private address `102921024+m-firoz@users.noreply.github.com` (set in this repo's git config) — never the personal email. Scan for secrets before pushing.

---

## 2. Stack

| Concern | Choice |
|---|---|
| Desktop shell | **Tauri v2** (Rust backend, WebView2 frontend) |
| UI | **React + TypeScript + Vite** |
| Monorepo | **pnpm workspaces** |
| Prayer calculation | **adhan-js** (`adhan` on npm, MIT) |
| Local DB | **SQLite** via Tauri's official SQL plugin |
| Time zones | **Luxon** (MIT) — confirmed |
| Tests | **Vitest** |
| Installer | Tauri's Windows bundler (NSIS) |

Tauri plugins likely needed (verify each in docs): tray icon (core feature), autostart, single-instance, SQL, window-state (remember pill position), notification (optional Windows toast). Location uses the Windows location API from Rust (verify the exact API/crate at Milestone 9).

---

## 3. Repo layout

```
waqt/
  CLAUDE.md
  packages/
    core/            # pure TS: prayer windows, reminder state machine, settings schema, Hijri
  apps/
    desktop/         # Tauri app: tray, pill, panel, settings, sounds, OS integration
    mobile/          # EMPTY placeholder for the future PWA (v2). Do not build yet.
  assets/
    sounds/          # start/end tones, chime; adhan files supplied by the user
    themes/          # theme packages (see Section 9)
    geo/             # bundled offline city data
```

---

## 4. Prayer times & windows

### Calculation defaults
- Method: **Karachi** (University of Islamic Sciences, Karachi)
- Asr: **Hanafi** madhab
- **Per-prayer ± minute adjustments** (so the user can match the Islamic Foundation Bangladesh timetable exactly)
- All method/madhab options adhan-js supports should be selectable in settings.

### The night and its thirds
- **The night runs from sunset (Maghrib start) to sunrise (Fajr end).** It is divided into three equal thirds.
- Example: sunset 17:15, sunrise 06:15 → night 13h00, each third 4h20 → 1st third ends 21:35, 2nd third ends 01:55, 3rd third ends 06:15 (= sunrise).
- Compute this ourselves in core. (adhan-js `SunnahTimes` uses sunset→next Fajr, which is a different definition — don't use it for this.)

### Prayer windows (each prayer has a start and an end, not just a start)

| Prayer | Window starts | Window ends |
|---|---|---|
| Fajr | Fajr time | Sunrise |
| Dhuhr | Dhuhr time | Asr start |
| Asr | Asr time | **Start of the sunset forbidden band** (e.g. Maghrib 17:00, band 16:45–17:00 → Asr ends 16:45) |
| Maghrib | Maghrib time | Isha start |
| Isha | Isha time | Next Fajr time (with warnings at the end of the 1st and 2nd thirds of the night — see Section 5) |

### Forbidden (makruh/prohibited) prayer times — shown as bands, adjustable minutes
- Around sunrise: from sunrise for **15 min** (default)
- Zawal: **10 min** before Dhuhr (default)
- Before sunset: **15 min** before Maghrib (default)

These are displayed on the schedule and in the pill ("Don't pray now — sunrise"). They do not trigger sounds.

### Gaps between prayers
- When no prayer window is open (e.g. sunrise band end → Dhuhr), there is no current prayer: the pill counts down to the next one, and `state.json` has `current: null`.

### Tahajjud (display only)
- The **last third of the night** is highlighted as the best time for Tahajjud (until Fajr starts).
- **No alerts, no check-off, not logged.**

### Location & time zones
- Every location stores lat, lng, display name and **IANA time zone**.
- Prayer times are calculated for, and displayed in, **the location's time zone** — not blindly the PC clock (the user travels internationally).

---

## 5. Reminder rules (the core behaviour)

Per prayer (Fajr, Dhuhr, Asr, Maghrib, Isha):

1. **Window opens** → play the **start tone** once. Pill switches to its "open" accent state.
   - Start tone setting: `adhan` | `notification` (short sound) | `silent`. Default: `notification`.
2. **20 minutes before the window ends** (adjustable) → play the **end tone** once (must sound clearly different from the start tone). Pill switches to amber "closing" state, e.g. `Asr ends in 20m`.
   - For Asr, "ends" = start of the sunset forbidden band (Section 4). Example: Maghrib 17:00 → amber 16:25–16:45, then `Don't pray now — sunset` 16:45–17:00.
   - **Isha** gets the end tone 20 min before the end of the **1st third** and again 20 min before the end of the **2nd third** of the night. There is no separate "end of 3rd third" warning — that moment is covered by Fajr's own end tone.
3. **Very short window** (shorter than the end-tone lead time): play only the start tone and go straight to the amber state. No end tone.
4. **Sounds allowed:** start tone, end tone, and a **chime** (third distinct sound) for mosque-mode pre-reminders and the Jumu'ah early reminder. Nothing else: no repeating chimes, no snoozes, no full-screen takeover. Reminders stay politely in the corner.
5. **User ticks "prayed"** at any point → cancel any remaining sound for that prayer; log `prayed`.
   - **No time limit on ticking:** any prayer from any past day (yesterday, last week…) can be ticked or unticked from the panel/log view. Only prayers whose window hasn't opened yet can't be ticked.
6. **Window ends without a tick** → **log nothing.** The prayer simply stays blank (not ticked). The user can tick it later; Waqt never writes "missed". Pill moves on to the next prayer.
7. **PC is locked, asleep or hibernating** → no sounds at all. On unlock/wake, show the correct current state silently: never replay past sounds; if the end-tone moment was crossed meanwhile, just show the amber state.
8. Detect lock/unlock via Windows session notifications (WTS) and sleep/wake via power notifications in the Rust side; emit events to the frontend.

**Mosque mode** (off by default): adds a **pre-reminder N minutes before the window opens** (for wudu/travel; default 10, plays the chime) and optional **jamaat offsets** per prayer.

**Jumu'ah mode** (Fridays): Dhuhr is labelled Jumu'ah; optional earlier reminder (default 30 min before, configurable, can be disabled; plays the chime).

**Ramadan mode**: suhoor-ends (Fajr) and iftar (Maghrib) countdowns in pill + panel. Turns on automatically when Hijri month = 9, with a **manual on/off override** so a wrong Hijri date never breaks it.

All reminder logic must be implemented as **pure functions in core** (implemented in Milestone 3):
- `getReminderActions({ now, lastCheckedAt, schedules, settings, prayed, isLocked }) → sounds[]` — what to play now. `lastCheckedAt` is the last check while unlocked/awake (null on startup), so nothing before it is ever replayed; independently, any event more than **2 minutes** old is dropped as stale (sleep/hibernate safety net).
- `getPillState({ now, schedules, settings, prayed, ramadan }) → { mode, label, … }` — pill, tooltip and `state.json` content.
- `prayedSet(events)` reduces the append-only log; `canTick(...)` allows any prayer whose window has opened.
The desktop shell only executes the results (play sound, render pill, write log).

Decisions made while building it:
- Mosque mode: if a jamaat offset is set for a prayer, the pre-reminder chime is N minutes before the **jamaat time**; otherwise before the window opens.
- Ramadan: an open, unticked prayer always shows first. Otherwise the countdown to Maghrib reads `Iftar · h:mm`, the countdown to Fajr reads `Suhoor ends · h:mm`, and in the last third `Tahajjud · suhoor ends in h:mm`.
- If two identical sounds are due at once (e.g. mosque and Jumu'ah chimes), play it once.
- Pill priority: open unticked prayer → forbidden band → Tahajjud (last third, Isha ticked) → countdown to next prayer.

---

## 6. Location

- **Auto-locate (default on): Windows location service** (built into Windows 10; uses Wi-Fi positioning; free; no third-party service). It returns coordinates only → match to the **nearest city in the bundled offline city list** for display name and IANA time zone.
  - Requires the user to allow desktop apps to use location in Windows settings. If it's off or fails, fall back as below.
  - Run on startup and on wake/network change.
  - If the detected city differs from the saved one → switch and show a small notice ("Location updated to Chattogram").
- **Location unavailable:** use the **last saved location** silently (whether it came from auto-locate or manual).
- **First run with no location and no saved location:** prompt the user to pick manually.
- No IP-lookup service in v1.
- **Manual picker:**
  - Quick picks at the top: Bangladesh's 8 divisions — **Dhaka, Chittagong, Rajshahi, Khulna, Sylhet, Rangpur, Barishal, Mymensingh**.
  - Searchable **offline world city list** (GeoNames "cities" dataset, CC BY — include attribution in About). Include lat/lng and IANA time zone. Keep the bundled file reasonably small (e.g. cities15000 subset, trimmed fields).
  - **Custom coordinates** option (with time zone selector).

Implementation notes (Milestone 9):
- Rust `locate` command (`src-tauri/src/location.rs`): WinRT `Geolocator` from the `windows` crate (accepts a reading up to 10 min old, 30 s timeout). Fails cleanly when Windows location or "Let desktop apps access your location" is off. Windows network changes are sent as `waqt://network`.
- City list: `assets/geo/cities.json`, built by `scripts/make-cities.mjs` from GeoNames cities15000 (+ country/region names; ~34,000 places, ~1.9 MB, loaded lazily). A few old names are searchable (Chittagong → Chattogram, Barisal, Bombay…). Attribution in `assets/geo/README.md`.
- Core `geo.ts` (tested): `CityIndex` (nearest, search, find), `resolveDetectedLocation`. The **name and time zone** come from the nearest city, preferring a city of 1M+ people within 20 km (so Gulshan/Mirpur read "Dhaka"); the **coordinates** are the reading's own, rounded to ~1 km. A reading in the same city within 30 km keeps the saved location (no Wi-Fi jitter).
- When: on startup, on wake/unlock, and 15 s after a network change (at most every 2 min). A new city switches silently and the pill shows "Location updated to Chattogram" for 15 s.
- No location yet: the pill says "Finding your location…", no sounds; if auto-locate fails or is off, the panel opens with the picker and the pill says "Choose your location".
- Choosing a place by hand (quick pick, search, custom) **turns auto-locate off** so the choice sticks; "Find now" turns it back on.
- The picker (`src/location/LocationPicker.tsx`) lives in the main window for now and moves into Settings in Milestone 10.

---

## 7. Hijri date

- Calculate with JavaScript's built-in `Intl.DateTimeFormat` using the `islamic-umalqura` calendar (verify WebView2 support).
- **Day offset setting: −2 to +2, default 0**, also adjustable quickly from the tray menu (Bangladesh starts months by local moon sighting, so the user nudges it when needed).
- On the 29th of a Hijri month, the tooltip/panel shows a small hint: "Moon sighting tonight — check the date tomorrow" (all through the 29th, including its evening).
- **The Hijri date moves to the next day at Maghrib** (the Islamic day starts at sunset). So Ramadan mode switches on the evening before the first fast (suhoor countdown that night) and off at Maghrib on the last day.
- Month names come from our own table (e.g. "21 Jumada al-Akhirah 1448"), not ICU, so text is identical in Node and WebView2. The app should call `isHijriSupported()` at startup.
- Shown in tray tooltip and panel header.

---

## 8. UI surfaces (desktop v1)

### Tray icon
- Windows tray icons are small (16×16 at 100% scaling; 20–32 px at higher scaling) — no room for text. Render a **dynamic icon**, style chosen in settings:
  - **Digits:** remaining minutes; above 99 minutes show hours (e.g. `2h`).
  - **Ring:** progress ring toward the next event.
  - Regenerate as time passes.
- **Tooltip:** next prayer + countdown, Hijri date, location.
- **Left-click:** open the schedule panel.
- **Right-click menu:** mark current prayer prayed, show/hide pill, Hijri offset ±, settings, quit.
- Launch on Windows startup (default on).

Implementation notes (Milestone 6):
- Rust creates the tray (id `main`) and sends `waqt://tick` to the frontend every 5 s; a hidden WebView2 window may throttle its own timers and Tauri can't turn that off on Windows, so Rust drives the clock. `src/app/engine.ts` recomputes on each tick; `src/tray/trayController.ts` redraws the icon/tooltip/menu only when they change.
- Icon is drawn on an OffscreenCanvas at 16 px × display scaling and passed as raw RGBA (`Image.new`). Colours are placeholders in `src/tray/drawIcon.ts` until themes (Milestone 11).
- Autostart is only applied in release builds, so the debug exe is never registered with Windows.
- Single-instance is registered first: a second launch brings the running Waqt forward.
- `frontend_log` command: the hidden window reports status/errors to the terminal (`[frontend:…]` lines).

### Pill (floating mini-widget)
- Small, borderless, rounded, **always-on-top** window. Draggable anywhere, on any monitor; **remembers position**.
- Content examples: `Asr · 0:42`, `Asr ends in 18m`, `Don't pray now — sunrise`, `Tahajjud · best time`, `Iftar · 1:12`.
- States: neutral (counting down), open (accent), closing (amber), forbidden band, Tahajjud.
- Click → open panel. Quick "✓ prayed" action available on hover/click.
- Right-click → hide for a while / turn off.

Implementation notes (Milestone 7):
- A second Tauri window (label `pill`): borderless, transparent, always on top, not in the taskbar, and **not focusable**, so it never takes keyboard focus from what the user is typing.
- The main window owns all logic (`src/pill/pillController.ts`) and sends the pill its text/mode over events; the pill (`src/pill/Pill.tsx`) only draws and reports clicks, drags, its content size and menu choices (`src/pill/protocol.ts`).
- Click opens the panel; press-and-move drags. The ✓ button appears when the open prayer can be ticked and brightens on hover.
- Right-click: Hide for 1 hour · Hide until the next prayer · Turn off the pill · Open Waqt. The menu is built in Rust (`show_pill_menu`): a menu owned by a non-focusable window doesn't receive clicks reliably, so the pill is made focusable only while the menu is open.
- The tray item always reflects the pill's real state: "Hide pill" (turns it off) · "Show pill now (hidden until 17:26)" · "Show pill". Temporary hiding lives in the engine and isn't saved; a restart shows the pill again.
- The taskbar is also always-on-top, and clicking it (or its clock) brings it above the pill. Rust re-asserts the pill at the top of the always-on-top group once a second (`keep_pill_on_top`, Win32 `SetWindowPos` with no activate/move/resize), using the same `windows` crate version as Tauri.
- Position is saved as `display.pillPosition` (physical pixels). The pill may sit anywhere on a screen, **taskbars included**, on any monitor. On startup it's restored if still on a connected screen, otherwise it goes to the bottom-right of the main screen above the taskbar. If it grows at a screen edge it's pulled back on screen (`src/pill/placement.ts`, tested).
- Colours/fonts/radii come from CSS variables in `src/theme/tokens.css` (placeholder until Milestone 11).
- **Pill customisation** (after M13), Settings → Pill, with a live preview: colours from the theme (per state) or the user's own background/text (the state then shows as a small dot; none while just counting down); font (theme, Segoe UI, Georgia, Consolas); size (small/medium/large); bold; and an optional soft **blob** drifting inside the pill (own colour). Stored as `display.pillStyle` (validated in core `normalizeSettings`). The pill and the preview share `src/pill/PillFace.tsx`. The blob animates transforms only (GPU, near-zero CPU) and stays still when Windows animations are off (`prefers-reduced-motion`).

### Sounds and lock/sleep (Milestone 8)
- Built-in sounds are our own, generated by `scripts/make-sounds.mjs` into `assets/sounds/` (start = two soft notes going up, end = three warmer notes going down, chime = one small bell). They're baked into the exe. No third-party audio.
- Playback is in Rust (`src-tauri/src/audio.rs`, **rodio** — MIT/Apache; its decoders come from **Symphonia**, MPL-2.0, FOSS — list both in About). The hidden webview isn't used for audio. The device is opened per sound and released when quiet, so it follows the current default output.
- The adhan is the user's own file (`settings.adhanFile`: mp3/wav/ogg/flac/m4a). If none is set or it fails, the normal start tone plays instead.
- Lock/unlock (WTS session notifications) and sleep/wake (`WM_POWERBROADCAST`) come from a hidden top-level window on its own thread (`src-tauri/src/session.rs`), sent to the frontend as `waqt://session` `{locked, asleep}`; `session_state` returns the current state. Locking or sleeping also stops a sound mid-play, and Rust refuses to play while locked/asleep.
- Core `ReminderClock` (`packages/core/src/reminderClock.ts`, tested) holds `lastCheckedAt` and the session state: silent on the first check after startup, while locked/asleep, and on the first check after unlock/wake; ignores late out-of-order checks; recovers if the clock is set back.
- Ticking a prayer stops its sound if it's still playing (e.g. a long adhan).
- Dev aid: `WAQT_SOUND_TEST=1 pnpm dev` plays the three built-in sounds at startup (debug builds only).

### Schedule panel
- Header: a **sky strip** (`src/panel/SunPathHeader.tsx`, model in core `getSunPath`, tested). Day view (Fajr until Isha starts): the sun's arc from sunrise to sunset with the five prayers marked and the sun/moon at the current time. Night view (Isha until Fajr): sunset to sunrise on the moon's arc with Isha, 2nd third, Tahajjud (last third, shaded) and Fajr. Sky colours follow night/dawn/day/dusk via the theme's `--sky-*` tokens.
- Today's prayers with start/end, forbidden bands, night thirds / Tahajjud, current/next highlighted, check-off per prayer (undo allowed), Hijri date, location.

### Log view
- Simple week view (can page back to earlier weeks): per prayer ticked / blank, each cell tickable. Private, no streak gamification, no "missed" wording in v1.

### Settings
Everything configurable: calculation method, madhab, per-prayer adjustments, forbidden band minutes, start tone (adhan/notification/silent), adhan file choice (user-supplied files), end-tone timing, mosque mode, Jumu'ah mode, Ramadan override, Hijri offset, location (auto/manual), **tray icon style (digits/ring)**, **time format (default 24h; 12h option)**, **theme mode (default: follow Windows; light/dark options)**, **visual theme** (see Section 9), autostart, pill on/off.

Language: **English only** for v1 (but keep strings centralised so Bangla can be added later).

Implementation notes (Milestone 10):
- The main window is the panel (`src/panel/`): header (live pill text, Hijri date, Ramadan badge, location, moon-sighting hint) and three tabs — **Today**, **Log**, **Settings**. The tray's "Settings…" opens the Settings tab (`src/panel/nav.ts`); clicking the pill or tray icon opens it as it was.
- Rows and the log grid come from core `panel.ts` (`getTodayRows`, `getLogPage`, tested). Before Fajr, Today also shows last night's Isha ("last night") and Tahajjud.
- Log: 7 days per page, newest first, "Earlier"/"Later" paging with no limit. Any prayer whose window has opened can be ticked or unticked; future ones are disabled. Unticked cells are just blank.
- Settings save as soon as they change; number fields save on Enter or leaving the field and are kept within `LIMITS`. Every change also goes through `normalizeSettings`, so nothing invalid is ever stored.
- Adhan file: chosen with the official dialog plugin (`tauri-plugin-dialog` / `@tauri-apps/plugin-dialog`, pinned to 2.8.x — 2.9.0 was a day old), with Test/Stop/Clear. Built-in sounds have Test buttons.
- Light/dark already works (CSS `color-scheme`; panel tokens use system colours). The theme choice (Calm / 8-bit) is saved now and takes effect in Milestone 11.
- All panel wording is in `src/panel/text.ts`.

---

## 9. Themes ("wrappers")

Visual design is a later pass, but the **architecture must support multiple themes from day one**.

- A theme is a self-contained package in `assets/themes/<name>/` with a `theme.json` manifest:
  - colour tokens for light and dark (CSS variables)
  - fonts (e.g. a pixel font for 8-bit)
  - corner radius / border style tokens
  - tray icon renderer style (e.g. smooth ring vs pixelated digits)
  - optional decorative assets (patterns, frames)
  - optional per-theme start/end tones and chime
- All components use tokens only — **no hard-coded colours, fonts or radii in components**.
- Planned themes:
  1. **Calm** (default): calm Islamic accents — subtle geometric patterns, deep greens / night blues, crescent motif.
  2. **8-bit**: pixel-art style, pixel font, chunky borders, chiptune-style tones.
- For v1, implement the theme system with **placeholder versions** of both themes. Final visuals come in a dedicated design pass.

Implementation notes (Milestone 11):
- Manifest format and checks are in core `theme.ts` (tested): `id` (= folder name), `name`, `tokens.shared/light/dark` (CSS variables; `REQUIRED_THEME_TOKENS` must all be present), `fonts` [{family, file}], `tray` {renderer `smooth`|`pixel`, colours per pill mode}, `sounds` {start, end, chime} (optional; missing ones use the built-in sounds), `credits`. Bad names, values (`; { } < >`) and paths that leave the theme folder are dropped. A token can point at a file in the theme with `url(asset:pattern.svg)`.
- `themeCss(theme, mode)` builds the CSS: @font-face + `:root` variables; "Follow Windows" switches with `prefers-color-scheme`.
- The app bundles every `assets/themes/*/theme.json` and its files at build time (`src/theme/themes.ts`). The main window applies the CSS directly; the pill gets it with its state. The tray uses the theme's colours and renderer (pixel = blocky 3×5 digits / a ring of square lights). Theme sounds are sent to Rust as raw bytes (`play_sound_bytes`).
- **Calm** (redesigned after M13): "desert dusk": warm sand background, dusk-indigo pill, oasis-teal accent, prayer rows as soft cards, no background pattern or glyph. Built-in sounds.
- **8-bit**: Silkscreen pixel font (SIL OFL 1.1, licence in `assets/themes/8bit/fonts/OFL.txt` — credit in About), square corners, 2 px borders, console colours, pixel tray icon, chiptune tones generated by `scripts/make-sounds.mjs`.
- To add a theme: a new folder with a `theme.json` (the desktop test `tests/themes.test.ts` checks every bundled theme is complete and its files exist).

---

## 10. Data & storage (sync-ready, local-only in v1)

Storage is behind a `Storage` interface so a sync-backed adapter can be added in v2 without touching core or UI.

### Schema rules
- IDs are **UUIDs**.
- Every row has `created_at` and `updated_at` in **UTC**.
- Every row has a `device_id` (generated once per install).
- The log is **append-only events**, not mutable status.

### Tables (initial)
- `prayer_events`: `id, device_id, prayer (fajr|dhuhr|asr|maghrib|isha), prayer_date (local date of the prayer, YYYY-MM-DD), type (prayed|unmarked), occurred_at (UTC), created_at, updated_at`
  - `unmarked` lets the user undo a tick; current status = latest event per prayer/date. No event = blank.
- `settings`: single row holding a **versioned JSON document** (`schema_version` + data), with `updated_at`. Settings schema and defaults are defined in `packages/core`, with a migration function per version.
- `locations`: saved/last-used locations (`name, lat, lng, tz, source (auto|manual|custom), last_used_at`).
- `meta`: key/value for internal values (currently just `device_id`).

### Implementation (Milestone 5)
- The `Storage` interface (types only) is in `packages/core/src/storage.ts`. Implementations are in `apps/desktop/src/storage/`: `SqliteStorage` (Tauri SQL plugin) and `MemoryStorage` (tests/previews). Both pass the same contract tests (`apps/desktop/tests/storageContract.ts`); any future sync adapter must pass them too.
- Database file: `%APPDATA%\app.waqt.desktop\waqt.db`.
- Schema changes are numbered steps in `apps/desktop/src/storage/schema.ts`, tracked with `PRAGMA user_version`. Never edit a released step; add a new one.
- SQL uses `$1, $2…` placeholders, numbered in order of first appearance. Desktop tests run the real SQL on Node's built-in `node:sqlite`.

---

## 11. Integration surface: `state.json`

Waqt writes its live state to **`%APPDATA%\Waqt\state.json`** whenever state changes (and at least once a minute). This is the hook for future add-ons (e.g. a Claude Code mod in v1.1). Keep it small and stable:

```json
{
  "version": 1,
  "updatedAt": "2026-12-01T10:15:00Z",
  "location": { "name": "Dhaka", "tz": "Asia/Dhaka" },
  "hijri": "10 Jumada al-Akhirah 1448",
  "current": { "prayer": "asr", "status": "open", "endsAt": "2026-12-01T11:30:00Z", "prayed": false },
  "next": { "prayer": "maghrib", "startsAt": "2026-12-01T11:30:00Z" },
  "forbidden": null,
  "tahajjud": false,
  "label": "Asr ends in 42m"
}
```
`status`: `open | closing`. `current` is `null` between prayers. Write atomically (temp file + rename).

Implementation notes (Milestone 12):
- Content is built by core `buildStateFile` (`packages/core/src/stateFile.ts`, tested); the desktop writes it from `src/app/stateWriter.ts` via the Rust `write_state` command (`state.json.tmp` → rename over `state.json`).
- Written when anything except `updatedAt` changes (checked on every engine update, ~5 s) and at least once a minute.
- `current` is the prayer whose time is running now, **ticked or not** (`prayed` says which); `status` is `closing` from the end-tone moment (for Isha: before the end of the 1st/2nd third). Between prayers (including forbidden bands outside a window) it's `null`.
- Additive fields beyond the example above: `current.name` / `next.name` ("Jumu'ah" on Fridays), `forbidden` = `{kind, endsAt}` or `null`, `ramadan` (bool). `location` is `null` until one is known. Existing fields never change meaning; bump `version` only for a breaking change.

---

## 12. Build order (milestones)

1. **Scaffold** — pnpm monorepo, `packages/core` with Vitest, Tauri v2 + React app in `apps/desktop`, empty `apps/mobile`. App runs and shows a tray icon.
2. **Core: prayer windows** — adhan-js integration, windows (Asr → forbidden band, Isha → Fajr), night thirds, forbidden bands, Tahajjud, adjustments, time zones. Thorough tests.
3. **Core: reminder state machine** — `getReminderActions`, Isha third warnings, short windows, Jumu'ah, Ramadan, mosque mode. Thorough tests.
4. **Core: settings schema + Hijri** — defaults, validation, migrations, Hijri with offset.
5. **Storage** — SQLite via Tauri SQL plugin behind the `Storage` interface; schema in Section 10.
6. **Tray** — dynamic icon (digits/ring), tooltip, menus, autostart, single instance.
7. **Pill** — always-on-top draggable window, states, position memory, quick tick.
8. **Sounds + lock/sleep detection** — start/end tones, chime, adhan option, WTS lock/unlock and sleep/wake in Rust.
9. **Location** — Windows location service + nearest-city lookup, offline fallback, manual picker (8 divisions + world cities + custom).
10. **Panel, log view, settings UI.**
11. **Theme system** — tokens, manifests, placeholder Calm + 8-bit themes, light/dark/follow-Windows.
12. **state.json writer.**
13. **Packaging** — NSIS installer, about page with attributions (GeoNames, adhan-js).

Packaging notes (Milestone 13):
- `pnpm build` → `apps/desktop/src-tauri/target/release/bundle/nsis/Waqt_<version>_x64-setup.exe`. Per-user install (no admin), Start-menu folder "Waqt", English only, WebView2 bootstrapper embedded (installs the runtime only if missing). Not code-signed (signing certificates cost money; flag before buying one), so SmartScreen may warn.
- Tauri's JS packages must be on the same major.minor as the Rust crates or `tauri build` refuses: `@tauri-apps/api` ~2.12 ↔ `tauri` 2.12.x, `plugin-autostart` 2.7 ↔ 2.7.
- App icon: `assets/app-icon.png` — pixel-art palm tree, dunes, moon and stars at dusk, **supplied by the user** (1024×1024, transparent corners) → `pnpm tauri icon ../../assets/app-icon.png` in apps/desktop. (Earlier drawn icons were replaced; never reintroduce a crescent-and-star.) Mobile icon folders are git-ignored.
- About tab (`src/panel/AboutView.tsx`): version, MIT licence, repo, privacy note, credits with licences (adhan-js, Luxon, GeoNames, Tauri, React, rodio, Symphonia MPL-2.0, SQLite, Silkscreen OFL with full licence text, WebView2) and theme credits. Links open via the Rust `open_link` command, which only knows a fixed list of addresses.

---

## 13. Out of scope for v1 (planned later)

- **v1.1:** Claude Code mod in the Claude desktop app's Code tab, reading `state.json`: status line, toast/pop-up notice, and an animated mascot pop-up.
  - Mascot art: **Claude Mascot Pack** from getillustrations.com (free; "commercial and personal use license"; page metadata says "with credit" → credit getillustrations.com in the mod's README/About). Use the supplied SVGs as-is; animate only the whole picture (bob, fade, glow) — never redraw the character.
  - Shortlist: `in-glowing-aura` (prayer opens), `artboard-4cla` (alt. announcement), `thinking-pixel-bubble` (closing warning), `with-success-checkmark` (prayed), `sleeping-soundly` (night/Tahajjud), `baking-steaming-pie` (iftar), `examining-green-globe` / `refresh-sync-pixel` (location updated), `idea-lightbulb-pixel` (idle), `holding-ancient-scroll` (Hijri/date). Avoid angry/crying/error art — no guilt-tripping.
- **v2:** Phone PWA reusing `packages/core`, plus a sync adapter for `Storage` (backend chosen then).
  - **Stats** from the user's own activity and log (requested after v1). Keep to the v1 spirit: private, no guilt — no "missed" wording or streak pressure; details to be decided when v2 starts.
  - **Pill presets**: save several named pill looks (background, text colour, font, bold, blob on/off and colour, size…) and switch between them.
  - **Livelier sky strip** (panel header, `SunPathHeader`): the user finds the current day and night pictures boring and lifeless — redesign them to feel alive (ideas to be agreed then).
  - **More pill fonts** and **more pill decorations** beyond the blob (ideas to be agreed then; same rules: transforms only, still when Windows animations are off).
- **v3:** Server-sent Web Push for iPhone alerts; skip alerts on one device when the prayer is ticked on the other.
- Windows 11 Widgets Board, Rainmeter skin, Bangla localisation.
