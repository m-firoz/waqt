import { CityIndex, type CityData } from "@waqt/core";

let loading: Promise<CityIndex> | null = null;

/**
 * The offline city list (assets/geo/cities.json, GeoNames, ~34,000 places). Loaded on first
 * use, as its own chunk, so it doesn't slow down startup.
 */
export function getCities(): Promise<CityIndex> {
  loading ??= import("../../../../assets/geo/cities.json").then((m) => new CityIndex(m.default as unknown as CityData));
  return loading;
}
