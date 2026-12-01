import { addDays, getLogPage, localDateOf, PRAYERS, type LogDay } from "@waqt/core";
import { useEffect, useState } from "react";
import type { Engine, Snapshot } from "../app/engine";
import { PRAYER_NAMES, TEXT } from "./text";

const DAYS = 7;

/** "Tue 1 Dec" for a YYYY-MM-DD date. */
function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

/** A week at a time (newest first), paging back as far as wanted. Every opened prayer can be ticked. */
export function LogView({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const today = localDateOf(snap.now, snap.location.tz);
  const [weeksBack, setWeeksBack] = useState(0);
  const [days, setDays] = useState<LogDay[] | null>(null);
  const endDate = addDays(today, -weeksBack * DAYS);

  // Reload when the page changes or any tick changes (prayedVersion).
  useEffect(() => {
    let live = true;
    void engine.prayedBetween(addDays(endDate, -(DAYS - 1)), endDate).then((prayed) => {
      if (!live) return;
      setDays(getLogPage({ endDate, days: DAYS, now: new Date(), location: snap.location, calc: snap.settings.calc, prayed }));
    });
    return () => {
      live = false;
    };
  }, [engine, endDate, snap.prayedVersion, snap.location, snap.settings.calc]);

  return (
    <div className="log">
      <div className="log-nav">
        <button type="button" onClick={() => setWeeksBack((w) => w + 1)}>
          {TEXT.log.earlier}
        </button>
        <span>
          {dayLabel(addDays(endDate, -(DAYS - 1)))} – {dayLabel(endDate)}
        </span>
        <button type="button" disabled={weeksBack === 0} onClick={() => setWeeksBack((w) => Math.max(0, w - 1))}>
          {TEXT.log.later}
        </button>
      </div>
      <table className="log-grid">
        <thead>
          <tr>
            <th />
            {PRAYERS.map((p) => (
              <th key={p} scope="col">
                {PRAYER_NAMES[p]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days?.map((d) => (
            <tr key={d.date} className={d.date === today ? "is-today" : ""}>
              <th scope="row">{dayLabel(d.date)}</th>
              {d.cells.map((c) => {
                const label = c.canTick
                  ? c.prayed
                    ? TEXT.log.cellTicked(PRAYER_NAMES[c.prayer], dayLabel(d.date))
                    : TEXT.log.cellBlank(PRAYER_NAMES[c.prayer], dayLabel(d.date))
                  : TEXT.log.cellFuture(PRAYER_NAMES[c.prayer], dayLabel(d.date));
                return (
                  <td key={c.prayer}>
                    <button
                      type="button"
                      className={`log-cell${c.prayed ? " is-prayed" : ""}`}
                      aria-pressed={c.prayed}
                      aria-label={label}
                      title={label}
                      disabled={!c.canTick}
                      onClick={() => void engine.setPrayed(c.prayer, d.date, !c.prayed)}
                    >
                      {c.prayed ? "✓" : ""}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="panel-muted panel-small">{TEXT.log.hint}</p>
    </div>
  );
}
