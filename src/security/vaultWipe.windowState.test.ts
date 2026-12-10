/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * vaultWipe.windowState.test.ts — el estado de la ventana
 * entra en el borrado total, y la guardia de censo de la
 * cura de escritura atómica (cura de la cola de PC, espejo
 * del #473 del móvil).
 *
 * saveWindowState (app/electron/shell.ts) es el único
 * registro curado que vive en la BASE de userData, fuera de
 * los directorios del censo: su escritura durable usa un
 * temporal de nombre fijo (window-state.json.tmp), y los
 * dos nombres entran en WIPE_CENSUS como hizo el móvil con
 * los temporales de sus registros en su appReset. Los demás
 * registros curados viven bajo store/ o models/ y caen con
 * su directorio, como hasta hoy.
 *
 * La guardia de censo (la forma de A-4: las fuentes leídas
 * como texto) fija la cura entera: cada fichero curado
 * enruta su registro por writeFileDurable — o por el patrón
 * de costura, en el marcador de settings — y ninguno
 * conserva la escritura directa de su registro.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WIPE_CENSUS, wipeAllState } from "./vaultWipe.js";

describe("el estado de la ventana está en el censo del borrado total", () => {
  it("los dos nombres, el de estado y el de su temporal fijo, están en WIPE_CENSUS y el blob sigue primero", () => {
    expect(WIPE_CENSUS).toContain("window-state.json");
    expect(WIPE_CENSUS).toContain("window-state.json.tmp");
    expect(WIPE_CENSUS[0]).toBe("vault/nido-keyvault.json");
  });

  it("wipeAllState borra el estado de la ventana y su temporal de la base", () => {
    const base = mkdtempSync(join(tmpdir(), "nido-wipe-windowstate-"));
    try {
      writeFileSync(join(base, "window-state.json"), JSON.stringify({ width: 900 }));
      writeFileSync(join(base, "window-state.json.tmp"), JSON.stringify({ width: 90 }));
      writeFileSync(join(base, "nido-prefs.json"), "{}");
      const leftovers = wipeAllState(base);
      expect(leftovers).toEqual([]);
      expect(readdirSync(base)).toEqual([]);
    } finally {
      rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe("guardia de censo: ningún registro curado conserva su escritura directa", () => {
  const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8");

  it("el registro de importados escribe con writeFileDurable y no conserva writeFileSync", () => {
    const src = read("src", "models", "importedPacksRegistry.ts");
    expect(src).toContain("writeFileDurable(uri, JSON.stringify({ version: 1, packs }))");
    expect(src.includes("writeFileSync")).toBe(false);
  });

  it("los dos registros del motor escriben con writeFileDurable y no conserva writeFileSync", () => {
    const src = read("src", "inference", "LlamaEngine.ts");
    expect(src).toContain("writeFileDurable(this.crashGuardPath(), JSON.stringify(record))");
    expect(src).toContain("writeFileDurable(this.nativeSessionPath(), JSON.stringify(record))");
    expect(src.includes("writeFileSync")).toBe(false);
  });

  it("el asiento de mtime de packTrust escribe el diario con writeFileDurable y no conserva writeFileSync", () => {
    const src = read("src", "models", "packTrust.ts");
    expect(src).toContain("writeFileDurable(path, JSON.stringify(parsed, null, 2))");
    expect(src.includes("writeFileSync")).toBe(false);
  });

  it("el almacén sellado escribe con writeFileDurable y no conserva writeFileSync", () => {
    const src = read("src", "privacy", "keyManager.ts");
    expect(src).toContain("writeFileDurable(p, seal(dek, Buffer.from(value, \"utf8\")))");
    expect(src.includes("writeFileSync")).toBe(false);
  });

  it("la puerta de importación escribe el diario por su writeInstallRecords durable, sin writeFile directo", () => {
    const src = read("src", "services", "packImporter.ts");
    expect(src).toContain("writeFileDurable(path, JSON.stringify(records, null, 2))");
    expect(src.includes("writeFile(path")).toBe(false);
  });

  it("el marcador de ajustes se escribe a su temporal fijo y se renombra por la costura", () => {
    const src = read("src", "models", "settings.ts");
    const start = src.indexOf("async function noteSettingsRecovered");
    const end = src.indexOf("export async function takeSettingsRecoveryNotice");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const region = src.slice(start, end);
    // La forma atómica manda cuando la costura sabe renombrar:
    // el temporal fijo se escribe primero y el move lo promueve.
    // (Sin moveAsync, dobles antiguos, queda la escritura en el
    // sitio de writeSettings: la guarda fija la vía atómica.)
    expect(region).toContain("`${RECOVERY_MARKER_PATH}.tmp`");
    expect(region).toContain("writeAsStringAsync(tmp, json)");
    expect(region).toContain("move({ from: tmp, to: RECOVERY_MARKER_PATH })");
    expect(region.indexOf("writeAsStringAsync(tmp, json)")).toBeLessThan(
      region.indexOf("move({ from: tmp, to: RECOVERY_MARKER_PATH })"),
    );
  });

  it("el estado de la ventana se escribe con writeFileDurable y su temporal fijo, no con writeFileSync", () => {
    const src = read("app", "electron", "shell.ts");
    expect(src).toContain("writeFileDurable(statePath, JSON.stringify(state), { tmpPath: `${statePath}.tmp` })");
    expect(src.includes("writeFileSync")).toBe(false);
  });
});
