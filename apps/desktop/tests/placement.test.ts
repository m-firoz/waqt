import { describe, expect, it } from "vitest";
import {
  clampIntoWorkArea,
  defaultPillPosition,
  initialPillPosition,
  isUsablePosition,
} from "../src/pill/placement";

// A 1920×1080 laptop screen with a 40px taskbar, and a second 2560×1440 monitor to its left.
const laptop = { x: 0, y: 0, width: 1920, height: 1040 };
const leftMonitor = { x: -2560, y: 0, width: 2560, height: 1400 };
const pill = { width: 200, height: 34 };

describe("pill placement", () => {
  it("defaults to the bottom-right corner above the taskbar", () => {
    expect(defaultPillPosition(laptop, pill, 1)).toEqual({ x: 1920 - 200 - 16, y: 1040 - 34 - 16 });
  });

  it("scales the margin with display scaling", () => {
    expect(defaultPillPosition(laptop, pill, 1.5)).toEqual({ x: 1920 - 200 - 24, y: 1040 - 34 - 24 });
  });

  it("restores a saved position on a second monitor (negative coordinates)", () => {
    const saved = { x: -1200, y: 600 };
    expect(initialPillPosition(saved, pill, [laptop, leftMonitor], { workArea: laptop, scaleFactor: 1 })).toEqual(saved);
  });

  it("falls back to the default corner when that monitor is unplugged", () => {
    const saved = { x: -1200, y: 600 };
    expect(isUsablePosition(saved, pill, [laptop])).toBe(false);
    expect(initialPillPosition(saved, pill, [laptop], { workArea: laptop, scaleFactor: 1 })).toEqual({ x: 1704, y: 990 });
  });

  it("uses the default corner on first run", () => {
    expect(initialPillPosition(null, pill, [laptop], { workArea: laptop, scaleFactor: 1 })).toEqual({ x: 1704, y: 990 });
  });

  it("keeps a position that is partly off the edge, pulled fully back on screen", () => {
    const saved = { x: 1850, y: 500 }; // 70px visible
    expect(isUsablePosition(saved, pill, [laptop])).toBe(true);
    expect(initialPillPosition(saved, pill, [laptop], { workArea: laptop, scaleFactor: 1 })).toEqual({ x: 1720, y: 500 });
  });

  it("treats a sliver on screen as lost", () => {
    expect(isUsablePosition({ x: 1900, y: 500 }, pill, [laptop])).toBe(false); // only 20px across
    expect(isUsablePosition({ x: 500, y: 1030 }, pill, [laptop])).toBe(false); // only 10px tall
  });

  it("pulls the pill left when it grows wider at the right edge", () => {
    expect(clampIntoWorkArea({ x: 1704, y: 990 }, { width: 320, height: 34 }, [laptop])).toEqual({ x: 1600, y: 990 });
  });

  it("clamps onto the monitor the pill is mostly on", () => {
    // Straddling the boundary, mostly on the left monitor.
    expect(clampIntoWorkArea({ x: -150, y: 100 }, pill, [laptop, leftMonitor])).toEqual({ x: -200, y: 100 });
  });
});
