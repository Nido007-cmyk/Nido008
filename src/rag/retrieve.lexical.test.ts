/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * retrieve.lexical.test.ts — la pata léxica de la recuperación.
 *
 * Escrita de cero en la auditoría n.º 3 de Claude a PC (F-01), desde
 * la letra de `pure.ts` (buildLexicalQuery y la puerta de cobertura)
 * y de `retrieve.ts`. A diferencia de la batería anterior, la parte
 * de integración no reimplementa la búsqueda dentro del test: corre
 * el `retrieve()` de producción contra una base SQLite real en memoria
 * (node:sqlite, FTS5) sembrada con el corpus de `assets/corpus`, con
 * el motor de embeddings ausente (la degradación declarada a solo
 * léxico) y sin paquetes.
 */
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({ db: null as unknown as import("node:sqlite").DatabaseSync }));

vi.mock("./db.js", () => ({
  getDb: async () => ({
    getAllAsync: async (sql: string, params: unknown[] = []) => base.db.prepare(sql).all(...(params as never[])),
  }),
}));
vi.mock("./embed.js", () => ({
  embeddingEngine: {
    embedQueryTagged: async () => {
      throw new Error("native embedding unavailable (prueba)");
    },
  },
}));
vi.mock("./packs.js", () => ({ searchPacks: async () => ({ lexical: [], semantic: [] }) }));
vi.mock("./docStorageBudget.js", () => ({ touchCollectionLastAccessed: async () => {} }));

import { buildLexicalQuery, countMatchedTerms, filterByTermCoverage, lexicalPrefixOf, requiredTermMatches } from "./pure.js";
import { retrieve } from "./retrieve.js";

// ------------------------------------------------------------------ la consulta
describe("buildLexicalQuery · de la pregunta a la consulta FTS5", () => {
  const formas = (q: string) => buildLexicalQuery(q)?.terms.map((t) => t.forms[0]) ?? null;

  it("se queda con las palabras de contenido y suelta el marco de la pregunta", () => {
    expect(formas("what is a solar eclipse?")).toEqual(["solar", "eclipse"]);
    expect(formas("¿Cómo hago la RCP a un adulto?")).toEqual(["rcp", "adulto"]);
    expect(formas("o que faço se alguém desmaiar")).toEqual(["desmaiar"]);
  });

  it("añade el singular de un plural de verdad y deja en paz lo que solo lo parece", () => {
    const vacunas = buildLexicalQuery("vaccines")!.terms[0];
    expect(vacunas.forms).toEqual(["vaccines", "vaccine"]);
    const familias = buildLexicalQuery("families")!.terms[0];
    expect(familias.forms).toContain("family");
    expect(buildLexicalQuery("virus")!.terms[0].forms).toEqual(["virus"]);
    expect(buildLexicalQuery("glass")!.terms[0].forms).toEqual(["glass"]);
  });

  it("las palabras de cinco letras o más casan también por su comienzo", () => {
    expect(lexicalPrefixOf("quemo")).toBe("quem");
    expect(lexicalPrefixOf("adulto")).toBe("adul");
    expect(lexicalPrefixOf("quemadura")).toBe("quemadu");
    expect(lexicalPrefixOf("rcp")).toBeUndefined();
    expect(lexicalPrefixOf("covid19")).toBeUndefined();
  });

  it("la frase entera de encuadre no se busca (puerto del móvil, PR #898)", () => {
    // Con y sin la frase se busca lo mismo, en los tres idiomas: la
    // frase dice cómo se quiere la respuesta, no de qué trata.
    expect(formas("explícame con palabras sencillas por qué se oxida el hierro")).toEqual(
      formas("explícame por qué se oxida el hierro"),
    );
    expect(formas("explícame con palabras sencillas por qué se oxida el hierro")).not.toContain("palabras");
    expect(formas("explícame con palabras sencillas por qué se oxida el hierro")).not.toContain("sencillas");
    expect(formas("explain in plain words why iron rusts")).toEqual(formas("explain why iron rusts"));
    expect(formas("explain in simple words why iron rusts")).toEqual(formas("explain why iron rusts"));
    expect(formas("explica com palavras simples por que o ferro enferruja")).toEqual(
      formas("explica por que o ferro enferruja"),
    );
    expect(formas("em poucas palavras, por que o ferro enferruja")).toEqual(formas("por que o ferro enferruja"));
    expect(formas("en pocas palabras, por qué se oxida el hierro")).toEqual(
      formas("por qué se oxida el hierro"),
    );
  });

  it("sin la preposición de encuadre, «palabras» sigue siendo tema", () => {
    expect(formas("qué palabras sencillas riman con corazón")).toContain("palabras");
  });

  it("sin nada con significado devuelve null y la búsqueda léxica se salta", () => {
    expect(buildLexicalQuery("please explain this to me")).toBeNull();
    expect(buildLexicalQuery("¿qué es esto?")).toBeNull();
    expect(buildLexicalQuery("   ")).toBeNull();
  });

  it("cada forma va entrecomillada: la sintaxis de FTS5 del usuario es texto plano", () => {
    const q = buildLexicalQuery('volcano NEAR/3 "lava" OR -ash*')!;
    for (const parte of q.match.split(" OR ")) expect(parte).toMatch(/^"[^"]+"\*?$/);
    expect(() => base.db.prepare("SELECT count(*) AS n FROM chunks_fts WHERE chunks_fts MATCH ?").get(q.match)).not.toThrow();
  });

  it("los términos no se repiten y no pasan de doce", () => {
    expect(formas("lava lava lava volcano volcanoes")).toEqual(["lava", "volcano"]);
    const larga = Array.from({ length: 30 }, (_, i) => `termino${String.fromCharCode(97 + (i % 26))}${i}`).join(" ");
    expect(buildLexicalQuery(larga)!.terms).toHaveLength(12);
  });

  it("detecta el idioma con las mismas pistas que el juez, o no da veredicto", () => {
    expect(buildLexicalQuery("the eruption of the volcano and the ash")!.lang).toBe("en");
    expect(buildLexicalQuery("volcán")!.lang).toBeNull();
  });
});

describe("la puerta de cobertura de términos", () => {
  it("las consultas cortas piden todos sus términos y las largas al menos la mitad", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(requiredTermMatches)).toEqual([1, 2, 2, 2, 3, 3, 4]);
  });

  it("un término cuenta si aparece cualquiera de sus formas o su comienzo", () => {
    const { terms } = buildLexicalQuery("vaccines quemaduras")!;
    expect(countMatchedTerms("A vaccine is given.", terms)).toBe(1);
    expect(countMatchedTerms("Tratamiento de la quemadura leve.", terms)).toBe(1);
    expect(countMatchedTerms("Vaccines and quemaduras", terms)).toBe(2);
    expect(countMatchedTerms("Nada que ver.", terms)).toBe(0);
  });

  it("descarta lo que comparte una sola palabra de un tema de dos", () => {
    const { terms, lang } = buildLexicalQuery("solar eclipse")!;
    const filas = [
      { title: "Solar panel", body: "A solar panel turns sunlight into power." },
      { title: "Solar eclipse", body: "A solar eclipse happens when the Moon covers the Sun." },
    ];
    expect(filterByTermCoverage(filas, terms, lang).map((f) => f.title)).toEqual(["Solar eclipse"]);
  });
});

// ------------------------------------------------------------------ integración
beforeAll(() => {
  base.db = new DatabaseSync(":memory:");
  base.db.exec(`
    CREATE TABLE custom_collections (id TEXT PRIMARY KEY, name TEXT, active INTEGER, import_complete INTEGER);
    CREATE TABLE chunks (chunk_id TEXT PRIMARY KEY, doc_id TEXT, title TEXT, body TEXT, collection_id TEXT, page INTEGER, origen TEXT);
    CREATE TABLE chunk_embeddings (chunk_id TEXT PRIMARY KEY, embedding BLOB);
    CREATE VIRTUAL TABLE chunks_fts USING fts5(chunk_id UNINDEXED, doc_id UNINDEXED, title, body);
  `);
  const chunk = base.db.prepare("INSERT INTO chunks VALUES (?, ?, ?, ?, ?, ?, ?)");
  const fts = base.db.prepare("INSERT INTO chunks_fts VALUES (?, ?, ?, ?)");
  const meter = (id: string, doc: string, title: string, body: string, collection: string | null = null, page: number | null = null) => {
    chunk.run(id, doc, title, body, collection, page, "texto");
    fts.run(id, doc, title, body);
  };
  const ficheros = ["corpus", "corpus-standard", "corpus-full"].map((n) => `${n}.json`);
  for (const file of ficheros) {
    const docs = JSON.parse(readFileSync(join(__dirname, "../../assets/corpus", file), "utf8")) as Array<{ title: string; body: string }>;
    docs.forEach((d, i) => meter(`${file}:${i}`, `${file}:${i}`, d.title, d.body));
  }
  base.db.prepare("INSERT INTO custom_collections VALUES (?, ?, ?, ?)").run("col-activa", "Mis papeles", 1, 1);
  base.db.prepare("INSERT INTO custom_collections VALUES (?, ?, ?, ?)").run("col-apagada", "Archivo viejo", 0, 1);
  base.db.prepare("INSERT INTO custom_collections VALUES (?, ?, ?, ?)").run("col-a-medias", "Importando", 1, 0);
  meter("u1", "nota-cita", "Cita del dentista", "La cita del dentista es el martes en la sala 214 del centro de salud.", "col-activa", 1);
  meter("u2", "nota-vieja", "Cita del dentista (vieja)", "La cita del dentista era el lunes en la sala 9 del centro de salud.", "col-apagada", 1);
  meter("u3", "nota-media", "Cita del dentista (a medias)", "La cita del dentista será el jueves en la sala 5 del centro de salud.", "col-a-medias", 1);
});

const titulos = (cs: Array<{ title: string }>) => cs.map((c) => c.title);

describe("retrieve() · solo léxico sobre el corpus real", () => {
  it.each([
    ["photosynthesis", "Photosynthesis"],
    ["how is coffee grown and roasted", "Coffee"],
    ["volcanoes lava eruptions", "Volcano"],
    ["vaccines immune response", "Vaccine"],
  ])("«%s» trae «%s» entre los tres primeros", async (q, esperado) => {
    expect(titulos(await retrieve(q, 6)).slice(0, 3)).toContain(esperado);
  });

  it("una comparación trae los dos lados", async () => {
    const top = new Set(titulos(await retrieve("French Revolution versus Industrial Revolution: which changed Europe more", 6)));
    expect(top.has("French Revolution") && top.has("Industrial Revolution")).toBe(true);
  });

  it("todo lo servido es léxico, con puntuación mayor-es-mejor y cobertura absoluta", async () => {
    const r = await retrieve("photosynthesis in plants", 6);
    expect(r.length).toBeGreaterThan(0);
    for (const c of r) {
      expect(c.matchType).toBe("lexical");
      expect(c.termCoverage).toBeGreaterThan(0);
      expect(c.termCoverage).toBeLessThanOrEqual(1);
    }
  });

  it("nada para un galimatías ni para lo que el corpus no trae", async () => {
    expect(await retrieve("xqzv blorptastic wuggle", 6)).toEqual([]);
    expect(await retrieve("please explain this to me", 6)).toEqual([]);
  });

  it("nunca devuelve más de lo pedido", async () => {
    for (const k of [1, 3, 6]) expect((await retrieve("history of the roman empire", k)).length).toBeLessThanOrEqual(k);
  });

  it("es determinista", async () => {
    const a = await retrieve("how do earthquakes happen", 6);
    const b = await retrieve("how do earthquakes happen", 6);
    expect(b.map((c) => c.chunkId)).toEqual(a.map((c) => c.chunkId));
  });
});

describe("retrieve() · los documentos propios", () => {
  it("sirve la colección activa y completa, con su nombre, página y procedencia", async () => {
    const r = await retrieve("cita dentista sala", 6, "documents");
    const propio = r.find((c) => c.chunkId === "u1");
    expect(propio).toMatchObject({ collectionId: "col-activa", collectionName: "Mis papeles", page: 1, sourceKind: "user", origen: "texto" });
  });

  it("no sirve una colección apagada ni una importación a medias", async () => {
    const ids = (await retrieve("cita dentista sala", 6, "documents")).map((c) => c.chunkId);
    expect(ids).not.toContain("u2");
    expect(ids).not.toContain("u3");
  });

  it("con el ámbito «packs» la base local no se consulta", async () => {
    expect(await retrieve("cita dentista sala", 6, "packs")).toEqual([]);
  });

  it("lo del corpus integrado no lleva nombre de colección y es «builtin»", async () => {
    const r = await retrieve("volcanoes lava eruptions", 6, "documents");
    expect(r.length).toBeGreaterThan(0);
    for (const c of r) {
      expect(c.collectionName).toBeUndefined();
      expect(c.sourceKind).toBe("builtin");
    }
  });
});
