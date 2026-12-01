import { describe, expect, it } from "vitest";
import { PRAYERS, PRAYER_LABELS, isPrayer } from "./index";

describe("prayer list", () => {
  it("has the five daily prayers in order", () => {
    expect(PRAYERS).toEqual(["fajr", "dhuhr", "asr", "maghrib", "isha"]);
  });

  it("has a label for every prayer", () => {
    for (const p of PRAYERS) expect(PRAYER_LABELS[p]).toBeTruthy();
  });

  it("recognises valid and invalid prayer ids", () => {
    expect(isPrayer("asr")).toBe(true);
    expect(isPrayer("tahajjud")).toBe(false);
    expect(isPrayer("")).toBe(false);
  });
});
