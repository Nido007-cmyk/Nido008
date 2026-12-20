/**
 * Batería del paso 4 de E2 (rotación crash-safe): R-1 y R-2.
 * R-2 incluye el barrido de bytes del staging: ninguna DEK (vieja o
 * nueva) aparece en el fichero sellado en crudo, hex ni base64.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { PasswordCustodyProvider, initializeVault, type WrappedBlob } from "./keyVault.js";
import {
  RotationError,
  recoverPendingRotation,
  rotateDatabaseKeys,
} from "./keyRotation.js";
import {
  SimulatedCrashError,
  openSecureDatabase,
  rawOpenEncrypted,
  rekeyDatabaseFile,
  verifyHandle,
} from "./secureDatabase.js";
import { hasRotationStaging, readRotationStaging, rotationStagingPath } from "./stagingSeal.js";
import { VaultSession } from "./vaultSession.js";

const HEAVY = 180_000;
const PASS = "contrasena-de-rotacion · prueba";
const CANARIO_A = "CANARIO-ROTACION-A::base a";
const CANARIO_B = "CANARIO-ROTACION-B::base b";
const DBS = ["a.db", "b.db"];

let dir: string;
let session: VaultSession;
let oldDek: Buffer;

const providers = () => [new PasswordCustodyProvider(PASS)];

async function setupVaultWithDbs(): Promise<void> {
  dir = await mkdtemp(path.join(os.tmpdir(), "nido-e2-rot-"));
  const provider = new PasswordCustodyProvider(PASS);
  await initializeVault(dir, provider);
  session = await VaultSession.unlock(dir, providers());
  oldDek = Buffer.from(session.dek);
  for (const [name, canario] of [[DBS[0], CANARIO_A], [DBS[1], CANARIO_B]] as const) {
    const db = openSecureDatabase(path.join(dir, name), session.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run(canario);
    db.close();
  }
}

beforeEach(setupVaultWithDbs, HEAVY);

afterEach(async () => {
  session.lock();
  await rm(dir, { recursive: true, force: true });
});

function opensWith(dbName: string, dek: Buffer): boolean {
  try {
    const db = rawOpenEncrypted(path.join(dir, dbName), dek);
    try {
      verifyHandle(db);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

function contentOf(dbName: string, dek: Buffer): string {
  const db = openSecureDatabase(path.join(dir, dbName), dek);
  const row = db.prepare("SELECT v FROM t").get() as { v: string };
  db.close();
  return row.v;
}

describe("R-1 · rotación multi-base", () => {
  it("todas las bases pasan a la DEK nueva, el contenido queda íntegro y la vieja deja de abrir", { timeout: HEAVY }, async () => {
    const result = await rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers() });
    expect(result.rotated).toEqual(DBS);
    expect(hasRotationStaging(dir)).toBe(false);
    const newDek = Buffer.from(session.dek);
    expect(newDek.equals(oldDek)).toBe(false);
    for (const name of DBS) {
      expect(opensWith(name, newDek)).toBe(true);
      expect(opensWith(name, oldDek)).toBe(false);
    }
    expect(contentOf(DBS[0], newDek)).toBe(CANARIO_A);
    expect(contentOf(DBS[1], newDek)).toBe(CANARIO_B);
    // La bóveda desenvuelve a la DEK adoptada por la sesión.
    const otra = await VaultSession.unlock(dir, providers());
    expect(otra.dek.equals(newDek)).toBe(true);
    otra.lock();
  });

  it("sin re-autenticación no hay rotación: contraseña equivocada y nada se toca", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({
        dir,
        dbNames: DBS,
        session,
        providers: [new PasswordCustodyProvider("contrasena-equivocada")],
      }),
    ).rejects.toThrow(RotationError);
    expect(hasRotationStaging(dir)).toBe(false);
    for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
  });
});

describe("R-2 · cortes a mitad de rotación", () => {
  it("corte tras el primer rekey: el staging no contiene ninguna DEK y la recuperación revierte", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "duringRekey" }),
    ).rejects.toThrow(SimulatedCrashError);
    expect(hasRotationStaging(dir)).toBe(true);
    // Estado partido: la primera base ya va con la nueva; la segunda, con la vieja.
    const payload = await readRotationStaging(dir, providers());
    const newDek = payload!.newDek;
    expect(opensWith(DBS[0], newDek)).toBe(true);
    expect(opensWith(DBS[1], oldDek)).toBe(true);
    // Barrido de bytes del staging: ninguna DEK en crudo, hex ni base64.
    const raw = readFileSync(rotationStagingPath(dir));
    for (const dek of [oldDek, newDek]) {
      expect(raw.indexOf(dek)).toBe(-1);
      expect(raw.indexOf(Buffer.from(dek.toString("hex"), "utf8"))).toBe(-1);
      expect(raw.indexOf(Buffer.from(dek.toString("base64"), "utf8"))).toBe(-1);
    }
    // La custodia aún envuelve la vieja: la recuperación revierte.
    const outcome = await recoverPendingRotation({ dir, providers: providers(), session });
    expect(outcome).toBe("reverted");
    expect(hasRotationStaging(dir)).toBe(false);
    for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
    expect(contentOf(DBS[0], oldDek)).toBe(CANARIO_A);
    expect(existsSync(rotationStagingPath(dir))).toBe(false);
  });

  it("fallo al guardar la custodia: los rekeys se revierten solos y no queda staging", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "custodySave" }),
    ).rejects.toThrow(RotationError);
    expect(hasRotationStaging(dir)).toBe(false);
    for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
    expect(session.dek.equals(oldDek)).toBe(true);
  });

  it("un error a mitad del rekey (no un apagón): lo rotado vuelve a la DEK vieja al momento y no queda staging", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "rekeyError" }),
    ).rejects.toThrow(/se revirtió/);
    expect(hasRotationStaging(dir)).toBe(false);
    // Sin esperar a ninguna recuperación: las dos bases abren ya con la vieja.
    for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
    expect(contentOf("a.db", oldDek)).toBe(CANARIO_A);
    expect(session.dek.equals(oldDek)).toBe(true);
  });

  it("PC-09: una reversión que falla en una base no aborta las demás, y la recuperación del arranque la completa", { timeout: HEAVY }, async () => {
    // La custodia falla y la reversión de la PRIMERA base
    // también: la segunda se revierte igual, el error nombra
    // la delegación al arranque y el staging se conserva.
    let thrown: unknown = null;
    try {
      await rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "duringRevert" });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(RotationError);
    const message = (thrown as Error).message;
    expect(message).toContain("delegada al arranque");
    expect(message).toContain(path.join(dir, DBS[0]));
    expect(hasRotationStaging(dir)).toBe(true);
    // Estado partido y nombrado: la primera base quedó con
    // la DEK nueva; la segunda volvió a la vieja.
    const payload = await readRotationStaging(dir, providers());
    const newDek = payload!.newDek;
    expect(opensWith(DBS[0], newDek)).toBe(true);
    expect(opensWith(DBS[1], oldDek)).toBe(true);
    // La delegación funciona: la custodia restaurada
    // envuelve la vieja, la recuperación revierte la que
    // quedó con la nueva y el staging se limpia.
    const outcome = await recoverPendingRotation({ dir, providers: providers(), session });
    expect(outcome).toBe("reverted");
    expect(hasRotationStaging(dir)).toBe(false);
    for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
    expect(contentOf(DBS[0], oldDek)).toBe(CANARIO_A);
    expect(contentOf(DBS[1], oldDek)).toBe(CANARIO_B);
  });

  it("corte tras guardar la custodia (antes de limpiar): la recuperación completa la rotación", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "afterCustodySave" }),
    ).rejects.toThrow(SimulatedCrashError);
    expect(hasRotationStaging(dir)).toBe(true);
    const outcome = await recoverPendingRotation({ dir, providers: providers(), session });
    expect(outcome).toBe("completed");
    expect(hasRotationStaging(dir)).toBe(false);
    const newDek = Buffer.from(session.dek);
    expect(newDek.equals(oldDek)).toBe(false);
    for (const name of DBS) {
      expect(opensWith(name, newDek)).toBe(true);
      expect(opensWith(name, oldDek)).toBe(false);
    }
    // Sin staging, recuperar otra vez es un no-op declarado.
    expect(await recoverPendingRotation({ dir, providers: providers() })).toBe("none");
  });
});

describe("arreglos ATAQUE-4 · pre-vuelo y custodia verificada", () => {
  it("D-5/E-04 · una base ausente en dbNames detiene la rotación: no se crea, no hay staging, la otra queda intacta", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: [DBS[0], "fantasma.db"], session, providers: providers() }),
    ).rejects.toThrow(RotationError);
    expect(existsSync(path.join(dir, "fantasma.db"))).toBe(false); // El rekey ya no CREA bases vacías.
    expect(hasRotationStaging(dir)).toBe(false);
    expect(contentOf(DBS[0], oldDek)).toBe(CANARIO_A);
  });

  it("D-5/E-05 · una base que abre con OTRA clave detiene la rotación en el pre-vuelo, sin estado partido", { timeout: HEAVY }, async () => {
    const ajena = openSecureDatabase(path.join(dir, "ajena.db"), randomBytes(32));
    ajena.exec("CREATE TABLE t (v TEXT NOT NULL)");
    ajena.prepare("INSERT INTO t VALUES (?)").run("dato-ajeno");
    ajena.close();
    await expect(
      rotateDatabaseKeys({ dir, dbNames: [DBS[0], "ajena.db"], session, providers: providers() }),
    ).rejects.toThrow(RotationError);
    expect(hasRotationStaging(dir)).toBe(false);
    expect(contentOf(DBS[0], oldDek)).toBe(CANARIO_A); // La primera no quedó re-cifrada a medias.
    expect(session.dek.equals(oldDek)).toBe(true);
  });

  it("D-4/E-06 · un proveedor que envuelve OTRA clave: la rotación se declara fallida, las bases y la bóveda quedan con la DEK vieja", { timeout: HEAVY }, async () => {
    class ProveedorMentiroso extends PasswordCustodyProvider {
      override async wrap(): Promise<WrappedBlob> {
        return super.wrap(randomBytes(32)); // Envuelve basura, no la DEK dada.
      }
    }
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: [new ProveedorMentiroso(PASS)] }),
    ).rejects.toThrow(RotationError);
    expect(hasRotationStaging(dir)).toBe(false);
    for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
    expect(session.dek.equals(oldDek)).toBe(true);
    // La bóveda restaurada sigue desenvolviendo la DEK vieja (el blob
    // mentiroso no quedó en disco).
    const otra = await VaultSession.unlock(dir, providers());
    expect(otra.dek.equals(oldDek)).toBe(true);
    otra.lock();
  });
});

/** Quita de un fuente la región de compatibilidad v1 delimitada por sus marcas CPC-1. */
function sinRegionV1(src: string): string {
  const lines = src.split("\n");
  const out: string[] = [];
  let inside = false;
  for (const line of lines) {
    if (line.includes("CPC-1 · COMPATIBILIDAD v1")) inside = true;
    if (!inside) out.push(line);
    if (line.includes("FIN CPC-1 · COMPATIBILIDAD v1")) inside = false;
  }
  return out.join("\n");
}

/**
 * Fabrica un fichero de staging v1 EXACTAMENTE como lo sellaba la
 * versión anterior (payload JSON con las DEK en hex dentro del mismo
 * sobre AES-256-GCM): es el fixture de la guarda de compatibilidad.
 */
async function sellarStagingV1Legado(oldDekHex: string, newDekHex: string, dbPaths: string[]): Promise<void> {
  const provider = new PasswordCustodyProvider(PASS);
  const stagingKey = randomBytes(32);
  try {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", stagingKey, nonce);
    const plain = Buffer.from(
      JSON.stringify({ createdAt: new Date().toISOString(), oldDekHex, newDekHex, dbPaths }),
      "utf8",
    );
    const sealed = Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    const file = {
      format: "nido-pc-rotation-staging",
      version: 1,
      createdAt: new Date().toISOString(),
      wrappedStagingKey: await provider.wrap(stagingKey),
      sealed: sealed.toString("base64"),
    };
    writeFileSync(rotationStagingPath(dir), JSON.stringify(file));
  } finally {
    stagingKey.fill(0);
  }
}

describe("CPC-1 · el staging v2 lleva las DEK como bytes, no como texto", () => {
  it("el payload recuperado entrega las DEK como Buffer y el hex queda confinado a la rama lectora v1", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "duringRekey" }),
    ).rejects.toThrow(SimulatedCrashError);
    const payload = await readRotationStaging(dir, providers());
    expect(payload).not.toBeNull();
    expect(Buffer.isBuffer(payload!.oldDek)).toBe(true);
    expect(Buffer.isBuffer(payload!.newDek)).toBe(true);
    expect(payload!.oldDek.equals(oldDek)).toBe(true);
    expect(opensWith(DBS[0], payload!.newDek)).toBe(true);
    // Censo de fuente: keyRotation no nombra la forma hex en absoluto, y
    // stagingSeal solo la nombra dentro de la región lectora v1.
    const here = path.dirname(fileURLToPath(import.meta.url));
    const kr = readFileSync(path.join(here, "keyRotation.ts"), "utf8");
    expect(kr).not.toContain("oldDekHex");
    expect(kr).not.toContain("newDekHex");
    const ss = readFileSync(path.join(here, "stagingSeal.ts"), "utf8");
    expect(sinRegionV1(ss)).not.toContain("oldDekHex");
    expect(sinRegionV1(ss)).not.toContain("newDekHex");
  });

  it("el plano descifrado del staging v2 no contiene ninguna DEK como texto (ni hex ni base64) y sí en crudo", { timeout: HEAVY }, async () => {
    await expect(
      rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), faultAt: "duringRekey" }),
    ).rejects.toThrow(SimulatedCrashError);
    const file = JSON.parse(readFileSync(rotationStagingPath(dir), "utf8")) as {
      version: number;
      sealed: string;
      wrappedStagingKey: WrappedBlob;
    };
    expect(file.version).toBe(2);
    const provider = new PasswordCustodyProvider(PASS);
    const stagingKey = await provider.unwrap(file.wrappedStagingKey);
    try {
      const raw = Buffer.from(file.sealed, "base64");
      const decipher = createDecipheriv("aes-256-gcm", stagingKey, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(raw.length - 16));
      const plain = Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]);
      const payload = await readRotationStaging(dir, providers());
      const newDek = payload!.newDek;
      for (const dek of [oldDek, newDek]) {
        expect(plain.indexOf(Buffer.from(dek.toString("hex"), "utf8"))).toBe(-1);
        expect(plain.indexOf(Buffer.from(dek.toString("base64"), "utf8"))).toBe(-1);
        expect(plain.indexOf(dek)).toBeGreaterThan(-1);
      }
      plain.fill(0);
    } finally {
      stagingKey.fill(0);
    }
  });

  it("guarda · un staging v1 sellado por la versión anterior se sigue recuperando entero (reversión)", { timeout: HEAVY }, async () => {
    const newDek = randomBytes(32);
    try {
      rekeyDatabaseFile(path.join(dir, DBS[0]), oldDek, newDek);
      await sellarStagingV1Legado(
        oldDek.toString("hex"),
        newDek.toString("hex"),
        DBS.map((n) => path.join(dir, n)),
      );
      expect(hasRotationStaging(dir)).toBe(true);
      const outcome = await recoverPendingRotation({ dir, providers: providers(), session });
      expect(outcome).toBe("reverted");
      expect(hasRotationStaging(dir)).toBe(false);
      for (const name of DBS) expect(opensWith(name, oldDek)).toBe(true);
      expect(contentOf(DBS[0], oldDek)).toBe(CANARIO_A);
    } finally {
      newDek.fill(0);
    }
  });
});
