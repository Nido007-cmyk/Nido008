/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría externa M-2: un byte tocado en una página LIBRE de la base
 * cifrada pasaba integrity_check (que solo lee las páginas vivas) y la
 * base se entregaba. Ahora openSecureDatabase recalcula el HMAC de
 * todas las páginas al abrir una base existente.
 *
 * La batería cobra las dos caras: la fórmula del HMAC coincide con la
 * de la librería (una base limpia verifica entera, también tras
 * escribir y borrar), y una página libre tocada se rechaza, cuando la
 * verificación antigua la dejaba pasar.
 */
import { describe, it, expect, afterAll } from "vitest";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  SecureDbOpenError,
  openSecureDatabase,
  rawOpenEncrypted,
  verifyAllPageMacs,
  verifyHandle,
} from "./secureDatabase.js";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** Una base con una tabla pequeña viva y una grande borrada: sus páginas quedan libres al final. */
function baseConPaginasLibres(): { file: string; dek: Buffer; pageSize: number } {
  const dir = mkdtempSync(path.join(tmpdir(), "nido-m2-"));
  dirs.push(dir);
  const file = path.join(dir, "m2.db");
  const dek = randomBytes(32);
  const db = openSecureDatabase(file, dek);
  db.exec("CREATE TABLE viva (x TEXT); INSERT INTO viva VALUES ('dato')");
  db.exec("CREATE TABLE grande (x TEXT)");
  const ins = db.prepare("INSERT INTO grande VALUES (?)");
  for (let i = 0; i < 400; i++) ins.run("relleno ".repeat(40) + i);
  db.exec("DROP TABLE grande");
  const free = Number(db.pragma("freelist_count", { simple: true }));
  expect(free).toBeGreaterThan(5);
  const pageSize = Number(db.pragma("page_size", { simple: true }));
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.close();
  return { file, dek, pageSize };
}

describe("M-2 · HMAC de todas las páginas al abrir", () => {
  it("una base limpia, escrita y con páginas libres, verifica entera y abre", () => {
    const { file, dek, pageSize } = baseConPaginasLibres();
    expect(statSync(file).size % pageSize).toBe(0);
    expect(() => verifyAllPageMacs(file, dek, pageSize)).not.toThrow();
    const db = openSecureDatabase(file, dek);
    expect(db.prepare("SELECT x FROM viva").get()).toEqual({ x: "dato" });
    db.close();
  });

  it("un byte tocado en la última página (libre) pasa integrity_check, pero ya no abre", () => {
    const { file, dek, pageSize } = baseConPaginasLibres();
    const bytes = readFileSync(file);
    const last = bytes.length - pageSize;
    bytes[last + 100] = bytes[last + 100]! ^ 0xff;
    writeFileSync(file, bytes);

    // La verificación antigua (lectura real + integrity_check) no lo ve.
    const raw = rawOpenEncrypted(file, dek);
    expect(() => verifyHandle(raw)).not.toThrow();
    raw.close();

    expect(() => verifyAllPageMacs(file, dek, pageSize)).toThrow(SecureDbOpenError);
    expect(() => openSecureDatabase(file, dek)).toThrow(/no verifica su HMAC/);
  });

  it("un fichero truncado a media página no abre", () => {
    const { file, dek, pageSize } = baseConPaginasLibres();
    const bytes = readFileSync(file);
    writeFileSync(file, bytes.subarray(0, bytes.length - pageSize / 2));
    expect(() => verifyAllPageMacs(file, dek, pageSize)).toThrow(/no es múltiplo de la página/);
  });

  it("con otra clave, la comprobación de páginas no pasa", () => {
    const { file, pageSize } = baseConPaginasLibres();
    expect(() => verifyAllPageMacs(file, randomBytes(32), pageSize)).toThrow(SecureDbOpenError);
  });
});
