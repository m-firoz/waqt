import { formatClock, getTodayRows, type PanelRow } from "@waqt/core";
import type { Engine, Snapshot } from "../app/engine";
import { TEXT } from "./text";

/** Today's prayers with start–end, forbidden bands, Isha's thirds and Tahajjud; tick/untick. */
export function TodayView({ engine, snap }: { engine: Engine; snap: Snapshot }) {
  const { now, schedules, settings, prayed, location } = snap;
  const { rows } = getTodayRows({ now, schedules, settings: settings.reminders, prayed });
  const clock = (d: Date) => formatClock(d, location.tz, settings.display.timeFormat);

  return (
    <ul className="today">
      {rows.map((r) => (
        <Row key={`${r.type}-${r.start.getTime()}`} row={r} clock={clock} engine={engine} />
      ))}
    </ul>
  );
}

function Row({ row, clock, engine }: { row: PanelRow; clock: (d: Date) => string; engine: Engine }) {
  const span = `${clock(row.start)} – ${clock(row.end)}`;
  const stateTag = row.state === "current" ? TEXT.today.now : row.state === "next" ? TEXT.today.next : null;

  if (row.type !== "prayer") {
    const label = row.type === "forbidden" ? TEXT.today.forbidden(row.kind) : TEXT.today.tahajjud;
    return (
      <li className={`today-row today-${row.type} state-${row.state}`}>
        <div className="today-main">
          <span className="today-name">{label}</span>
          <span className="today-time">{span}</span>
        </div>
      </li>
    );
  }

  const name = row.fromYesterday ? `${row.name} (${TEXT.today.lastNight})` : row.name;
  return (
    <li className={`today-row today-prayer state-${row.state}${row.prayed ? " is-prayed" : ""}`}>
      <div className="today-main">
        <span className="today-name">
          {name}
          {stateTag && <span className="today-tag">{stateTag}</span>}
        </span>
        <span className="today-time">{span}</span>
        {row.thirdEnds && <span className="today-sub">{TEXT.today.thirds(clock(row.thirdEnds[0]), clock(row.thirdEnds[1]))}</span>}
      </div>
      <button
        type="button"
        className="today-tick"
        aria-pressed={row.prayed}
        disabled={!row.canTick}
        title={row.canTick ? (row.prayed ? TEXT.today.untick : TEXT.today.tick) : TEXT.today.notYet}
        onClick={() => void engine.setPrayed(row.prayer, row.prayerDate, !row.prayed)}
      >
        {row.prayed ? `✓ ${TEXT.today.prayed}` : row.canTick ? TEXT.today.tick : TEXT.today.notYet}
      </button>
    </li>
  );
}
