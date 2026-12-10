/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría externa B-6 y resto de A-3: la envoltura de contraseña
 * ata su cabecera (y, en el respaldo, la cabecera del respaldo) como
 * AAD de AES-GCM.
 *
 *  - Una envoltura nueva nace v2 y abre con su contraseña.
 *  - Cambiar la sal, el contexto o la versión no entrega DEK alguna.
 *  - Una envoltura v1 (sin AAD), creada antes, se sigue abriendo.
 *  - El fichero de custodia admite v2 solo para el proveedor de
 *    contraseña.
 *  - Un respaldo v3 cuya cabecera se toca deja de abrir con la
 *    contraseña buena; uno intacto abre.
 */
import { describe, it, expect, afterAll } from "vitest";
import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  GCM_NONCE_BYTES,
  PasswordCustodyProvider,
  SCRYPT_MAXMEM,
  SCRYPT_N,
  SCRYPT_P,
  SCRYPT_R,
  VaultUnlockError,
  readVaultBlob,
  vaultBlobPath,
  type WrappedBlob,
} from "./keyVault.js";
import { backupHeaderContext, unwrapBackupKey, type BackupManifest } from "./backup.js";

const PASS = "contraseña de prueba larga";
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** Una envoltura v1 como las de antes: scrypt sellado + AES-GCM sin AAD. */
function legacyV1Wrap(dek: Buffer, password: string): WrappedBlob {
  const salt = randomBytes(16);
  const kek = scryptSync(password, salt, 32, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM });
  const nonce = randomBytes(GCM_NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", kek, nonce);
  const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    provider: "contrasena",
    createdAt: new Date().toISOString(),
    params: { kdf: "scrypt", n: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, salt: salt.toString("base64") },
    wrapped: Buffer.concat([nonce, ct, tag]).toString("base64"),
  };
}

describe("B-6 · la envoltura de contraseña ata su cabecera", () => {
  it("nace v2 y abre con su contraseña", async () => {
    const dek = randomBytes(32);
    const p = new PasswordCustodyProvider(PASS);
    const blob = await p.wrap(dek);
    expect(blob.version).toBe(2);
    expect((await p.unwrap(blob)).equals(dek)).toBe(true);
  }, 60_000);

  it("con otra sal (y la misma etiqueta) no entrega DEK", async () => {
    const p = new PasswordCustodyProvider(PASS);
    const blob = await p.wrap(randomBytes(32));
    const tampered: WrappedBlob = { ...blob, params: { ...blob.params!, salt: randomBytes(16).toString("base64") } };
    await expect(p.unwrap(tampered)).rejects.toBeInstanceOf(VaultUnlockError);
  }, 60_000);

  it("un v2 rebajado a v1 a mano no abre: el cifrado lleva la AAD", async () => {
    const p = new PasswordCustodyProvider(PASS);
    const blob = await p.wrap(randomBytes(32));
    await expect(p.unwrap({ ...blob, version: 1 })).rejects.toBeInstanceOf(VaultUnlockError);
  }, 60_000);

  it("una envoltura v1 de antes se sigue abriendo", async () => {
    const dek = randomBytes(32);
    const blob = legacyV1Wrap(dek, PASS);
    expect((await new PasswordCustodyProvider(PASS).unwrap(blob)).equals(dek)).toBe(true);
  }, 60_000);

  it("con contexto: solo abre con los mismos bytes", async () => {
    const dek = randomBytes(32);
    const p = new PasswordCustodyProvider(PASS);
    const ctx = Buffer.from("cabecera A", "utf8");
    const blob = await p.wrap(dek, ctx);
    expect((await p.unwrap(blob, ctx)).equals(dek)).toBe(true);
    await expect(p.unwrap(blob, Buffer.from("cabecera B", "utf8"))).rejects.toBeInstanceOf(VaultUnlockError);
    await expect(p.unwrap(blob)).rejects.toBeInstanceOf(VaultUnlockError);
  }, 60_000);

  it("el fichero de custodia admite v2 solo para la contraseña", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "nido-b6-"));
    dirs.push(dir);
    mkdirSync(dir, { recursive: true });
    const blob = await new PasswordCustodyProvider(PASS).wrap(randomBytes(32));
    writeFileSync(vaultBlobPath(dir), JSON.stringify(blob));
    expect(readVaultBlob(dir).version).toBe(2);
    writeFileSync(vaultBlobPath(dir), JSON.stringify({ ...blob, provider: "tpm" }));
    expect(() => readVaultBlob(dir)).toThrow();
    writeFileSync(vaultBlobPath(dir), JSON.stringify({ ...blob, version: 3 }));
    expect(() => readVaultBlob(dir)).toThrow();
  }, 60_000);
});

describe("A-3 · el respaldo v3 ata su cabecera a la envoltura", () => {
  const entries = [
    { path: "store/nido_memory.db", bytes: 4096, sha256: "a".repeat(64), sha256Kind: "bytes" as const },
    { path: "store/nido_memory.db.format.json", bytes: 80, sha256: "b".repeat(64), sha256Kind: "bytes" as const },
  ];

  async function v3(dek: Buffer): Promise<BackupManifest> {
    const head = { format: "nido-pc-backup" as const, version: 3 as const, createdAt: "2026-12-06T22:00:00.000Z", app: "nido-pc" as const, entries };
    const keyWrap = await new PasswordCustodyProvider(PASS).wrap(dek, backupHeaderContext(head));
    return { ...head, keyWrap };
  }

  it("intacto abre con su contraseña", async () => {
    const dek = randomBytes(32);
    const m = await v3(dek);
    expect((await unwrapBackupKey(m, PASS)).equals(dek)).toBe(true);
  }, 60_000);

  it("con una huella cambiada, una entrada quitada o la fecha tocada, no abre", async () => {
    const m = await v3(randomBytes(32));
    const otraHuella: BackupManifest = { ...m, entries: [{ ...entries[0]!, sha256: "c".repeat(64) }, entries[1]!] };
    const sinEntrada: BackupManifest = { ...m, entries: [entries[0]!] };
    const reordenado: BackupManifest = { ...m, entries: [entries[1]!, entries[0]!] };
    const otraFecha: BackupManifest = { ...m, createdAt: "2026-12-07T00:00:00.000Z" };
    for (const bad of [otraHuella, sinEntrada, reordenado, otraFecha]) {
      await expect(unwrapBackupKey(bad, PASS)).rejects.toBeInstanceOf(VaultUnlockError);
    }
  }, 120_000);

  it("la forma de la cabecera no depende del orden de las claves del JSON", () => {
    const a = backupHeaderContext({ format: "nido-pc-backup", version: 3, createdAt: "x", app: "nido-pc", entries });
    const reordered = entries.map((e) => ({ sha256Kind: e.sha256Kind, sha256: e.sha256, bytes: e.bytes, path: e.path }));
    const b = backupHeaderContext({ app: "nido-pc", entries: reordered, createdAt: "x", version: 3, format: "nido-pc-backup" });
    expect(a.equals(b)).toBe(true);
  });
});
