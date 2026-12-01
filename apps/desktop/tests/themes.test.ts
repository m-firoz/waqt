import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseThemeManifest } from "@waqt/core";
import { describe, expect, it } from "vitest";

// The real theme packages in assets/themes, checked the way the app loads them.
const dir = join(__dirname, "../../../assets/themes");
const folders = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

describe("bundled themes", () => {
  it("include Calm and 8-bit", () => {
    expect(folders).toEqual(expect.arrayContaining(["calm", "8bit"]));
  });

  it.each(folders)("%s is complete and every file it names exists", (folder) => {
    const { theme, issues } = parseThemeManifest(JSON.parse(readFileSync(join(dir, folder, "theme.json"), "utf8")), folder);
    expect(issues).toEqual([]);
    const files = [
      ...theme!.fonts.map((f) => f.file),
      ...Object.values(theme!.sounds),
      ...Object.values({ ...theme!.tokens.shared, ...theme!.tokens.light, ...theme!.tokens.dark }).flatMap((v) =>
        [...v.matchAll(/url\(asset:([^)]+)\)/g)].map((m) => m[1]),
      ),
    ];
    for (const f of files) expect(existsSync(join(dir, folder, f!)), f).toBe(true);
  });
});
