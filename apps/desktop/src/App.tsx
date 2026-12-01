import { useEffect, useState } from "react";
import type { Engine, Snapshot } from "./app/engine";
import { getEngine } from "./app/engine";
import { syncAutostart } from "./app/autostart";
import { installErrorReporting, log } from "./app/log";
import { LocationPicker } from "./location/LocationPicker";
import { startPill } from "./pill/pillController";
import { startTray } from "./tray/trayController";
import "./App.css";

let trayStarted = false;
installErrorReporting();

// Placeholder panel until Milestone 10. It starts the engine and the tray, and shows the
// live state so the logic can be checked by eye.
function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autostart, setAutostart] = useState<string>("");

  useEffect(() => {
    let unsubscribe = () => {};
    getEngine()
      .then(async (engine) => {
        setEngine(engine);
        unsubscribe = engine.subscribe(setSnap);
        if (!trayStarted) {
          trayStarted = true;
          await startTray(engine);
          await startPill(engine);
          const auto = await syncAutostart(engine.snapshot!.settings.system.autostart);
          setAutostart(auto);
          const s = engine.snapshot!;
          log("info", `ready: pill="${s.pill.label}" mode=${s.pill.mode} hijri="${s.hijri?.date.label}" autostart=${auto}`);
        }
      })
      .catch((e) => {
        const message = e instanceof Error ? e.message : String(e);
        log("error", `startup failed: ${message}`);
        setError(message);
      });
    return () => unsubscribe();
  }, []);

  if (error) return <main className="container"><p role="alert">Error: {error}</p></main>;
  if (!snap || !engine) return <main className="container"><p>Starting…</p></main>;

  return (
    <main className="container">
      <h1>Waqt</h1>
      <p data-testid="pill-label"><strong>{snap.pill.label}</strong> ({snap.pill.mode})</p>
      <p>{snap.hijri?.date.label ?? "Hijri date unavailable"} · {snap.location.name}</p>
      <p>Autostart: {autostart || "…"}</p>
      <LocationPicker engine={engine} snap={snap} />
    </main>
  );
}

export default App;
