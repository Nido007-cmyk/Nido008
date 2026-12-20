/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la Pieza 2 de F-24 (el manejador
 * gobernado de la excepción del principal), en la forma
 * de la apertura de la unidad (APERTURA-F24 §5 y §7.2).
 * Su cuenta se nombra al nacer, como manda §7.2: **10
 * casos, +1 fichero** (6 de cableado y 4 de letra), que
 * entran así en la reconciliación de H-Δ11.
 *
 * La puerta que esta batería cobra, asentada en §5 de
 * la apertura (la opción B adoptada en §B-254 y cerrada
 * en §B-265): un solo registro en el cuerpo del módulo
 * de la entrada, antes de la IIFE y por tanto antes de
 * cualquier pieza que pueda lanzar; `uncaughtException`
 * y `unhandledRejection` rutados a la misma puerta (el
 * rechazo entra con su razón convertida en error); la
 * puerta sirve el diálogo «NIDO PC» con la frase llana
 * de §6.2 por la escalera gobernada sobre
 * `app.getLocale()` más el mensaje crudo del error (la
 * pila nunca va de cara), con la espera defensiva de
 * `whenReady`, y sale siempre con `app.quit()` (§B-338:
 * la vía que cobra la estampa de salida limpia); una
 * bandera de reentrada hace no-op cualquier llegada
 * durante la despedida. Su sola presencia retira el
 * diálogo por defecto de Electron 45.3.4, que enseña la
 * pila entera y no cierra la app.
 *
 * La forma es la de la familia de contratos de la
 * entrada (la de firstRunLang, que fija por la fuente la
 * letra del diálogo vigente de la instalación): la
 * entrada no se importa en esta batería, porque
 * importarla ejecutaría su IIFE; el cableado y la letra
 * se fijan sobre su texto, al carácter.
 *
 * Nacimiento gobernado: rojos los casos que cobran la
 * puerta (1-5 y 7-10); el caso 6 nace verde como pin (la
 * fuente vigente tampoco contiene la pila: fija que la
 * cura no la introduce).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const indexSource = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "index.ts"),
  "utf8",
);

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** La región de la puerta: de su función a los registros. */
function doorRegion(source: string): string {
  const start = source.indexOf("function onFatalMainError");
  if (start < 0) throw new Error("la puerta no se encontró en index.ts");
  const end = source.indexOf("process.on(", start);
  if (end < 0) throw new Error("los registros no se encontraron en index.ts");
  return source.slice(start, end);
}

/** La región del compositor de la letra de la puerta. */
function letterRegion(source: string): string {
  const start = source.indexOf("function fatalMessage");
  if (start < 0) throw new Error("el compositor no se encontró en index.ts");
  const end = source.indexOf("function onFatalMainError", start);
  if (end < 0) throw new Error("la puerta no se encontró tras el compositor");
  return source.slice(start, end);
}

describe("La puerta de la excepción del principal · cableado", () => {
  it("1 · exactamente un registro de uncaughtException en la entrada", () => {
    expect(countOccurrences(indexSource, "process.on(\"uncaughtException\"")).toBe(1);
    expect(countOccurrences(indexSource, "uncaughtException")).toBe(1);
  });

  it("2 · exactamente un registro de unhandledRejection en la entrada", () => {
    expect(countOccurrences(indexSource, "process.on(\"unhandledRejection\"")).toBe(1);
    expect(countOccurrences(indexSource, "unhandledRejection")).toBe(1);
  });

  it("3 · los dos registros viven antes de la IIFE de arranque", () => {
    // La IIFE de arranque se ancla a principio de línea: la
    // puerta trae su propia IIFE interna (la espera de
    // whenReady), indentada, y el ancla sin anclar la
    // encontraba primero (cazado en la primera corrida
    // verde de esta batería).
    const iife = indexSource.indexOf("\nvoid (async () => {");
    expect(iife).toBeGreaterThanOrEqual(0);
    const uncaughtAt = indexSource.indexOf("process.on(\"uncaughtException\"");
    const rejectionAt = indexSource.indexOf("process.on(\"unhandledRejection\"");
    // La existencia se afirma dentro del caso: sin registro,
    // indexOf devuelve -1 y la comparación de orden pasaría
    // por vacuidad (cazado en el nacimiento de esta batería).
    expect(uncaughtAt).toBeGreaterThanOrEqual(0);
    expect(rejectionAt).toBeGreaterThanOrEqual(0);
    expect(uncaughtAt).toBeLessThan(iife);
    expect(rejectionAt).toBeLessThan(iife);
    expect(uncaughtAt).toBeLessThan(indexSource.indexOf("installServicesHead();"));
  });

  it("4 · los dos eventos se rutan a la misma puerta", () => {
    const uncaught = /process\.on\("uncaughtException",\s*\(err\)\s*=>\s*\{\s*onFatalMainError\(err\);?\s*\}\)/.test(indexSource);
    const rejection = /process\.on\("unhandledRejection",\s*\(reason\)\s*=>\s*\{\s*onFatalMainError\(/.test(indexSource);
    expect(uncaught).toBe(true);
    expect(rejection).toBe(true);
  });

  it("5 · la puerta espera a la app, sirve el diálogo y sale con app.quit()", () => {
    const region = doorRegion(indexSource);
    expect(region).toContain("app.whenReady()");
    expect(region).toContain("dialog.showErrorBox(\"NIDO PC\"");
    expect(region).toContain("app.quit()");
    expect(region).not.toContain("app.exit(");
  });

  it("6 · la pila nunca va de cara: la fuente no contiene su acceso", () => {
    expect(indexSource).not.toContain(".stack");
  });
});

describe("La puerta de la excepción del principal · la letra (§6.2)", () => {
  it("7 · la frase española, al carácter", () => {
    expect(indexSource).toContain(
      "NIDO encontró un problema interno y se va a cerrar. Todo lo que ya estaba guardado queda como estaba en este dispositivo.",
    );
  });

  it("8 · la frase portuguesa, al carácter", () => {
    expect(indexSource).toContain(
      "O NIDO encontrou um problema interno e vai fechar. Tudo o que já estava salvo fica como estava neste dispositivo.",
    );
  });

  it("9 · la frase inglesa, al carácter", () => {
    expect(indexSource).toContain(
      "NIDO ran into an internal problem and will close. Everything already saved stays as it was on this device.",
    );
  });

  it("10 · la escalera gobernada: es antes que pt, y el resto cae a la frase inglesa", () => {
    const region = letterRegion(indexSource);
    const esAt = region.indexOf("startsWith(\"es\")");
    const ptAt = region.indexOf("startsWith(\"pt\")");
    expect(esAt).toBeGreaterThanOrEqual(0);
    expect(ptAt).toBeGreaterThan(esAt);
    const esPhrase = region.indexOf("NIDO encontró un problema interno");
    const ptPhrase = region.indexOf("O NIDO encontrou um problema interno");
    const enPhrase = region.indexOf("NIDO ran into an internal problem");
    expect(esPhrase).toBeGreaterThanOrEqual(0);
    expect(ptPhrase).toBeGreaterThan(esPhrase);
    expect(enPhrase).toBeGreaterThan(ptPhrase);
    // El detalle crudo cierra cada frase: frase + salto + mensaje.
    expect(countOccurrences(region, "\\n\\n${detail}")).toBe(3);
  });
});
