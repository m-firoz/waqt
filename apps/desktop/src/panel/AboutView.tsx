import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { THEMES } from "../theme/themes";
import oflText from "../../../../assets/themes/8bit/fonts/OFL.txt?raw";
import { TEXT } from "./text";

type LinkId = "repo" | "adhan" | "luxon" | "geonames" | "tauri" | "react" | "rodio" | "symphonia" | "silkscreen" | "sqlite" | "webview2";

/** What Waqt is built with and the data it uses, with each licence. */
const CREDITS: { name: string; what: string; licence: string; link: LinkId }[] = [
  { name: "adhan-js", what: "prayer time calculation", licence: "MIT", link: "adhan" },
  { name: "Luxon", what: "dates and time zones", licence: "MIT", link: "luxon" },
  { name: "GeoNames", what: "offline city list (cities15000)", licence: "CC BY 4.0", link: "geonames" },
  { name: "Tauri", what: "desktop app framework", licence: "MIT or Apache-2.0", link: "tauri" },
  { name: "React", what: "user interface", licence: "MIT", link: "react" },
  { name: "rodio", what: "sound playback", licence: "MIT or Apache-2.0", link: "rodio" },
  { name: "Symphonia", what: "audio decoding (source code at the link)", licence: "MPL-2.0", link: "symphonia" },
  { name: "SQLite", what: "local database", licence: "Public domain", link: "sqlite" },
  { name: "Silkscreen font", what: "8-bit theme", licence: "SIL Open Font License 1.1", link: "silkscreen" },
  { name: "Microsoft Edge WebView2", what: "runtime that draws the window (part of Windows)", licence: "Microsoft software licence", link: "webview2" },
];

const open = (id: LinkId) => void invoke("open_link", { id });

export function AboutView() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    void getVersion().then(setVersion);
  }, []);
  const T = TEXT.about;

  return (
    <div className="about">
      <h2>Waqt {version}</h2>
      <p>{T.tagline}</p>
      <p>
        {T.licence}{" "}
        <button type="button" className="about-link" onClick={() => open("repo")}>
          github.com/m-firoz/waqt
        </button>
      </p>
      <p className="panel-muted panel-small">{T.privacy}</p>

      <h3>{T.credits}</h3>
      <ul className="about-credits">
        {CREDITS.map((c) => (
          <li key={c.name}>
            <button type="button" className="about-link" onClick={() => open(c.link)}>
              {c.name}
            </button>{" "}
            — {c.what}. <span className="panel-muted">{c.licence}</span>
          </li>
        ))}
      </ul>
      <p className="panel-small">{T.geonames}</p>
      {THEMES.flatMap((t) => t.credits).map((c) => (
        <p key={c} className="panel-small panel-muted">
          {c}
        </p>
      ))}
      <p className="panel-small panel-muted">{T.ownWork}</p>

      <details className="about-licence">
        <summary>{T.oflTitle}</summary>
        <pre>{oflText}</pre>
      </details>
    </div>
  );
}
