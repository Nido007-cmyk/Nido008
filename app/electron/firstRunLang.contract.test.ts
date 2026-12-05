/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * firstRunLang.contract.test.ts — contratos de la tanda
 * PV-idioma (PV-1 + PV-5) sobre la fuente, en la forma de la
 * casa (la de speechWiring.contract.test.ts, vecino en este
 * directorio: cobran la cadena, no el gesto; su fragilidad
 * queda declarada aquí como en los contratos vecinos).
 *
 * Lo que cobra, caso a caso:
 *   6. La siembra vive solo en la rama sin fichero: la región
 *      de `loadPrefs` en services.ts contiene
 *      `defaultLangForLocale(app.getLocale())` antes de la
 *      rama del fichero parseado. (Enmienda de la escalera,
 *      A-2: la rama parseada valida expresamente los tres
 *      valores y puede contener la gobernada solo como
 *      residuo tras esa validación; el residuo viejo a
 *      `"es"` ya no vive en la región.)
 *   7. `loadPrefs` no escribe (ninguna llamada a `savePrefs`
 *      en su región) y `nido:prefs-set` sigue siendo el único
 *      escritor del idioma, con su región conservando la
 *      asignación y el guardado al carácter, con la siembra
 *      presente en el árbol.
 *   8. El diálogo de fallo de servicios de index.ts decide
 *      con la gobernada y guarda las tres letras fijadas en
 *      su tabla (la pt al carácter); ninguna rama binaria
 *      `spanish ? … : …` sobrevive. (Enmienda de la
 *      escalera, B-1: la decisión pasa a la gobernada y la
 *      aserción de la escalera a mano sale.)
 *   9. La pantalla previa al arranque de App.tsx decide el
 *      idioma de su texto con la gobernada sobre
 *      `navigator.language`, sin escalera propia con
 *      residuo a español (la escalera, A-1).
 *
 * La decisión pura que la siembra invoca la cobra
 * `src/i18n/defaultLang.test.ts`; la conducta entera sobre
 * perfil limpio la cobra la pierna RC-PV-IDIOMA de la pasada
 * final, no esta batería.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const servicesSrc = readFileSync(
  fileURLToPath(new URL("./services.ts", import.meta.url)),
  "utf8",
);
const indexSrc = readFileSync(
  fileURLToPath(new URL("./index.ts", import.meta.url)),
  "utf8",
);
const appSrc = readFileSync(
  fileURLToPath(new URL("../src/App/App.tsx", import.meta.url)),
  "utf8",
);

/** La región entre dos marcas de la fuente. */
function region(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return src.slice(a, b);
}

/** La región entera de `loadPrefs`, hasta la definición siguiente. */
function loadPrefsRegion(): string {
  return region(servicesSrc, "async function loadPrefs", "async function savePrefs");
}

describe("PV-idioma · la siembra y el diálogo, como contratos", () => {
  it("caso 6 · la siembra vive solo en la rama sin fichero de loadPrefs", () => {
    const reg = loadPrefsRegion();
    const corte = reg.indexOf("JSON.parse");
    expect(corte).toBeGreaterThan(0);
    const ramaSinFichero = reg.slice(0, corte);
    const ramaParseada = reg.slice(corte);
    expect(ramaSinFichero).toContain("defaultLangForLocale(app.getLocale())");
    // Enmienda de la escalera (A-2), conservando el intento:
    // la rama parseada valida expresamente los tres valores
    // (sin la validación de "es", una preferencia guardada
    // en español caería a la siembra y un sistema en inglés
    // la sustituiría) y la gobernada solo puede aparecer
    // como residuo tras esa validación; el residuo viejo a
    // "es" ya no vive en la región.
    expect(ramaParseada).toContain('parsed.lang === "es"');
    const validacion = ramaParseada.indexOf('parsed.lang === "es"');
    const residuo = ramaParseada.indexOf("defaultLangForLocale");
    if (residuo >= 0) expect(residuo).toBeGreaterThan(validacion);
    expect(reg).not.toContain(': "es"');
  });

  it("caso 7 · loadPrefs no escribe y nido:prefs-set sigue siendo el único escritor del idioma", () => {
    // La siembra presente en el árbol (la forma final que este
    // contrato cobra): sin ella, la mitad de conservación de
    // prefs-set no prueba nada sobre el árbol curado.
    expect(servicesSrc).toContain("defaultLangForLocale(app.getLocale())");
    expect(loadPrefsRegion()).not.toContain("savePrefs(");
    const prefsSet = region(servicesSrc, 'handle("nido:prefs-set"', 'handle("nido:turn-send"');
    expect(prefsSet).toContain("prefs.lang = patch.lang");
    expect(prefsSet).toContain("await savePrefs()");
  });

  it("caso 8 · el diálogo de fallo decide con la gobernada y guarda las tres letras en su tabla", () => {
    expect(indexSrc).toContain("NIDO no pudo preparar sus datos en este dispositivo y se va a cerrar.");
    expect(indexSrc).toContain("O NIDO não pôde preparar os dados neste dispositivo e vai fechar.");
    expect(indexSrc).toContain("NIDO could not prepare its data on this device and will close.");
    // Enmienda de la escalera (B-1), conservando el intento:
    // la decisión pasa a la gobernada (la escalera escrita a
    // mano de este diálogo sale; la de fatalMessage es de
    // F-24 y no es este asiento) y la prohibición de la rama
    // binaria se conserva.
    expect(indexSrc).toContain("defaultLangForLocale(app.getLocale())");
    expect(indexSrc).not.toContain("const spanish =");
  });

  it("caso 9 · la pantalla previa al arranque decide con la gobernada, sin escalera propia", () => {
    const corte = appSrc.indexOf("const bootText");
    expect(corte).toBeGreaterThan(0);
    const ventana = appSrc.slice(Math.max(0, corte - 800), corte);
    expect(ventana).toContain("defaultLangForLocale(navigator.language)");
    expect(ventana).not.toContain('startsWith("en")');
    expect(ventana).not.toContain(': "es"');
    expect(appSrc).toContain('from "../../../src/i18n/defaultLang.js"');
  });
});
