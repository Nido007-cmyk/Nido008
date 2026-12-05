/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Asiento de PC (E3, tanda 3 · J-2): batería recreada del 0.1.108
 * bajo la decisión de puerta firmada en la apertura de la tanda
 * (estudios/E3-J2-APERTURA.md §2.2.1 y §3). Sus 11 casos corren
 * LITERALES: ni el texto ni las afirmaciones cambian. Lo que
 * cambia es la plataforma que el andamiaje sustituye, como la
 * apertura firma: los cuatro puntos de sustitución del original
 * (`llama.rn`, `expo-file-system/legacy`, `ram-monitor` y
 * `../models/modelTrust`) se sustituyen por la envoltura del
 * motor de PC:
 *
 *   - `llama.rn` (initLlama) → `node-llama-cpp` (getLlama →
 *     loadModel → createEmbeddingContext), con el mismo contexto
 *     falso del original: una llamada mientras otra corre se
 *     rechaza («Context is busy») y el vector es `[text.length]`.
 *   - `expo-file-system/legacy` (existencia y tamaño) →
 *     `node:fs/promises` (`stat`), y la resolución del fichero
 *     dentro del directorio de modelos, que vive en la vía.
 *   - `ram-monitor` (las lecturas de RAM) → `node:os`
 *     (`totalmem`/`freemem`); la matemática que las juzga es la
 *     real de la casa (`src/core/ram.ts`), como `ramBudget`
 *     corría real en el original. Las variables del andamiaje
 *     conservan su nombre y su sentido: la RAM libre que la
 *     pieza ve es total − rss, la foto que el monitor del móvil
 *     resumía.
 *   - `../models/modelTrust` (la puerta de integridad) →
 *     `../core/loadPath.js`, la vía única de carga de la casa:
 *     resolución contenida, tamaño y huella verificados. Aquí se
 *     sustituye por su forma de andamiaje: el fichero falso
 *     «existe» en el directorio de modelos y su huella es la de
 *     su nombre (la del e5 para el fichero multilingüe, la de
 *     bge para `embedding.gguf`), que es el hecho de plataforma
 *     que el original fijaba con el manifiesto real: en el móvil
 *     la etiqueta salía de buscar el nombre en el catálogo; en
 *     PC la identidad del modelo cargado es la huella verificada
 *     del fichero (ver el asiento de apertura de la tanda), y el
 *     andamiaje la fija por nombre como el original fijaba la
 *     suya por catálogo.
 *
 * El resto del entorno corre real, como en el original: la
 * puerta de carga (`../inference/nativeGate`), el manifiesto
 * adaptador (`../models/manifest`) y los perfiles.
 */

import { describe, it, expect, vi } from "vitest";

let busy = false;

// OPT-1: el contador de incrustaciones del contexto falso; lo leen
// solo los casos de la caché de consulta, que lo ponen a cero tras
// cargar. Sumar uno por llamada no cambia la conducta que los
// demás casos cobran.
let mockEmbedCount = 0;

let mockTotalRamBytes = 12 * 1024 ** 3;
let mockRssBytes = 1024 ** 3;

const BGE_SHA256 = "ec38e8da142596baa913124ae50550de284b6916bf59577ef2f0cb9660c2f514";
const E5_SHA256 = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";

vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:os")>();
  return {
    ...actual,
    totalmem: () => mockTotalRamBytes,
    freemem: () => Math.max(0, mockTotalRamBytes - mockRssBytes),
  };
});

vi.mock("node-llama-cpp", () => ({
  getLlama: async () => ({
    loadModel: async () => ({
      createEmbeddingContext: async () => ({
        // Como el motor nativo: una segunda llamada con otra en vuelo
        // se rechaza, así que el motor ha de ponerlas en fila.
        getEmbeddingFor: async (text: string) => {
          if (busy) throw new Error("contexto ocupado");
          mockEmbedCount++;
          busy = true;
          await new Promise<void>((done) => setTimeout(done, 5));
          busy = false;
          return { vector: [text.length] };
        },
        dispose: async () => {},
      }),
      dispose: async () => {},
    }),
  }),
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    stat: async () => ({ isFile: () => true, size: 132_441_664 }),
  };
});

// The integrity gate is the load path of the house; here it is
// stubbed so engine behavior is tested in isolation (the path
// itself is covered by src/core/loadPath.test.ts).
vi.mock("../core/loadPath.js", () => ({
  resolveModelFile: async (_modelsDir: string, fileName: string) => `/modelos/${fileName}`,
  // ARRANQUE-2: el doble devuelve lo que la puerta real
  // devuelve tras verificar — la huella de la entrada — para
  // el fichero del catálogo; loadNow la consume como identidad.
  verifyModelFile: async (file: string) =>
    file.endsWith("multilingual-e5-small-q8.gguf") ? E5_SHA256 : BGE_SHA256,
  sha256OfFile: async (file: string) =>
    file.endsWith("embedding-multilingual.gguf") ? E5_SHA256 : BGE_SHA256,
}));

import { EmbeddingEngine } from "./embed.js";

/** El fichero de incrustador que estas pruebas cargan (bge por la huella del doble). */
const MODELO = "models/embedding.gguf";

describe("EmbeddingEngine", () => {
  it("las incrustaciones solapadas se ponen en fila y ninguna choca con el contexto ocupado", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    const vectores = await Promise.all(["x", "xy", "xyz", "wxyz"].map((t) => engine.embed(t)));
    expect(vectores.map((v) => v[0])).toEqual([1, 2, 3, 4]);
  });

  it("una incrustación pedida durante la carga espera a que la carga termine", async () => {
    const engine = new EmbeddingEngine();
    const load = engine.load(MODELO);
    const embedded = engine.embed("abcd");
    await load;
    expect((await embedded)[0]).toBe(4);
  });

  it("se niega a cargar con un error de RAM claro cuando el aparato no da para él", async () => {
    // 2 GiB device fully crowded: nothing fits, not even the small embedding context.
    mockTotalRamBytes = 2 * 1024 ** 3;
    mockRssBytes = 2 * 1024 ** 3;
    try {
      const engine = new EmbeddingEngine();
      await expect(engine.load("models/embedding.gguf")).rejects.toThrow(/RAM/);
    } finally {
      mockTotalRamBytes = 12 * 1024 ** 3;
      mockRssBytes = 1024 ** 3;
    }
  });
});

describe("EmbeddingEngine — residencia bajo demanda (optimización 2026-11-08, fase 4)", () => {
  it("tras descargar, el siguiente uso recarga solo con la memoria de la sesión", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    await engine.unload();
    expect(engine.isLoaded).toBe(false);
    expect((await engine.embed("ab"))[0]).toBe(2);
    expect(engine.isLoaded).toBe(true);
  });

  it("sin memoria ni proveedor, ensureLoaded devuelve false y embed sigue lanzando «model not loaded»", async () => {
    const engine = new EmbeddingEngine();
    await expect(engine.ensureLoaded()).resolves.toBe(false);
    await expect(engine.embed("ab")).rejects.toThrow(/model not loaded/);
  });

  it("el vuelo falso no se pega: un proveedor registrado DESPUÉS de un false carga (E6 paso 7)", async () => {
    // El defecto: sin proveedor ni memoria, el cuerpo del
    // vuelo se completa en síncrono y su finally limpiaba
    // `ensuring` ANTES de la asignación — el vuelo resuelto en
    // false quedaba pegado y ningún registro posterior del
    // proveedor volvía a intentar la carga.
    const engine = new EmbeddingEngine();
    await expect(engine.ensureLoaded()).resolves.toBe(false);
    engine.setEnsureLoadedProvider(async () => "models/embedding.gguf");
    await expect(engine.ensureLoaded()).resolves.toBe(true);
    expect(engine.isLoaded).toBe(true);
  });

  it("el proveedor registrado resuelve el fichero la primera vez", async () => {
    const engine = new EmbeddingEngine();
    engine.setEnsureLoadedProvider(async () => "models/embedding.gguf");
    await expect(engine.ensureLoaded()).resolves.toBe(true);
    expect(engine.isLoaded).toBe(true);
    expect((await engine.embedQuery("ab"))[0]).toBe(2);
  });

  it("las recargas concurrentes comparten un solo vuelo", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    await engine.unload();
    const [a, b] = await Promise.all([engine.embed("a"), engine.embed("bb")]);
    expect([a[0], b[0]]).toEqual([1, 2]);
    expect(engine.isLoaded).toBe(true);
  });

  it("la marca de último uso vive en el motor y la renueva cada búsqueda (0.1.84)", async () => {
    // Cierre de la desviación de la fase 4: antes la marca solo la
    // ponía ChatScreen al arrancar y las búsquedas no la renovaban,
    // así que el pulso descargaba el motor pese a uso reciente.
    const engine = new EmbeddingEngine();
    expect(engine.lastUsedAtMs).toBeNull();
    await engine.load(MODELO);
    const afterLoad = engine.lastUsedAtMs;
    expect(afterLoad).not.toBeNull();
    const realNow = Date.now;
    let fake = afterLoad! + 60_000;
    Date.now = () => fake;
    try {
      await engine.embed("ab");
      expect(engine.lastUsedAtMs).toBe(fake);
      fake += 60_000;
      await engine.embedQuery("ab");
      expect(engine.lastUsedAtMs).toBe(fake);
    } finally {
      Date.now = realNow;
    }
  });
});

describe("EmbeddingEngine — per-model prefixes (multilingual search)", () => {
  it("e5: questions get 'query: ', stored texts 'passage: ', tagged with the model", async () => {
    const engine = new EmbeddingEngine();
    await engine.load("models/embedding-multilingual.gguf");
    expect((await engine.embedQuery("ab"))[0]).toBe("query: ab".length);
    expect((await engine.embedPassage("ab"))[0]).toBe("passage: ab".length);
    const tagged = await engine.embedPassageTagged("ab");
    expect(tagged.modelSha256).toBe("802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde");
    expect(engine.profile.id).toBe("multilingual-e5-small");
  });

  it("bge: no prefixes, exactly as before", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    expect((await engine.embedQuery("ab"))[0]).toBe(2);
    expect((await engine.embedPassage("ab"))[0]).toBe(2);
    expect((await engine.embedQueryTagged("ab")).modelSha256).toBe(
      "ec38e8da142596baa913124ae50550de284b6916bf59577ef2f0cb9660c2f514"
    );
    expect(engine.profile.id).toBe("bge-small-en");
  });

  it("unloaded → no model tag", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    await engine.unload();
    expect(engine.loadedModelSha256).toBeNull();
  });

  it("ARRANQUE-2: con entrada del catálogo, la identidad sale de la verificación y el fichero no se re-hashea", async () => {
    // El doble de la puerta devuelve para el fichero del
    // catálogo la huella del e5 (la que la verificación real
    // devuelve: la de la entrada), mientras el re-hasheo
    // devolvería la del bge. Si loadNow consume la
    // devolución, la identidad cargada es la del e5; si
    // re-hashea como hoy, es la del bge y el caso cae.
    const engine = new EmbeddingEngine();
    await engine.load("models/multilingual-e5-small-q8.gguf");
    expect(engine.loadedModelSha256).toBe(
      "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde",
    );
    expect(engine.profile.id).toBe("multilingual-e5-small");
  });
});

describe("EmbeddingEngine — caché del vector de consulta por turno (OPT-1)", () => {
  // El censo T-2: dentro de un turno, el mismo texto de consulta se
  // incrustaba dos y hasta tres veces (la recuperación de la guía,
  // la elección sobre lo preguntado y el contexto del juez pasan
  // por el mismo embudo). La caché lo cobra en conteo sobre el
  // contexto falso: una incrustación por texto y turno, con la
  // misma referencia devuelta (el pacto de no mutación: ningún
  // consumidor muta el vector, los cosenos solo leen).
  it("dos consultas con el mismo texto dentro del turno incrustan una sola vez y devuelven la misma referencia", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    mockEmbedCount = 0;
    const a = await engine.embedQueryTagged("¿qué hago si se corta la luz?");
    const b = await engine.embedQueryTagged("¿qué hago si se corta la luz?");
    expect(mockEmbedCount).toBe(1);
    expect(b.vector).toBe(a.vector);
    expect(b.modelSha256).toBe(a.modelSha256);
  });

  it("dos textos distintos incrustan dos veces", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    mockEmbedCount = 0;
    await engine.embedQueryTagged("una pregunta");
    await engine.embedQueryTagged("otra pregunta distinta");
    expect(mockEmbedCount).toBe(2);
  });

  it("la caché muere con el turno: tras clearQueryVectorCache el mismo texto se re-incrusta", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    mockEmbedCount = 0;
    await engine.embedQueryTagged("la misma pregunta");
    engine.clearQueryVectorCache();
    await engine.embedQueryTagged("la misma pregunta");
    expect(mockEmbedCount).toBe(2);
  });

  it("la caché muere con el modelo: tras descargar y cargar otro, el mismo texto se re-incrusta con la etiqueta nueva", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    mockEmbedCount = 0;
    const a = await engine.embedQueryTagged("la misma pregunta");
    expect(a.modelSha256).toBe(BGE_SHA256);
    await engine.unload();
    await engine.load("models/embedding-multilingual.gguf");
    const b = await engine.embedQueryTagged("la misma pregunta");
    expect(mockEmbedCount).toBe(2);
    expect(b.modelSha256).toBe(E5_SHA256);
    expect(b.vector).not.toBe(a.vector);
  });

  it("los pasajes no usan la caché: dos embedPassage con el mismo texto incrustan dos veces", async () => {
    const engine = new EmbeddingEngine();
    await engine.load(MODELO);
    mockEmbedCount = 0;
    await engine.embedPassage("un texto guardado");
    await engine.embedPassage("un texto guardado");
    expect(mockEmbedCount).toBe(2);
  });
});
