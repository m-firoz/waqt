/**
 * Themes ("wrappers", spec §9). A theme is a folder `assets/themes/<id>/` with a `theme.json`
 * manifest: CSS variable tokens (shared + light + dark), optional font files and decorative
 * assets, the tray icon's renderer and colours, and optional sounds.
 *
 * This file checks manifests and turns them into CSS. Pure: the app loads the files and says
 * where each asset can be fetched from (resolveAsset).
 */
import type { PillMode } from "./pill";
import type { ThemeMode } from "./settings";

// ThemeMode ("system" | "light" | "dark") is defined in settings.ts.
export type TrayRenderer = "smooth" | "pixel";
export type ThemeSound = "start" | "end" | "chime";

export interface ThemeFont {
  family: string;
  /** Path inside the theme folder, e.g. "fonts/Silkscreen-Regular.ttf". */
  file: string;
  weight?: string;
}

export interface ThemeManifest {
  id: string;
  name: string;
  description?: string;
  tokens: {
    shared: Record<string, string>;
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  fonts: ThemeFont[];
  tray: {
    renderer: TrayRenderer;
    colors: Record<PillMode, { fill: string; text: string }>;
  };
  /** Paths inside the theme folder; a missing sound uses Waqt's built-in one. */
  sounds: Partial<Record<ThemeSound, string>>;
  /** Shown on the About page (e.g. font licences). */
  credits: string[];
}

/** Every theme must define these (in shared, or in both light and dark). */
export const REQUIRED_THEME_TOKENS = [
  "--font-ui",
  "--panel-font",
  "--pill-font",
  "--radius-pill",
  "--radius-control",
  "--pill-border",
  "--control-border",
  "--color-panel-bg",
  "--color-panel-fg",
  "--color-muted",
  "--color-accent",
  "--color-on-accent",
  "--color-accent-soft",
  "--color-control-bg",
  "--color-control-bg-hover",
  "--color-notice-bg",
  "--color-forbidden-text",
  "--color-forbidden-soft",
  "--color-tahajjud-text",
  "--color-neutral-bg",
  "--color-neutral-fg",
  "--color-open-bg",
  "--color-open-fg",
  "--color-closing-bg",
  "--color-closing-fg",
  "--color-forbidden-bg",
  "--color-forbidden-fg",
  "--color-tahajjud-bg",
  "--color-tahajjud-fg",
  "--color-tick-bg",
  "--color-tick-bg-hover",
] as const;

const PILL_MODES: readonly PillMode[] = ["neutral", "open", "closing", "forbidden", "tahajjud"];
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const TOKEN_KEY_RE = /^--[a-z0-9-]+$/;
/** Token values are plain CSS values: no blocks, statements or markup. */
const BAD_VALUE_RE = /[{};<>]/;
const PATH_RE = /^[A-Za-z0-9_-][A-Za-z0-9_./-]*$/;
const COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\))$/;
const FAMILY_RE = /^[A-Za-z0-9 _-]{1,60}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const safePath = (p: unknown): p is string => typeof p === "string" && PATH_RE.test(p) && !p.split("/").includes("..");

/**
 * Check a theme.json. Returns null (with reasons) if it can't be used at all; otherwise the
 * theme, with any bad parts dropped and listed in `issues`.
 */
export function parseThemeManifest(raw: unknown, folder: string): { theme: ThemeManifest | null; issues: string[] } {
  const issues: string[] = [];
  if (!isObj(raw)) return { theme: null, issues: [`${folder}: theme.json isn't an object`] };
  const id = raw.id;
  if (typeof id !== "string" || !ID_RE.test(id) || id !== folder) {
    return { theme: null, issues: [`${folder}: id must match the folder name (lower-case letters, digits, dashes)`] };
  }
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : id;

  const tokensIn = isObj(raw.tokens) ? raw.tokens : {};
  const tokenSet = (key: "shared" | "light" | "dark"): Record<string, string> => {
    const out: Record<string, string> = {};
    const src = tokensIn[key];
    if (src === undefined) return out;
    if (!isObj(src)) {
      issues.push(`${id}: tokens.${key} isn't an object`);
      return out;
    }
    for (const [k, v] of Object.entries(src)) {
      if (!TOKEN_KEY_RE.test(k)) issues.push(`${id}: bad token name ${k}`);
      else if (typeof v !== "string" || BAD_VALUE_RE.test(v) || v.length > 2000) issues.push(`${id}: bad value for ${k}`);
      else out[k] = v;
    }
    return out;
  };
  const tokens = { shared: tokenSet("shared"), light: tokenSet("light"), dark: tokenSet("dark") };
  for (const mode of ["light", "dark"] as const) {
    const all = { ...tokens.shared, ...tokens[mode] };
    const missing = REQUIRED_THEME_TOKENS.filter((t) => !(t in all));
    if (missing.length) issues.push(`${id}: ${mode} is missing ${missing.join(", ")}`);
  }

  const fonts: ThemeFont[] = [];
  for (const f of Array.isArray(raw.fonts) ? raw.fonts : []) {
    if (isObj(f) && typeof f.family === "string" && FAMILY_RE.test(f.family) && safePath(f.file)) {
      fonts.push({ family: f.family, file: f.file, ...(typeof f.weight === "string" && /^\d{3}$/.test(f.weight) ? { weight: f.weight } : {}) });
    } else {
      issues.push(`${id}: bad font entry`);
    }
  }

  const trayIn = isObj(raw.tray) ? raw.tray : {};
  const renderer: TrayRenderer = trayIn.renderer === "pixel" ? "pixel" : "smooth";
  const colorsIn = isObj(trayIn.colors) ? trayIn.colors : {};
  const colors = {} as Record<PillMode, { fill: string; text: string }>;
  for (const m of PILL_MODES) {
    const c = colorsIn[m];
    if (isObj(c) && typeof c.fill === "string" && COLOR_RE.test(c.fill) && typeof c.text === "string" && COLOR_RE.test(c.text)) {
      colors[m] = { fill: c.fill, text: c.text };
    } else {
      issues.push(`${id}: tray colour for ${m} missing or invalid`);
      colors[m] = { fill: "#555555", text: "#ffffff" };
    }
  }

  const sounds: Partial<Record<ThemeSound, string>> = {};
  const soundsIn = isObj(raw.sounds) ? raw.sounds : {};
  for (const s of ["start", "end", "chime"] as const) {
    const p = soundsIn[s];
    if (p === undefined) continue;
    if (safePath(p) && /\.(wav|mp3|ogg|flac)$/i.test(p)) sounds[s] = p;
    else issues.push(`${id}: bad sound path for ${s}`);
  }

  const credits = Array.isArray(raw.credits) ? raw.credits.filter((c): c is string => typeof c === "string").slice(0, 10) : [];
  return {
    theme: {
      id,
      name,
      ...(typeof raw.description === "string" ? { description: raw.description.slice(0, 200) } : {}),
      tokens,
      fonts,
      tray: { renderer, colors },
      sounds,
      credits,
    },
    issues,
  };
}

/** Where a file inside the theme folder can be loaded from (or null if it isn't there). */
export type AssetResolver = (path: string) => string | null;

function declarations(tokens: Record<string, string>, resolveAsset: AssetResolver): string {
  return Object.entries(tokens)
    .map(([k, v]) => {
      // url(asset:pattern.svg) → the asset's real URL.
      const value = v.replace(/url\(asset:([^)]+)\)/g, (_, p: string) => {
        const url = safePath(p) ? resolveAsset(p) : null;
        return url ? `url("${url}")` : "none";
      });
      return `  ${k}: ${value};`;
    })
    .join("\n");
}

/**
 * The CSS for a theme in a light/dark mode: @font-face rules plus :root variables.
 * "system" includes both, switching with Windows via prefers-color-scheme.
 */
export function themeCss(theme: ThemeManifest, mode: ThemeMode, resolveAsset: AssetResolver): string {
  const fonts = theme.fonts
    .map((f) => {
      const url = resolveAsset(f.file);
      return url ? `@font-face {\n  font-family: "${f.family}";\n  src: url("${url}");\n  font-weight: ${f.weight ?? "400"};\n  font-display: block;\n}` : "";
    })
    .filter(Boolean);
  const { shared, light, dark } = theme.tokens;
  const root = (scheme: string, ...sets: Record<string, string>[]) =>
    `:root {\n  color-scheme: ${scheme};\n${declarations(Object.assign({}, ...sets), resolveAsset)}\n}`;

  const body =
    mode === "light"
      ? root("light", shared, light)
      : mode === "dark"
        ? root("dark", shared, dark)
        : `${root("light dark", shared, light)}\n@media (prefers-color-scheme: dark) {\n${root("light dark", dark)}\n}`;
  return [...fonts, body].join("\n");
}

/** The chosen theme, or the first available (the default) if it's missing. */
export function pickTheme(themes: readonly ThemeManifest[], id: string, fallbackId = "calm"): ThemeManifest | null {
  return themes.find((t) => t.id === id) ?? themes.find((t) => t.id === fallbackId) ?? themes[0] ?? null;
}
