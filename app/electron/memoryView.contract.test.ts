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

const appSrc = readAppSource();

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

// ---------------------------------------------------------------------------
// CPC-3 · el contrato de la tarjeta de la memoria portable, en el
// mismo fichero que el contrato de la ronda 16 de arriba. La
// primera versión del bloque 2 sobrescribió este fichero por
// error y dejó fuera los casos H-3 sin que la CI lo notara (los
// casos ausentes no fallan); esta fusión es la cura, asentada
// en el papel de la tanda.

import path from "node:path";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const memExportServicesSrc = readServicesSource();
const memExportPreloadSrc = readFileSync(fileURLToPath(new URL("./preload.ts", import.meta.url)), "utf8");

const locales: Record<string, Record<string, string>> = {};
for (const lang of ["en", "es", "pt"]) {
  const parsed = JSON.parse(
    readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8"),
  ) as Record<string, unknown>;
  locales[lang] = parsed["pcSurface"] as Record<string, string>;
}

function cut(from: string, to: string): string {
  const a = appSrc.indexOf(from);
  expect(a, `ancla no encontrada: ${from}`).toBeGreaterThanOrEqual(0);
  const b = indexOfTopLevel(appSrc, to, a + from.length);
  return appSrc.slice(a, b === -1 ? undefined : b);
}

const card = cut("function VaultMemoryCard(", "\nfunction VaultBackupCard(");
const securityTab = cut('{shownTab === "security" && boot.vault.unlocked && (', '{shownTab === "tone"');

describe("CPC-3 · la tarjeta de la memoria portable", () => {
  it("está montada en la pestaña de seguridad, con la bóveda desbloqueada, junto a la del respaldo", () => {
    const backupAt = securityTab.indexOf("<VaultBackupCard");
    const memoryAt = securityTab.indexOf("<VaultMemoryCard");
    expect(backupAt).toBeGreaterThanOrEqual(0);
    expect(memoryAt).toBeGreaterThan(backupAt);
  });

  it("usa las tres funciones del preload y el diálogo de guardar existente", () => {
    expect(card).toContain("window.nido.memoryExport(");
    expect(card).toContain("window.nido.memoryImportPreview(");
    expect(card).toContain("window.nido.memoryImport(");
    expect(card).toContain("window.nido.exportSaveDialog(");
    expect(card).toContain("window.nido.docFilePath(");
  });

  it("enseña la clave solo en el panel del gesto, y al cerrarlo la clave sale del estado", () => {
    expect(card).toContain("exported.identity");
    expect(card).toContain("closeExportPanel");
    const close = card.slice(card.indexOf("const closeExportPanel"));
    expect(close.slice(0, close.indexOf("};"))).toContain("setExported(null)");
    // La tarjeta no persiste la clave en ningún otro sitio.
    expect(card).not.toContain("localStorage");
    expect(card).not.toContain("sessionStorage");
  });

  it("la previa va antes del gesto: sin previa no hay botón de importar", () => {
    expect(card).toContain("{preview && (");
    // El botón que llama al gesto vive dentro del bloque de
    // la previa, y el gesto es el que cruza al canal.
    const previewBlock = card.slice(card.indexOf("{preview && ("));
    expect(previewBlock).toContain("onClick={() => void doImport()}");
    const gesture = card.slice(card.indexOf("const doImport"));
    expect(gesture).toContain("window.nido.memoryImport(");
  });

  it("el cuerpo declara el alcance I-3 y las tres lenguas traen la familia entera", () => {
    expect(card).toContain('P("vaultMemoryScope")');
    const en = locales["en"]["vaultMemoryScope"] ?? "";
    expect(en).toContain("does not include your contacts or your calendar");
    const family = Object.keys(locales["en"]).filter((k) => k.startsWith("vaultMemory"));
    expect(family.length).toBeGreaterThanOrEqual(30);
    for (const lang of ["es", "pt"]) {
      const theirs = Object.keys(locales[lang]).filter((k) => k.startsWith("vaultMemory"));
      expect(theirs.sort()).toEqual(family.sort());
      for (const k of family) {
        expect(locales[lang][k], `${lang}:${k} vacía`).toBeTruthy();
        // Regla de tono de la casa: sin guiones largos en el texto visible.
        expect(locales[lang][k], `${lang}:${k} con guion largo`).not.toContain("—");
      }
    }
    for (const k of family) expect(locales["en"][k]).not.toContain("—");
  });

  it("cada razón de los canales tiene su clave de letra en los tres idiomas", () => {
    for (const key of [
      "vaultMemoryLocked",
      "vaultMemoryNoDest",
      "vaultMemoryExportFailed",
      "vaultMemoryReadFailed",
      "vaultMemoryImportFailed",
      "vaultMemoryBadKey",
      "vaultMemoryWrongKey",
      "vaultMemoryDamaged",
      "vaultMemoryNotJson",
      "vaultMemoryWrongFormat",
      "vaultMemoryUnsupportedVersion",
      "vaultMemoryInvalid",
      "vaultMemoryTooLarge",
    ]) {
      expect(card, `la tarjeta no mapea ${key}`).toContain(`P("${key}")`);
      for (const lang of ["en", "es", "pt"]) expect(locales[lang][key], `${lang}:${key}`).toBeTruthy();
    }
  });
});
