/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría externa B-5: la DEK entra a SQLCipher por un Buffer que
 * se pone a ceros, nunca dentro del texto de un PRAGMA. Se cobra la
 * forma de la especificación, que el Buffer se borra tras usarlo, y
 * que una base creada así abre, rota de clave y no abre con otra.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { rawKeySpec, rawOpenEncrypted, rekeyDatabaseFile, verifyEncryptedFile } from "./secureDatabase.js";

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("B-5 · la DEK por Buffer", () => {
  it("la especificación es x'<hex>' en minúsculas, byte a byte", () => {
    const dek = Buffer.alloc(32, 0);
    dek[0] = 0xab;
    dek[31] = 0x0f;
    const spec = rawKeySpec(dek);
    const text = spec.toString("latin1");
    expect(text).toBe(`x'${dek.toString("hex")}'`);
    expect(spec.length).toBe(67);
  });

  it("rechaza una DEK que no es de 32 bytes", () => {
    expect(() => rawKeySpec(Buffer.alloc(16))).toThrow();
  });

  it("el Buffer de la especificación queda a ceros tras abrir", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "nido-b5-"));
    dirs.push(dir);
    const fill = vi.spyOn(Buffer.prototype, "fill");
    const db = rawOpenEncrypted(path.join(dir, "a.db"), randomBytes(32));
    db.exec("CREATE TABLE t (x INTEGER)");
    db.close();
    const zeroed = fill.mock.contexts.some((ctx, i) => fill.mock.calls[i]?.[0] === 0 && (ctx as Buffer).length === 67);
    expect(zeroed).toBe(true);
  });

  it("una base creada así abre con su clave, rota y deja de abrir con la vieja", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "nido-b5-"));
    dirs.push(dir);
    const file = path.join(dir, "b.db");
    const oldDek = randomBytes(32);
    const newDek = randomBytes(32);
    const db = rawOpenEncrypted(file, oldDek);
    db.exec("CREATE TABLE t (x INTEGER); INSERT INTO t VALUES (7)");
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.close();
    expect(readFileSync(file).subarray(0, 16).toString("latin1")).not.toContain("SQLite format 3");
    verifyEncryptedFile(file, oldDek);
    rekeyDatabaseFile(file, oldDek, newDek);
    verifyEncryptedFile(file, newDek);
    expect(() => verifyEncryptedFile(file, oldDek)).toThrow();
  });

  it("la fuente ya no lleva la clave dentro del texto de un PRAGMA", () => {
    const src = readFileSync(path.join(process.cwd(), "src", "security", "secureDatabase.ts"), "utf8");
    expect(src).not.toMatch(/pragma\(`(re)?key = /);
    expect(src).toContain("db.key(spec)");
    expect(src).toContain("db.rekey(spec)");
  });
});
