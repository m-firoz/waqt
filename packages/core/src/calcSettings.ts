/**
 * Calculation settings used to build a day's schedule.
 * (The full versioned settings document, validation and migrations arrive in Milestone 4;
 * this is the subset prayer-time calculation needs.)
 */

/** Calculation methods supported by adhan-js 4.4.6 (excluding "Other", which needs custom angles). */
export const CALCULATION_METHODS = [
  { id: "Karachi", label: "University of Islamic Sciences, Karachi" },
  { id: "MuslimWorldLeague", label: "Muslim World League" },
  { id: "Egyptian", label: "Egyptian General Authority of Survey" },
  { id: "UmmAlQura", label: "Umm al-Qura University, Makkah" },
  { id: "Dubai", label: "Dubai" },
  { id: "MoonsightingCommittee", label: "Moonsighting Committee" },
  { id: "NorthAmerica", label: "ISNA (North America)" },
  { id: "Kuwait", label: "Kuwait" },
  { id: "Qatar", label: "Qatar" },
  { id: "Singapore", label: "Singapore" },
  { id: "Tehran", label: "Institute of Geophysics, Tehran" },
  { id: "Turkey", label: "Diyanet (Turkey)" },
] as const;

export type CalculationMethodId = (typeof CALCULATION_METHODS)[number]["id"];

export type Madhab = "hanafi" | "shafi";

/** How Fajr/Isha are estimated when the sun never gets low enough (high latitudes). */
export type HighLatitudeRuleId =
  | "recommended"
  | "middleofthenight"
  | "seventhofthenight"
  | "twilightangle";

/** Per-time adjustments in whole minutes (to match a local timetable such as Islamic Foundation Bangladesh). */
export interface TimeAdjustments {
  fajr: number;
  sunrise: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

/** Lengths of the forbidden (makruh) bands in minutes. 0 turns a band off. */
export interface ForbiddenBandMinutes {
  /** From sunrise, for this many minutes. */
  sunrise: number;
  /** Before Dhuhr (zawal), for this many minutes. */
  zawal: number;
  /** Before Maghrib (sunset), for this many minutes. Asr's usable time ends where this band starts. */
  sunset: number;
}

export interface CalcSettings {
  method: CalculationMethodId;
  madhab: Madhab;
  highLatitudeRule: HighLatitudeRuleId;
  adjustments: TimeAdjustments;
  forbiddenMinutes: ForbiddenBandMinutes;
}

export const DEFAULT_CALC_SETTINGS: CalcSettings = {
  method: "Karachi",
  madhab: "hanafi",
  highLatitudeRule: "recommended",
  adjustments: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  forbiddenMinutes: { sunrise: 15, zawal: 10, sunset: 15 },
};
