/**
 * keyRotation.ts — rotación de la DEK, crash-safe (E2, paso 4).
 *
 * Diseño: estudios/MEMORIA-CIFRADA-ETAPA.md §3.4, espejo del móvil.
 * Orden de la casa, sin atajos:
 *   1. Re-autenticación: se desenvuelve la DEK actual con los
 *      proveedores dados (llevan la credencial recién introducida). Si
 *      no desenvuelve, no se ha tocado nada: ni staging ni bases.
 *      Y PRE-VUELO (ATAQUE4-P4): toda base nombrada existe y abre con
 *      la DEK actual antes de tocar nada.
 *   2. Se genera la DEK nueva y se escribe el STAGING SELLADO
 *      (stagingSeal.ts) ANTES de tocar ninguna base.
 *   3. `PRAGMA rekey` base a base.
 *   4. Se guarda la custodia con la DEK nueva envuelta y se VERIFICA
 *      desenvolviendo lo recién guardado (ATAQUE4-P3). Si ESTE paso
 *      falla, se revierten los rekeys ya hechos, se restaura el blob
 *      anterior y se limpia el staging: la rotación no deja un estado
 *      a medias por un fallo conocido.
 *   5. La sesión adopta la DEK nueva y se limpia el staging.
 * Un corte (apagón, kill) entre pasos lo recoge al arranque
 * `recoverPendingRotation`: la custodia manda. Si la bóveda ya envuelve
 * la DEK nueva, la rotación se COMPLETA (rekey de las bases que queden
 * con la vieja); si envuelve la vieja, se REVIERTE (rekey inverso de
 * las que ya iban con la nueva). Si la bóveda no envuelve ninguna de
 * las dos, fail-closed: no se toca nada.
 */

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { seal, unseal } from "./appStore.js";
import { writeFileDurable } from "./durableFs.js";
import {
  type KeyCustodyProvider,
  VaultError,
  unlockVaultWith,
  vaultBlobPath,
  writeVaultBlobVerified,
} from "./keyVault.js";
import {
  SimulatedCrashError,
  rawOpenEncrypted,
  rekeyDatabaseFile,
  verifyHandle,
} from "./secureDatabase.js";
import {
  clearRotationStaging,
  readRotationStaging,
  sealRotationStaging,
} from "./stagingSeal.js";
import type { VaultSession } from "./vaultSession.js";

export class RotationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RotationError";
  }
}

export class RotationRecoveryError extends RotationError {
  constructor(message: string) {
    super(message);
    this.name = "RotationRecoveryError";
  }
}

export type RotationFaultPoint =
  | "duringRekey"
  | "custodySave"
  | "afterCustodySave"
  | "duringRevert"
  | "duringFileReseal"
  // Un ERROR (no un apagón) en el rekey de la segunda base.
  | "rekeyError";

export interface RotateOptions {
  /** Directorio de la bóveda (donde viven el blob y el staging). */
  dir: string;
  /** Nombres de las bases gestionadas (en el mismo directorio). */
  dbNames: string[];
  /**
   * Rutas absolutas de ficheros sellados sueltos (formato
   * NSF1 de appStore) que la rotación resella con la DEK
   * nueva: ESC-P1 §4 los registra en el staging con la
   * disciplina de las bases (pre-vuelo, resellado y
   * recuperación por la custodia). Sin la lista, la
   * rotación es la de siempre, solo de bases.
   */
  sealedFiles?: readonly string[];
  /** Sesión desbloqueada: su DEK debe ser la actual; adopta la nueva. */
  session: VaultSession;
  /** Proveedores con la credencial recién introducida (re-autenticación). */
  providers: readonly KeyCustodyProvider[];
  /** Solo para los tests de corte (R-2); en producción no se pasa. */
  faultAt?: RotationFaultPoint;
}

function dbPathOf(dir: string, name: string): string {
  return path.join(dir, name);
}

/** ¿Con qué DEK abre esta base? "old" | "new" | null (ninguna: fail-closed). */
function whichDekOpens(dbPath: string, oldDek: Buffer, newDek: Buffer): "old" | "new" | null {
  if (!existsSync(dbPath)) return null; // Una base ausente no se «verifica» creándola vacía.
  for (const [label, dek] of [["old", oldDek], ["new", newDek]] as const) {
    try {
      const db = rawOpenEncrypted(dbPath, dek);
      try {
        verifyHandle(db);
        return label;
      } finally {
        db.close();
      }
    } catch {
      // No abre con esta: se prueba la otra.
    }
  }
  return null;
}

/** ¿Abre esta base con esta DEK (apertura + integrity_check)? */
function opensWithDek(dbPath: string, dek: Buffer): boolean {
  if (!existsSync(dbPath)) return false;
  try {
    const db = rawOpenEncrypted(dbPath, dek);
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

/** ¿Desella este fichero con esta DEK? La prueba de desenvolvimiento de los ficheros sueltos. */
function fileOpensWithDek(filePath: string, dek: Buffer): boolean {
  if (!existsSync(filePath)) return false;
  try {
    unseal(dek, readFileSync(filePath));
    return true;
  } catch {
    return false;
  }
}

/** ¿Con qué DEK desella este fichero? "old" | "new" | null (ninguna: fail-closed). */
function whichDekOpensFile(filePath: string, oldDek: Buffer, newDek: Buffer): "old" | "new" | null {
  if (fileOpensWithDek(filePath, oldDek)) return "old";
  if (fileOpensWithDek(filePath, newDek)) return "new";
  return null;
}

/**
 * Resella un fichero suelto: desella con la DEK de origen,
 * sella con la de destino y escribe durable. El contenido
 * no cambia; solo cambia la clave que lo abre.
 */
function resealFile(filePath: string, fromDek: Buffer, toDek: Buffer): void {
  const plain = unseal(fromDek, readFileSync(filePath));
  try {
    writeFileDurable(filePath, seal(toDek, plain));
  } finally {
    plain.fill(0);
  }
}

export async function rotateDatabaseKeys(opts: RotateOptions): Promise<{ rotated: string[] }> {
  const { dir, dbNames, session, providers } = opts;
  // 1 · Re-autenticación. Sin desenvolver la DEK actual no hay rotación.
  let currentDek: Buffer;
  let provider: KeyCustodyProvider;
  try {
    ({ dek: currentDek, provider } = await unlockVaultWith(dir, providers));
  } catch (err) {
    throw new RotationError(`la re-autenticación falló: no se rotó nada. ${(err as Error).message}`);
  }
  if (!currentDek.equals(session.dek)) {
    throw new RotationError("la DEK desenvuelta no coincide con la de la sesión: no se rotó nada (fail-closed)");
  }
  // 1b · PRE-VUELO (arreglo ATAQUE4-P4, de D-5/E-04/E-05): toda base
  // nombrada EXISTE y ABRE con la DEK actual antes de sellar el staging
  // o tocar una sola base. Una base ausente no la crea el rekey en
  // silencio, y una base de otra clave se descubre aquí, no a mitad de
  // la rotación con la primera ya re-cifrada.
  for (const name of dbNames) {
    const dbPath = dbPathOf(dir, name);
    if (!existsSync(dbPath)) {
      throw new RotationError(`pre-vuelo de rotación: la base ${name} no existe; no se rotó nada (una rotación no crea bases)`);
    }
    if (!opensWithDek(dbPath, currentDek)) {
      throw new RotationError(
        `pre-vuelo de rotación: la base ${name} no abre con la DEK actual; no se rotó nada (fail-closed)`,
      );
    }
  }
  // 1c · PRE-VUELO de los ficheros sellados (ESC-P1 §4): todo
  // fichero registrado existe y desella con la DEK actual
  // antes de tocar nada. Una parte que no abre se descubre
  // aquí, no a mitad del resellado con el historial ya
  // partido entre dos claves.
  const sealedFiles = [...(opts.sealedFiles ?? [])];
  for (const filePath of sealedFiles) {
    if (!existsSync(filePath)) {
      throw new RotationError(`pre-vuelo de rotación: el fichero sellado ${filePath} no existe; no se rotó nada`);
    }
    if (!fileOpensWithDek(filePath, currentDek)) {
      throw new RotationError(
        `pre-vuelo de rotación: el fichero sellado ${filePath} no desella con la DEK actual; no se rotó nada (fail-closed)`,
      );
    }
  }

  const newDek = randomBytes(32);
  const dbPaths = dbNames.map((n) => dbPathOf(dir, n));
  const rekeyed: string[] = [];
  const resealed: string[] = [];
  try {
    // 2 · Staging sellado ANTES de tocar ninguna base. Los
    // ficheros registrados viajan en el mismo staging: son
    // parte del estado que la recuperación dirime.
    await sealRotationStaging(
      dir,
      {
        createdAt: new Date().toISOString(),
        oldDek: currentDek,
        newDek,
        dbPaths,
        sealedFiles,
      },
      providers,
    );
    try {
      // 3 · Rekey base a base.
      for (const dbPath of dbPaths) {
        if (opts.faultAt === "rekeyError" && rekeyed.length === 1) {
          throw new Error("fallo simulado de rekey");
        }
        rekeyDatabaseFile(dbPath, currentDek, newDek);
        rekeyed.push(dbPath);
        if (opts.faultAt === "duringRekey") throw new SimulatedCrashError("duringRekey");
      }
      // 3b · Resellado fichero a fichero (ESC-P1 §4): desellar
      // con la vieja, sellar con la nueva, escribir durable.
      // Un corte aquí lo dirime la recuperación por la
      // custodia, fichero a fichero, como con las bases.
      for (const filePath of sealedFiles) {
        resealFile(filePath, currentDek, newDek);
        resealed.push(filePath);
        if (opts.faultAt === "duringFileReseal") throw new SimulatedCrashError("duringFileReseal");
      }
    } catch (err) {
      // Un corte simulado es un apagón: no corre nada más, y lo
      // dirime la recuperación del arranque.
      if (err instanceof SimulatedCrashError) throw err;
      // Un ERROR a mitad (una base que no deja recifrarse, un
      // fichero que no se puede escribir) no es un apagón: el
      // proceso sigue vivo y la custodia aún envuelve la DEK vieja.
      // Lo ya rotado vuelve a la vieja aquí mismo, con la guarda
      // por fichero de PC-09; antes quedaba con la nueva mientras
      // la sesión seguía con la vieja, y esas bases no abrían hasta
      // la recuperación del siguiente desbloqueo. Si todo vuelve,
      // el staging sobra; si algo no vuelve, se conserva y la
      // recuperación (la custodia manda: vieja) termina la vuelta.
      const revertFailures: string[] = [];
      for (const dbPath of rekeyed) {
        try {
          rekeyDatabaseFile(dbPath, newDek, currentDek);
        } catch {
          revertFailures.push(dbPath);
        }
      }
      for (const filePath of resealed) {
        try {
          resealFile(filePath, newDek, currentDek);
        } catch {
          revertFailures.push(filePath);
        }
      }
      if (revertFailures.length > 0) {
        throw new RotationError(
          `la rotación falló a mitad y la reversión no pudo con ${revertFailures.join(", ")}: la recuperación quedó delegada al arranque (el staging sellado se conserva): ${(err as Error).message}`,
        );
      }
      clearRotationStaging(dir);
      throw new RotationError(`la rotación falló a mitad y lo rotado se revirtió: ${(err as Error).message}`);
    }
    // 4 · Custodia con la DEK nueva, VERIFICADA desenvolviendo lo
    // recién guardado (ATAQUE4-P3, de D-4/E-06). Si el guardado o su
    // comprobación fallan, se revierten los rekeys ya hechos, se
    // RESTAURA el blob de custodia anterior byte a byte (el malo no
    // queda en disco) y se limpia el staging: la rotación no deja un
    // estado a medias por un fallo conocido.
    const blobPath = vaultBlobPath(dir);
    const prevBlobRaw = existsSync(blobPath) ? readFileSync(blobPath) : null;
    try {
      if (opts.faultAt === "custodySave" || opts.faultAt === "duringRevert") {
        throw new VaultError("fallo simulado al guardar la custodia");
      }
      await writeVaultBlobVerified(dir, provider, newDek);
    } catch (err) {
      // PC-09: la reversión va con guarda por fichero. Antes,
      // un rekey de vuelta que fallara a mitad del bucle lo
      // abortaba entero: las demás bases quedaban con la DEK
      // nueva, el blob anterior no se restauraba y el staging
      // tampoco se limpiaba, sin que el error nombrara el
      // estado partido. Ahora cada base se intenta, las que
      // fallan quedan anotadas y el blob anterior se
      // restaura igual.
      const revertFailures: string[] = [];
      for (const dbPath of rekeyed) {
        try {
          if (opts.faultAt === "duringRevert" && dbPath === rekeyed[0]) {
            throw new Error("fallo simulado al revertir");
          }
          rekeyDatabaseFile(dbPath, newDek, currentDek);
        } catch {
          revertFailures.push(dbPath);
        }
      }
      // Los ficheros resellados se revierten con la misma
      // guarda por fichero (ESC-P1 §4 con la disciplina de
      // PC-09): cada uno se intenta, los que fallan quedan
      // anotados y el staging se conserva para que el
      // arranque termine la reversión.
      for (const filePath of resealed) {
        try {
          resealFile(filePath, newDek, currentDek);
        } catch {
          revertFailures.push(filePath);
        }
      }
      if (prevBlobRaw) {
        const tmp = `${blobPath}.tmp-${process.pid}`;
        writeFileDurable(blobPath, prevBlobRaw, { tmpPath: tmp });
      } else {
        rmSync(blobPath, { force: true });
      }
      if (revertFailures.length > 0) {
        // Con la reversión a medias el staging NO se limpia:
        // la custodia restaurada envuelve la DEK vieja, así
        // que la recuperación del arranque (que dirime por
        // prueba de desenvolvimiento en el siguiente
        // desbloqueo) revierte las bases que quedaron con la
        // nueva. El error lo nombra: la recuperación quedó
        // delegada al arranque, no perdida.
        throw new RotationError(
          `guardar la custodia falló y la reversión no pudo con ${revertFailures.join(", ")}: la recuperación quedó delegada al arranque (el staging sellado se conserva y la custodia anterior quedó restaurada): ${(err as Error).message}`,
        );
      }
      clearRotationStaging(dir);
      throw new RotationError(
        `guardar la custodia falló y los rekeys se revirtieron: ${(err as Error).message}`,
      );
    }
    if (opts.faultAt === "afterCustodySave") throw new SimulatedCrashError("afterCustodySave");
    // 5 · La sesión adopta la DEK nueva y el staging se limpia.
    session.adoptDek(newDek);
    clearRotationStaging(dir);
    return { rotated: dbNames };
  } finally {
    newDek.fill(0);
  }
}

export type RotationRecoveryOutcome = "none" | "completed" | "reverted";

/**
 * Recuperación al arranque de una rotación interrumpida. Idempotente.
 * La custodia manda: bóveda con la DEK nueva → completar; con la vieja
 * → revertir; con ninguna de las dos → RotationRecoveryError sin tocar
 * nada.
 */
export async function recoverPendingRotation(opts: {
  dir: string;
  providers: readonly KeyCustodyProvider[];
  session?: VaultSession;
}): Promise<RotationRecoveryOutcome> {
  const { dir, providers, session } = opts;
  const payload = await readRotationStaging(dir, providers);
  if (!payload) return "none";
  // Las DEK llegan como copias en Buffer de las que esta función es
  // dueña (CPC-1): se ponen a ceros en el finally, como hasta ahora.
  const oldDek = payload.oldDek;
  const newDek = payload.newDek;
  try {
    let vaultDek: Buffer;
    try {
      ({ dek: vaultDek } = await unlockVaultWith(dir, providers));
    } catch (err) {
      throw new RotationRecoveryError(`la bóveda no desenvuelve durante la recuperación: ${(err as Error).message}`);
    }
    const states = payload.dbPaths.map((dbPath) => ({ dbPath, opens: whichDekOpens(dbPath, oldDek, newDek) }));
    const unknown = states.find((s) => s.opens === null);
    if (unknown) {
      throw new RotationRecoveryError(
        `${unknown.dbPath} no abre ni con la DEK vieja ni con la nueva: no se toca nada (fail-closed)`,
      );
    }
    // Los ficheros registrados (ESC-P1 §4) se dirimen con la
    // misma vara ANTES de tocar nada: cada uno se prueba
    // contra las dos DEK y el que no desella con ninguna
    // detiene la recuperación entera, como una base.
    const fileStates = (payload.sealedFiles ?? []).map((filePath) => ({
      filePath,
      opens: whichDekOpensFile(filePath, oldDek, newDek),
    }));
    const unknownFile = fileStates.find((s) => s.opens === null);
    if (unknownFile) {
      throw new RotationRecoveryError(
        `${unknownFile.filePath} no desella ni con la DEK vieja ni con la nueva: no se toca nada (fail-closed)`,
      );
    }
    if (vaultDek.equals(newDek)) {
      for (const s of states) if (s.opens === "old") rekeyDatabaseFile(s.dbPath, oldDek, newDek);
      for (const s of fileStates) if (s.opens === "old") resealFile(s.filePath, oldDek, newDek);
      if (session && !session.locked && session.dek.equals(oldDek)) session.adoptDek(newDek);
      clearRotationStaging(dir);
      return "completed";
    }
    if (vaultDek.equals(oldDek)) {
      for (const s of states) if (s.opens === "new") rekeyDatabaseFile(s.dbPath, newDek, oldDek);
      for (const s of fileStates) if (s.opens === "new") resealFile(s.filePath, newDek, oldDek);
      if (session && !session.locked && session.dek.equals(newDek)) session.adoptDek(oldDek);
      clearRotationStaging(dir);
      return "reverted";
    }
    throw new RotationRecoveryError(
      "la bóveda no envuelve ni la DEK vieja ni la nueva del staging: no se toca nada (fail-closed)",
    );
  } finally {
    oldDek.fill(0);
    newDek.fill(0);
  }
}
