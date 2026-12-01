import { useEffect, useState } from "react";
import { hijriFromGregorian, isHijriSupported, PRAYERS, PRAYER_LABELS } from "@waqt/core";
import { loadAndRepairSettings, openStorage } from "./storage";
import "./App.css";

type Status =
  | { state: "loading" }
  | { state: "ready"; deviceId: string; issues: string[]; hijri: string }
  | { state: "error"; message: string };

// Placeholder screen until the real schedule panel (Milestone 10). It proves the app can
// open its database, load settings and compute the Hijri date inside WebView2.
function App() {
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    (async () => {
      try {
        const storage = await openStorage();
        const { settings, issues } = await loadAndRepairSettings(storage);
        const today = new Date().toISOString().slice(0, 10);
        const hijri = isHijriSupported()
          ? hijriFromGregorian(today, settings.hijriOffsetDays).label
          : "Hijri calendar not supported by this WebView";
        setStatus({ state: "ready", deviceId: await storage.deviceId(), issues, hijri });
      } catch (e) {
        setStatus({ state: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, []);

  return (
    <main className="container">
      <h1>Waqt</h1>
      <ul>
        {PRAYERS.map((p) => (
          <li key={p}>{PRAYER_LABELS[p]}</li>
        ))}
      </ul>
      {status.state === "loading" && <p>Opening storage…</p>}
      {status.state === "error" && <p role="alert">Storage error: {status.message}</p>}
      {status.state === "ready" && (
        <p data-testid="storage-status">
          Storage ready · device {status.deviceId.slice(0, 8)} · {status.hijri}
          {status.issues.length > 0 && ` · repaired ${status.issues.length} setting(s)`}
        </p>
      )}
    </main>
  );
}

export default App;
