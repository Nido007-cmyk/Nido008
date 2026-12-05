/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * placesTestFixture.ts — el paquete de lugares de mentira de
 * las baterías de E14: un fichero SQLite en el formato sellado
 * de la familia, construido en un directorio temporal con filas
 * conocidas en torno a Tucson, Flagstaff, Mesa y Arivaca. No es
 * el paquete de Arizona: es el banco sobre el que la pareja, el
 * lector, la búsqueda y el enrutador cobran sus casos con
 * distancias calculables a mano. Su fecha de datos es la del
 * extracto fijado de la etapa, para que la línea de datos se
 * cobre en su forma real.
 */
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PackCatalogEntry } from "../models/packCatalog.js";

export const FIXTURE_DATA_DATE = "2026-11-26";
export const FIXTURE_REGION = "arizona-fixture";
export const FIXTURE_ENTRY_ID = "places-fixture";

export const FIXTURE_SETTLEMENTS: Array<[string, number, number, number | null]> = [
  ["Tucson", 32.2217, -110.9265, 547673],
  ["Flagstaff", 35.1982, -111.6513, 78905],
  ["Mesa", 33.4152, -111.8315, 512409],
  ["Arivaca", 31.5766, -111.3319, 609],
  ["Springfield", 34.5, -112.5, 1200],
  ["Springfield", 33.5, -111.5, 850],
];

export const FIXTURE_PLACES: Array<[string, string | null, number, number]> = [
  // Cerca de Tucson.
  ["pharmacy", "Farmacia Luna", 32.23, -110.92],
  ["pharmacy", null, 32.21, -110.94],
  ["pharmacy", "Farmacia del Sol", 32.26, -110.88],
  ["water", null, 32.225, -110.93],
  ["water", "Fuente del Parque", 32.25, -110.9],
  ["hospital", "Hospital General", 32.24, -110.95],
  ["clinic", "Clínica Sol", 32.215, -110.915],
  ["fire_station", "Bomberos Centro", 32.228, -110.935],
  ["police", "Comisaría Central", 32.219, -110.922],
  ["shelter_assistance", "Albergue Esperanza", 32.235, -110.91],
  ["shelter_weather", "Refugio contra tormentas", 32.2, -110.9],
  // Cerca de Flagstaff: una dentro y una fuera del radio (en la caja).
  ["hospital", "Hospital de Flagstaff", 35.205, -111.64],
  ["pharmacy", "Farmacia Lejana", 35.4482, -111.6513],
  // Cerca de Arivaca y de Mesa.
  ["water", "Punto de agua de Arivaca", 31.58, -111.33],
  ["clinic", "Clínica de Mesa", 33.42, -111.825],
  ["fire_station", "Bomberos de Mesa", 33.42, -111.84],
];

/** Construye el fichero del fixture en `dir` y devuelve su ruta. */
export function buildPlacesFixtureFile(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "places-fixture.sqlite");
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);" +
        "CREATE TABLE places (id INTEGER PRIMARY KEY, cat TEXT NOT NULL, name TEXT, lat REAL NOT NULL, lon REAL NOT NULL);" +
        "CREATE INDEX places_lat ON places(lat); CREATE INDEX places_lon ON places(lon);" +
        "CREATE VIRTUAL TABLE places_fts USING fts5(name, cat);" +
        "CREATE TABLE settlements (id INTEGER PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, population INTEGER);" +
        "CREATE VIRTUAL TABLE settlements_fts USING fts5(name);",
    );
    const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
    meta.run("format", "nido-places-pack");
    meta.run("formatVersion", "1");
    meta.run("region", FIXTURE_REGION);
    meta.run("dataDate", FIXTURE_DATA_DATE);
    meta.run("attribution", "© OpenStreetMap contributors (ODbL)");
    const place = db.prepare("INSERT INTO places (cat, name, lat, lon) VALUES (?, ?, ?, ?)");
    for (const [cat, name, lat, lon] of FIXTURE_PLACES) place.run(cat, name, lat, lon);
    db.exec("INSERT INTO places_fts (rowid, name, cat) SELECT id, COALESCE(name, ''), cat FROM places");
    const st = db.prepare("INSERT INTO settlements (name, lat, lon, population) VALUES (?, ?, ?, ?)");
    for (const [name, lat, lon, pop] of FIXTURE_SETTLEMENTS) st.run(name, lat, lon, pop);
    db.exec("INSERT INTO settlements_fts (rowid, name) SELECT id, name FROM settlements");
  } finally {
    db.close();
  }
  return path;
}

/**
 * La entrada de catálogo del fixture, con el pin cobrado sobre
 * el fichero construido: la forma en que el lector cobra su
 * cadena de instalación sin tocar el catálogo firmado.
 */
export function fixtureCatalogEntry(path: string): PackCatalogEntry {
  const bytes = readFileSync(path);
  return {
    id: FIXTURE_ENTRY_ID,
    kind: "corpus",
    format: "places-pack",
    label: "Lugares de mentira (fixture de E14)",
    filename: "corpus/places-fixture.sqlite",
    sizeBytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    sourceUrl: "https://example.invalid/places-fixture.sqlite",
    license: "ODbL 1.0 (OpenStreetMap; compiled by NIDO)",
    description: "Fixture de las baterías de E14.",
    required: false,
  } as PackCatalogEntry;
}

/** Escribe el diario de instalación con el asiento del fixture. */
export function writeFixtureInstallRecord(dir: string, entry: PackCatalogEntry): void {
  const corpus = join(dir, "corpus");
  mkdirSync(corpus, { recursive: true });
  writeFileSync(
    join(corpus, "pack-install-records.json"),
    JSON.stringify({ [entry.id]: { sizeBytes: entry.sizeBytes, sha256: entry.sha256, mtimeMs: null } }),
    "utf8",
  );
}
