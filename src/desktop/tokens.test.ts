/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común · tokens/nido.tokens.json es la fuente única del sistema
 * visual, compartida con NIDO para Android. Tres guardas:
 * 1. Las dos zonas marcadas de app/src/index.css son exactamente lo que
 *    el generador produce hoy desde el JSON (nadie las edita a mano ni
 *    se olvida de regenerar).
 * 2. Cada pareja de contraste que el JSON declara pasa en los dos temas.
 * 3. La huella del JSON es la fijada aquí. El repo del móvil fija la
 *    misma en su prueba, así que un cambio de tokens en un solo repo
 *    rompe su prueba hasta que se copia el JSON al otro y se actualizan
 *    las dos.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { contrastReport, CSS_OUT, expected, readTokens, resolveTheme } from "../../scripts/build-tokens.mjs";

/** Huella sha256 de tokens/nido.tokens.json; la misma en Nido y nido-pc-dev. */
const HUELLA_COMUN = "2f72135abf92946044941b7569ab1ccd37d70cc495702acf21212349bab03675";

describe("UI común · tokens", () => {
  it("las zonas generadas de index.css coinciden con lo que genera el JSON", () => {
    expect(readFileSync(CSS_OUT, "utf8")).toBe(expected("css").text);
  });

  it("cada pareja de contraste declarada pasa en claro y en oscuro", () => {
    const fallos = contrastReport(readTokens().json)
      .filter((r) => !r.ok)
      .map((r) => `${r.mode}: ${r.fg} sobre ${r.bg} = ${r.ratio.toFixed(2)} < ${r.min}`);
    expect(fallos).toEqual([]);
  });

  it("el fondo de arranque de la ventana es el --bg de cada tema", () => {
    const shell = readFileSync(new URL("../../app/electron/shell.ts", import.meta.url), "utf8");
    const { json } = readTokens();
    const fn = shell.slice(shell.indexOf("function startupBackgroundColor"));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    expect(body).toContain(`"${resolveTheme(json, "dark")["bg.page"]}"`);
    expect(body).toContain(`"${resolveTheme(json, "light")["bg.page"]}"`);
  });

  it("la huella del JSON es la común con el móvil", () => {
    expect(readTokens().hash).toBe(HUELLA_COMUN);
  });
});
