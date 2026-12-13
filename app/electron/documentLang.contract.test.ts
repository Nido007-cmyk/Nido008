/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * documentLang.contract.test.ts — el patrón A de F-25
 * (accesibilidad) como contrato sobre la fuente, en la
 * forma de la casa (la de firstRunLang.contract.test.ts,
 * vecino en este directorio: cobra la cadena, no el
 * gesto; su fragilidad queda declarada aquí como en los
 * contratos vecinos).
 *
 * El defecto: el documento declara un idioma fijo
 * (`<html lang="en">` en la carcasa) que no es el de la
 * interfaz, y ninguna asignación lo actualiza, así que
 * un lector de pantalla pronuncia la interfaz en el
 * idioma equivocado. La cura es una línea en el efecto
 * del bootstrap de la raíz, que ya gobierna el tema y
 * la escala desde la misma foto: la raíz declara el
 * idioma de la foto (`boot.prefs.lang`, el tipo cerrado
 * "es" | "en" | "pt", sin mapeo).
 *
 * Lo que cobra, caso a caso:
 *   1. La asignación vive en el efecto del bootstrap:
 *      la región del efecto `[boot]` que fija
 *      `root.dataset.theme` contiene
 *      `root.lang = boot.prefs.lang;`.
 *   2. Sede única: en todo `app/src` hay exactamente
 *      una asignación del `lang` del documento (la del
 *      caso 1, sobre el `documentElement` o su alias
 *      `root`), y el `lang="en"` de `index.html` sigue
 *      siendo el estático de la carcasa previa al
 *      bootstrap, fijado como tal para que nadie lo
 *      «arregle» en el HTML creyendo que gobierna.
 *
 * La conducta entera (el documento pronunciando en el
 * idioma de la interfaz, y siguiéndolo al cambiarlo en
 * Ajustes sin reiniciar) es pierna de escena de la
 * tanda, no de esta batería: la batería cobra la
 * cadena; la escena, el gesto.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const indexHtml = readFileSync(
  fileURLToPath(new URL("../src/index.html", import.meta.url)),
  "utf8",
);
const srcRoot = fileURLToPath(new URL("../src", import.meta.url));

/** La región del efecto `[boot]` de la raíz. */
function bootEffectRegion(): string {
  const a = appSrc.indexOf("const root = document.documentElement;");
  const b = appSrc.indexOf("}, [boot]);", a);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return appSrc.slice(a, b);
}

/** Toda asignación del `lang` del documento en `app/src`. */
function documentLangAssignments(): { file: string; at: number }[] {
  const found: { file: string; at: number }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name)) {
        const text = readFileSync(path, "utf8");
        for (const m of text.matchAll(/(?:documentElement|root)\.lang\s*=/g)) {
          found.push({ file: path, at: m.index ?? 0 });
        }
      }
    }
  };
  walk(srcRoot);
  return found;
}

describe("F-25 · patrón A: el lang del documento, como contrato", () => {
  it("caso 1 · la asignación vive en el efecto del bootstrap, desde la foto", () => {
    const reg = bootEffectRegion();
    // La región es la del efecto que gobierna la raíz:
    // sin la fijación del tema, el ancla no prueba nada.
    expect(reg).toContain("root.dataset.theme");
    expect(reg).toContain("root.lang = boot.prefs.lang;");
  });

  it("caso 2 · sede única en app/src y la carcasa conserva su lang estático", () => {
    const all = documentLangAssignments();
    expect(all).toHaveLength(1);
    // La única asignación es la del efecto del caso 1.
    // La posición se mide dentro del propio App.tsx, que es el
    // archivo donde la búsqueda encontró la asignación.
    const bootAt = readFileSync(all[0].file, "utf8").indexOf("const root = document.documentElement;");
    expect(all[0].file.endsWith("App.tsx")).toBe(true);
    expect(bootAt).toBeGreaterThanOrEqual(0);
    expect(all[0].at).toBeGreaterThan(bootAt);
    // La carcasa no gobierna: su lang fijo queda fijado
    // como lo que es, la lengua previa al bootstrap.
    expect(indexHtml).toContain('<html lang="en">');
  });
});
