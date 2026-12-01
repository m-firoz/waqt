import { useEffect, useState } from "react";
import type { Engine, Snapshot } from "../app/engine";
import { LocationPicker } from "../location/LocationPicker";
import { AboutView } from "./AboutView";
import { LogView } from "./LogView";
import { registerTabSetter, type Tab } from "./nav";
import { SettingsView } from "./SettingsView";
import { SunPathHeader } from "./SunPathHeader";
import { TEXT } from "./text";
import { TodayView } from "./TodayView";
import "./panel.css";

/** The main window: Today (schedule + check-offs), Log (weeks), Settings. */
export function Panel({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const [tab, setTab] = useState<Tab>("today");

  useEffect(() => {
    const pending = registerTabSetter(setTab);
    if (pending) setTab(pending);
  }, []);

  const { hijri } = snap;
  return (
    <div className="panel">
      <header className="panel-head">
        <div className="panel-status">{snap.pill.label}</div>
        <div className="panel-sub">
          {hijri?.date.label ?? ""}
          {snap.ramadan && <span className="panel-badge">{TEXT.today.ramadan}</span>}
          {!snap.locationMissing && <span className="panel-muted"> · {snap.location.name}</span>}
        </div>
        {hijri?.moonSightingHint && <div className="panel-muted panel-small">{TEXT.today.moonHint}</div>}
        {!snap.locationMissing && <SunPathHeader snap={snap} />}
      </header>

      <nav className="panel-tabs" role="tablist">
        {(["today", "log", "settings", "about"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
            {TEXT.tabs[t]}
          </button>
        ))}
      </nav>

      <main className="panel-body" role="tabpanel">
        {snap.locationMissing && tab !== "settings" && tab !== "about" ? (
          <LocationPicker engine={engine} snap={snap} />
        ) : tab === "today" ? (
          <TodayView engine={engine} snap={snap} />
        ) : tab === "about" ? (
          <AboutView />
        ) : tab === "log" ? (
          <LogView engine={engine} snap={snap} />
        ) : (
          <SettingsView engine={engine} snap={snap} />
        )}
      </main>
    </div>
  );
}
