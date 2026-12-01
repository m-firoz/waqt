import type { PillStyle, Settings } from "@waqt/core";
import { useEffect, useRef, useState } from "react";
import type { Engine, Snapshot } from "../app/engine";
import { PillFace } from "../pill/PillFace";
import { TEXT } from "./text";

const T = TEXT.pill;

/** The pill's look: theme or own colours, font, size, bold, and the drifting blob. With a live preview. */
export function PillSettings({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const s = snap.settings;
  const ps = s.display.pillStyle;
  const setStyle = (change: Partial<PillStyle>) =>
    void engine.updateSettings((x: Settings) => ({ ...x, display: { ...x.display, pillStyle: { ...x.display.pillStyle, ...change } } }));

  return (
    <section className="settings-section">
      <h3>{T.title}</h3>
      <label className="settings-check">
        <input type="checkbox" checked={s.display.pillEnabled} onChange={(e) => void (e.target.checked ? engine.showPill() : engine.turnOffPill())} />{" "}
        {T.show}
      </label>

      <div className="pill-preview" aria-label={T.preview}>
        <PillFace view={{ label: snap.pill.label, mode: snap.pill.mode }} pillStyle={ps} />
      </div>

      <fieldset className="settings-choice">
        <legend>{T.colours}</legend>
        <label>
          <input type="radio" checked={ps.colors === "theme"} onChange={() => setStyle({ colors: "theme" })} /> {T.themeColours}
        </label>
        <label>
          <input type="radio" checked={ps.colors === "custom"} onChange={() => setStyle({ colors: "custom" })} /> {T.ownColours}
        </label>
      </fieldset>
      {ps.colors === "custom" && (
        <>
          <ColorField label={T.background} value={ps.background} onCommit={(v) => setStyle({ background: v })} />
          <ColorField label={T.text} value={ps.text} onCommit={(v) => setStyle({ text: v })} />
          <p className="panel-muted panel-small">{T.dotHint}</p>
        </>
      )}

      <label className="settings-field">
        <span>{T.font}</span>
        <select value={ps.font} onChange={(e) => setStyle({ font: e.target.value as PillStyle["font"] })}>
          {(Object.keys(T.fonts) as PillStyle["font"][]).map((f) => (
            <option key={f} value={f}>
              {T.fonts[f]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="settings-choice settings-inline">
        <legend>{T.size}</legend>
        {(Object.keys(T.sizes) as PillStyle["size"][]).map((z) => (
          <label key={z}>
            <input type="radio" checked={ps.size === z} onChange={() => setStyle({ size: z })} /> {T.sizes[z]}
          </label>
        ))}
      </fieldset>
      <label className="settings-check">
        <input type="checkbox" checked={ps.bold} onChange={(e) => setStyle({ bold: e.target.checked })} /> {T.bold}
      </label>

      <h4>{T.blobTitle}</h4>
      <label className="settings-check">
        <input type="checkbox" checked={ps.blob} onChange={(e) => setStyle({ blob: e.target.checked })} /> {T.blob}
      </label>
      {ps.blob && <ColorField label={T.blobColour} value={ps.blobColor} onCommit={(v) => setStyle({ blobColor: v })} />}
      <p className="panel-muted panel-small">{T.blobHint}</p>
    </section>
  );
}

/** A colour picker that saves shortly after you stop dragging (not on every tiny change). */
function ColorField({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  const [local, setLocal] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setLocal(value), [value]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <label className="settings-field">
      <span>{label}</span>
      <input
        type="color"
        className="settings-color"
        value={local}
        onChange={(e) => {
          const v = e.target.value;
          setLocal(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => onCommit(v), 250);
        }}
      />
    </label>
  );
}
