/**
 * ESC-P1 · Grupo 9 de la batería de la partición: la
 * rotación resella también los ficheros sueltos
 * registrados (las partes y el índice del historial), con
 * la disciplina de las bases: pre-vuelo que los abre con
 * la DEK actual, registro en el staging sellado, resellado
 * fichero a fichero y recuperación que dirime por la
 * custodia, también fichero a fichero. Un corte a mitad
 * del resellado se completa o se revierte entero; un
 * fichero que no abre con ninguna de las dos DEK detiene
 * la recuperación sin tocar nada.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seal, unseal } from "./appStore.js";
import { PasswordCustodyProvider, initializeVault } from "./keyVault.js";
import {
  RotationRecoveryError,
  recoverPendingRotation,
  rotateDatabaseKeys,
} from "./keyRotation.js";
import {
  SimulatedCrashError,
  openSecureDatabase,
  rawOpenEncrypted,
  verifyHandle,
} from "./secureDatabase.js";
import { hasRotationStaging } from "./stagingSeal.js";
import { VaultSession } from "./vaultSession.js";

const HEAVY = 180_000;
const PASS = "contrasena-de-rotacion-particion · prueba";
const DBS = ["a.db", "b.db"];
const CONTENTS = ["CANARIO-PARTE-ALFA", "CANARIO-PARTE-BETA", "CANARIO-INDICE"];

let dir: string;
let session: VaultSession;
let oldDek: Buffer;
let files: string[] = [];

const providers = () => [new PasswordCustodyProvider(PASS)];

async function setup(): Promise<void> {
  dir = await mkdtemp(path.join(os.tmpdir(), "nido-escp1-rot-"));
  await initializeVault(dir, new PasswordCustodyProvider(PASS));
  session = await VaultSession.unlock(dir, providers());
  oldDek = Buffer.from(session.dek);
  for (const name of DBS) {
    const db = openSecureDatabase(path.join(dir, name), session.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run(`dato-${name}`);
    db.close();
  }
  const convDir = path.join(dir, "store", "conversations");
  mkdirSync(convDir, { recursive: true });
  files = CONTENTS.map((_, i) => path.join(convDir, i === 2 ? "index.sealed" : `${"ab"[i]}.sealed`));
  files.forEach((file, i) => {
    writeFileSync(file, seal(oldDek, Buffer.from(CONTENTS[i], "utf8")));
  });
}

beforeEach(setup, HEAVY);

afterEach(async () => {
  session.lock();
  await rm(dir, { recursive: true, force: true });
});

function fileContent(file: string, dek: Buffer): string {
  return unseal(dek, readFileSync(file)).toString("utf8");
}
function fileOpens(file: string, dek: Buffer): boolean {
  try {
    unseal(dek, readFileSync(file));
    return true;
  } catch {
    return false;
  }
}
function dbOpens(name: string, dek: Buffer): boolean {
  try {
    const db = rawOpenEncrypted(path.join(dir, name), dek);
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

describe("ESC-P1 · la rotación resella los ficheros registrados", () => {
  it(
    "rotación entera: cada fichero pasa a la DEK nueva con su contenido íntegro y la vieja deja de abrirlo",
    { timeout: HEAVY },
    async () => {
      await rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), sealedFiles: files });
      const newDek = Buffer.from(session.dek);
      expect(newDek.equals(oldDek)).toBe(false);
      expect(hasRotationStaging(dir)).toBe(false);
      files.forEach((file, i) => {
        expect(fileContent(file, newDek)).toBe(CONTENTS[i]);
        expect(fileOpens(file, oldDek)).toBe(false);
      });
      for (const name of DBS) expect(dbOpens(name, newDek)).toBe(true);
    },
  );

  it(
    "corte a mitad del resellado: la recuperación revierte ficheros y bases a la DEK vieja",
    { timeout: HEAVY },
    async () => {
      await expect(
        rotateDatabaseKeys({
          dir,
          dbNames: DBS,
          session,
          providers: providers(),
          sealedFiles: files,
          faultAt: "duringFileReseal",
        }),
      ).rejects.toThrow(SimulatedCrashError);
      expect(hasRotationStaging(dir)).toBe(true);
      // El estado partido existe de verdad: el primer
      // fichero ya va con la nueva y los demás con la vieja.
      expect(fileOpens(files[0], oldDek)).toBe(false);
      expect(fileOpens(files[1], oldDek)).toBe(true);
      const outcome = await recoverPendingRotation({ dir, providers: providers(), session });
      expect(outcome).toBe("reverted");
      expect(hasRotationStaging(dir)).toBe(false);
      files.forEach((file, i) => {
        expect(fileContent(file, oldDek)).toBe(CONTENTS[i]);
      });
      for (const name of DBS) expect(dbOpens(name, oldDek)).toBe(true);
    },
  );

  it(
    "corte tras guardar la custodia: la recuperación completa y alcanza al fichero que quedó con la vieja",
    { timeout: HEAVY },
    async () => {
      await expect(
        rotateDatabaseKeys({
          dir,
          dbNames: DBS,
          session,
          providers: providers(),
          sealedFiles: files,
          faultAt: "afterCustodySave",
        }),
      ).rejects.toThrow(SimulatedCrashError);
      expect(hasRotationStaging(dir)).toBe(true);
      // Un fichero que el resellado no alcanzó (su forma en
      // disco sigue con la DEK vieja, como lo dejaría un
      // corte entre el staging y su turno): la recuperación
      // lo resella al completar, no lo declara perdido.
      const fresh = await VaultSession.unlock(dir, providers());
      const newDek = Buffer.from(fresh.dek);
      fresh.lock();
      expect(newDek.equals(oldDek)).toBe(false);
      writeFileSync(files[1], seal(oldDek, Buffer.from(CONTENTS[1], "utf8")));
      const outcome = await recoverPendingRotation({ dir, providers: providers(), session });
      expect(outcome).toBe("completed");
      expect(hasRotationStaging(dir)).toBe(false);
      files.forEach((file, i) => {
        expect(fileContent(file, newDek)).toBe(CONTENTS[i]);
      });
      expect(Buffer.from(session.dek).equals(newDek)).toBe(true);
    },
  );

  it(
    "un fichero que no abre con ninguna DEK detiene la recuperación sin tocar nada",
    { timeout: HEAVY },
    async () => {
      await expect(
        rotateDatabaseKeys({
          dir,
          dbNames: DBS,
          session,
          providers: providers(),
          sealedFiles: files,
          faultAt: "duringFileReseal",
        }),
      ).rejects.toThrow(SimulatedCrashError);
      const raw = readFileSync(files[2]);
      raw[raw.length - 3] = raw[raw.length - 3] ^ 0xff;
      writeFileSync(files[2], raw);
      await expect(recoverPendingRotation({ dir, providers: providers() })).rejects.toThrow(
        RotationRecoveryError,
      );
      // Fail-closed entero: el staging sigue, las bases
      // siguen con la DEK nueva del corte y los ficheros
      // sanos no se movieron de su estado partido.
      expect(hasRotationStaging(dir)).toBe(true);
      expect(existsSync(files[0])).toBe(true);
      expect(fileOpens(files[1], oldDek)).toBe(true);
    },
  );

  it(
    "el pre-vuelo nombra un fichero registrado que no desella con la DEK actual y no rota nada",
    { timeout: HEAVY },
    async () => {
      writeFileSync(files[0], Buffer.from("esto no es un fichero sellado"));
      await expect(
        rotateDatabaseKeys({ dir, dbNames: DBS, session, providers: providers(), sealedFiles: files }),
      ).rejects.toThrow(/no desella con la DEK actual/);
      expect(hasRotationStaging(dir)).toBe(false);
      for (const name of DBS) expect(dbOpens(name, oldDek)).toBe(true);
      expect(fileContent(files[1], oldDek)).toBe(CONTENTS[1]);
    },
  );
});
