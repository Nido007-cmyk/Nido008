/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * retrieve.vectorMatrix.test.ts — la batería dueña de OPT-4′ (la
 * matriz residente de la base propia), con los casos firmados en el
 * §7 de `estudios/PREP-TANDA-OPT4.md`:
 *
 * - Paso 1 (R1–R8, V1, V2): la época de contenido `vectorEpoch`
 *   avanza en cada camino que muta `chunk_embeddings` — y solo en
 *   ellos — y la matriz se reconstruye exactamente una vez tras
 *   cada avance. El observable es doble: lo que la siguiente
 *   búsqueda sirve y el contador de construcciones del módulo.
 * - Paso 2 (R9–R12, V3–V5): la identidad de la lista servida contra
 *   la vía SQL como oráculo (el interruptor de la batería apaga la
 *   matriz sobre el mismo estado), las carreras de mutación a mitad
 *   de construcción y a mitad de barrido, y las guardas de
 *   comportamiento (activar/desactivar al instante, la fila corrupta
 *   que avisa como hoy y solo donde hoy, la base vacía).
 *
 * El arnés es el de la casa para esta capa: base real en directorio
 * temporal con la DEK de fixture, el modelo activo fijado a bge por
 * la costura de settings (su piso 0,60 y su margen 0,4 son los que
 * los guiones calculan), la consulta fijada al vector e1 (dim 384)
 * para que cada coseno sea calculable a mano, y los paquetes
 * apagados por mock: el sujeto es el brazo de la base propia. Los
 * textos de los trozos no comparten ni un término con la pregunta,
 * así que todo lo servido llega por la vía semántica.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const world = ((globalThis as Record<string, unknown>).__nidoOpt4 ??= {
  query: new Float32Array(384),
}) as { query: Float32Array };
world.query[0] = 1;

vi.mock("../models/settings.js", () => ({
  getActiveModelId: async (kind: string) =>
    kind === "embedding" ? "bge-small-en-v1.5-q8" : null,
}));

vi.mock("./embed.js", () => {
  const w = () =>
    ((globalThis as Record<string, unknown>).__nidoOpt4 as { query: Float32Array }).query;
  return {
    embeddingEngine: {
      get loadedModelSha256() {
        return "ec38e8da142596baa913124ae50550de284b6916bf59577ef2f0cb9660c2f514";
      },
      embedPassage: async () => w(),
      embedPassageTagged: async () => ({
        vector: w(),
        modelSha256: "ec38e8da142596baa913124ae50550de284b6916bf59577ef2f0cb9660c2f514",
      }),
      embedQueryTagged: async () => ({
        vector: w(),
        modelSha256: "ec38e8da142596baa913124ae50550de284b6916bf59577ef2f0cb9660c2f514",
      }),
    },
  };
});

vi.mock("./packs.js", () => ({
  searchPacks: async () => ({ lexical: [], semantic: [] }),
}));

import {
  createCustomCollection,
  deleteCustomCollection,
  deleteOrphanCollectionChunks,
  getDb,
  getEmbeddingStamp,
  insertChunk,
  insertChunkWithoutEmbedding,
  markCustomCollectionComplete,
  insertEmbeddingForModel,
  listFloat32VectorBatch,
  resetDatabase,
  resetEmbeddingsForModel,
  sealVectorStorageInt8,
  setCustomCollectionActive,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
  storeQuantizedVectorBatch,
} from "./db.js";
import { retrieve } from "./retrieve.js";
import { fixtureDekProvider } from "./dbTestHarness.js";
import {
  BGE_SMALL_EN_SHA256,
  MULTILINGUAL_E5_SMALL_SHA256,
} from "./embeddingProfile.js";
import { cosineSimilarityInt8, quantizeVectorInt8 } from "./pure.js";
import {
  getVectorMatrixBuildCount,
  setVectorMatrixDisabledForTests,
  setVectorMatrixTestHooks,
} from "./vectorMatrix.js";
import type { RetrievedChunk } from "./retrieve.types.js";

const DIM = 384;
// Tres términos que no aparecen en ningún texto de la batería: la
// vía léxica no devuelve nada y el piso vigente es el multitérmino
// de bge (0,60).
const QUERY = "zxqw vbnm kjhg";

let dir = "";

/** Vector a coseno exacto t contra la consulta e1: [t, √(1−t²), 0, …]. */
function vecAtCos(t: number): Float32Array {
  const v = new Float32Array(DIM);
  v[0] = t;
  v[1] = Math.sqrt(Math.max(0, 1 - t * t));
  return v;
}

async function seedChunk(id: string, cos: number, collectionId?: string): Promise<void> {
  await insertChunk(
    {
      chunkId: id,
      docId: `doc-${id}`,
      title: `Titulo ${id}`,
      body: `cuerpo del fragmento ${id} para la bateria de la matriz`,
      ...(collectionId ? { collectionId } : {}),
    },
    vecAtCos(cos),
  );
}

/**
 * El ensanchador de rango: un trozo a coseno 0,61 (sobre el piso,
 * el más bajo de su escena) que la poda por margen siempre corta,
 * pero cuyo rango ancho deja el corte por debajo de los trozos que
 * la escena juzga — la forma que el corpus real, con cientos de
 * candidatos, produce solo. Sin él, una escena de dos trozos a
 * 0,90/0,88 perdería el segundo en la poda (corte = máx − 0,4·rango
 * > mín cuando el rango es estrecho), que es la poda funcionando
 * como está firmada, no un defecto de la matriz.
 */
async function seedWidener(id: string): Promise<void> {
  await seedChunk(id, 0.61);
}

async function seedCollection(id: string): Promise<void> {
  await createCustomCollection({
    id,
    name: `Coleccion ${id}`,
    sourceFilename: null,
    docCount: 1,
    chunkCount: 0,
    sizeBytes: 0,
  });
  // Ronda 15 (H-1): la siembra representa una colección ya
  // asentada; desde que la fila nace marcada, se marca
  // completa tras sembrar, como la migración hace con lo
  // heredado (adaptación de instrumento, Δ 0 casos).
  await markCustomCollectionComplete(id);
}

async function hits(topK = 6): Promise<RetrievedChunk[]> {
  return retrieve(QUERY, topK);
}

async function hitIds(topK = 6): Promise<string[]> {
  return (await hits(topK)).map((h) => h.chunkId);
}

/** La lista servida como pares (id, coseno crudo): la forma que la guarda de identidad compara. */
async function hitPairs(topK = 6): Promise<Array<[string, number | undefined]>> {
  return (await hits(topK)).map((h) => [h.chunkId, h.rawScore]);
}

/** Cuantiza el vector de un trozo por la puerta de la migración (un lote de uno). */
async function quantizeChunk(chunkId: string): Promise<void> {
  const batch = await listFloat32VectorBatch(100);
  const row = batch.find((r) => r.chunkId === chunkId);
  expect(row).toBeTruthy();
  const floats = new Float32Array(row!.embedding.buffer, row!.embedding.byteOffset, row!.dim);
  const applied = await storeQuantizedVectorBatch(
    [{ chunkId, bytes: quantizeVectorInt8(floats) }],
    BGE_SMALL_EN_SHA256,
  );
  expect(applied).toBe(true);
}

/** Deja la fila de un trozo con un blob de longitud corrupta (ni dim*4 ni dim). */
async function corruptChunk(chunkId: string, bytes = 100): Promise<void> {
  const db = await getDb();
  await db.runAsync("UPDATE chunk_embeddings SET embedding = ? WHERE chunk_id = ?", [
    new Uint8Array(bytes),
    chunkId,
  ]);
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-opt4-"));
  setKnowledgeDbDir(join(dir, "db"));
  setKnowledgeDbDekProvider(fixtureDekProvider);
});

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  setVectorMatrixTestHooks(null);
  setVectorMatrixDisabledForTests(false);
  vi.restoreAllMocks();
});

afterAll(async () => {
  await resetDatabase();
  setKnowledgeDbDekProvider(null);
  setKnowledgeDbDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("OPT-4′ paso 1 · la época de contenido y sus avances", () => {
  it("R1 · el alta invalida: el trozo nuevo puntúa sin reinicio y la matriz se reconstruye exactamente una vez", async () => {
    expect(await getEmbeddingStamp()).toBe(BGE_SMALL_EN_SHA256);
    await seedChunk("r1-a", 0.9);
    await seedWidener("r1-w");
    expect(await hitIds()).toEqual(["r1-a"]);
    const builds = getVectorMatrixBuildCount();
    await seedChunk("r1-b", 0.95);
    expect(await hitIds()).toEqual(["r1-b", "r1-a"]);
    expect(getVectorMatrixBuildCount()).toBe(builds + 1);
    // Y sin mutación nueva no hay reconstrucción nueva.
    expect(await hitIds()).toEqual(["r1-b", "r1-a"]);
    expect(getVectorMatrixBuildCount()).toBe(builds + 1);
  });

  it("R2 · la rama de sello ajeno de insertChunk invalida: el vector borrado deja de puntuar", async () => {
    await seedChunk("r2-a", 0.9);
    expect(await hitIds()).toEqual(["r2-a"]);
    // La misma alta con un sello de modelo que no casa: el trozo se
    // guarda y su vector se borra dentro de la misma función.
    await insertChunk(
      {
        chunkId: "r2-a",
        docId: "doc-r2-a",
        title: "Titulo r2-a",
        body: "cuerpo del fragmento r2-a para la bateria de la matriz",
      },
      vecAtCos(0.9),
      { modelSha256: MULTILINGUAL_E5_SMALL_SHA256 },
    );
    expect(await hitIds()).toEqual([]);
  });

  it("R3 · el borrado de colección invalida: sus trozos dejan de servirse", async () => {
    await seedCollection("col-r3");
    await seedChunk("r3-a", 0.9, "col-r3");
    await seedChunk("r3-b", 0.85);
    await seedWidener("r3-w");
    expect(await hitIds()).toEqual(["r3-a", "r3-b"]);
    await deleteCustomCollection("col-r3");
    expect(await hitIds()).toEqual(["r3-b"]);
  });

  it("R4 · la barrida de huérfanos invalida cuando quitó algo (removed > 0)", async () => {
    // El huérfano se siembra por SQL crudo con la clave foránea
    // apagada, como queda una base cuando un proceso muere a mitad
    // de importación (la siembra de la batería del importador):
    // trozo con colección sin fila y con su vector almacenado.
    const db = await getDb();
    const vec = vecAtCos(0.9);
    await db.execAsync("PRAGMA foreign_keys = OFF");
    await db.runAsync(
      `INSERT INTO chunks (chunk_id, doc_id, title, body, source, collection_id)
       VALUES ('r4-huerfano', 'doc-r4-huerfano', 'Titulo r4-huerfano', 'cuerpo del fragmento r4-huerfano', 's', 'col-que-no-existe')`,
    );
    await db.runAsync(
      `INSERT INTO chunk_embeddings (chunk_id, embedding, dim) VALUES ('r4-huerfano', ?, ?)`,
      [new Uint8Array(vec.buffer), DIM],
    );
    await db.execAsync("PRAGMA foreign_keys = ON");
    await seedChunk("r4-a", 0.85);
    // El huérfano nunca se sirve (su colección no está en el
    // conjunto de activas ni casa el JOIN): lo que la barrida
    // cambia es la época, y su observable es la reconstrucción.
    expect(await hitIds()).toEqual(["r4-a"]);
    const builds = getVectorMatrixBuildCount();
    expect(await deleteOrphanCollectionChunks()).toBe(1);
    expect(await hitIds()).toEqual(["r4-a"]);
    expect(getVectorMatrixBuildCount()).toBe(builds + 1);
    // Una barrida sin retiradas no avanza la época ni reconstruye.
    expect(await deleteOrphanCollectionChunks()).toBe(0);
    expect(await hitIds()).toEqual(["r4-a"]);
    expect(getVectorMatrixBuildCount()).toBe(builds + 1);
  });

  it("R5 · el cambio de modelo invalida: tras el reset nada viejo puntúa; tras re-incrustar, solo las filas nuevas", async () => {
    await seedChunk("r5-a", 0.9);
    await seedChunk("r5-b", 0.85);
    await seedWidener("r5-w");
    expect(await hitIds()).toEqual(["r5-a", "r5-b"]);
    await resetEmbeddingsForModel(MULTILINGUAL_E5_SMALL_SHA256);
    expect(await hitIds()).toEqual([]);
    const stored = await insertEmbeddingForModel(
      "r5-a",
      vecAtCos(0.9),
      MULTILINGUAL_E5_SMALL_SHA256,
    );
    expect(stored).toBe(true);
    expect(await hitIds()).toEqual(["r5-a"]);
  });

  it("R6 · el backfill invalida: la fila que nace aparece en la siguiente búsqueda", async () => {
    await insertChunkWithoutEmbedding({
      chunkId: "r6-a",
      docId: "doc-r6-a",
      title: "Titulo r6-a",
      body: "cuerpo del fragmento r6-a para la bateria de la matriz",
    });
    await seedChunk("r6-b", 0.85);
    await seedWidener("r6-w");
    expect(await hitIds()).toEqual(["r6-b"]);
    const stored = await insertEmbeddingForModel("r6-a", vecAtCos(0.95), BGE_SMALL_EN_SHA256);
    expect(stored).toBe(true);
    expect(await hitIds()).toEqual(["r6-a", "r6-b"]);
  });

  it("R7 · la cuantización invalida: lo servido son las puntuaciones de los bytes int8, no las float32 residentes", async () => {
    await seedChunk("r7-a", 0.9);
    const before = await hits();
    expect(before.map((h) => h.chunkId)).toEqual(["r7-a"]);
    expect(before[0].rawScore).toBeCloseTo(0.9, 6);
    await quantizeChunk("r7-a");
    const db = await getDb();
    const row = await db.getFirstAsync<{ embedding: Uint8Array }>(
      "SELECT embedding FROM chunk_embeddings WHERE chunk_id = ?",
      ["r7-a"],
    );
    const expected = cosineSimilarityInt8(world.query, row!.embedding);
    const after = await hits();
    expect(after.map((h) => h.chunkId)).toEqual(["r7-a"]);
    // La puntuación servida es la de los bytes int8 almacenados, al
    // bit: la misma función sobre los mismos bytes.
    expect(after[0].rawScore).toBe(expected);
    expect(after[0].rawScore).not.toBe(before[0].rawScore);
  });

  it("R8 · el borrado total no sirve nada viejo: la siguiente búsqueda corre sobre la base nueva", async () => {
    await seedChunk("r8-a", 0.9);
    expect(await hitIds()).toEqual(["r8-a"]);
    await resetDatabase();
    expect(await hitIds()).toEqual([]);
    await seedChunk("r8-b", 0.9);
    expect(await hitIds()).toEqual(["r8-b"]);
  });

  it("V1 · el alta sin vector no invalida ni aparece: su búsqueda es la léxica, como hoy", async () => {
    await seedChunk("v1-a", 0.9);
    expect(await hitIds()).toEqual(["v1-a"]);
    const builds = getVectorMatrixBuildCount();
    await insertChunkWithoutEmbedding({
      chunkId: "v1-sin-vector",
      docId: "doc-v1-sin-vector",
      title: "Titulo v1-sin-vector",
      body: "cuerpo del fragmento v1-sin-vector para la bateria de la matriz",
    });
    expect(await hitIds()).toEqual(["v1-a"]);
    expect(getVectorMatrixBuildCount()).toBe(builds);
  });

  it("V2 · el sello de formato no cambia ninguna puntuación: la lista servida queda idéntica", async () => {
    await seedChunk("v2-a", 0.9);
    await quantizeChunk("v2-a");
    const before = await hitPairs();
    const builds = getVectorMatrixBuildCount();
    const sealed = await sealVectorStorageInt8(BGE_SMALL_EN_SHA256);
    expect(sealed).toBe(true);
    expect(await hitPairs()).toEqual(before);
    expect(getVectorMatrixBuildCount()).toBe(builds);
  });
});

describe("OPT-4′ paso 2 · la matriz y el barrido", () => {
  it("R9 · identidad mixta contra la vía SQL: float32, int8 y corrupta, en el corpus y en una colección activa", async () => {
    await seedCollection("col-r9");
    await seedChunk("r9-f1", 0.95);
    await seedChunk("r9-i1", 0.9);
    await seedWidener("r9-w");
    await seedChunk("r9-f2", 0.85, "col-r9");
    await seedChunk("r9-x", 0.99, "col-r9");
    await quantizeChunk("r9-i1");
    await corruptChunk("r9-x");
    const viaMatrix = await hitPairs();
    setVectorMatrixDisabledForTests(true);
    const viaSql = await hitPairs();
    setVectorMatrixDisabledForTests(false);
    expect(viaMatrix).toEqual(viaSql);
    expect(viaMatrix.map(([id]) => id)).toEqual(["r9-f1", "r9-i1", "r9-f2"]);
  });

  it("R10 · identidad con empates en el borde: el orden servido es el de la vía SQL", async () => {
    await seedChunk("r10-a", 0.9);
    await seedChunk("r10-b", 0.88);
    // Tres filas con el MISMO vector: el mismo coseno al bit. La
    // tercera queda fuera del corte; si el orden entre empatadas
    // divergiera entre vías, entraría otra.
    await seedChunk("r10-c", 0.86);
    await seedChunk("r10-d", 0.86);
    await seedChunk("r10-e", 0.86);
    // El fondo que ensancha el rango de la poda por margen para que
    // las empatadas queden por encima de su corte.
    await seedChunk("r10-g", 0.61);
    const viaMatrix4 = await hitPairs(4);
    setVectorMatrixDisabledForTests(true);
    const viaSql4 = await hitPairs(4);
    setVectorMatrixDisabledForTests(false);
    expect(viaMatrix4).toEqual(viaSql4);
    expect(viaMatrix4.map(([id]) => id)).toEqual(["r10-a", "r10-b", "r10-c", "r10-d"]);
    const viaMatrix3 = await hitPairs(3);
    setVectorMatrixDisabledForTests(true);
    const viaSql3 = await hitPairs(3);
    setVectorMatrixDisabledForTests(false);
    expect(viaMatrix3).toEqual(viaSql3);
    expect(viaMatrix3.map(([id]) => id)).toEqual(["r10-a", "r10-b", "r10-c"]);
  });

  it("R11 · la construcción no abrazada no se sirve: la mutación a mitad de construcción se descarta y se reconstruye", async () => {
    await seedChunk("r11-a", 0.9);
    await seedWidener("r11-w");
    expect(await hitIds()).toEqual(["r11-a"]);
    const builds = getVectorMatrixBuildCount();
    let fired = false;
    setVectorMatrixTestHooks({
      afterBuild: async () => {
        if (fired) return;
        fired = true;
        await seedChunk("r11-c", 0.92);
      },
    });
    // Esta alta invalida la matriz residente: la siguiente búsqueda
    // reconstruye, y el gancho inserta r11-c A MITAD de esa
    // construcción. La matriz leída sin r11-c no se sirve: la
    // llamada reconstruye y sirve el estado entero.
    await seedChunk("r11-b", 0.85);
    expect(await hitIds()).toEqual(["r11-c", "r11-a", "r11-b"]);
    expect(fired).toBe(true);
    // Una sola construcción servida: el intento descartado no cuenta.
    expect(getVectorMatrixBuildCount()).toBe(builds + 1);
  });

  it("R12 · la mutación a mitad de barrido repite por SQL: lo puntuado se descarta y manda el estado nuevo", async () => {
    await seedChunk("r12-a", 0.9);
    await seedWidener("r12-w");
    expect(await hitIds()).toEqual(["r12-a"]);
    let fired = false;
    setVectorMatrixTestHooks({
      afterScan: async () => {
        if (fired) return;
        fired = true;
        await seedChunk("r12-d", 0.99);
      },
    });
    // La matriz residente no conoce r12-d: si lo puntuado se
    // sirviera, r12-d no estaría. La relectura de la época lo
    // descarta y la vía SQL sirve sobre el estado nuevo.
    const served = await hitIds();
    expect(fired).toBe(true);
    expect(served).toEqual(["r12-d", "r12-a"]);
    setVectorMatrixTestHooks(null);
    setVectorMatrixDisabledForTests(true);
    expect(await hitIds()).toEqual(served);
    setVectorMatrixDisabledForTests(false);
  });

  it("V3 · activar y desactivar cobra al instante, en los dos sentidos, sin reconstrucción", async () => {
    await seedCollection("col-v3");
    await seedChunk("v3-u", 0.9, "col-v3");
    await seedChunk("v3-a", 0.88);
    await seedWidener("v3-w");
    expect(await hitIds()).toEqual(["v3-u", "v3-a"]);
    const builds = getVectorMatrixBuildCount();
    await setCustomCollectionActive("col-v3", false);
    expect(await hitIds()).toEqual(["v3-a"]);
    await setCustomCollectionActive("col-v3", true);
    expect(await hitIds()).toEqual(["v3-u", "v3-a"]);
    expect(getVectorMatrixBuildCount()).toBe(builds);
  });

  it("V4 · la fila corrupta avisa como hoy, y solo donde hoy: en colección activa avisa; en inactiva, silencio", async () => {
    await seedCollection("col-v4");
    await seedChunk("v4-x", 0.99, "col-v4");
    await seedChunk("v4-a", 0.9);
    await corruptChunk("v4-x");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const avisos = () =>
      warn.mock.calls.filter((c) => String(c[0]).includes("vector excluido")).length;
    expect(await hitIds()).toEqual(["v4-a"]);
    expect(avisos()).toBe(1);
    expect(String(warn.mock.calls.find((c) => String(c[0]).includes("vector excluido"))?.[0])).toBe(
      "[rag] vector excluido: chunk v4-x trae 100 B; se esperaban 1536 B (float32) o 384 B (int8).",
    );
    await setCustomCollectionActive("col-v4", false);
    expect(await hitIds()).toEqual(["v4-a"]);
    expect(avisos()).toBe(1);
  });

  it("V5 · la base vacía y la base sin vectores sirven [] por la vía de la matriz", async () => {
    const builds = getVectorMatrixBuildCount();
    expect(await hitIds()).toEqual([]);
    // La construcción de cero filas ocurrió: la vía que sirvió el
    // [] es la de la matriz, no un atajo.
    expect(getVectorMatrixBuildCount()).toBe(builds + 1);
    await insertChunkWithoutEmbedding({
      chunkId: "v5-sin-vector",
      docId: "doc-v5-sin-vector",
      title: "Titulo v5-sin-vector",
      body: "cuerpo del fragmento v5-sin-vector para la bateria de la matriz",
    });
    expect(await hitIds()).toEqual([]);
  });
});
