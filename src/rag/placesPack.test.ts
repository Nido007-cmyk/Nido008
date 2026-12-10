/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * placesPack.test.ts — E14: la pareja resumen/validación de la
 * familia de lugares (8 casos) y el lector (2), contra paquetes
 * de mentira en el formato sellado. Cada rechazo es rechazo:
 * ningún paquete rechazado deja un paquete servible detrás,
 * porque el lector solo sirve lo que la pareja resumió y el
 * diario acreditó.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PLACES_MAX_PLACES,
  summarizePlacesPackFile,
} from "../models/placesPack.js";
import { openInstalledPlacesPacks, closePlacesPacks, resolveOrigin, searchNearby } from "./places.js";
import { setPacksDataDir } from "../models/dataDir.js";
import {
  buildPlacesFixtureFile,
  fixtureCatalogEntry,
  writeFixtureInstallRecord,
  FIXTURE_DATA_DATE,
} from "./placesTestFixture.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-e14-pareja-"));
});

afterEach(() => {
  setPacksDataDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** Un paquete en el formato, con los defectos que el caso pida. */
let packSeq = 0;
function buildPack(opts: {
  sinPlaces?: boolean;
  sinSettlements?: boolean;
  sinMeta?: boolean;
  sinAtribucion?: boolean;
  formato?: string;
  sinFecha?: boolean;
} = {}): string {
  const path = join(dir, `pack-${packSeq++}.sqlite`);
  const db = new DatabaseSync(path);
  try {
    if (!opts.sinMeta) {
      db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)");
      const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
      meta.run("format", opts.formato ?? "nido-places-pack");
      meta.run("formatVersion", "1");
      meta.run("region", "arizona-fixture");
      if (!opts.sinFecha) meta.run("dataDate", FIXTURE_DATA_DATE);
      if (!opts.sinAtribucion) meta.run("attribution", "© OpenStreetMap contributors (ODbL)");
    }
    if (!opts.sinPlaces) {
      db.exec(
        "CREATE TABLE places (id INTEGER PRIMARY KEY, cat TEXT NOT NULL, name TEXT, lat REAL NOT NULL, lon REAL NOT NULL)",
      );
      db.prepare("INSERT INTO places (cat, name, lat, lon) VALUES (?, ?, ?, ?)").run(
        "pharmacy",
        "Farmacia Luna",
        32.23,
        -110.92,
      );
    }
    if (!opts.sinSettlements) {
      db.exec(
        "CREATE TABLE settlements (id INTEGER PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, population INTEGER)",
      );
      db.prepare("INSERT INTO settlements (name, lat, lon, population) VALUES (?, ?, ?, ?)").run(
        "Tucson",
        32.2217,
        -110.9265,
        547673,
      );
    }
  } finally {
    db.close();
  }
  return path;
}

describe("la pareja de validación de lugares (E14)", () => {
  it("acepta el paquete bien formado y lo resume entero", () => {
    const summary = summarizePlacesPackFile(buildPack());
    expect(summary).not.toBeNull();
    expect(summary!.region).toBe("arizona-fixture");
    expect(summary!.dataDate).toBe(FIXTURE_DATA_DATE);
    expect(summary!.attribution).toContain("OpenStreetMap");
    expect(summary!.placeCount).toBe(1);
    expect(summary!.settlementCount).toBe(1);
    expect(summary!.countsByCategory.pharmacy).toBe(1);
    expect(summary!.countsByCategory.water).toBe(0);
  });

  it("rechaza el paquete sin tabla places", () => {
    expect(summarizePlacesPackFile(buildPack({ sinPlaces: true }))).toBeNull();
  });

  it("rechaza el paquete sin tabla settlements", () => {
    expect(summarizePlacesPackFile(buildPack({ sinSettlements: true }))).toBeNull();
  });

  it("rechaza el paquete sin tabla meta", () => {
    expect(summarizePlacesPackFile(buildPack({ sinMeta: true }))).toBeNull();
  });

  it("rechaza el meta sin atribución: el precio del dato no es opcional", () => {
    expect(summarizePlacesPackFile(buildPack({ sinAtribucion: true }))).toBeNull();
  });

  it("rechaza el formato desconocido, incluido el del conocimiento", () => {
    expect(summarizePlacesPackFile(buildPack({ formato: "nido-knowledge-pack" }))).toBeNull();
    expect(summarizePlacesPackFile(buildPack({ formato: "otro-formato" }))).toBeNull();
  });

  it("rechaza el meta sin dataDate: un paquete sin fecha no se sirve", () => {
    expect(summarizePlacesPackFile(buildPack({ sinFecha: true }))).toBeNull();
  });

  it("rechaza el paquete que pasa sus topes declarados", () => {
    const path = join(dir, "grande.sqlite");
    const db = new DatabaseSync(path);
    try {
      db.exec(
        "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);" +
          "CREATE TABLE places (id INTEGER PRIMARY KEY, cat TEXT NOT NULL, name TEXT, lat REAL NOT NULL, lon REAL NOT NULL);" +
          "CREATE TABLE settlements (id INTEGER PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, population INTEGER);",
      );
      const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
      meta.run("format", "nido-places-pack");
      meta.run("formatVersion", "1");
      meta.run("region", "arizona-fixture");
      meta.run("dataDate", FIXTURE_DATA_DATE);
      meta.run("attribution", "© OpenStreetMap contributors (ODbL)");
      db.exec(
        `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < ${PLACES_MAX_PLACES + 1}) ` +
          "INSERT INTO places (cat, name, lat, lon) SELECT 'water', NULL, 0, 0 FROM c",
      );
    } finally {
      db.close();
    }
    expect(summarizePlacesPackFile(path)).toBeNull();
  }, 60_000);
});

describe("el lector de lugares (E14)", () => {
  it("abre el paquete instalado por la puerta y sirve sus dos consultas", () => {
    const corpus = join(dir, "corpus");
    mkdirSync(corpus, { recursive: true });
    const path = buildPlacesFixtureFile(corpus);
    // El fixture se construye con su nombre; la entrada manda el suyo.
    const entry = fixtureCatalogEntry(path);
    writeFixtureInstallRecord(dir, entry);
    setPacksDataDir(dir);
    const handles = openInstalledPlacesPacks([entry]);
    try {
      expect(handles.length).toBe(1);
      const origin = resolveOrigin(handles[0], "Tucson");
      expect(origin.kind).toBe("resolved");
      if (origin.kind === "resolved") {
        const found = searchNearby(handles[0], origin.settlement, "pharmacy", 25);
        expect(found.length).toBe(3);
        expect(found[0].name).toBe("Farmacia Luna");
      }
    } finally {
      closePlacesPacks(handles);
    }
  });

  it("sin asiento en el registro no abre nada: la negativa del traslado", () => {
    const corpus = join(dir, "corpus");
    mkdirSync(corpus, { recursive: true });
    const path = buildPlacesFixtureFile(corpus);
    const entry = fixtureCatalogEntry(path);
    setPacksDataDir(dir);
    // El fichero está en disco, copiado a mano: sin diario, el
    // lector no tiene paquete que abrir.
    expect(openInstalledPlacesPacks([entry])).toEqual([]);
    // Y con un asiento cuya huella no es la del pin, tampoco.
    writeFileSync(
      join(corpus, "pack-install-records.json"),
      JSON.stringify({ [entry.id]: { sizeBytes: entry.sizeBytes, sha256: "0".repeat(64), mtimeMs: null } }),
      "utf8",
    );
    expect(openInstalledPlacesPacks([entry])).toEqual([]);
  });
});
