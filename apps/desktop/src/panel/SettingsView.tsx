import { open } from "@tauri-apps/plugin-dialog";
import {
  CALCULATION_METHODS,
  LIMITS,
  PRAYERS,
  type CalculationMethodId,
  type ForbiddenKind,
  type Settings,
  type TimeAdjustments,
} from "@waqt/core";
import { useEffect, useState, type ReactNode } from "react";
import { syncAutostart } from "../app/autostart";
import type { Engine, Snapshot } from "../app/engine";
import { log } from "../app/log";
import { playSound, stopSound } from "../app/sounds";
import { LocationPicker } from "../location/LocationPicker";
import { THEMES } from "../theme/themes";
import { PRAYER_NAMES, TEXT } from "./text";

const T = TEXT.settings;
const AUDIO_EXTENSIONS = ["mp3", "wav", "ogg", "flac", "m4a"];
const ADJUSTABLE: (keyof TimeAdjustments)[] = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"];

/** Every setting, saved as soon as it changes. */
export function SettingsView({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const s = snap.settings;
  const set = (change: (s: Settings) => Settings) => void engine.updateSettings(change);

  return (
    <div className="settings">
      <Section title={T.prayerTimes}>
        <Field label={T.method}>
          <select value={s.calc.method} onChange={(e) => set((x) => ({ ...x, calc: { ...x.calc, method: e.target.value as CalculationMethodId } }))}>
            {CALCULATION_METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Choice
          label={T.madhab}
          value={s.calc.madhab}
          options={T.madhabs}
          onChange={(v) => set((x) => ({ ...x, calc: { ...x.calc, madhab: v } }))}
        />
        <Field label={T.highLat}>
          <Select value={s.calc.highLatitudeRule} options={T.highLatRules} onChange={(v) => set((x) => ({ ...x, calc: { ...x.calc, highLatitudeRule: v } }))} />
        </Field>
        <h4>{T.adjustments}</h4>
        <p className="panel-muted panel-small">{T.adjustmentsHint}</p>
        <div className="settings-grid">
          {ADJUSTABLE.map((k) => (
            <Field key={k} label={k === "sunrise" ? T.sunrise : PRAYER_NAMES[k]}>
              <NumberInput
                value={s.calc.adjustments[k]}
                {...LIMITS.adjustmentMinutes}
                signed
                onCommit={(n) => set((x) => ({ ...x, calc: { ...x.calc, adjustments: { ...x.calc.adjustments, [k]: n } } }))}
              />
            </Field>
          ))}
        </div>
        <h4>{T.forbidden}</h4>
        <div className="settings-grid">
          {(["sunrise", "zawal", "sunset"] as ForbiddenKind[]).map((k) => (
            <Field key={k} label={T.forbiddenBands[k]}>
              <NumberInput
                value={s.calc.forbiddenMinutes[k]}
                {...LIMITS.forbiddenMinutes}
                onCommit={(n) => set((x) => ({ ...x, calc: { ...x.calc, forbiddenMinutes: { ...x.calc.forbiddenMinutes, [k]: n } } }))}
              />
            </Field>
          ))}
        </div>
      </Section>

      <Section title={T.reminders}>
        <Field label={T.startTone}>
          <Select value={s.reminders.startTone} options={T.startTones} onChange={(v) => set((x) => ({ ...x, reminders: { ...x.reminders, startTone: v } }))} />
        </Field>
        {s.reminders.startTone === "adhan" && <AdhanFile file={s.adhanFile} onChange={(f) => set((x) => ({ ...x, adhanFile: f }))} />}
        <Field label={T.endWarning}>
          <NumberInput
            value={s.reminders.endWarningMinutes}
            {...LIMITS.endWarningMinutes}
            onCommit={(n) => set((x) => ({ ...x, reminders: { ...x.reminders, endWarningMinutes: n } }))}
          />
        </Field>
        <Field label={T.testSounds}>
          <span className="settings-buttons">
            {(["start", "end", "chime"] as const).map((k) => (
              <button key={k} type="button" onClick={() => void playSound(k === "start" ? "notification" : k, null, s.display.theme)}>
                {T.soundNames[k]}
              </button>
            ))}
          </span>
        </Field>

        <h4>{T.mosque}</h4>
        <Check
          label={T.mosqueOn}
          checked={s.reminders.mosqueMode.enabled}
          onChange={(on) => set((x) => ({ ...x, reminders: { ...x.reminders, mosqueMode: { ...x.reminders.mosqueMode, enabled: on } } }))}
        />
        {s.reminders.mosqueMode.enabled && (
          <>
            <Field label={T.preReminder}>
              <NumberInput
                value={s.reminders.mosqueMode.preReminderMinutes}
                {...LIMITS.preReminderMinutes}
                onCommit={(n) => set((x) => ({ ...x, reminders: { ...x.reminders, mosqueMode: { ...x.reminders.mosqueMode, preReminderMinutes: n } } }))}
              />
            </Field>
            <p className="panel-small">{T.jamaat}</p>
            <div className="settings-grid">
              {PRAYERS.map((p) => (
                <Field key={p} label={PRAYER_NAMES[p]}>
                  <NumberInput
                    value={s.reminders.mosqueMode.jamaatOffsets[p]}
                    {...LIMITS.jamaatOffsetMinutes}
                    onCommit={(n) =>
                      set((x) => ({
                        ...x,
                        reminders: { ...x.reminders, mosqueMode: { ...x.reminders.mosqueMode, jamaatOffsets: { ...x.reminders.mosqueMode.jamaatOffsets, [p]: n } } },
                      }))
                    }
                  />
                </Field>
              ))}
            </div>
          </>
        )}

        <h4>{T.jumuah}</h4>
        <Check
          label={T.jumuahOn}
          checked={s.reminders.jumuah.enabled}
          onChange={(on) => set((x) => ({ ...x, reminders: { ...x.reminders, jumuah: { ...x.reminders.jumuah, enabled: on } } }))}
        />
        {s.reminders.jumuah.enabled && (
          <>
            <Check
              label={T.jumuahEarly}
              checked={s.reminders.jumuah.earlyReminder}
              onChange={(on) => set((x) => ({ ...x, reminders: { ...x.reminders, jumuah: { ...x.reminders.jumuah, earlyReminder: on } } }))}
            />
            {s.reminders.jumuah.earlyReminder && (
              <Field label={T.jumuahMinutes}>
                <NumberInput
                  value={s.reminders.jumuah.earlyReminderMinutes}
                  {...LIMITS.jumuahReminderMinutes}
                  onCommit={(n) => set((x) => ({ ...x, reminders: { ...x.reminders, jumuah: { ...x.reminders.jumuah, earlyReminderMinutes: n } } }))}
                />
              </Field>
            )}
          </>
        )}
      </Section>

      <Section title={T.calendar}>
        <Field label={T.hijriOffset}>
          <NumberInput value={s.hijriOffsetDays} {...LIMITS.hijriOffsetDays} signed onCommit={(n) => set((x) => ({ ...x, hijriOffsetDays: n }))} />
        </Field>
        <Choice label={T.ramadan} value={s.ramadanMode} options={T.ramadanModes} onChange={(v) => set((x) => ({ ...x, ramadanMode: v }))} />
      </Section>

      <div className="settings-section">
        <LocationPicker engine={engine} snap={snap} />
      </div>

      <Section title={T.display}>
        <Choice label={T.timeFormat} value={s.display.timeFormat} options={T.timeFormats} onChange={(v) => set((x) => ({ ...x, display: { ...x.display, timeFormat: v } }))} />
        <Choice label={T.themeMode} value={s.display.themeMode} options={T.themeModes} onChange={(v) => set((x) => ({ ...x, display: { ...x.display, themeMode: v } }))} />
        <Field label={T.theme}>
          <select value={s.display.theme} onChange={(e) => set((x) => ({ ...x, display: { ...x.display, theme: e.target.value } }))}>
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Choice
          label={T.trayIcon}
          value={s.display.trayIconStyle}
          options={T.trayIcons}
          onChange={(v) => set((x) => ({ ...x, display: { ...x.display, trayIconStyle: v } }))}
        />
        <Check label={T.pill} checked={s.display.pillEnabled} onChange={(on) => void (on ? engine.showPill() : engine.turnOffPill())} />
      </Section>

      <Section title={T.system}>
        <Check
          label={T.autostart}
          checked={s.system.autostart}
          onChange={(on) => {
            set((x) => ({ ...x, system: { ...x.system, autostart: on } }));
            void syncAutostart(on).then((r) => log("info", `autostart ${on ? "on" : "off"}: ${r}`));
          }}
        />
        {!import.meta.env.PROD && <p className="panel-muted panel-small">{T.autostartDev}</p>}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="settings-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="settings-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

function Select<V extends string>({ value, options, onChange }: { value: V; options: Record<V, string>; onChange: (v: V) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as V)}>
      {(Object.keys(options) as V[]).map((k) => (
        <option key={k} value={k}>
          {options[k]}
        </option>
      ))}
    </select>
  );
}

function Choice<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: Record<V, string>; onChange: (v: V) => void }) {
  return (
    <fieldset className="settings-choice">
      <legend>{label}</legend>
      {(Object.keys(options) as V[]).map((k) => (
        <label key={k}>
          <input type="radio" checked={value === k} onChange={() => onChange(k)} /> {options[k]}
        </label>
      ))}
    </fieldset>
  );
}

/** Whole minutes/days. Saves on Enter or leaving the field, kept within its limits. */
function NumberInput({ value, min, max, signed, onCommit }: { value: number; min: number; max: number; signed?: boolean; onCommit: (n: number) => void }) {
  const show = (n: number) => (signed && n > 0 ? `+${n}` : String(n));
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = () => {
    const n = Math.round(Number(text.replace("−", "-")));
    if (!Number.isFinite(n)) return setText(show(value));
    const clamped = Math.min(max, Math.max(min, n));
    setText(show(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      className="settings-number"
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      aria-description={`${min} to ${max}`}
    />
  );
}

function AdhanFile({ file, onChange }: { file: string | null; onChange: (f: string | null) => void }) {
  const choose = async () => {
    const picked = await open({ multiple: false, directory: false, filters: [{ name: "Audio", extensions: AUDIO_EXTENSIONS }] });
    if (typeof picked === "string") onChange(picked);
  };
  const name = file ? file.split(/[\\/]/).pop() : null;
  return (
    <div className="settings-field">
      <span>{T.adhanFile}</span>
      <span className="settings-adhan">
        <span className={name ? "" : "panel-muted"} title={file ?? undefined}>
          {name ?? T.noAdhanFile}
        </span>
        <span className="settings-buttons">
          <button type="button" onClick={() => void choose()}>
            {T.choose}
          </button>
          {file && (
            <>
              <button type="button" onClick={() => void playSound("adhan", file, "calm")}>
                {T.test}
              </button>
              <button type="button" onClick={() => void stopSound()}>
                {T.stop}
              </button>
              <button type="button" onClick={() => onChange(null)}>
                {T.clear}
              </button>
            </>
          )}
        </span>
      </span>
    </div>
  );
}
