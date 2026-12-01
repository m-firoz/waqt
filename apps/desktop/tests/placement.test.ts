import { describe, expect, it } from "vitest";
import {
  clampOntoScreen,
  defaultPillPosition,
  initialPillPosition,
  isUsablePosition,
} from "../src/pill/placement";

// A 1920×1080 laptop screen whose taskbar takes the bottom 40px, and a 2560×1440 monitor to its
// left with its own 40px taskbar. `screens` are whole monitors; work areas exclude taskbars.
const laptop = { x: 0, y: 0, width: 1920, height: 1080 };
const laptopWorkArea = { x: 0, y: 0, width: 1920, height: 1040 };
const leftMonitor = { x: -2560, y: 0, width: 2560, height: 1440 };
const screens = [laptop, leftMonitor];
const primary = { workArea: laptopWorkArea, scaleFactor: 1 };
const pill = { width: 200, height: 34 };

describe("pill placement", () => {
  it("defaults to the bottom-right corner above the taskbar", () => {
    expect(defaultPillPosition(laptopWorkArea, pill, 1)).toEqual({ x: 1920 - 200 - 16, y: 1040 - 34 - 16 });
  });

  it("scales the margin with display scaling", () => {
    expect(defaultPillPosition(laptopWorkArea, pill, 1.5)).toEqual({ x: 1920 - 200 - 24, y: 1040 - 34 - 24 });
  });

  it("uses the default corner on first run", () => {
    expect(initialPillPosition(null, pill, [laptop], primary)).toEqual({ x: 1704, y: 990 });
  });

  it("restores a saved position on a second monitor (negative coordinates)", () => {
    const saved = { x: -1200, y: 600 };
    expect(initialPillPosition(saved, pill, screens, primary)).toEqual(saved);
  });

  it("falls back to the default corner when that monitor is unplugged", () => {
    const saved = { x: -1200, y: 600 };
    expect(isUsablePosition(saved, pill, [laptop])).toBe(false);
    expect(initialPillPosition(saved, pill, [laptop], primary)).toEqual({ x: 1704, y: 990 });
  });

  it("keeps a pill parked on a taskbar — on either monitor", () => {
    const onLaptopTaskbar = { x: 1500, y: 1043 };
    const onLeftTaskbar = { x: -900, y: 1403 };
    expect(initialPillPosition(onLaptopTaskbar, pill, screens, primary)).toEqual(onLaptopTaskbar);
    expect(initialPillPosition(onLeftTaskbar, pill, screens, primary)).toEqual(onLeftTaskbar);
    // …and resizing (e.g. when the second monitor's scaling re-measures the pill) doesn't push it up.
    expect(clampOntoScreen(onLeftTaskbar, { width: 260, height: 34 }, screens)).toEqual(onLeftTaskbar);
  });

  it("keeps a position that is partly off the edge, pulled fully back on screen", () => {
    const saved = { x: 1850, y: 500 }; // 70px visible
    expect(isUsablePosition(saved, pill, [laptop])).toBe(true);
    expect(initialPillPosition(saved, pill, [laptop], primary)).toEqual({ x: 1720, y: 500 });
  });

  it("treats a sliver on screen as lost", () => {
    expect(isUsablePosition({ x: 1900, y: 500 }, pill, [laptop])).toBe(false); // only 20px across
    expect(isUsablePosition({ x: 500, y: 1070 }, pill, [laptop])).toBe(false); // only 10px tall
  });

  it("pulls the pill left when it grows wider at the right edge", () => {
    expect(clampOntoScreen({ x: 1704, y: 990 }, { width: 320, height: 34 }, [laptop])).toEqual({ x: 1600, y: 990 });
  });

  it("clamps onto the monitor the pill is mostly on", () => {
    // Straddling the boundary, mostly on the left monitor.
    expect(clampOntoScreen({ x: -150, y: 100 }, pill, screens)).toEqual({ x: -200, y: 100 });
  });
});
