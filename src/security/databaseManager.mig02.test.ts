/**
 * databaseManager.mig02.test.ts — MIG-02 (+MIG-07 en su forma
 * mínima): la copia previa sellada antes de la cadena de
 * migraciones de la base de memoria, el aviso y la declaración.
 *
 * Hasta esta cura la cadena corría en silencio al primer
 * desbloqueo tras actualizar: sin copia, sin aviso y sin
 * declaración, y la bajada chocaba con MemoryDbVersionError
 * dejando los datos intactos pero ilegibles. La forma mínima
 * de MIG-07 que la tanda ejecuta: el gancho del motor
 * (dbMigrations, batería E1-E6 en dbMigrations.test.ts), la
 * copia verificada junto a la base (nido_memory.db.bak-v1,
 * una generación), el rechazo nombrado si la copia falla
 * (PreMigrationCopyError, la base intacta) y el marcador de
 * un solo uso que la pantalla principal enseña una vez.
 *
 * El arnés es el del gestor (databaseManager.e2.test.ts):
 * directorio temporal, DEK de prueba. La base v1 de cada caso
 * se fabrica abriendo por la vía real y bajándola a mano a su
 * estado v1 (fuera research_sessions, sello '1'), que es el
 * estado que una instalación de la build anterior trae.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "./appStore.js";
import {
  closeDatabase,
  getDatabase,
  PreMigrationCopyError,
  setPreMigrationCopierForTest,
  takeMemoryMigrationNotice,
} from "./databaseManager.js";
import { copyEncryptedDatabaseVerified, rawOpenEncrypted } from "./secureDatabase.js";

const KEY = randomBytes(32);
const DB_FILE = "nido_memory.db";
const BAK_V1 = "nido_memory.db.bak-v1";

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

function countOf(path: string, table: string): number {
  const db = rawOpenEncrypted(path, Buffer.from(KEY));
  try {
    const row = db.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as { n: number };
    return Number(row.n);
  } finally {
    db.close();
  }
}

/** Abre por la vía real, siembra filas y baja la base a su estado v1. */
async function buildV1Base(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("INSERT INTO facts (id, content) VALUES (?, ?)", ["f1", "el dato de la casa"]);
  await db.runAsync(
    "INSERT INTO scheduled_tasks (id, name, schedule, instruction, created_at) VALUES (?, ?, ?, ?, ?)",
    ["t1", "tarea", "0 9 * * *", "hacer", 1],
  );
  await db.runAsync(
    "INSERT INTO calendar_events (id, uid, title, starts_at, ends_at, origin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ["c1", "u1", "cita", 1, 2, "manual", 1, 1],
  );
  await closeDatabase();
  const raw = rawOpenEncrypted(join(dir, DB_FILE), Buffer.from(KEY));
  try {
    raw.exec("DROP TABLE IF EXISTS research_sessions");
    raw.prepare("UPDATE meta SET value = '1' WHERE key = 'schema_version'").run();
  } finally {
    raw.close();
  }
}

beforeEach(async () => {
  await closeDatabase();
  dir = mkdtempSync(join(tmpdir(), "nido-mig02-"));
  setAppStoreDir(dir);
  setAppStoreDekProvider(() => Buffer.from(KEY));
  setPreMigrationCopierForTest(null);
});

afterEach(async () => {
  setPreMigrationCopierForTest(null);
  await closeDatabase();
  setAppStoreDekProvider(null);
  setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("MIG-02 · la copia previa de la base de memoria", () => {
  it("M1 · la base v1 migra a v2 con su copia sellada al lado y todas sus filas", async () => {
    await buildV1Base();
    const db = await getDatabase();
    const stamp = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
    expect(stamp?.value).toBe("2");
    const tables = (await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    )).map((r) => r.name);
    expect(tables).toContain("research_sessions");
    const fact = await db.getFirstAsync<{ content: string }>("SELECT content FROM facts WHERE id = 'f1'");
    expect(fact?.content).toBe("el dato de la casa");
    expect(await db.getFirstAsync("SELECT id FROM scheduled_tasks WHERE id = 't1'")).not.toBeNull();
    expect(await db.getFirstAsync("SELECT id FROM calendar_events WHERE id = 'c1'")).not.toBeNull();
    await closeDatabase();
    const bak = join(dir, BAK_V1);
    expect(existsSync(bak)).toBe(true);
    expect(stampOf(bak)).toBe("1");
    expect(countOf(bak, "facts")).toBe(1);
    expect(countOf(bak, "scheduled_tasks")).toBe(1);
    expect(countOf(bak, "calendar_events")).toBe(1);
  });

  it("M2 · la segunda apertura no crea copia nueva ni toca la existente", async () => {
    await buildV1Base();
    await getDatabase();
    await closeDatabase();
    const bak = join(dir, BAK_V1);
    const bytesAntes = readFileSync(bak);
    const mtimeAntes = statSync(bak).mtimeMs;
    const listadoAntes = readdirSync(dir).sort();
    await getDatabase();
    await closeDatabase();
    expect(readFileSync(bak)).toEqual(bytesAntes);
    expect(statSync(bak).mtimeMs).toBe(mtimeAntes);
    expect(readdirSync(dir).sort()).toEqual(listadoAntes);
  });

  it("M3 · si la copia falla, la apertura rechaza con PreMigrationCopyError y la base queda en v1 intacta", async () => {
    await buildV1Base();
    setPreMigrationCopierForTest(async () => {
      throw new PreMigrationCopyError("fallo inyectado de la batería M3");
    });
    await expect(getDatabase()).rejects.toBeInstanceOf(PreMigrationCopyError);
    expect(stampOf(join(dir, DB_FILE))).toBe("1");
    expect(countOf(join(dir, DB_FILE), "facts")).toBe(1);
    expect(existsSync(join(dir, BAK_V1))).toBe(false);
    // Retirado el fallo, el reintento copia y migra.
    setPreMigrationCopierForTest(null);
    const db = await getDatabase();
    const stamp = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
    expect(stamp?.value).toBe("2");
    expect(existsSync(join(dir, BAK_V1))).toBe(true);
  });

  it("M4 · muerte entre la copia y la cadena: la siguiente apertura no sobrescribe la copia y la cadena termina", async () => {
    await buildV1Base();
    // La muerte se inyecta en el punto exacto: la costura
    // hace la copia REAL con el ayudante de producción y
    // luego «muere» antes de que la cadena corra. (Colocar la
    // copia a mano antes de la primera apertura no sería el
    // mismo estado: la copia del gancho nace sobre la base ya
    // abierta, con su DDL unificado aplicado, y es contra esa
    // huella contra la que la segunda apertura la verifica.)
    setPreMigrationCopierForTest(async () => {
      copyEncryptedDatabaseVerified(join(dir, DB_FILE), join(dir, BAK_V1), Buffer.from(KEY));
      throw new Error("muerte simulada tras la copia");
    });
    await expect(getDatabase()).rejects.toThrow("muerte simulada tras la copia");
    expect(stampOf(join(dir, DB_FILE))).toBe("1");
    const bytesAntes = readFileSync(join(dir, BAK_V1));
    setPreMigrationCopierForTest(null);
    const db = await getDatabase();
    const stamp = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
    expect(stamp?.value).toBe("2");
    await closeDatabase();
    expect(readFileSync(join(dir, BAK_V1))).toEqual(bytesAntes);
  });

  it("M5 · el marcador del aviso se consume exactamente una vez", async () => {
    await buildV1Base();
    await getDatabase();
    expect(takeMemoryMigrationNotice()).toEqual({ from: 1, to: 2, copyKept: true });
    expect(takeMemoryMigrationNotice()).toBeNull();
    await closeDatabase();
    // Y una apertura sin migración no deja aviso nuevo.
    await getDatabase();
    expect(takeMemoryMigrationNotice()).toBeNull();
  });
});
