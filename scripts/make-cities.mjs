// Builds Waqt's offline city list (assets/geo/cities.json) from GeoNames data (CC BY 4.0,
// https://www.geonames.org — credited in assets/geo/README.md and the About page).
//
// 1. Download from https://download.geonames.org/export/dump/ into one folder:
//      cities15000.zip (unzipped to cities15000.txt), admin1CodesASCII.txt, countryInfo.txt
// 2. node scripts/make-cities.mjs <that folder>
//
// Output (compact, ~1–2 MB):
//   { version, source, countries: string[], regions: string[], zones: string[],
//     cities: [name, asciiName|"", lat, lng, countryIdx, regionIdx|-1, zoneIdx, population, aliases?][] }

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) {
  console.error("usage: node scripts/make-cities.mjs <geonames folder>");
  process.exit(1);
}
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "geo", "cities.json");

const lines = (file) =>
  readFileSync(join(src, file), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.replace(/\r$/, "").split("\t"));

const countryName = new Map(lines("countryInfo.txt").map((c) => [c[0], c[4]]));
const regionName = new Map(lines("admin1CodesASCII.txt").map((a) => [a[0], a[1]]));

// Old or common English names people may search for, which GeoNames doesn't use as the main name.
const ALIASES = {
  1205733: ["Chittagong"], // Chattogram
  1336137: ["Barisal"], // Barishal
  1336140: ["Jashore"], // GeoNames: Jessore
  1185186: ["Cumilla"], // GeoNames: Comilla
  1337233: ["Bogra"], // Bogura
  1275339: ["Bombay"], // Mumbai
  1275004: ["Calcutta"], // Kolkata
  1264527: ["Madras"], // Chennai
  1277333: ["Bangalore"], // Bengaluru
};

const index = (list, map) => (value) => {
  if (!map.has(value)) {
    map.set(value, list.length);
    list.push(value);
  }
  return map.get(value);
};
const countries = [];
const regions = [];
const zones = [];
const countryIdx = index(countries, new Map());
const regionIdx = index(regions, new Map());
const zoneIdx = index(zones, new Map());
const round = (n) => Math.round(n * 1e4) / 1e4;

const cities = [];
for (const c of lines("cities15000.txt")) {
  const [id, name, ascii, , lat, lng, , , cc, , admin1, , , , pop, , , tz] = c;
  if (!tz) continue;
  const region = regionName.get(`${cc}.${admin1}`);
  const row = [
    name,
    ascii !== name ? ascii : "",
    round(Number(lat)),
    round(Number(lng)),
    countryIdx(countryName.get(cc) ?? cc),
    region ? regionIdx(region) : -1,
    zoneIdx(tz),
    Number(pop) || 0,
  ];
  if (ALIASES[id]) row.push(ALIASES[id]);
  cities.push(row);
}
cities.sort((a, b) => b[7] - a[7]); // most populous first: search ties go to the bigger place

const data = { version: 1, source: "GeoNames cities15000 (CC BY 4.0)", countries, regions, zones, cities };
writeFileSync(OUT, JSON.stringify(data));
console.log(`wrote ${cities.length} cities to ${OUT}`);
