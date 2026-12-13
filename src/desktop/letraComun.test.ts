/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común · la letra de PC es la del móvil. Guardas:
 * 1. Cada @font-face de app/src/index.css apunta a un fichero que existe
 *    en app/public/fonts, y cada familia lleva su licencia OFL al lado.
 * 2. Las familias de las @font-face son las de type.family.* del JSON.
 * 3. Inter salió del todo: ni @font-face ni ficheros.
 * 4. :root y el cuerpo usan la escala (--font-sans, --type-body-*).
 * 5. La carcasa sirve los .ttf con su tipo.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { CSS_OUT, readTokens } from "../../scripts/build-tokens.mjs";

const FONTS = new URL("../../app/public/fonts/", import.meta.url);
const css = readFileSync(CSS_OUT, "utf8");
const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => ({
  family: /font-family:\s*"([^"]+)"/.exec(m[1])?.[1],
  url: /url\("\/fonts\/([^"]+)"\)/.exec(m[1])?.[1],
  weight: /font-weight:\s*(\d+)/.exec(m[1])?.[1],
}));

describe("UI común · letra de PC", () => {
  it("cada @font-face apunta a un fichero de public/fonts", () => {
    expect(faces.length).toBeGreaterThan(0);
    for (const f of faces) {
      expect(f.url, `${f.family} ${f.weight} sin url`).toBeTruthy();
      expect(existsSync(new URL(f.url!, FONTS)), `${f.url} no está en public/fonts`).toBe(true);
    }
  });

  it("las familias son las del JSON común y cada una lleva su licencia OFL", () => {
    const type = readTokens().json.type as Record<string, string>;
    const familias = new Set(faces.map((f) => f.family));
    expect(familias).toEqual(new Set([type["family.sans"], type["family.serif"]]));
    expect(existsSync(new URL("OFL-AtkinsonHyperlegibleNext.txt", FONTS))).toBe(true);
    expect(existsSync(new URL("OFL-SourceSerif4.txt", FONTS))).toBe(true);
    const sans = faces.filter((f) => f.family === type["family.sans"]).map((f) => f.weight).sort();
    expect(sans).toEqual(["400", "600", "700"]);
  });

  it("Inter salió: ni @font-face ni ficheros", () => {
    expect(css).not.toMatch(/Inter\b/);
    expect(readdirSync(FONTS).filter((n) => /inter/i.test(n))).toEqual([]);
  });

  it(":root y el cuerpo usan la escala común", () => {
    const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(root).toMatch(/\n\s*font-family: var\(--font-sans\);/);
    const body = /\nbody\s*\{([^}]*)\}/.exec(css)![1];
    expect(body).toContain("font-size: var(--type-body-size);");
    expect(body).toContain("line-height: var(--type-body-line);");
  });

  it("la carcasa sirve los .ttf como font/ttf", () => {
    const shell = readFileSync(new URL("../../app/electron/shell.ts", import.meta.url), "utf8");
    expect(shell).toContain('".ttf": "font/ttf"');
  });
});
