/**
 * Offline cities: nearest-city lookup (for auto-locate) and search (for the manual picker).
 * The data itself (assets/geo/cities.json, from GeoNames) is loaded by the app and passed in.
 */
import type { PrayerLocation } from "./schedule";

/** [name, asciiName|"", lat, lng, countryIdx, regionIdx|-1, zoneIdx, population, aliases?] */
export type CityRow = [string, string, number, number, number, number, number, number, string[]?];

export interface CityData {
  version: number;
  source: string;
  countries: string[];
  regions: string[];
  zones: string[];
  /** Most populous first. */
  cities: CityRow[];
}

export interface City {
  name: string;
  region?: string;
  country: string;
  lat: number;
  lng: number;
  tz: string;
  population: number;
}

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;
/** A city this big names everything within METRO_KM of it (see CityIndex.nearestPlace). */
export const METRO_POPULATION = 1_000_000;
export const METRO_KM = 20;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Lower-case, accents removed, spaces tidied: "São Paulo" → "sao paulo". */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** "Chattogram, Chittagong, Bangladesh" — for lists where the same name can appear twice. */
export function cityLabel(c: City): string {
  return [c.name, c.region, c.country].filter(Boolean).join(", ");
}

export function cityToLocation(c: City): PrayerLocation {
  return { name: c.name, lat: c.lat, lng: c.lng, tz: c.tz };
}

export class CityIndex {
  private keys: string[][] | null = null;

  constructor(private readonly data: CityData) {}

  get size(): number {
    return this.data.cities.length;
  }

  city(i: number): City {
    const [name, , lat, lng, country, region, zone, population] = this.data.cities[i];
    return {
      name,
      ...(region >= 0 ? { region: this.data.regions[region] } : {}),
      country: this.data.countries[country],
      lat,
      lng,
      tz: this.data.zones[zone],
      population,
    };
  }

  /** The closest city to a point, and how far it is. */
  nearest(p: LatLng): { city: City; km: number } | null {
    let best = -1;
    let bestKm = Infinity;
    // Cheap pre-filter: skip cities more than bestKm away in latitude alone.
    for (let i = 0; i < this.data.cities.length; i++) {
      const row = this.data.cities[i];
      if (Math.abs(row[2] - p.lat) * 111 > bestKm) continue;
      const km = distanceKm(p, { lat: row[2], lng: row[3] });
      if (km < bestKm) {
        bestKm = km;
        best = i;
      }
    }
    return best < 0 ? null : { city: this.city(best), km: bestKm };
  }

  /**
   * The place to name a reading after: the nearest city, unless a big city (METRO_POPULATION+)
   * is within METRO_KM, so a reading in Gulshan or Mirpur says "Dhaka", not the neighbourhood.
   */
  nearestPlace(p: LatLng): { city: City; km: number } | null {
    const near = this.nearest(p);
    if (!near || near.city.population >= METRO_POPULATION) return near;
    let best: { city: City; km: number } | null = null;
    // Cities are sorted by population, so the big ones come first.
    for (let i = 0; i < this.data.cities.length && this.data.cities[i][7] >= METRO_POPULATION; i++) {
      const row = this.data.cities[i];
      const km = distanceKm(p, { lat: row[2], lng: row[3] });
      if (km <= METRO_KM && (!best || km < best.km)) best = { city: this.city(i), km };
    }
    return best ?? near;
  }

  /**
   * Search by name (accents and case ignored; old names like "Chittagong" work too).
   * "name, place" narrows to cities whose region or country starts with "place".
   * Exact names first, then names that start with the query, then words that start with it,
   * then anything containing it; bigger places first within each group.
   */
  search(query: string, limit = 20): City[] {
    const [namePart, placePart] = query.split(",", 2).map(normalizeName);
    if (!namePart) return [];
    const keys = this.searchKeys();
    const groups: number[][] = [[], [], [], []];
    for (let i = 0; i < keys.length; i++) {
      let rank = 4;
      for (const k of keys[i]) {
        if (k === namePart) rank = 0;
        else if (k.startsWith(namePart)) rank = Math.min(rank, 1);
        else if (k.includes(` ${namePart}`) || k.includes(`-${namePart}`)) rank = Math.min(rank, 2);
        else if (namePart.length >= 3 && k.includes(namePart)) rank = Math.min(rank, 3);
        if (rank === 0) break;
      }
      if (rank < 4) groups[rank].push(i);
    }
    const out: City[] = [];
    for (const g of groups) {
      for (const i of g) {
        const c = this.city(i);
        if (placePart && !this.placeMatches(c, placePart)) continue;
        out.push(c);
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  /** Find one city by exact name within a country (for fixed quick picks). */
  find(name: string, country: string): City | null {
    const n = normalizeName(name);
    const keys = this.searchKeys();
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].includes(n)) {
        const c = this.city(i);
        if (c.country === country) return c;
      }
    }
    return null;
  }

  private placeMatches(c: City, place: string): boolean {
    return [c.region, c.country].some((p) => p !== undefined && normalizeName(p).startsWith(place));
  }

  private searchKeys(): string[][] {
    this.keys ??= this.data.cities.map(([name, ascii, , , , , , , aliases]) =>
      [...new Set([name, ascii, ...(aliases ?? [])].filter(Boolean).map(normalizeName))],
    );
    return this.keys;
  }
}

/** Bangladesh's 8 divisions, shown first in the picker (label as the user knows it). */
export const BANGLADESH_QUICK_PICKS: readonly { label: string; name: string }[] = [
  { label: "Dhaka", name: "Dhaka" },
  { label: "Chittagong", name: "Chattogram" },
  { label: "Rajshahi", name: "Rajshahi" },
  { label: "Khulna", name: "Khulna" },
  { label: "Sylhet", name: "Sylhet" },
  { label: "Rangpur", name: "Rangpur" },
  { label: "Barishal", name: "Barishal" },
  { label: "Mymensingh", name: "Mymensingh" },
];

/** Readings closer than this to the saved place, in the same city, keep the saved place. */
export const SAME_PLACE_KM = 30;

export type DetectedOutcome =
  /** Same city as before: keep the saved location unchanged (no jitter from Wi-Fi readings). */
  | { kind: "same" }
  /** Nothing was saved yet: use this. */
  | { kind: "first"; location: PrayerLocation; city: City }
  /** A different city: switch, and tell the user ("Location updated to Chattogram"). */
  | { kind: "changed"; location: PrayerLocation; city: City };

/**
 * What to do with a position from the Windows location service. The name and time zone come
 * from the nearest city; the coordinates are the reading's own (rounded to ~1 km).
 */
export function resolveDetectedLocation(detected: LatLng, cities: CityIndex, saved: PrayerLocation | null): DetectedOutcome | null {
  const near = cities.nearestPlace(detected);
  if (!near) return null;
  const { city } = near;
  if (saved && saved.name === city.name && saved.tz === city.tz && distanceKm(saved, detected) < SAME_PLACE_KM) {
    return { kind: "same" };
  }
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const location: PrayerLocation = { name: city.name, lat: round2(detected.lat), lng: round2(detected.lng), tz: city.tz };
  return saved ? { kind: "changed", location, city } : { kind: "first", location, city };
}
