/**
 * libraryUpgrade.test.ts — la firma de la tanda BSMC: la base real
 * creada con la 13.1.1 abre bajo la librería vigente.
 *
 * El fixture cometido (`__fixtures__/libraryUpgrade/`) es una base de
 * verdad, creada con better-sqlite3-multiple-ciphers 13.1.1 por el
 * camino de creación del propio app (openSecureDatabase + DDL
 * unificado + applyMigrations vigente) y poblada con filas centinela
 * en tablas reales del esquema. Su manifiesto trae la DEK de prueba
 * (clave de fixture, jamás de persona), el centinela esperado y el
 * sha256 del fichero.
 *
 * Todos los casos trabajan contra COPIAS del fixture en un directorio
 * temporal, nunca contra el fixture mismo: el fixture queda intacto
 * y su sha256 se cobra al copiar.
 */

import { createHash } from "node:crypto";
import { copyFileSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DB_LIBRARY_VERSION, formatMarkerPath, readFormatMarker } from "./formatMarker.js";
import { openSecureDatabase, rekeyDatabaseFile, type SecureDb } from "./secureDatabase.js";

const FIXDIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "__fixtures__", "libraryUpgrade");

interface FixtureManifest {
  libraryVersion: string;
  dbFile: string;
  dekHex: string;
  sha256: string;
  sentinel: Record<string, Array<Record<string, unknown>>>;
}

const manifest = JSON.parse(readFileSync(path.join(FIXDIR, "fixture.json"), "utf8")) as FixtureManifest;
const DEK = Buffer.from(manifest.dekHex, "hex");
const WRONG_DEK = Buffer.alloc(32, 0xa5);
const NEW_DEK = Buffer.alloc(32, 0x5a);

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "nido-bsmc-upgrade-"));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

function sha256Of(p: string): string {
  return createHash("sha256").update(readFileSync(p)).digest("hex");
}

/** Copia el fixture (base + marcador) a un nombre de trabajo y cobra su huella. */
function copyFixture(name: string): string {
  const dbPath = path.join(dir, name);
  copyFileSync(path.join(FIXDIR, manifest.dbFile), dbPath);
  copyFileSync(path.join(FIXDIR, `${manifest.dbFile}.format.json`), formatMarkerPath(dbPath));
  expect(sha256Of(dbPath)).toBe(manifest.sha256);
  expect(readFormatMarker(dbPath)?.libraryVersion).toBe("13.1.1");
  return dbPath;
}

/** Lee el centinela entero y lo compara exacto, tabla a tabla. */
function expectSentinel(db: SecureDb): void {
  for (const [table, rows] of Object.entries(manifest.sentinel)) {
    for (const expected of rows) {
      const cols = Object.keys(expected);
      const keyCol = "id" in expected ? "id" : "key";
      const row = db
        .prepare(`SELECT ${cols.map((c) => `"${c}"`).join(", ")} FROM "${table}" WHERE "${keyCol}" = ?`)
        .get(expected[keyCol] as never) as Record<string, unknown> | undefined;
      expect(row, `${table}/${String(expected[keyCol])}`).toEqual(expected);
    }
  }
}

describe("BSMC · la base real de la 13.1.1 bajo la librería vigente", () => {
  it("abre por la puerta única: centinela exacto, integrity_check ok y marcador sellado a 13.2.0 al cerrar", () => {
    const dbPath = copyFixture("firma.db");
    const db = openSecureDatabase(dbPath, DEK);
    try {
      const rows = db.pragma("integrity_check") as Array<{ integrity_check: string }>;
      expect(String(rows[0].integrity_check).toLowerCase()).toBe("ok");
      expectSentinel(db);
    } finally {
      db.close();
    }
    expect(readFormatMarker(dbPath)?.libraryVersion).toBe("13.2.0");
    expect(readFormatMarker(dbPath)?.libraryVersion).toBe(DB_LIBRARY_VERSION);
  });

  it("se sigue escribiendo tras sellar y reabre ya como nativa de la 13.2.0, con lo viejo y lo nuevo conviviendo", () => {
    const dbPath = copyFixture("nativa.db");
    let db = openSecureDatabase(dbPath, DEK);
    try {
      db.prepare(
        "INSERT INTO facts (id, content, category, source) VALUES ('post-upgrade-fact', 'Escrito tras el sello de la 13.2.0', 'fixture', 'bsmc-test')",
      ).run();
    } finally {
      db.close();
    }
    expect(readFormatMarker(dbPath)?.libraryVersion).toBe("13.2.0");
    db = openSecureDatabase(dbPath, DEK);
    try {
      expectSentinel(db);
      const row = db.prepare("SELECT content FROM facts WHERE id = 'post-upgrade-fact'").get() as {
        content: string;
      };
      expect(row.content).toBe("Escrito tras el sello de la 13.2.0");
    } finally {
      db.close();
    }
  });

  it("el sello no se mueve sin prueba: la DEK equivocada lanza y deja el marcador en 13.1.1 y el sha256 intacto", () => {
    const dbPath = copyFixture("sin-prueba.db");
    const before = sha256Of(dbPath);
    expect(() => openSecureDatabase(dbPath, WRONG_DEK)).toThrow();
    expect(readFormatMarker(dbPath)?.libraryVersion).toBe("13.1.1");
    expect(sha256Of(dbPath)).toBe(before);
  });

  it("la rotación bajo la 13.2.0: la copia sellada se rota a una DEK nueva y la vieja queda rechazada (MC #309 por ejecución)", () => {
    const dbPath = copyFixture("rotada.db");
    const db = openSecureDatabase(dbPath, DEK);
    db.close();
    expect(readFormatMarker(dbPath)?.libraryVersion).toBe("13.2.0");
    rekeyDatabaseFile(dbPath, DEK, NEW_DEK);
    const reopened = openSecureDatabase(dbPath, NEW_DEK);
    try {
      expectSentinel(reopened);
    } finally {
      reopened.close();
    }
    expect(() => openSecureDatabase(dbPath, DEK)).toThrow();
  });

  it("lo no abierto no se sella (el marcador queda byte a byte) y lo nuevo nace sellado a 13.2.0", () => {
    const dbPath = copyFixture("intacta.db");
    const fixtureMarker = readFileSync(path.join(FIXDIR, `${manifest.dbFile}.format.json`));
    expect(readFileSync(formatMarkerPath(dbPath))).toEqual(fixtureMarker);
    expect(readFormatMarker(dbPath)?.libraryVersion).toBe("13.1.1");

    const freshPath = path.join(dir, "nueva.db");
    const db = openSecureDatabase(freshPath, DEK);
    db.close();
    expect(readFormatMarker(freshPath)?.libraryVersion).toBe("13.2.0");
  });
});
