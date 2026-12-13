/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Banco de pruebas para lo que vive en la base cifrada de la app (los
 * contactos y mensajes NIDO, la bandeja de tareas): abre una base temporal
 * con una clave de prueba y un almacén seguro en memoria, y al terminar lo
 * descarta todo, el mensajero compartido incluido, para que ningún caso
 * arrastre estado del anterior.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "../security/appStore.js";
import { closeDatabase } from "../security/databaseManager.js";
import { createMemorySecureBackend, setTestSecureBackend } from "../privacy/keyManager.js";
import { beginP2PDataReset, completeP2PDataReset } from "../services/nidoMessenger.js";

export async function withTempNidoDb<T>(fn: () => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "nido-test-db-"));
  setTestSecureBackend(createMemorySecureBackend());
  setAppStoreDir(dir);
  setAppStoreDekProvider(() => Buffer.from(randomBytes(32)));
  try {
    return await fn();
  } finally {
    await beginP2PDataReset();
    completeP2PDataReset();
    await closeDatabase();
    setAppStoreDekProvider(null);
    setAppStoreDir(null);
    setTestSecureBackend(null);
    rmSync(dir, { recursive: true, force: true });
  }
}
