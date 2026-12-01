import { PRAYERS, PRAYER_LABELS } from "@waqt/core";
import "./App.css";

// Milestone 1 placeholder: proves the desktop app can import @waqt/core.
// The real schedule panel arrives in Milestone 10.
function App() {
  return (
    <main className="container">
      <h1>Waqt</h1>
      <p>Scaffold is running. Prayer times arrive in Milestone 2.</p>
      <ul>
        {PRAYERS.map((p) => (
          <li key={p}>{PRAYER_LABELS[p]}</li>
        ))}
      </ul>
    </main>
  );
}

export default App;
