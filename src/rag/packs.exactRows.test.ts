/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * packs.exactRows.test.ts — los dos casos dueños de la
 * generalización O-05.2 del paso 6 de E5 (partida P6S-1, de la
 * auditoría de superficie del paso 6: la construcción no tenía
 * caso dueño en la suite y seis mutaciones plantadas contra ella
 * pasaban en verde). Un paquete de más de
 * EXACT_SEARCH_MAX_ROWS trozos (5.000), instalado por la costura
 * acreditada del registro, con un trozo diana cuyo vector casa
 * con la pregunta y cuyo texto NO comparte ni un término con
 * ella (pregunta en inglés, trozo en español: la forma de la
 * batería multilingüe, para que solo la vía exacta pueda
 * servirlo):
 *
 * - preparado (prepareVectorIndexes), el pack grande sirve el
 *   trozo por la vía exacta: la carga forzada en segundo plano
 *   es la que lo trae;
 * - sin preparar, la ruta de la pregunta no lo sirve: la
 *   pregunta no dispara la preparación de un pack grande.
 *
 * Declarado en la letra de la auditoría: estos dos casos cazan
 * también las mutaciones M-1 (el tope invertido), M-2
 * (exactSearcherFor forzando la carga), M-3 (la preparación sin
 * forzar) y M-4 (el tope fuera) en las direcciones mostradas;
 * M-5 (la composición que espera la preparación) y M-6 (la
 * guarda de leído una vez) no los caza ningún caso y no forman
 * parte de la cura nombrada.
 */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setPacksDataDir } from "../models/dataDir.js";
import { MULTILINGUAL_E5_SMALL_PROFILE, MULTILINGUAL_E5_SMALL_SHA256 } from "./embeddingProfile.js";
import { writeImportedPacks } from "../models/importedPacksRegistry.js";
import { closeAllPacks, prepareVectorIndexes, searchPacks } from "./packs.js";
import {
  DISTINCT_BG_TO,
  distinctFloor,
  exactVectorSearch,
  exactVectorSearchDistinctFlat,
  exactVectorSearchFlat,
  type FlatExactRows,
} from "./pure.js";

const HEAVY = 120_000; // cargar (o no cargar) 5.001 filas no es un caso de 5 s
const FILLER_ROWS = 5_000; // + el trozo diana = 5.001 > EXACT_SEARCH_MAX_ROWS
// La pregunta no comparte con el trozo ni un término NI un prefijo
// léxico: buildLexicalQuery casa por prefijo («plants» → «plan»* →
// «plantas»), y un diana que fuera candidato léxico lo serviría la
// caída sellada a palabras-primero puntuándolo por vector, sin
// pasar por la vía exacta — la primera forma de esta fixture cayó
// en eso y el caso de la no carga salió rojo contra la
// construcción buena. Con cero candidatos, solo la vía exacta
// puede servir el trozo, que es lo que los dos casos dirimen.
const PREGUNTA = "what does the cell nucleus contain";
const QUERY = new Float32Array([1, 0]);
const DIANA = "pack:local-grande:1";

let root: string;
let corpusDir: string;

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** El paquete grande: 5.001 trozos, uno solo con texto y vector. */
function buildBigPack(file: string): void {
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
  meta.run("name", "Pack grande de prueba");
  meta.run("embeddingModelSha256", MULTILINGUAL_E5_SMALL_SHA256);
  meta.run("dims", "2");
  // El trozo diana: texto en español sin un término de la pregunta,
  // vector alineado con ella.
  db.prepare(
    "INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys) VALUES (1, 'Fotosíntesis', 'Las plantas fabrican su comida con la luz del sol.', 'fuente', '1', ?, 0, 'fotosintesis')",
  ).run(new Uint8Array(new Int8Array([127, 0]).buffer));
  db.prepare(
    "INSERT INTO chunks_fts (rowid, title, body, keys) VALUES (1, 'Fotosíntesis', 'Las plantas fabrican su comida con la luz del sol.', 'fotosintesis')",
  ).run();
  // El relleno: 5.000 filas sin texto y con vector cero, insertadas
  // de una vez por CTE recursiva (la forma de la batería
  // multilingüe). Sin texto no entran en el FTS: una MATCH sobre
  // cadenas vacías no devuelve nada, que es lo que su ausencia
  // del índice dice.
  db.exec(`
    WITH RECURSIVE seq(n) AS (
      SELECT 2 UNION ALL SELECT n + 1 FROM seq WHERE n < ${FILLER_ROWS + 1}
    )
    INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys)
    SELECT n, '', '', 'fuente', '1', zeroblob(2), 0, '' FROM seq;
  `);
  db.close();
}

/** El paquete plano de la guarda de OPT-1: 60 trozos sin texto a
 * casi el mismo coseno de la consulta (0,894–0,909): el fondo de
 * la distintividad sube el piso por encima del mejor y la vía
 * semántica no sirve nada, que es la cara que la guarda cobra. */
function buildFlatPack(file: string): void {
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE meta (key TEXT, value TEXT)");
  db.exec(
    "CREATE TABLE chunks (id INTEGER PRIMARY KEY, title TEXT, body TEXT, source TEXT, scale TEXT, vec BLOB, guide INTEGER, keys TEXT)",
  );
  db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(title, body, keys)");
  db.exec("CREATE TABLE guides (id INTEGER PRIMARY KEY, key TEXT, lang TEXT, title TEXT, category TEXT, region TEXT, sources TEXT, verified TEXT)");
  db.exec("CREATE TABLE regions (code TEXT, names TEXT, aliases TEXT, phrases TEXT)");
  db.exec("CREATE TABLE facts (region TEXT, key TEXT, value TEXT, label TEXT, note TEXT, source_title TEXT, quote TEXT, checked TEXT)");
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run("format", "nido-knowledge-pack");
  meta.run("formatVersion", "2");
  meta.run("name", "Pack plano de prueba");
  meta.run("embeddingModelSha256", MULTILINGUAL_E5_SMALL_SHA256);
  meta.run("dims", "2");
  const ins = db.prepare(
    "INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys) VALUES (?, '', '', 'fuente', '1', ?, 0, '')",
  );
  for (let id = 1; id <= 60; id++) {
    ins.run(id, new Uint8Array(new Int8Array([100, 46 + (id % 5)]).buffer));
  }
  db.close();
}

/** El paquete chico de OPT-7 (V7): tres trozos, uno diana para la
 * consulta [0,1] (vector alineado con ella, texto en español sin
 * términos de la pregunta) y dos de relleno a coseno 0,707 de
 * cualquier eje — por debajo del piso de packs (0,84), así que ni
 * con la pregunta de siempre ni con la de V7 sirven nada. */
function buildSmallPack(file: string): void {
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE meta (key TEXT, value TEXT)");
  db.exec(
    "CREATE TABLE chunks (id INTEGER PRIMARY KEY, title TEXT, body TEXT, source TEXT, scale TEXT, vec BLOB, guide INTEGER, keys TEXT)",
  );
  db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(title, body, keys)");
  db.exec("CREATE TABLE guides (id INTEGER PRIMARY KEY, key TEXT, lang TEXT, title TEXT, category TEXT, region TEXT, sources TEXT, verified TEXT)");
  db.exec("CREATE TABLE regions (code TEXT, names TEXT, aliases TEXT, phrases TEXT)");
  db.exec("CREATE TABLE facts (region TEXT, key TEXT, value TEXT, label TEXT, note TEXT, source_title TEXT, quote TEXT, checked TEXT)");
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run("format", "nido-knowledge-pack");
  meta.run("formatVersion", "2");
  meta.run("name", "Pack chico de prueba");
  meta.run("embeddingModelSha256", MULTILINGUAL_E5_SMALL_SHA256);
  meta.run("dims", "2");
  db.prepare(
    "INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys) VALUES (1, 'Fotosíntesis', 'Las plantas fabrican su comida con la luz del sol.', 'fuente', '1', ?, 0, 'fotosintesis')",
  ).run(new Uint8Array(new Int8Array([0, 127]).buffer));
  db.prepare(
    "INSERT INTO chunks_fts (rowid, title, body, keys) VALUES (1, 'Fotosíntesis', 'Las plantas fabrican su comida con la luz del sol.', 'fotosintesis')",
  ).run();
  const filler = db.prepare(
    "INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys) VALUES (?, '', '', 'fuente', '1', ?, 0, '')",
  );
  filler.run(2, new Uint8Array(new Int8Array([70, 70]).buffer));
  filler.run(3, new Uint8Array(new Int8Array([70, 70]).buffer));
  db.close();
}

/** El paquete sin filas de OPT-7 (V7): meta y esquema enteros, cero trozos. */
function buildEmptyPack(file: string): void {
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE meta (key TEXT, value TEXT)");
  db.exec(
    "CREATE TABLE chunks (id INTEGER PRIMARY KEY, title TEXT, body TEXT, source TEXT, scale TEXT, vec BLOB, guide INTEGER, keys TEXT)",
  );
  db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(title, body, keys)");
  db.exec("CREATE TABLE guides (id INTEGER PRIMARY KEY, key TEXT, lang TEXT, title TEXT, category TEXT, region TEXT, sources TEXT, verified TEXT)");
  db.exec("CREATE TABLE regions (code TEXT, names TEXT, aliases TEXT, phrases TEXT)");
  db.exec("CREATE TABLE facts (region TEXT, key TEXT, value TEXT, label TEXT, note TEXT, source_title TEXT, quote TEXT, checked TEXT)");
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run("format", "nido-knowledge-pack");
  meta.run("formatVersion", "2");
  meta.run("name", "Pack vacio de prueba");
  meta.run("embeddingModelSha256", MULTILINGUAL_E5_SMALL_SHA256);
  meta.run("dims", "2");
  db.close();
}

beforeAll(async () => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "exactrows-"));
  corpusDir = join(root, "corpus");
  mkdirSync(corpusDir, { recursive: true });
  setPacksDataDir(root);
  const file = join(corpusDir, "grande.sqlite");
  buildBigPack(file);
  const bytes = readFileSync(file);
  const flatFile = join(corpusDir, "plano.sqlite");
  buildFlatPack(flatFile);
  const flatBytes = readFileSync(flatFile);
  const smallFile = join(corpusDir, "chico.sqlite");
  buildSmallPack(smallFile);
  const smallBytes = readFileSync(smallFile);
  const emptyFile = join(corpusDir, "vacio.sqlite");
  buildEmptyPack(emptyFile);
  const emptyBytes = readFileSync(emptyFile);
  // Instalado por la costura acreditada: el asiento del registro
  // casa con los bytes construidos (la forma de packTrust.test.ts).
  await writeImportedPacks({
    "grande.sqlite": {
      origin: "nido",
      sha256: sha256Hex(bytes),
      sizeBytes: bytes.length,
      name: "Pack grande de prueba",
      importedAt: new Date().toISOString(),
    },
    "plano.sqlite": {
      origin: "nido",
      sha256: sha256Hex(flatBytes),
      sizeBytes: flatBytes.length,
      name: "Pack plano de prueba",
      importedAt: new Date().toISOString(),
    },
    "chico.sqlite": {
      origin: "nido",
      sha256: sha256Hex(smallBytes),
      sizeBytes: smallBytes.length,
      name: "Pack chico de prueba",
      importedAt: new Date().toISOString(),
    },
    "vacio.sqlite": {
      origin: "nido",
      sha256: sha256Hex(emptyBytes),
      sizeBytes: emptyBytes.length,
      name: "Pack vacio de prueba",
      importedAt: new Date().toISOString(),
    },
  });
  // Ventana propia (2026-12-02, dirimen de la foto de
  // F-24): este gancho construye cuatro paquetes de
  // prueba y los registra; en solitario el fichero
  // entero corre en ~9,8 s, pero bajo la carga conjunta
  // de la foto de familia el gancho agotó dos veces la
  // ventana por defecto de 10 s y sus 8 casos quedaron
  // saltados con la conducta intacta (en solitario,
  // 8/8 en verde). El gancho declara su ventana como
  // los demás casos pesados de la casa.
}, 60_000);

afterEach(async () => {
  await closeAllPacks();
});

afterAll(() => {
  setPacksDataDir(null);
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("OPT-1 · la cara de la distintividad a nivel searchPacks (guarda)", () => {
  // Verde antes y después de la pasada única: con el perfil e5 y
  // su gap, la pregunta no tiene respuesta en el pack plano (sus
  // 60 trozos forman un fondo a 0,894–0,909 que sube el piso por
  // encima del mejor) y la vía semántica no sirve nada. Este
  // describe corre primero en el fichero, con el pack grande aún
  // sin preparar: tampoco él sirve nada para esta pregunta.
  it("una pregunta sin respuesta en el pack no sirve nada por la vía semántica", { timeout: HEAVY }, async () => {
    const r = await searchPacks(PREGUNTA, QUERY, 12);
    expect(r.semantic).toEqual([]);
    expect(r.lexical).toEqual([]);
  });
});

describe("la generalización O-05.2 · los dos casos dueños (P6S-1)", () => {
  it("preparado, el pack grande sirve por la vía exacta un trozo que ninguna otra vía alcanza", { timeout: HEAVY }, async () => {
    await prepareVectorIndexes(MULTILINGUAL_E5_SMALL_SHA256, MULTILINGUAL_E5_SMALL_PROFILE);
    const r = await searchPacks(PREGUNTA, QUERY, 12);
    // La vía exacta lo trae (la carga forzada de la preparación)…
    expect(r.semantic.map((c) => c.chunkId)).toContain(DIANA);
    // …y la de palabras clave no: ni un término de la pregunta está
    // en el trozo, así que lo sirvió la exacta y ninguna otra.
    expect(r.lexical.map((c) => c.chunkId)).not.toContain(DIANA);
  });

  it("sin preparar, la ruta de la pregunta no carga las filas del pack grande", { timeout: HEAVY }, async () => {
    // Estado fresco: el paquete se reabre sin filas cargadas, y la
    // pregunta corre sin que nadie haya preparado nada.
    await closeAllPacks();
    const r = await searchPacks(PREGUNTA, QUERY, 12);
    expect(r.semantic.map((c) => c.chunkId)).not.toContain(DIANA);
    expect(r.semantic).toEqual([]);
    expect(r.lexical).toEqual([]);
  });
});

describe("OPT-7 · las filas exactas en plano (pure.ts + packs.ts)", () => {
  const vec = (...xs: number[]) => new Uint8Array(Int8Array.from(xs).buffer);

  /** La forma plana de unas filas de objetos, construida como la construye `loadExactRows`. */
  function toFlat(rows: Array<{ id: number; vec: Uint8Array }>): FlatExactRows {
    let total = 0;
    for (const r of rows) total += r.vec.byteLength;
    const bytes = new Int8Array(total);
    const flatBytes = new Uint8Array(bytes.buffer);
    const offsets = new Uint32Array(rows.length);
    const lengths = new Uint32Array(rows.length);
    const ids = new Array<number>(rows.length);
    let at = 0;
    for (let i = 0; i < rows.length; i++) {
      offsets[i] = at;
      lengths[i] = rows[i].vec.byteLength;
      flatBytes.set(rows[i].vec, at);
      at += rows[i].vec.byteLength;
      ids[i] = rows[i].id;
    }
    return { count: rows.length, ids, bytes, offsets, lengths };
  }

  it("R13 · identidad de la búsqueda exacta plana contra el oráculo de objetos, con longitudes desiguales y una corrupta", () => {
    const query = new Float32Array([1, 0, 0, 0]);
    const rows = [
      { id: 1, vec: vec(127, 0, 0, 0) }, // coseno 1
      { id: 2, vec: vec(64, 64, 0, 0) }, // coseno ≈ 0,707
      { id: 3, vec: vec(127, 0, 0, 0, 50, 50) }, // más larga que la consulta: NaN, fuera en las dos formas
      { id: 4, vec: vec(127, 0) }, // más corta: puntúa sobre sus dos componentes, coseno 1
    ];
    const expected = exactVectorSearch(rows, query, 0.5, 10);
    const got = exactVectorSearchFlat(toFlat(rows), query, 0.5, 10);
    expect(got).toEqual(expected);
    expect(got.ids).toEqual([1, 4, 2]);
    expect(got.gatedCount).toBe(3);
  });

  it("R14 · identidad de la Distinct plana contra la composición de dos pasadas de §B-123", () => {
    // PRNG de semilla fija (mulberry32, la forma de la batería de
    // OPT-1): el corpus es el mismo en cada corrida.
    let a = 0x9e3779b9 >>> 0;
    const rnd = () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const query = new Float32Array(8);
    for (let i = 0; i < 8; i++) query[i] = rnd() * 2 - 1;
    const rows: Array<{ id: number; vec: Uint8Array }> = [];
    for (let id = 1; id <= 90; id++) {
      const v = new Int8Array(8);
      for (let i = 0; i < 8; i++) v[i] = Math.floor(rnd() * 255) - 127;
      rows.push({ id, vec: new Uint8Array(v.buffer) });
    }
    // Tres plantadas en la dirección de la consulta.
    const maxAbs = Math.max(...Array.from(query, (x) => Math.abs(x)));
    for (let k = 0; k < 3; k++) {
      const v = new Int8Array(8);
      for (let i = 0; i < 8; i++) v[i] = Math.round((query[i] / maxAbs) * 127);
      rows.push({ id: 91 + k, vec: new Uint8Array(v.buffer) });
    }
    const baseFloor = 0.5;
    const gap = 0.03;
    const limit = 10;
    // El oráculo: la composición de dos llamadas, verbatim de la
    // batería de OPT-1.
    let floor = baseFloor;
    const top = exactVectorSearch(rows, query, -1, DISTINCT_BG_TO + 1);
    if (top.scores.length > 0) {
      floor = distinctFloor(floor, [...top.scores].sort((x, y) => y - x), gap);
    }
    const expected = { ...exactVectorSearch(rows, query, floor, limit), floor };
    const got = exactVectorSearchDistinctFlat(toFlat(rows), query, baseFloor, gap, limit);
    expect(got.floor).toBe(expected.floor);
    expect(got.ids).toEqual(expected.ids);
    expect(got.scores).toEqual(expected.scores);
    expect(got.gatedCount).toBe(expected.gatedCount);
    expect(got.gatedMin).toBe(expected.gatedMin);
    expect(got.ids.length).toBeGreaterThan(0);
  });

  it("R15 · la forma plana es la forma plana: bytes concatenados exactos y ningún objeto por fila", () => {
    const rows = [
      { id: 11, vec: vec(1, 2, 3) },
      { id: 12, vec: vec(4, 5, 6, 7, 8) },
      { id: 13, vec: vec(9, 10) },
    ];
    const flat = toFlat(rows);
    expect(flat.count).toBe(3);
    expect(flat.bytes).toBeInstanceOf(Int8Array);
    expect(flat.bytes.byteLength).toBe(3 + 5 + 2);
    expect(Array.from(flat.bytes)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(Array.from(flat.offsets)).toEqual([0, 3, 8]);
    expect(Array.from(flat.lengths)).toEqual([3, 5, 2]);
    expect(flat.ids).toEqual([11, 12, 13]);
    // Lo residente son cinco piezas y ningún objeto por fila.
    expect(Object.keys(flat).sort()).toEqual(["bytes", "count", "ids", "lengths", "offsets"]);
  });

  it("V6 · el paquete grande forzado sirve por la vía plana los mismos aciertos que la batería pina para la de objetos", { timeout: HEAVY }, async () => {
    await prepareVectorIndexes(MULTILINGUAL_E5_SMALL_SHA256, MULTILINGUAL_E5_SMALL_PROFILE);
    const r = await searchPacks(PREGUNTA, QUERY, 12);
    // El único acierto semántico del mundo de la fixture es la
    // diana (el relleno tiene vector cero): la vía plana sirve
    // exactamente ese, ni uno más ni uno menos.
    expect(r.semantic.map((c) => c.chunkId)).toEqual([DIANA]);
    expect(r.lexical.map((c) => c.chunkId)).not.toContain(DIANA);
  });

  it("V7 · el paquete pequeño sin forzar sirve su diana por la vía plana y el paquete sin filas no aporta ni rompe", { timeout: HEAVY }, async () => {
    // Sin preparación: la ruta de la pregunta carga el paquete
    // chico (está bajo el tope) y no el grande. La consulta [0,1]
    // es la de la diana del chico; su texto no comparte términos
    // con la pregunta, así que solo la vía exacta puede servirla.
    const r = await searchPacks(PREGUNTA, new Float32Array([0, 1]), 12);
    expect(r.semantic.map((c) => c.chunkId)).toEqual(["pack:local-chico:1"]);
    expect(r.lexical).toEqual([]);
  });
});
