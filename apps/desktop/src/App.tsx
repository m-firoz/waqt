import { useEffect, useState } from "react";
import type { Engine, Snapshot } from "./app/engine";
import { getEngine } from "./app/engine";
import { syncAutostart } from "./app/autostart";
import { installErrorReporting, log } from "./app/log";
import { Panel } from "./panel/Panel";
import { startPill } from "./pill/pillController";
import { startTray } from "./tray/trayController";
import "./App.css";

let trayStarted = false;
installErrorReporting();

/** The main window. It starts the engine, tray and pill, then shows the panel. */
function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  // Light/dark: follow Windows, or force one. (Full themes arrive in Milestone 11.)
  const themeMode = snap?.settings.display.themeMode ?? "system";
  useEffect(() => {
    document.documentElement.style.colorScheme = themeMode === "system" ? "light dark" : themeMode;
  }, [themeMode]);

  if (error) return <main className="container"><p role="alert">Error: {error}</p></main>;
  if (!snap || !engine) return <main className="container"><p>Starting…</p></main>;
  return <Panel engine={engine} snap={snap} />;
}

export default App;
