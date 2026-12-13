/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * CPC-3 · la memoria portable llega a la superficie: los tres
 * canales (`nido:memory-export`, `nido:memory-import-preview`,
 * `nido:memory-import`) existen en services.ts sobre el
 * llamante de la pieza (memoryExportCaller.ts), no sobre el
 * respaldo entero; los tres exigen la sesión de la bóveda; y
 * las razones de error de la importación son exactamente el
 * conjunto tipado del diseño (los códigos de MemoryImportError
 * más las razones propias del canal).
 *
 * La forma es la de los contratos de cableado de la casa:
 * censo sobre la fuente del principal y del preload, con la
 * fragilidad declarada; el gesto en vivo lo firma la pasada
 * sobre la app instalada, que la CI no cubre (prep-cpc3 §5.6.5).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const services = readServicesSource();
const preload = readFileSync(path.join(process.cwd(), "app", "electron", "preload.ts"), "utf8");

function channelBlock(channel: string): string {
  const a = services.indexOf(`handle("${channel}"`);
  expect(a, `canal no encontrado: ${channel}`).toBeGreaterThanOrEqual(0);
  const b = services.indexOf('handle("', a + 10);
  return services.slice(a, b === -1 ? undefined : b);
}

describe("CPC-3 · cableado de la memoria portable en el principal", () => {
  it("los tres canales están registrados con handle(...)", () => {
    for (const ch of ["nido:memory-export", "nido:memory-import-preview", "nido:memory-import"]) {
      expect(services).toContain(`handle("${ch}"`);
    }
  });

  it("los tres exigen sesión antes de tocar nada", () => {
    for (const ch of ["nido:memory-export", "nido:memory-import-preview", "nido:memory-import"]) {
      const block = channelBlock(ch);
      const locked = block.indexOf('if (!session) return { ok: false, reason: "locked" }');
      expect(locked, `${ch} sin puerta de sesión`).toBeGreaterThanOrEqual(0);
      // La puerta va antes que cualquier uso del llamante.
      const callerUse = Math.min(
        ...["exportPortableMemory(", "previewPortableMemoryImport(", "importPortableMemory("]
          .map((n) => block.indexOf(n))
          .filter((i) => i >= 0),
      );
      expect(locked).toBeLessThan(callerUse);
    }
  });

  it("el export pasa por el llamante de la pieza, no por backup", () => {
    const block = channelBlock("nido:memory-export");
    expect(block).toContain("exportPortableMemory(");
    expect(block).not.toContain("exportVaultBackup");
    expect(block).not.toContain("createBackup");
    // La identidad viaja en la respuesta del gesto.
    expect(block).toContain("identity: out.identity");
    expect(block).toContain('reason: "no-dest"');
    expect(block).toContain('reason: "export-failed"');
  });

  it("la previa no fusiona nada y el gesto sí, y los dos traducen MemoryImportError a su razón", () => {
    const preview = channelBlock("nido:memory-import-preview");
    expect(preview).toContain("previewPortableMemoryImport(");
    expect(preview).not.toContain("importPortableMemory(");
    const gesture = channelBlock("nido:memory-import");
    expect(gesture).toContain("importPortableMemory(");
    for (const block of [preview, gesture]) {
      expect(block).toContain("err instanceof MemoryImportError");
      expect(block).toContain("reason: err.code");
    }
    expect(preview).toContain('reason: "read-failed"');
    expect(gesture).toContain('reason: "import-failed"');
  });

  it("las razones de la importación son exactamente el conjunto tipado del diseño", () => {
    // Los códigos de la pieza (MemoryImportError) que el canal
    // deja pasar tal cual, más las razones propias del canal.
    const pieceCodes = ["bad-key", "wrong-key", "damaged", "not-json", "wrong-format", "unsupported-version", "invalid", "too-large"];
    const core =
      readFileSync(path.join(process.cwd(), "src", "security", "memoryExport.ts"), "utf8") +
      readFileSync(path.join(process.cwd(), "src", "security", "memoryExport.pure.ts"), "utf8");
    for (const code of pieceCodes) {
      // Cada código existe en la unión tipada de la pieza.
      expect(core, `código ausente en la pieza: ${code}`).toContain(`"${code}"`);
    }
    const surface = readAppSource();
    for (const reason of [...pieceCodes, "locked", "read-failed", "import-failed"]) {
      expect(surface, `razón sin letra en la tarjeta: ${reason}`).toContain(`case "${reason}":`);
    }
  });

  it("el preload expone las tres funciones a sus canales", () => {
    expect(preload).toContain('memoryExport: (args: unknown) => ipcRenderer.invoke("nido:memory-export", args)');
    expect(preload).toContain('ipcRenderer.invoke("nido:memory-import-preview", args)');
    expect(preload).toContain('memoryImport: (args: unknown) => ipcRenderer.invoke("nido:memory-import", args)');
  });

  it("ningún canal acepta bytes del render: los ficheros se leen y escriben por ruta en el principal", () => {
    for (const ch of ["nido:memory-export", "nido:memory-import-preview", "nido:memory-import"]) {
      const block = channelBlock(ch);
      if (ch === "nido:memory-export") expect(block).toContain("destPath: string");
      if (ch !== "nido:memory-export") expect(block).toContain("srcPath: string");
      expect(block).not.toContain("Uint8Array");
      expect(block).not.toContain("ArrayBuffer");
    }
  });
});
