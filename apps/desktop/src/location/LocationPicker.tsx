import {
  BANGLADESH_QUICK_PICKS,
  cityLabel,
  cityToLocation,
  isValidTimeZone,
  type City,
  type CityIndex,
} from "@waqt/core";
import { useEffect, useMemo, useState } from "react";
import { getCities } from "../app/cities";
import type { Engine, Snapshot } from "../app/engine";
import "./location.css";

const ALL_ZONES: string[] = (() => {
  try {
    // Intl.supportedValuesOf is in WebView2 (Chromium 99+); this TS lib version lacks its type.
    return (Intl as unknown as { supportedValuesOf(key: "timeZone"): string[] }).supportedValuesOf("timeZone");
  } catch {
    return [];
  }
})();

/**
 * Location: where Waqt calculates for. Auto-locate on/off, Bangladesh's 8 divisions, a search
 * of the offline world city list, and custom coordinates. (Becomes part of Settings in M10.)
 */
export function LocationPicker({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const [cities, setCities] = useState<CityIndex | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const auto = snap.settings.location.autoLocate;

  useEffect(() => {
    void getCities().then(setCities);
  }, []);

  const results = useMemo(() => (cities && query.trim() ? cities.search(query, 12) : []), [cities, query]);

  const choose = async (city: City) => {
    await engine.chooseLocation(cityToLocation(city), "manual");
    setQuery("");
  };

  const findNow = async () => {
    setBusy(true);
    try {
      await engine.setAutoLocate(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="loc" aria-labelledby="loc-title">
      <h2 id="loc-title">Location</h2>

      {snap.locationPrompt && (
        <p className="loc-prompt" role="status">
          Waqt couldn't find your location. Choose it below. To find it automatically, turn on
          <em> Location</em> and <em>Let desktop apps access your location</em> in Windows Settings → Privacy → Location.
        </p>
      )}

      {!snap.locationMissing && (
        <p className="loc-current">
          <strong>{snap.location.name}</strong> <span className="loc-muted">· {snap.location.tz}</span>
        </p>
      )}

      <div className="loc-auto">
        <label>
          <input type="checkbox" checked={auto} onChange={(e) => void engine.setAutoLocate(e.target.checked)} /> Find my location
          automatically
        </label>
        <button type="button" onClick={() => void findNow()} disabled={busy}>
          {busy ? "Looking…" : "Find now"}
        </button>
      </div>
      <p className="loc-muted loc-small">Uses the Windows location service. Choosing a place below turns this off.</p>

      <h3>Bangladesh</h3>
      <div className="loc-quick">
        {BANGLADESH_QUICK_PICKS.map((q) => {
          const city = cities?.find(q.name, "Bangladesh");
          return (
            <button key={q.name} type="button" disabled={!city} onClick={() => city && void choose(city)}>
              {q.label}
            </button>
          );
        })}
      </div>

      <h3>
        <label htmlFor="loc-search">Search world cities</label>
      </h3>
      <input
        id="loc-search"
        type="search"
        placeholder={cities ? "e.g. Istanbul, or Springfield, Illinois" : "Loading cities…"}
        value={query}
        disabled={!cities}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
      />
      {query.trim() && (
        <ul className="loc-results">
          {results.length === 0 && <li className="loc-muted">No matching city</li>}
          {results.map((c, i) => (
            <li key={`${cityLabel(c)}-${i}`}>
              <button type="button" onClick={() => void choose(c)}>
                {cityLabel(c)} <span className="loc-muted">· {c.tz}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <details className="loc-custom">
        <summary>Custom coordinates</summary>
        <CustomForm engine={engine} cities={cities} />
      </details>
      <p className="loc-muted loc-small">City data © GeoNames (CC BY 4.0).</p>
    </section>
  );
}

function CustomForm({ engine, cities }: { engine: Engine; cities: CityIndex | null }) {
  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [tz, setTz] = useState("");
  const [error, setError] = useState<string | null>(null);

  const latN = Number(lat);
  const lngN = Number(lng);
  const coordsOk = lat.trim() !== "" && lng.trim() !== "" && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180;
  // Suggest the time zone of the nearest city, until the user picks one themselves.
  const suggested = useMemo(() => (coordsOk && cities ? cities.nearest({ lat: latN, lng: lngN }) : null), [coordsOk, cities, latN, lngN]);
  const zone = tz || suggested?.city.tz || "";

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coordsOk) return setError("Latitude must be between −90 and 90, longitude between −180 and 180.");
    if (!isValidTimeZone(zone)) return setError("Choose a time zone.");
    const label = name.trim() || (suggested ? `Near ${suggested.city.name}` : `${latN.toFixed(2)}, ${lngN.toFixed(2)}`);
    setError(null);
    await engine.chooseLocation({ name: label, lat: latN, lng: lngN, tz: zone }, "custom");
  };

  return (
    <form onSubmit={(e) => void save(e)}>
      <label>
        Name <input value={name} onChange={(e) => setName(e.target.value)} placeholder={suggested ? `Near ${suggested.city.name}` : "Optional"} />
      </label>
      <label>
        Latitude <input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="23.81" />
      </label>
      <label>
        Longitude <input inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="90.41" />
      </label>
      <label>
        Time zone
        <select value={zone} onChange={(e) => setTz(e.target.value)}>
          <option value="">Choose…</option>
          {ALL_ZONES.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit">Use these coordinates</button>
    </form>
  );
}
