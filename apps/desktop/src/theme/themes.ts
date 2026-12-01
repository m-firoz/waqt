import { parseThemeManifest, pickTheme, themeCss, type ThemeManifest, type ThemeMode } from "@waqt/core";

/**
 * Theme packages from assets/themes/<id>/ (spec §9), bundled at build time: each theme.json,
 * plus the URL of every font, picture and sound inside the theme folders.
 */
const ROOT = "../../../../assets/themes/";
const manifests = import.meta.glob("../../../../assets/themes/*/theme.json", { eager: true, import: "default" }) as Record<string, unknown>;
const assetUrls = import.meta.glob("../../../../assets/themes/*/**/*.{svg,png,ttf,otf,woff,woff2,wav,mp3,ogg,flac}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const issues: string[] = [];
/** Valid themes, Calm first. */
export const THEMES: readonly ThemeManifest[] = Object.entries(manifests)
  .map(([path, raw]) => {
    const folder = path.slice(ROOT.length).split("/")[0];
    const parsed = parseThemeManifest(raw, folder);
    issues.push(...parsed.issues);
    return parsed.theme;
  })
  .filter((t): t is ThemeManifest => t !== null)
  .sort((a, b) => (a.id === "calm" ? -1 : b.id === "calm" ? 1 : a.name.localeCompare(b.name)));

/** Problems found in theme files (logged at startup). */
export const THEME_ISSUES: readonly string[] = issues;

export function getTheme(id: string): ThemeManifest {
  const t = pickTheme(THEMES, id);
  if (!t) throw new Error("No themes found in assets/themes");
  return t;
}

/** URL of a file inside a theme folder, or null if there's no such file. */
export function themeAssetUrl(theme: ThemeManifest, path: string): string | null {
  return assetUrls[`${ROOT}${theme.id}/${path}`] ?? null;
}

export function cssFor(theme: ThemeManifest, mode: ThemeMode): string {
  return themeCss(theme, mode, (p) => themeAssetUrl(theme, p));
}

/** Put a theme's CSS into this window (replacing the previous theme). */
export function applyThemeCss(css: string): void {
  let el = document.getElementById("waqt-theme") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "waqt-theme";
    document.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
}
