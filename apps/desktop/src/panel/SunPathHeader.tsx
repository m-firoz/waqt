import { formatClock, getSunPath } from "@waqt/core";
import type { Snapshot } from "../app/engine";

const W = 400;
const H = 124;
const HORIZON = 80;
const AMPLITUDE = 58;
const LABEL_Y = 118;
const SAMPLES = 120;

const px = (x: number) => 10 + x * (W - 20);
const py = (h: number) => HORIZON - h * AMPLITUDE;

/**
 * Today's sky across the top of the panel: the sun's arc from sunrise to sunset, each prayer
 * marked where it falls, and the sun (or moon) where it is now. From Isha until Fajr it shows
 * the night instead (sunset to sunrise), with the last third shaded for Tahajjud. The sky's colour follows the
 * time of day (night, dawn, day, dusk) using the theme's --sky-* tokens.
 */
export function SunPathHeader({ snap }: { snap: Snapshot }) {
  const path = getSunPath({ now: snap.now, schedules: snap.schedules, settings: snap.settings.reminders });
  if (!path) return null;
  const clock = (d: Date) => formatClock(d, snap.location.tz, snap.settings.display.timeFormat);

  const points = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
  const line = (xs: number[]) => xs.map((x, i) => `${i ? "L" : "M"}${px(x).toFixed(1)} ${py(path.heightAt(x)).toFixed(1)}`).join(" ");
  const past = line([...points.filter((x) => x < path.now.x), path.now.x]);
  const future = line([path.now.x, ...points.filter((x) => x > path.now.x)]);
  const sx = px(path.now.x);
  const sy = py(path.now.y);

  return (
    <div className={`sky sky--${path.phase}`} role="img" aria-label={`Sky now: ${path.phase}. ${path.marks.map((m) => `${m.name} ${clock(m.at)}`).join(", ")}`}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" aria-hidden="true">
        {path.band && (
          <rect x={px(path.band.from)} y="0" width={px(path.band.to) - px(path.band.from)} height={HORIZON} className="sky-band" />
        )}
        <rect x="0" y={HORIZON} width={W} height={H - HORIZON} className="sky-ground" />
        <line x1="0" x2={W} y1={HORIZON} y2={HORIZON} className="sky-horizon" />
        <path d={future} className="sky-arc sky-arc--future" />
        <path d={past} className="sky-arc sky-arc--past" />
        {path.marks.map((m) => (
          <g key={m.key} className={`sky-mark sky-mark--${m.state}`}>
            <title>{`${m.name} ${clock(m.at)}`}</title>
            <circle cx={px(m.x)} cy={py(m.y)} r={m.state === "current" || m.state === "next" ? 4.5 : 3.2} />
            <text x={px(m.x)} y={LABEL_Y} textAnchor="middle">
              {m.name}
            </text>
          </g>
        ))}
        {path.now.body === "sun" ? (
          <g className="sky-sun">
            <circle cx={sx} cy={sy} r="17" className="sky-sun-glow" />
            <circle cx={sx} cy={sy} r="9" />
          </g>
        ) : (
          <g className="sky-moon">
            <circle cx={sx} cy={sy} r="14" className="sky-moon-glow" />
            <circle cx={sx} cy={sy} r="8" />
          </g>
        )}
      </svg>
    </div>
  );
}
