import { describe, expect, it } from "vitest";
import { REQUIRED_THEME_TOKENS, parseThemeManifest, pickTheme, themeCss, type ThemeManifest } from "./index";

const colors = Object.fromEntries(
  ["neutral", "open", "closing", "forbidden", "tahajjud"].map((m) => [m, { fill: "#112233", text: "#ffffff" }]),
);
const allTokens = Object.fromEntries(REQUIRED_THEME_TOKENS.map((t) => [t, "#000"]));

function manifest(extra: Record<string, unknown> = {}) {
  return {
    id: "calm",
    name: "Calm",
    tokens: {
      shared: { ...allTokens, "--panel-pattern": "url(asset:pattern.svg)" },
      light: { "--color-panel-bg": "#ffffff" },
      dark: { "--color-panel-bg": "#0f1a24" },
    },
    fonts: [{ family: "Silkscreen", file: "fonts/Silkscreen-Regular.ttf" }],
    tray: { renderer: "pixel", colors },
    sounds: { start: "sounds/start.wav" },
    credits: ["Silkscreen font, OFL"],
    ...extra,
  };
}

const resolve = (p: string) => (p === "missing.svg" ? null : `/themes/calm/${p}`);

describe("parseThemeManifest", () => {
  it("accepts a complete theme", () => {
    const { theme, issues } = parseThemeManifest(manifest(), "calm");
    expect(issues).toEqual([]);
    expect(theme).toMatchObject({ id: "calm", name: "Calm", tray: { renderer: "pixel" }, sounds: { start: "sounds/start.wav" } });
  });

  it("refuses a theme whose id doesn't match its folder", () => {
    expect(parseThemeManifest(manifest(), "other").theme).toBeNull();
    expect(parseThemeManifest(manifest({ id: "Bad Id" }), "Bad Id").theme).toBeNull();
    expect(parseThemeManifest("nope", "calm").theme).toBeNull();
  });

  it("drops unsafe token names and values", () => {
    const { theme, issues } = parseThemeManifest(
      manifest({ tokens: { shared: { ...allTokens, color: "red", "--x": "red; } body { display: none", "--y": "<script>" }, light: {}, dark: {} } }),
      "calm",
    );
    expect(theme?.tokens.shared).not.toHaveProperty("color");
    expect(theme?.tokens.shared).not.toHaveProperty("--x");
    expect(theme?.tokens.shared).not.toHaveProperty("--y");
    expect(issues).toHaveLength(3);
  });

  it("reports missing required tokens for each mode", () => {
    const { issues } = parseThemeManifest(manifest({ tokens: { shared: {}, light: {}, dark: {} } }), "calm");
    expect(issues.some((i) => i.startsWith("calm: light is missing --font-ui"))).toBe(true);
    expect(issues.some((i) => i.startsWith("calm: dark is missing"))).toBe(true);
  });

  it("rejects paths that leave the theme folder, and bad colours", () => {
    const { theme, issues } = parseThemeManifest(
      manifest({
        sounds: { start: "../../secret.wav", end: "/abs.wav", chime: "sounds/chime.exe" },
        fonts: [{ family: "X", file: "../x.ttf" }],
        tray: { renderer: "weird", colors: { ...colors, open: { fill: "red; x", text: "#fff" } } },
      }),
      "calm",
    );
    expect(theme?.sounds).toEqual({});
    expect(theme?.fonts).toEqual([]);
    expect(theme?.tray.renderer).toBe("smooth");
    expect(theme?.tray.colors.open).toEqual({ fill: "#555555", text: "#ffffff" });
    expect(issues).toHaveLength(5);
  });
});

describe("themeCss", () => {
  const theme = parseThemeManifest(manifest(), "calm").theme as ThemeManifest;

  it("light mode: shared + light tokens, assets and fonts resolved", () => {
    const css = themeCss(theme, "light", resolve);
    expect(css).toContain('@font-face {\n  font-family: "Silkscreen";\n  src: url("/themes/calm/fonts/Silkscreen-Regular.ttf");');
    expect(css).toContain("color-scheme: light;");
    expect(css).toContain("--color-panel-bg: #ffffff;");
    expect(css).not.toContain("#0f1a24");
    expect(css).toContain('--panel-pattern: url("/themes/calm/pattern.svg");');
  });

  it("dark mode uses the dark tokens", () => {
    const css = themeCss(theme, "dark", resolve);
    expect(css).toContain("color-scheme: dark;");
    expect(css).toContain("--color-panel-bg: #0f1a24;");
    expect(css).not.toContain("#ffffff;\n");
  });

  it("follow-Windows mode switches with prefers-color-scheme", () => {
    const css = themeCss(theme, "system", resolve);
    expect(css).toMatch(/:root \{[^}]*--color-panel-bg: #ffffff;[\s\S]*@media \(prefers-color-scheme: dark\) \{\n:root \{[^}]*--color-panel-bg: #0f1a24;/);
  });

  it("a missing asset becomes 'none'", () => {
    const t = { ...theme, tokens: { ...theme.tokens, shared: { "--panel-pattern": "url(asset:missing.svg)" } } };
    expect(themeCss(t, "light", resolve)).toContain("--panel-pattern: none;");
  });
});

describe("pickTheme", () => {
  const a = { id: "calm" } as ThemeManifest;
  const b = { id: "8bit" } as ThemeManifest;
  it("picks the chosen theme, else Calm, else the first", () => {
    expect(pickTheme([a, b], "8bit")).toBe(b);
    expect(pickTheme([b, a], "gone")).toBe(a);
    expect(pickTheme([b], "gone")).toBe(b);
    expect(pickTheme([], "calm")).toBeNull();
  });
});
