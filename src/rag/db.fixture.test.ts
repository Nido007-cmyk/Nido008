/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * db.fixture.test.ts — L2 HISTORICAL FIXTURE CORPUS + MIGRATION
 * HARNESS (nido_knowledge.db).
 *
 * Longevity rule under test: "v1 data opens in current code; unknown
 * major fails closed with a named error". The fixtures in
 * __fixtures__/ are real SQLite files whose schema + meta stamp were
 * produced by executing the REAL writer's own SQL (getDb →
 * openAndMigrate) — see __fixtures__/README. Negatives mutate ONLY
 * meta.schema_version.
 *
 * Harness strategy: the injected fake driver opens a TEMP COPY of
 * the fixture file with node:sqlite and lets the REAL getDb() code
 * path run its real SQL against it — including the real
 * `SELECT value FROM meta WHERE key='schema_version'` and the real
 * checkFormatVersion. The version verdict therefore comes from the
 * fixture's actual bytes, not from a canned value.
 *
 * Encoded L1 semantics:
 * - v1 → ACCEPT.
 * - v2 / v99 / corrupt → REJECT with KnowledgeDbVersionError (exact name).
 * - no meta row → ACCEPT + stamp v1 (first-open stamping, L1 semantics).
 *
 * MIG-01 enmienda el contrato (declarada, no en silencio): v2
 * gana su significado de era de vectores (la era int8 se cruzó
 * en esta base) y ABRE; el rechazo de versión futura se mueve
 * al fixture v3, construido igual y con sello '3'. v99 y la
 * corrupta siguen REJECT.
 *
 * Asiento de PC (E3, tanda 3½ · el esquema, decisión D-8 de su
 * orden): esta batería se recrea SOLO con el describe de longevidad
 * (5 casos). El describe del router (0.1.39) de la fuente (4 casos,
 * sobre `routerStats` y `missedPhrases`) NO está en este fichero:
 * es de la tanda 11, que lo añadirá aquí mismo sin tocar los ya
 * cobrados. Las adaptaciones de importación son las de la casa en
 * PC: la costura vive en `./db` (D-2), el handle en
 * `./dbTestHarness`, la DEK llega por el proveedor de fixture (D-3)
 * y no existen los módulos de plataforma del móvil.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { copyFileSync, rmSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__");
const fixturePath = (name: string): string => join(FIX, name);
const DOC = "file:///docs/";

import { makeNodeSqliteHandle, fixtureDekProvider } from "./dbTestHarness.js";
import { KnowledgeDbVersionError } from "../security/formatVersion.js";
import {
  getDb,
  resetDatabase,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
  setKnowledgeDbTestDriver,
} from "./db.js";

// ---------------------------------------------------------------------------
// Driver respaldado por el fixture real
// ---------------------------------------------------------------------------
let tmpDirs: string[] = [];
let scratchDir = "";

/** Copia el fixture a un temp (el test no-meta escribe el stamp; el fixture no se toca). */
function stageFixture(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), "nido-l2-knowledge-"));
  tmpDirs.push(dir);
  const tmp = join(dir, "fixture.db");
  copyFileSync(fixturePath(name), tmp);
  return tmp;
}

/** El driver "ve" el fichero dado como la base existente (sin tmp ni marker). */
function usePath(dbPath: string): string {
  setKnowledgeDbTestDriver({
    dbDir: () => `${DOC}SQLite/`,
    openDb: async (path: string) => {
      if (!path.includes("nido_knowledge.db")) throw new Error(`DB inesperada: ${path}`);
      return makeNodeSqliteHandle(dbPath);
    },
    exists: async (path: string) => !path.endsWith(".migtmp") && !path.endsWith(".sqlcipher"),
    remove: async () => {},
    rename: async () => {
      throw new Error("rename no usado en estos tests");
    },
    writeFile: async () => {
      throw new Error("writeFile no usado en estos tests");
    },
  });
  return dbPath;
}

function useFixture(name: string): string {
  return usePath(stageFixture(name));
}

/** Una base construida a mano en un temporal, para los casos de MIG-03. */
function stageCustom(build: (db: DatabaseSync) => void): string {
  const dir = mkdtempSync(join(tmpdir(), "nido-l2-custom-"));
  tmpDirs.push(dir);
  const dbPath = join(dir, "fixture.db");
  const db = new DatabaseSync(dbPath);
  try {
    build(db);
  } finally {
    db.close();
  }
  return usePath(dbPath);
}

function schemaDump(dbPath: string): string {
  const db = new DatabaseSync(dbPath);
  try {
    const rows = db
      .prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name")
      .all() as Array<{ type: string; name: string; sql: string | null }>;
    return JSON.stringify(rows);
  } finally {
    db.close();
  }
}

function chunkColumns(dbPath: string): string[] {
  const db = new DatabaseSync(dbPath);
  try {
    return (db.prepare("PRAGMA table_info(chunks)").all() as Array<{ name: string }>).map((r) => r.name);
  } finally {
    db.close();
  }
}

function readStamp(dbPath: string): string | null {
  const check = new DatabaseSync(dbPath);
  try {
    const row = check.prepare("SELECT value FROM meta WHERE key='schema_version'").get() as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  } finally {
    check.close();
  }
}

beforeEach(async () => {
  tmpDirs = [];
  scratchDir = mkdtempSync(join(tmpdir(), "nido-l2-scratch-"));
  tmpDirs.push(scratchDir);
  // El resetDatabase() de aislamiento corre por el camino de
  // producción: su directorio es un temporal desechable de la suite.
  setKnowledgeDbDir(scratchDir);
  setKnowledgeDbDekProvider(fixtureDekProvider);
  // Aislar la promesa cacheada entre tests (bump de epoch, sin sleeps).
  await resetDatabase();
});

afterEach(() => {
  setKnowledgeDbTestDriver(null);
  setKnowledgeDbDekProvider(null);
  setKnowledgeDbDir(null);
  for (const d of tmpDirs) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  tmpDirs = [];
});

describe("knowledge DB fixture corpus — longevity contract", () => {
  it("v1 fixture abre con el código actual → ACCEPT", async () => {
    useFixture("knowledge.v1.db");
    await expect(getDb()).resolves.toBeDefined();
  });

  it("v99 fixture → REJECT con KnowledgeDbVersionError (nombre exacto)", async () => {
    useFixture("knowledge.v99.db");
    const err = await getDb().catch((e) => e);
    expect(err).toBeInstanceOf(KnowledgeDbVersionError);
    expect((err as Error).name).toBe("KnowledgeDbVersionError");
    expect((err as Error).message).toContain("nido_knowledge.db");
  });

  it("v2 fixture (la era int8 de MIG-01) → ACCEPT: v2 es el estampado de era, no una versión futura", async () => {
    useFixture("knowledge.v2.db");
    await expect(getDb()).resolves.toBeDefined();
  });

  it("v3 fixture (más nueva que este lector) → REJECT con KnowledgeDbVersionError", async () => {
    useFixture("knowledge.v3.db");
    await expect(getDb()).rejects.toBeInstanceOf(KnowledgeDbVersionError);
  });

  it("versión corrupta → REJECT con KnowledgeDbVersionError", async () => {
    useFixture("knowledge.corrupt-version.db");
    await expect(getDb()).rejects.toBeInstanceOf(KnowledgeDbVersionError);
  });

  it("sin fila meta → ACCEPT y estampa v1 (semántica L1 de primera apertura)", async () => {
    const dbPath = useFixture("knowledge.no-meta.db");
    expect(readStamp(dbPath)).toBeNull();
    await expect(getDb()).resolves.toBeDefined();
    // El stamp lo escribió el propio código al abrir, no el test.
    expect(readStamp(dbPath)).toBe("1");
  });
});

describe("MIG-03 · la puerta se exige antes que cualquier DDL o ALTER", () => {
  it("F1 · la base futura se rechaza sin mutar: ni la columna vuelve ni la bandera se reescribe, dos veces", async () => {
    const dbPath = stageCustom((db) => {
      db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', '99')").run();
      // chunks SIN collection_id: una versión futura la retiró.
      db.exec(
        "CREATE TABLE chunks (chunk_id TEXT, doc_id TEXT, title TEXT, body TEXT, source TEXT)",
      );
      // Una colección con el conteo inconsistente: la
      // reconciliación de import_complete de hoy la marcaría
      // ANTES de rechazar, si corriera antes que la puerta.
      db.exec(
        "CREATE TABLE custom_collections (id TEXT PRIMARY KEY, name TEXT, source_filename TEXT, doc_count INTEGER, chunk_count INTEGER, size_bytes INTEGER, active INTEGER, created_at INTEGER, last_accessed INTEGER, import_complete INTEGER)",
      );
      db.prepare(
        "INSERT INTO custom_collections (id, name, source_filename, doc_count, chunk_count, size_bytes, active, created_at, last_accessed, import_complete) VALUES ('c1', 'Col', 'c.txt', 1, 5, 1, 1, 0, 0, 1)",
      ).run();
    });
    const dumpAntes = schemaDump(dbPath);
    for (let intento = 0; intento < 2; intento++) {
      const err = await getDb().catch((e) => e);
      expect(err).toBeInstanceOf(KnowledgeDbVersionError);
      expect(schemaDump(dbPath)).toBe(dumpAntes);
      expect(chunkColumns(dbPath)).not.toContain("collection_id");
      const check = new DatabaseSync(dbPath);
      try {
        const row = check.prepare("SELECT import_complete FROM custom_collections WHERE id = 'c1'").get() as {
          import_complete: number;
        };
        expect(row.import_complete).toBe(1);
      } finally {
        check.close();
      }
      await resetDatabase();
    }
  });

  it("F2 · base vigente v1 sin collection_id: abre, gana la columna y sirve", async () => {
    const dbPath = stageCustom((db) => {
      db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', '1')").run();
      db.exec("CREATE TABLE chunks (chunk_id TEXT, doc_id TEXT, title TEXT, body TEXT, source TEXT)");
    });
    await expect(getDb()).resolves.toBeDefined();
    expect(chunkColumns(dbPath)).toContain("collection_id");
    expect(readStamp(dbPath)).toBe("1");
  });

  it("F3 · fichero vacío (alta nueva): abre, crea el esquema entero y estampa v1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nido-l2-vacia-"));
    tmpDirs.push(dir);
    const dbPath = join(dir, "fixture.db");
    writeFileSync(dbPath, Buffer.alloc(0));
    usePath(dbPath);
    await expect(getDb()).resolves.toBeDefined();
    expect(readStamp(dbPath)).toBe("1");
    expect(schemaDump(dbPath)).toContain("chunk_embeddings");
  });

  it("F4 · base de la era (v2): la puerta la acepta en su nuevo sitio y el sello de era queda intacto", async () => {
    // El fixture v2 es una base de esquema viejo: tras pasar la puerta, la
    // apertura la pone al día como a cualquier base vigente (gana las tablas
    // de colecciones que le faltan). Lo que F4 fija es lo de la puerta: v2 no
    // se trata como futura y su sello de era no se re-estampa ni se degrada.
    const dbPath = useFixture("knowledge.v2.db");
    await expect(getDb()).resolves.toBeDefined();
    expect(readStamp(dbPath)).toBe("2");
    const dump = schemaDump(dbPath);
    expect(dump).toContain("custom_collection_docs");
    expect(dump).toContain("collection_id");
  });
});

describe("MIG-05 · sin fila de versión no se estampa a ciegas: el censo de forma", () => {
  it("C1 · el no-meta vigente (forma completa, sin fila) acepta y estampa, ahora pasando por el censo", async () => {
    const dbPath = useFixture("knowledge.no-meta.db");
    await expect(getDb()).resolves.toBeDefined();
    expect(readStamp(dbPath)).toBe("1");
  });

  it("C2 · heredada sin fila y sin chunks.body: REJECT nombrando la pieza, sin estampar, dos veces", async () => {
    const dbPath = useFixture("knowledge.no-meta-broken.db");
    for (let intento = 0; intento < 2; intento++) {
      const err = await getDb().catch((e) => e);
      expect(err).toBeInstanceOf(KnowledgeDbVersionError);
      expect((err as Error).message).toContain("chunks.body");
      expect((err as Error).message).toContain("unstamped legacy database with unexpected shape");
      expect(readStamp(dbPath)).toBeNull();
      await resetDatabase();
    }
  });

  it("C3 · el censo sobre la base recién creada por el propio DDL pasa entero (la guarda de deriva)", async () => {
    // Alta nueva: abre y estampa sin censo. Después se le quita
    // la fila a mano y se reabre: ahora SÍ es «heredada con
    // tablas y sin fila», el censo corre por el camino de
    // producción y tiene que pasar entero sobre la forma que el
    // propio DDL crea; si la constante del censo y el DDL se
    // separan, este caso cae.
    const dir = mkdtempSync(join(tmpdir(), "nido-l2-c3-"));
    tmpDirs.push(dir);
    const dbPath = join(dir, "fixture.db");
    writeFileSync(dbPath, Buffer.alloc(0));
    usePath(dbPath);
    await expect(getDb()).resolves.toBeDefined();
    expect(readStamp(dbPath)).toBe("1");
    await resetDatabase();
    const raw = new DatabaseSync(dbPath);
    raw.exec("DELETE FROM meta WHERE key = 'schema_version'");
    raw.close();
    expect(readStamp(dbPath)).toBeNull();
    await expect(getDb()).resolves.toBeDefined();
    expect(readStamp(dbPath)).toBe("1");
  });
});
