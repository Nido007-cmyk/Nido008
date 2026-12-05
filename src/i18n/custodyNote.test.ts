/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · la letra de la custodia
 * recuperada: `vaultRecoveredCustodyNote` prometía
 * «Puedes reactivarla en Ajustes, en Seguridad» y ese
 * control no existe en ninguna superficie (la custodia
 * se elige solo al crear la bóveda:
 * selectCustodyProvider en security/keyVault.ts; la
 * rotación conserva el proveedor). La letra curada dice
 * la verdad en los tres idiomas: queda desactivada en
 * esta bóveda y la custodia se elige al crearla. La
 * batería fija que ninguna de las tres promete un
 * control de Ajustes que no existe.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

function note(lang: string): string {
  const locale = JSON.parse(
    readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8"),
  ) as Record<string, unknown>;
  let found = "";
  const walk = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === "vaultRecoveredCustodyNote" && typeof v === "string") found = v;
      else walk(v);
    }
  };
  walk(locale);
  return found;
}

describe("la nota de custodia recuperada no promete un control que no existe", () => {
  it("es: no manda a Ajustes y dice que la custodia se elige al crear", () => {
    const t = note("es");
    expect(t).not.toMatch(/reactivarla en Ajustes/i);
    expect(t).toMatch(/se elige solo al crear/i);
  });

  it("en: no manda a Settings y dice que la custodia se elige al crear", () => {
    const t = note("en");
    expect(t).not.toMatch(/turn it on again in Settings/i);
    expect(t).toMatch(/chosen only when a vault is created/i);
  });

  it("pt: no manda a Ajustes y dice que a custódia se escolhe ao criar", () => {
    const t = note("pt");
    expect(t).not.toMatch(/ligá-la de novo em Ajustes/i);
    expect(t).toMatch(/só se escolhe quando o cofre é criado/i);
  });
});

describe("auditoría final · F-10: la vista de Emergencia declara que no sustituye la ayuda", () => {
  const body = (lang: string): string => {
    const locale = JSON.parse(
      readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8"),
    ) as Record<string, unknown>;
    let found = "";
    const walk = (node: unknown): void => {
      if (typeof node !== "object" || node === null) return;
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (k === "emergencyBody" && typeof v === "string") found = v;
        else walk(v);
      }
    };
    walk(locale);
    return found;
  };

  it("los tres idiomas llevan la declaración de no sustitución", () => {
    expect(body("es")).toMatch(/no sustituye la ayuda de emergencia/i);
    expect(body("en")).toMatch(/does not replace emergency help/i);
    expect(body("pt")).toMatch(/não substitui a ajuda de emergência/i);
  });
});
