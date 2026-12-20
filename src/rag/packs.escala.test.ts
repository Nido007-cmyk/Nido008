/**
 * ESC-P3 · Los techos de residencia de los packs: el LRU de
 * abiertos (PACK_OPEN_MAX = 12) y el techo de bytes de
 * vectores (PACK_VECTOR_CACHE_MAX_BYTES = 32 MiB) con su
 * escalera de dos escalones y su regla de suelo.
 *
 * Los casos de aceptación de la tanda, tal como quedaron
 * escritos: (a) el tope cuenta bytes reales con fragmentos
 * de dimensión distinta (bytes del búfer + 12 por fila
 * sobre FlatExactRows, no una cota por dimensión
 * declarada); (b) el LRU libera de verdad: se abren 13
 * packs con los techos de producción y la residencia
 * medida en bytes es la de 12.
 *
 * Los demás casos corren con techos de juguete por la
 * costura acreditada (setPackCapsForTests): el orden del
 * LRU con refresco por uso, la escalera de bytes (el
 * exceso suelta las filas del menos reciente sin cerrar
 * su conexión) y la regla de suelo (las filas del pack
 * protegido se quedan aunque superen el techo solas).
 *
 * Los packs son ficheros reales construidos e instalados
 * por la costura del registro, como en
 * packs.exactRows.test.ts.
 */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { setPacksDataDir } from "../models/dataDir.js";
import { writeImportedPacks } from "../models/importedPacksRegistry.js";
import { MULTILINGUAL_E5_SMALL_PROFILE, MULTILINGUAL_E5_SMALL_SHA256 } from "./embeddingProfile.js";
import {
  PACK_OPEN_MAX,
  PACK_VECTOR_CACHE_MAX_BYTES,
  closeAllPacks,
  exactRowsBytes,
  listPackGuides,
  openPackIds,
  prepareVectorIndexes,
  resetPackCapsForTests,
  residentVectorBytes,
  setPackCapsForTests,
} from "./packs.js";
import type { FlatExactRows } from "./pure.js";

const HEAVY = 120_000;

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Un pack de juguete: `vecLens` da la longitud en bytes del vector de cada trozo (dimensiones mezcladas si difieren). */
function buildToyPack(file: string, name: string, vecLens: number[]): void {
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE meta (key TEXT, value TEXT)");
  db.exec(
    "CREATE TABLE chunks (id INTEGER PRIMARY KEY, title TEXT, body TEXT, source TEXT, scale TEXT, vec BLOB, guide INTEGER, keys TEXT)",
  );
  db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(title, body, keys)");
  db.exec("CREATE TABLE guides (id INTEGER PRIMARY KEY, key TEXT, lang TEXT, title TEXT, category TEXT, region TEXT, sources TEXT, verified TEXT)");
  db.exec("CREATE TABLE regions (code TEXT, names TEXT, aliases TEXT, phrases TEXT)");
  db.exec("CREATE TABLE facts (region TEXT, key TEXT, value TEXT, label TEXT, note TEXT, source_title TEXT, source_url TEXT, quote TEXT, checked TEXT)");
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run("format", "nido-knowledge-pack");
  meta.run("formatVersion", "2");
  meta.run("name", name);
  meta.run("embeddingModelSha256", MULTILINGUAL_E5_SMALL_SHA256);
  meta.run("dims", "2");
  const ins = db.prepare(
    "INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys) VALUES (?, ?, ?, 'fuente', '1', ?, 0, '')",
  );
  vecLens.forEach((len, i) => {
    ins.run(i + 1, `Trozo ${i + 1} de ${name}`, `cuerpo ${name} ${i + 1}`, new Uint8Array(len).fill(7));
  });
  db.close();
}

/** Las filas de un pack de 5 trozos de 8 bytes: 40 de búfer + 5 × 12 = 100 bytes residentes. */
const FIVE_BY_EIGHT = [8, 8, 8, 8, 8];
const ROWS_BYTES = 100;

let root: string;
let corpusDir: string;

const registry: Record<string, { origin: "nido"; sha256: string; sizeBytes: number; name: string; importedAt: string }> = {};

async function installPack(filename: string, name: string, vecLens: number[]): Promise<void> {
  const file = join(corpusDir, filename);
  buildToyPack(file, name, vecLens);
  const bytes = readFileSync(file);
  // El registro se reescribe entero en cada alta (su forma
  // de siempre): la batería acumula sus asientos.
  registry[filename] = {
    origin: "nido",
    sha256: sha256Hex(bytes),
    sizeBytes: bytes.length,
    name,
    importedAt: new Date().toISOString(),
  };
  await writeImportedPacks({ ...registry });
}

import { beforeEach } from "vitest";

// Cada caso con su directorio y su registro: los packs de
// un caso no existen para el siguiente (la preparación
// abre todos los instalados, así que compartir registro
// contaminaría las residencias medidas).
beforeEach(() => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "escala-"));
  corpusDir = join(root, "corpus");
  mkdirSync(corpusDir, { recursive: true });
  setPacksDataDir(root);
  for (const k of Object.keys(registry)) delete registry[k];
});

afterEach(async () => {
  await closeAllPacks();
  resetPackCapsForTests();
  rmSync(root, { recursive: true, force: true });
});

describe("ESC-P3 · la cuenta de bytes", () => {
  it("cuenta bytes reales con fragmentos de dimensión distinta", () => {
    const rows: FlatExactRows = {
      count: 3,
      ids: [1, 2, 3],
      bytes: new Int8Array(2 + 4 + 3),
      offsets: new Uint32Array([0, 2, 6]),
      lengths: new Uint32Array([2, 4, 3]),
    };
    // 9 bytes de búfer + 3 filas × 12 = 45. Una cuenta por
    // dimensión declarada (3 × dims) daría otra cifra.
    expect(exactRowsBytes(rows)).toBe(45);
  });

  it("los techos de producción son los derivados: 12 y 32 MiB", () => {
    expect(PACK_OPEN_MAX).toBe(12);
    expect(PACK_VECTOR_CACHE_MAX_BYTES).toBe(32 * 1024 * 1024);
  });
});

describe("ESC-P3 · el LRU de packs abiertos", () => {
  it("abrir 13 packs con los techos de producción deja 12 residentes, medidos en bytes", async () => {
    for (let i = 1; i <= 13; i++) {
      await installPack(`lote${i}.sqlite`, `Lote ${i}`, FIVE_BY_EIGHT);
    }
    await prepareVectorIndexes(MULTILINGUAL_E5_SMALL_SHA256, MULTILINGUAL_E5_SMALL_PROFILE);
    expect(openPackIds()).toHaveLength(PACK_OPEN_MAX);
    expect(residentVectorBytes()).toBe(12 * ROWS_BYTES);
  }, HEAVY);

  it("el menos reciente sale primero y el uso refresca la recencia (techos de juguete)", async () => {
    setPackCapsForTests(2, Number.MAX_SAFE_INTEGER);
    await installPack("alfa.sqlite", "Alfa", FIVE_BY_EIGHT);
    await installPack("bravo.sqlite", "Bravo", FIVE_BY_EIGHT);
    await installPack("charly.sqlite", "Charly", FIVE_BY_EIGHT);
    await installPack("delta.sqlite", "Delta", FIVE_BY_EIGHT);
    await listPackGuides("local-alfa");
    await listPackGuides("local-bravo");
    await listPackGuides("local-charly");
    // Alfa, el menos reciente, salió al abrir el tercero.
    expect(openPackIds()).toEqual(["local-bravo", "local-charly"]);
    // Usar bravo lo refresca: al abrir delta sale charly.
    await listPackGuides("local-bravo");
    await listPackGuides("local-delta");
    expect(openPackIds()).toEqual(["local-bravo", "local-delta"]);
  }, HEAVY);
});

describe("ESC-P3 · el techo de bytes de vectores", () => {
  it("el exceso suelta las filas del menos reciente sin cerrar su conexión", async () => {
    setPackCapsForTests(12, 250);
    await installPack("p1.sqlite", "P1", FIVE_BY_EIGHT);
    await installPack("p2.sqlite", "P2", FIVE_BY_EIGHT);
    await installPack("p3.sqlite", "P3", FIVE_BY_EIGHT);
    await prepareVectorIndexes(MULTILINGUAL_E5_SMALL_SHA256, MULTILINGUAL_E5_SMALL_PROFILE);
    // 300 > 250: las filas de un pack (el menos reciente)
    // se soltaron; los tres packs siguen abiertos.
    expect(residentVectorBytes()).toBe(200);
    expect(openPackIds()).toHaveLength(3);
  }, HEAVY);

  it("regla de suelo: las filas del pack protegido se quedan aunque superen el techo solas", async () => {
    setPackCapsForTests(12, 50);
    await installPack("grande.sqlite", "Grande", FIVE_BY_EIGHT);
    await prepareVectorIndexes(MULTILINGUAL_E5_SMALL_SHA256, MULTILINGUAL_E5_SMALL_PROFILE);
    expect(residentVectorBytes()).toBe(ROWS_BYTES);
    expect(openPackIds()).toEqual(["local-grande"]);
  }, HEAVY);
});
