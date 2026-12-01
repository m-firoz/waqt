import { describe, expect, it } from "vitest";
import {
  CityIndex,
  cityLabel,
  distanceKm,
  normalizeName,
  resolveDetectedLocation,
  type CityData,
} from "./index";

// A tiny stand-in for assets/geo/cities.json (same shape), most populous first.
const DATA: CityData = {
  version: 1,
  source: "test",
  countries: ["Bangladesh", "United States", "Brazil", "Türkiye"],
  regions: ["Dhaka Division", "Chittagong", "Illinois", "Massachusetts", "São Paulo", "Istanbul"],
  zones: ["Asia/Dhaka", "America/Chicago", "America/New_York", "America/Sao_Paulo", "Europe/Istanbul"],
  cities: [
    ["Istanbul", "", 41.0138, 28.9497, 3, 5, 4, 15701602],
    ["São Paulo", "Sao Paulo", -23.5475, -46.6361, 2, 4, 3, 12400232],
    ["Dhaka", "", 23.7104, 90.4074, 0, 0, 0, 10356500],
    ["Chattogram", "", 22.3384, 91.8317, 0, 1, 0, 3920222, ["Chittagong"]],
    ["Narayanganj", "", 23.6238, 90.5, 0, 0, 0, 223622],
    ["Springfield", "", 39.8017, -89.6437, 1, 2, 1, 116250],
    ["Springfield", "", 42.1015, -72.5898, 1, 3, 2, 155929],
    ["Tongi", "", 23.8915, 90.4023, 0, 0, 0, 58579],
  ],
};
const cities = new CityIndex(DATA);

describe("distanceKm", () => {
  it("measures Dhaka to Chattogram (~215 km)", () => {
    expect(distanceKm({ lat: 23.7104, lng: 90.4074 }, { lat: 22.3384, lng: 91.8317 })).toBeCloseTo(212, -1);
  });

  it("is zero for the same point", () => {
    expect(distanceKm({ lat: 10, lng: 10 }, { lat: 10, lng: 10 })).toBe(0);
  });
});

describe("normalizeName", () => {
  it("ignores case and accents", () => {
    expect(normalizeName("  São   PAULO ")).toBe("sao paulo");
  });
});

describe("nearest city", () => {
  it("finds the closest city and its time zone", () => {
    const near = cities.nearest({ lat: 23.75, lng: 90.39 }); // central Dhaka
    expect(near?.city).toMatchObject({ name: "Dhaka", tz: "Asia/Dhaka", country: "Bangladesh" });
    expect(near!.km).toBeLessThan(6);
  });

  it("picks the smaller town when it's closer", () => {
    expect(cities.nearest({ lat: 23.89, lng: 90.4 })?.city.name).toBe("Tongi");
  });
});

describe("nearestPlace", () => {
  it("names a reading inside a big city after the city, not the nearer suburb", () => {
    expect(cities.nearest({ lat: 23.88, lng: 90.4 })?.city.name).toBe("Tongi");
    expect(cities.nearestPlace({ lat: 23.88, lng: 90.4 })?.city.name).toBe("Dhaka");
  });

  it("keeps the nearest town when no big city is close", () => {
    expect(cities.nearestPlace({ lat: 39.8, lng: -89.6 })?.city.name).toBe("Springfield");
  });
});

describe("search", () => {
  const names = (q: string) => cities.search(q).map(cityLabel);

  it("finds by the start of a name, ignoring accents and case", () => {
    expect(names("sao")).toEqual(["São Paulo, São Paulo, Brazil"]);
  });

  it("finds a city by its old name", () => {
    expect(names("Chittagong")).toEqual(["Chattogram, Chittagong, Bangladesh"]);
  });

  it("lists exact names first, bigger places first", () => {
    expect(cities.search("dhaka").map((c) => c.name)).toEqual(["Dhaka"]);
    expect(cities.search("n").map((c) => c.name)).toEqual(["Narayanganj"]);
  });

  it("narrows with 'name, place'", () => {
    expect(names("springfield, mass")).toEqual(["Springfield, Massachusetts, United States"]);
    expect(names("springfield")).toHaveLength(2);
  });

  it("matches inside names only for 3+ letters", () => {
    expect(names("ttog")).toEqual(["Chattogram, Chittagong, Bangladesh"]);
    expect(names("ng")).toEqual([]);
  });

  it("returns nothing for an empty query and respects the limit", () => {
    expect(cities.search("  ")).toEqual([]);
    expect(cities.search("s")).toHaveLength(3);
    expect(cities.search("s", 1)).toHaveLength(1);
  });

  it("finds a fixed quick pick by name and country", () => {
    expect(cities.find("Chattogram", "Bangladesh")?.lat).toBe(22.3384);
    expect(cities.find("Chattogram", "Brazil")).toBeNull();
  });
});

describe("resolveDetectedLocation", () => {
  const dhaka = { name: "Dhaka", lat: 23.71, lng: 90.41, tz: "Asia/Dhaka" };

  it("on first run uses the nearest city's name and zone with the reading's coordinates", () => {
    expect(resolveDetectedLocation({ lat: 23.7512, lng: 90.3889 }, cities, null)).toEqual({
      kind: "first",
      location: { name: "Dhaka", lat: 23.75, lng: 90.39, tz: "Asia/Dhaka" },
      city: expect.objectContaining({ name: "Dhaka" }),
    });
  });

  it("keeps the saved place when the reading is in the same city (Wi-Fi jitter)", () => {
    expect(resolveDetectedLocation({ lat: 23.74, lng: 90.43 }, cities, dhaka)).toEqual({ kind: "same" });
  });

  it("switches when the nearest city changes", () => {
    const out = resolveDetectedLocation({ lat: 22.35, lng: 91.82 }, cities, dhaka);
    expect(resolveDetectedLocation({ lat: 23.89, lng: 90.4 }, cities, dhaka)).toEqual({ kind: "same" }); // Tongi is in greater Dhaka
    expect(out).toMatchObject({ kind: "changed", location: { name: "Chattogram", tz: "Asia/Dhaka" } });
  });

  it("switches time zone when travelling abroad", () => {
    const out = resolveDetectedLocation({ lat: 41.02, lng: 28.95 }, cities, dhaka);
    expect(out).toMatchObject({ kind: "changed", location: { name: "Istanbul", tz: "Europe/Istanbul" } });
  });

  it("returns null with no cities", () => {
    const empty = new CityIndex({ ...DATA, cities: [] });
    expect(resolveDetectedLocation({ lat: 0, lng: 0 }, empty, null)).toBeNull();
  });
});
