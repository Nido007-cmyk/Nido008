/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría 2026-12-15 (PA19): los respaldos no se cruzan entre el
 * móvil y la PC. Un `.nidobackup.json` del móvil que llega a la puerta
 * de restaurar de PC se nombra como lo que es, no como «dañado», y la
 * persona sabe que la memoria portable es el camino entre los dos.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { BackupError, BackupFromPhoneError, looksLikePhoneBackup, readBackupContainer } from "./backup.js";

const dir = mkdtempSync(join(tmpdir(), "nido-respaldo-movil-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("PA19 · el respaldo del móvil en la PC", () => {
  it("un .nidobackup.json del móvil se rechaza como respaldo del móvil, sin tocar nada", () => {
    const f = join(dir, "nido.nidobackup.json");
    writeFileSync(f, JSON.stringify({ format: "nidobackup", version: 1, manifest: {}, db: "AAAA", knowledge: null }));
    expect(() => readBackupContainer(f)).toThrow(BackupFromPhoneError);
  });

  it("también con espacio delante y con marca de orden de bytes", () => {
    expect(looksLikePhoneBackup(Buffer.from('﻿  {\n  "format" : "nidobackup", "version": 1}'))).toBe(true);
  });

  it("cualquier otro fichero sigue siendo «no es un respaldo», no del móvil", () => {
    const f = join(dir, "otro.bin");
    writeFileSync(f, Buffer.from('{"format":"otra-cosa"} y bytes sueltos'));
    let err: unknown;
    try {
      readBackupContainer(f);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(BackupError);
    expect(err).not.toBeInstanceOf(BackupFromPhoneError);
  });

  it("las cuatro puertas de restaurar dicen «from-phone» y las dos pantallas lo explican en los tres idiomas", () => {
    const ipc = readFileSync("app/electron/ipcBackup.ts", "utf8");
    expect(ipc.match(/BackupFromPhoneError\) return \{ ok: false, reason: "from-phone" \}/g)?.length).toBe(4);
    for (const f of ["app/src/App/VaultGate.tsx", "app/src/App/SettingsCards.tsx"]) {
      expect(readFileSync(f, "utf8")).toContain('case "from-phone":\n        return P("vaultRestoreFromPhone");');
    }
    for (const lang of ["es", "en", "pt"]) {
      const j = JSON.parse(readFileSync(`src/i18n/locales/${lang}.json`, "utf8"));
      expect(typeof j.pcSurface.vaultRestoreFromPhone).toBe("string");
      expect(j.pcSurface.vaultRestoreFromPhone.length).toBeGreaterThan(40);
    }
  });
});
