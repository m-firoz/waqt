import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BANGLADESH_QUICK_PICKS, CityIndex, isValidTimeZone, type CityData } from "@waqt/core";
import { describe, expect, it } from "vitest";

// The real bundled list (assets/geo/cities.json), as the app loads it.
const data = JSON.parse(readFileSync(join(__dirname, "../../../assets/geo/cities.json"), "utf8")) as CityData;
const cities = new CityIndex(data);

describe("bundled city list", () => {
  it("has the world's larger places with valid time zones", () => {
    expect(cities.size).toBeGreaterThan(30_000);
    expect(data.zones.every((z) => isValidTimeZone(z))).toBe(true);
  });

  it("has all 8 Bangladesh divisions for the quick picks", () => {
    for (const q of BANGLADESH_QUICK_PICKS) {
      expect(cities.find(q.name, "Bangladesh"), q.label).toMatchObject({ tz: "Asia/Dhaka" });
    }
  });

  it("finds Dhaka as the nearest city to central Dhaka", () => {
    expect(cities.nearest({ lat: 23.7465, lng: 90.3762 })?.city.name).toMatch(/Dhaka|Ramna|Dhanmondi|Lalbagh/);
  });

  it("finds Chattogram by its old name, first", () => {
    expect(cities.search("Chittagong")[0]).toMatchObject({ name: "Chattogram", country: "Bangladesh" });
  });

  it("puts the big city first for a common name", () => {
    expect(cities.search("London")[0]).toMatchObject({ country: "United Kingdom", tz: "Europe/London" });
  });
});
