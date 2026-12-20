/**
 * databaseManager.mig05.test.ts — MIG-05 (PREP-MIGRACIONES-19DIC
 * §4, sede del motor): sin fila de versión no se estampa a
 * ciegas; la forma de la base heredada se comprueba contra lo
 * que el código va a seleccionar.
 *
 * Hasta esta cura, la rama sin fila de applyMigrations
 * estampaba supportedMajor sin mirar nada más: una base
 * heredada a la que le faltara una columna que ningún DDL
 * repara (el DDL unificado crea las tablas que falten enteras,
 * pero no añade columnas a una tabla vieja) quedaba estampada
 * como vigente y los almacenes la seleccionaban hasta fallar.
 * La cura: el gancho verifyUnstampedShape del motor (batería
 * G1-G4 en dbMigrations.test.ts) y el censo de memoria de
 * databaseManager (MEMORY_SHAPE_CENSUS, junto al DDL).
 *
 * El arnés es el de MIG-02: directorio temporal, DEK de
 * prueba, la base se fabrica abriendo por la vía real y se le
 * quita la fila (o la columna) a mano con rawOpenEncrypted.
 * PC no trae el fixture memory.no-meta.db del corpus del
 * móvil: sus casos se construyen con este arnés, que es la
 * forma que la casa ya usa para la base de memoria.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "./appStore.js";
import { closeDatabase, getDatabase } from "./databaseManager.js";
import { rawOpenEncrypted } from "./secureDatabase.js";
import { MemoryDbVersionError } from "./formatVersion.js";

const KEY = randomBytes(32);
const DB_FILE = "nido_memory.db";

let dir = "";

function stampOf(path: string): string | null {
  const db = rawOpenEncrypted(path, Buffer.from(KEY));
  try {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  } finally {
    db.close();
  }
}

/** Abre por la vía real, siembra un hecho y cierra: la base completa vigente. */
async function buildCompleteBase(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("INSERT INTO facts (id, content) VALUES (?, ?)", ["f1", "el dato de la casa"]);
  await closeDatabase();
}

/** Quita la fila de versión (y aplica la mutación pedida) sobre la base cerrada. */
function unstamp(mutate?: (raw: ReturnType<typeof rawOpenEncrypted>) => void): void {
  const raw = rawOpenEncrypted(join(dir, DB_FILE), Buffer.from(KEY));
  try {
    raw.prepare("DELETE FROM meta WHERE key = 'schema_version'").run();
    mutate?.(raw);
  } finally {
    raw.close();
  }
}

beforeEach(async () => {
  await closeDatabase();
  dir = mkdtempSync(join(tmpdir(), "nido-mig05-"));
  setAppStoreDir(dir);
  setAppStoreDekProvider(() => Buffer.from(KEY));
});

afterEach(async () => {
  await closeDatabase();
  setAppStoreDekProvider(null);
  setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("MIG-05 · el censo de forma de la base de memoria sin estampar", () => {
  it("C1/C3 · heredada sin fila y con la forma completa: el censo pasa entero y estampa, con sus datos", async () => {
    // C1 en la forma de PC (sin fixture de corpus: la base se
    // fabrica por la vía real) y a la vez C3: el censo corrido
    // sobre la base que el propio DDL crea pasa entero; si la
    // constante del censo y el DDL se separan, este caso cae.
    await buildCompleteBase();
    unstamp();
    expect(stampOf(join(dir, DB_FILE))).toBeNull();
    const db = await getDatabase();
    const stamp = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'schema_version'",
    );
    expect(stamp?.value).toBe("2");
    const fact = await db.getFirstAsync<{ content: string }>("SELECT content FROM facts WHERE id = 'f1'");
    expect(fact?.content).toBe("el dato de la casa");
  });

  it("C4 · heredada sin fila y sin facts.content: MemoryDbVersionError nombrando la pieza, sin estampar, dos veces", async () => {
    await buildCompleteBase();
    unstamp((raw) => {
      raw.exec("ALTER TABLE facts DROP COLUMN content");
    });
    for (let intento = 0; intento < 2; intento++) {
      const err = await getDatabase().catch((e) => e);
      expect(err).toBeInstanceOf(MemoryDbVersionError);
      expect((err as Error).message).toContain("facts.content");
      expect((err as Error).message).toContain("unstamped legacy database with unexpected shape");
      expect(stampOf(join(dir, DB_FILE))).toBeNull();
      await closeDatabase();
    }
  });
});
