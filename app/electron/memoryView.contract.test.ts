/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 16 (H-3 de la caza post-E12 16) · el contrato de la
 * marca de origen en la vista de Memoria. El dato ya viajaba
 * entero por el canal `nido:memory-list` (el `Fact` completo,
 * con su `source`); lo que cortaba la fuente era solo el tipo
 * del renderizador, `MemoryFactRow` = {id, content}. La cura:
 * el tipo gana la fuente con la unión del esquema y el pintado
 * de la fila compone la marca en letra apagada solo cuando la
 * fuente no es «user», con su clave por fuente en los tres
 * locales.
 *
 * En la forma de los contratos hermanos (PC no tiene arnés de
 * componentes): estos casos leen la fuente y afirman la forma,
 * con su fragilidad declarada — cobran la cadena, no el gesto
 * en vivo. La guarda de que el canal no necesitó tocarse vive
 * en `memoryList.test.ts` (la fila servida trae su `source`).
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const appSrc = readFileSync(fileURLToPath(new URL("../src/App/App.tsx", import.meta.url)), "utf8");

function locale(lang: string): any {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  );
}

describe("Ronda 16 · la marca de origen de los hechos (H-3)", () => {
  it("el tipo de la fila trae la fuente con la unión del esquema", () => {
    const m = appSrc.match(/interface MemoryFactRow \{[^}]*\}/);
    expect(m).not.toBeNull();
    expect(m![0]).toContain('source: "user" | "inferred" | "peer"');
  });

  it("el pintado compone la marca solo si la fuente no es «user», con su clave por fuente en los tres locales", () => {
    expect(appSrc).toContain('f.source !== "user"');
    expect(appSrc).toContain('"facts.sourceInferred"');
    expect(appSrc).toContain('"facts.sourcePeer"');
    for (const lang of ["es", "en", "pt"]) {
      const facts = locale(lang)?.memoryManager?.facts;
      expect(typeof facts?.sourceInferred).toBe("string");
      expect(facts.sourceInferred.length).toBeGreaterThan(0);
      expect(typeof facts?.sourcePeer).toBe("string");
      expect(facts.sourcePeer.length).toBeGreaterThan(0);
    }
  });
});
