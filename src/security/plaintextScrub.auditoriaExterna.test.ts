/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría externa M-4: tras migrar una base en claro a SQLCipher, el
 * rename dejaba los bytes en claro en el inodo viejo. Ahora ese inodo
 * se sobrescribe con ceros cuando la cifrada ya verificó.
 *
 * Para mirar el inodo viejo después del rename, la prueba le pone un
 * enlace duro antes de migrar: el enlace sigue apuntando a él. En
 * Windows los enlaces duros existen en NTFS, pero la semántica de
 * renombrar sobre un fichero abierto depende del sistema; el borrado
 * es de mejor esfuerzo y la prueba solo cobra que la migración termina
 * bien allí.
 */
import { describe, it, expect, afterAll } from "vitest";
import Database from "better-sqlite3-multiple-ciphers";
import { existsSync, linkSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { dbPaths, migratePlaintextToEncrypted, openSecureDatabase } from "./secureDatabase.js";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const CANARIO = "canario-en-claro-m4-7f3a";

describe("M-4 · los bytes en claro se borran tras migrar", () => {
  it("el inodo viejo queda a ceros y la base nueva abre cifrada con su dato", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "nido-m4-"));
    dirs.push(dir);
    const name = "claro.db";
    const p = dbPaths(dir, name);
    const plain = new Database(p.main);
    plain.exec(`CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('${CANARIO}')`);
    plain.close();
    expect(readFileSync(p.main).includes(Buffer.from(CANARIO))).toBe(true);

    const link = `${p.main}.enlace-viejo`;
    linkSync(p.main, link);
    const dek = randomBytes(32);
    migratePlaintextToEncrypted(dir, name, dek);

    expect(readFileSync(p.main).includes(Buffer.from(CANARIO))).toBe(false);
    if (process.platform !== "win32") {
      const old = readFileSync(link);
      expect(old.length).toBeGreaterThan(0);
      expect(old.every((b) => b === 0)).toBe(true);
    }
    for (const s of p.sidecars) expect(existsSync(s)).toBe(false);

    const db = openSecureDatabase(p.main, dek);
    expect(db.prepare("SELECT x FROM t").get()).toEqual({ x: CANARIO });
    db.close();
  });
});
