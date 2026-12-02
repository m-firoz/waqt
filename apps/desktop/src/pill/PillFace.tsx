import type { PillStyle } from "@waqt/core";
import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from "react";
import type { PillView } from "./protocol";
import "./pill.css";

const FONTS: Record<Exclude<PillStyle["font"], "theme">, string> = {
  segoe: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  georgia: "Georgia, serif",
  consolas: '"Cascadia Mono", Consolas, monospace',
};
const SIZES: Record<PillStyle["size"], { font: number; height: number }> = {
  small: { font: 12, height: 28 },
  medium: { font: 13, height: 34 },
  large: { font: 15, height: 40 },
};

/**
 * How the pill looks, used by the real pill window and by the preview in Settings.
 * Colours come from the theme per state, or from the user's own colours (then the state shows
 * as a small dot). Optional: a soft blob drifting slowly behind the text.
 */
export function PillFace({
  view,
  pillStyle,
  tick,
  innerRef,
  ...rest
}: {
  view: Pick<PillView, "label" | "mode">;
  pillStyle: PillStyle;
  tick?: ReactNode;
  innerRef?: Ref<HTMLDivElement>;
} & HTMLAttributes<HTMLDivElement>) {
  const custom = pillStyle.colors === "custom";
  const size = SIZES[pillStyle.size];
  const style: CSSProperties & Record<`--${string}`, string> = {
    "--pill-height": `${size.height}px`,
    fontSize: `${size.font}px`,
    fontWeight: pillStyle.bold ? 600 : 400,
    ...(pillStyle.font !== "theme" ? { fontFamily: FONTS[pillStyle.font] } : {}),
    ...(custom ? { "--pill-bg": pillStyle.background, "--pill-fg": pillStyle.text } : {}),
    ...(pillStyle.blob ? { "--blob-color": pillStyle.blobColor } : {}),
  };
  return (
    <div ref={innerRef} className={`pill pill--${view.mode}${custom ? " pill--custom" : ""}`} style={style} {...rest}>
      {pillStyle.blob && (
        <span className="pill__blob-x" aria-hidden="true">
          <span className="pill__blob-y">
            <span className="pill__blob" />
          </span>
        </span>
      )}
      {/* Only states worth noticing get a dot; a plain countdown (e.g. after ticking) has none. */}
      {custom && view.mode !== "neutral" && <span className={`pill__dot pill__dot--${view.mode}`} aria-hidden="true" />}
      <span className="pill__label">{view.label}</span>
      {tick}
    </div>
  );
}
