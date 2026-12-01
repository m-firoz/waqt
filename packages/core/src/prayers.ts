export const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type Prayer = (typeof PRAYERS)[number];

/** Display names (English only for v1; kept central so Bangla can be added later). */
export const PRAYER_LABELS: Record<Prayer, string> = {
  fajr: "Fajr",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

export function isPrayer(value: string): value is Prayer {
  return (PRAYERS as readonly string[]).includes(value);
}
