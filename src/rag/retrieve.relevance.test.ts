/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * retrieve.relevance.test.ts — las puertas y la fusión de la
 * recuperación (`pure.ts`).
 *
 * Escrita de cero en la auditoría n.º 3 de Claude a PC (F-01), desde
 * la letra de `pure.ts`: el piso absoluto (filterByMinScore), la
 * normalización por corpus (C-02), la fusión ponderada con su
 * contrato de honestidad (rawScore), el cupo por documento (T-05), la
 * reserva del corpus personal (R-03), la puerta absoluta post-fusión
 * (H2 y CL-12), la poda por margen y la consulta contextualizada de
 * R-03 contra una fixture de documento importado.
 */
import { describe, expect, it } from "vitest";
import {
  buildLexicalQuery,
  contextualizeQuery,
  filterByMinScore,
  filterByTermCoverage,
  fuseRetrievalResults,
  MAX_CHUNKS_PER_ARTICLE,
  MIN_SEMANTIC_SIMILARITY,
  normalizeCorpusScores,
  pruneByScoreMargin,
  pruneSemanticByMargin,
} from "./pure.js";
import type { RetrievedChunk } from "./retrieve.types.js";

function c(chunkId: string, score: number, extra: Partial<RetrievedChunk> = {}): RetrievedChunk {
  return { chunkId, docId: `doc-${chunkId}`, title: `Título ${chunkId}`, body: `Cuerpo ${chunkId}`, score, matchType: "lexical", ...extra } as RetrievedChunk;
}
const lex = (id: string, score: number, extra: Partial<RetrievedChunk> = {}) => c(id, score, { matchType: "lexical", ...extra });
const sem = (id: string, score: number, extra: Partial<RetrievedChunk> = {}) => c(id, score, { matchType: "semantic", ...extra });
const ids = (cs: RetrievedChunk[]) => cs.map((x) => x.chunkId);

describe("filterByMinScore · el piso absoluto", () => {
  it("quita lo que queda por debajo y conserva lo que llega justo al piso", () => {
    expect(filterByMinScore([{ score: 0.59 }, { score: 0.6 }, { score: 0.8 }], 0.6)).toEqual([{ score: 0.6 }, { score: 0.8 }]);
  });

  it("si todo queda por debajo (el galimatías), la lista sale vacía", () => {
    expect(filterByMinScore([{ score: 0.31 }, { score: 0.28 }], MIN_SEMANTIC_SIMILARITY)).toEqual([]);
  });

  it("un único acierto flojo pero real que pasa el piso sobrevive", () => {
    expect(filterByMinScore([{ score: 0.61 }], 0.6)).toHaveLength(1);
  });
});

describe("normalizeCorpusScores · la escala de cada corpus (C-02)", () => {
  it("con tres o más candidatos con dispersión: z-score aplastado en (0,1), conservando el orden", () => {
    const out = normalizeCorpusScores([{ score: 30 }, { score: 20 }, { score: 10 }]);
    for (const o of out) {
      expect(o.score).toBeGreaterThan(0);
      expect(o.score).toBeLessThan(1);
    }
    expect(out[0].score).toBeGreaterThan(out[1].score);
    expect(out[1].score).toBeCloseTo(0.5, 6);
  });

  it("con menos de tres, o sin dispersión, se escala a su máximo topado en el punto neutro 0,5", () => {
    expect(normalizeCorpusScores([{ score: 8 }, { score: 4 }]).map((o) => o.score)).toEqual([0.5, 0.25]);
    expect(normalizeCorpusScores([{ score: 3 }, { score: 3 }, { score: 3 }]).map((o) => o.score)).toEqual([0.5, 0.5, 0.5]);
  });

  it("una lista vacía sigue vacía", () => {
    expect(normalizeCorpusScores([])).toEqual([]);
  });
});

describe("fuseRetrievalResults · la fusión", () => {
  it("sin nada en ninguna fuente devuelve vacío: nunca rellena el top-K", () => {
    expect(fuseRetrievalResults([], [], 6)).toHaveLength(0);
  });

  it("lo que encontró una sola fuente se queda, no se descarta por falta de corroboración", () => {
    expect(ids(fuseRetrievalResults([lex("a", 5)], [], 6))).toEqual(["a"]);
    expect(ids(fuseRetrievalResults([], [sem("b", 0.8)], 6))).toEqual(["b"]);
  });

  it("lo que encontraron las dos es híbrido y sube por encima de lo de una sola", () => {
    const out = fuseRetrievalResults([lex("solo-l", 10), lex("ambos", 9)], [sem("ambos", 0.8), sem("solo-s", 0.82)], 6);
    expect(out[0]).toMatchObject({ chunkId: "ambos", matchType: "hybrid" });
  });

  it("respeta el topK aunque entre las dos fuentes haya más", () => {
    const l = [1, 2, 3, 4, 5].map((n) => lex(`l${n}`, 10 - n));
    const s = [1, 2, 3, 4, 5].map((n) => sem(`s${n}`, 0.9 - n / 100));
    expect(fuseRetrievalResults(l, s, 3)).toHaveLength(3);
  });

  it("los pesos mandan: con todo el peso semántico, el semántico va primero", () => {
    const out = fuseRetrievalResults([lex("l", 10)], [sem("s", 0.7)], 2, { lexical: 0.1, semantic: 0.9 });
    expect(ids(out)).toEqual(["s", "l"]);
    const al_reves = fuseRetrievalResults([lex("l", 10)], [sem("s", 0.7)], 2, { lexical: 0.9, semantic: 0.1 });
    expect(ids(al_reves)).toEqual(["l", "s"]);
  });

  it("es determinista", () => {
    const l = [lex("a", 3), lex("b", 2), lex("c", 1)];
    const s = [sem("b", 0.8), sem("d", 0.75)];
    expect(ids(fuseRetrievalResults(l, s, 6))).toEqual(ids(fuseRetrievalResults(l, s, 6)));
  });

  it(`como mucho ${MAX_CHUNKS_PER_ARTICLE} trozos por documento, para que un segundo tema tenga sitio`, () => {
    const mismoDoc = [1, 2, 3, 4].map((n) => lex(`v${n}`, 10 - n, { docId: "volcan" }));
    const out = fuseRetrievalResults([...mismoDoc, lex("t1", 2, { docId: "terremoto" })], [], 4);
    expect(out.filter((x) => x.docId === "volcan")).toHaveLength(2);
    expect(ids(out)).toContain("t1");
  });

  it("el cupo es por documento y no por título: dos homónimos no comparten cupo (T-05)", () => {
    const a = [1, 2].map((n) => lex(`a${n}`, 10 - n, { docId: "uno", title: "Mercurio" }));
    const b = [1, 2].map((n) => lex(`b${n}`, 5 - n, { docId: "otro", title: "Mercurio" }));
    expect(fuseRetrievalResults([...a, ...b], [], 6)).toHaveLength(4);
  });
});

describe("fuseRetrievalResults · el contrato de honestidad del rawScore", () => {
  it("el solo semántico lleva su coseno, no el rango fusionado", () => {
    const [x] = fuseRetrievalResults([], [sem("s", 0.83)], 6);
    expect(x.rawScore).toBe(0.83);
    expect(x.score).toBe(0.5);
  });

  it("el híbrido lleva el coseno absoluto de su parte semántica", () => {
    const [x] = fuseRetrievalResults([lex("h", 12)], [sem("h", 0.77)], 6);
    expect(x.matchType).toBe("hybrid");
    expect(x.rawScore).toBe(0.77);
  });

  it("el solo léxico no lleva porcentaje: BM25 no tiene escala honesta", () => {
    expect(fuseRetrievalResults([lex("l", 9)], [], 6)[0].rawScore).toBeUndefined();
  });

  it("el rawScore sigue el orden de la fuerza real del acierto", () => {
    const out = fuseRetrievalResults([], [sem("x", 0.9), sem("y", 0.8), sem("z", 0.7)], 6);
    expect(out.map((o) => o.rawScore)).toEqual([0.9, 0.8, 0.7]);
  });
});

describe("fuseRetrievalResults · la puerta absoluta tras la fusión", () => {
  it("un semántico bajo el piso no llega aunque fuera «el mejor de un mal lote» (H2)", () => {
    expect(fuseRetrievalResults([], [sem("flojo", 0.41)], 6)).toEqual([]);
    expect(fuseRetrievalResults([], [sem("flojo", 0.41)], 6, undefined, 0.4)).toHaveLength(1);
  });

  it("un solo léxico de la casa necesita más de la mitad de los términos (CL-12)", () => {
    expect(fuseRetrievalResults([lex("media", 5, { termCoverage: 0.5 })], [], 6)).toEqual([]);
    expect(fuseRetrievalResults([lex("buena", 5, { termCoverage: 0.75 })], [], 6)).toHaveLength(1);
  });

  it("el documento propio queda fuera de esa vara: ya pasó su puerta de entrada", () => {
    expect(fuseRetrievalResults([lex("poliza", 5, { termCoverage: 0.5, sourceKind: "user" })], [], 6)).toHaveLength(1);
  });

  it("sin cobertura estampada, el léxico pasa como siempre", () => {
    expect(fuseRetrievalResults([lex("sin-cobertura", 5)], [], 6)).toHaveLength(1);
  });
});

describe("fuseRetrievalResults · la reserva del corpus personal (R-03)", () => {
  const casa = (n: number, score: number) => lex(`casa${n}`, score, { docId: `casa-${n}`, sourceKind: "builtin" });

  it("el mejor trozo propio desplaza al más débil de la casa dentro del factor ×1,25", () => {
    const l = [casa(1, 10), casa(2, 9), casa(3, 8.2)];
    const propio = lex("propio", 7, { docId: "mi-nota", sourceKind: "user" });
    const out = fuseRetrievalResults([...l, propio], [], 3);
    expect(ids(out)).toContain("propio");
    expect(ids(out)).not.toContain("casa3");
  });

  it("no empuja un trozo propio muy por debajo del que desplazaría", () => {
    const l = [casa(1, 10), casa(2, 9.5), casa(3, 9)];
    const propio = lex("propio", 2, { docId: "mi-nota", sourceKind: "user" });
    expect(ids(fuseRetrievalResults([...l, propio], [], 3))).not.toContain("propio");
  });

  it("si un trozo propio ya está dentro, no desplaza a nadie", () => {
    const l = [casa(1, 10), lex("propio", 9, { docId: "mi-nota", sourceKind: "user" }), casa(2, 8)];
    expect(ids(fuseRetrievalResults(l, [], 3))).toEqual(["casa1", "propio", "casa2"]);
  });

  it("si el cupo por documento dejó hueco, el propio lo llena sin desplazar", () => {
    const mismo = [1, 2, 3].map((n) => lex(`v${n}`, 10 - n, { docId: "volcan", sourceKind: "builtin" }));
    const propio = lex("propio", 1, { docId: "mi-nota", sourceKind: "user" });
    const out = fuseRetrievalResults([...mismo, propio], [], 3);
    expect(ids(out)).toEqual(["v1", "v2", "propio"]);
  });

  it("la reserva no resucita lo que la puerta absoluta del rawScore rechaza", () => {
    const s = [sem("casa-s1", 0.9, { sourceKind: "builtin" }), sem("propio-s", 0.3, { docId: "mi-nota", sourceKind: "user" })];
    expect(ids(fuseRetrievalResults([], s, 1))).toEqual(["casa-s1"]);
  });
});

describe("pruneByScoreMargin · la poda por margen", () => {
  it("descarta lo que cae muy por debajo del mejor", () => {
    const out = pruneByScoreMargin([{ score: 0.85 }, { score: 0.82 }, { score: 0.55 }, { score: 0.52 }], 0.4);
    expect(out.map((o) => o.score)).toEqual([0.85, 0.82]);
  });

  it("conserva entero el racimo de arriba cuando sus miembros están cerca del mejor", () => {
    const xs = [{ score: 0.8 }, { score: 0.79 }, { score: 0.78 }, { score: 0.4 }];
    expect(pruneByScoreMargin(xs, 0.4).map((o) => o.score)).toEqual([0.8, 0.79, 0.78]);
  });

  it("respeta minKeep aunque todo caiga fuera del margen", () => {
    const out = pruneByScoreMargin([{ score: 0.9 }, { score: 0.2 }, { score: 0.1 }], 0.01, 2);
    expect(out.map((o) => o.score)).toEqual([0.9, 0.2]);
  });

  it("no toca listas pequeñas ni listas planas", () => {
    expect(pruneByScoreMargin([{ score: 0.9 }])).toEqual([{ score: 0.9 }]);
    expect(pruneByScoreMargin([{ score: 0.7 }, { score: 0.7 }, { score: 0.7 }])).toHaveLength(3);
  });

  it("pruneSemanticByMargin es la misma poda con el margen semántico por defecto", () => {
    const xs = [{ score: 0.85 }, { score: 0.82 }, { score: 0.55 }];
    expect(pruneSemanticByMargin(xs)).toEqual(pruneByScoreMargin(xs, 0.4, 1));
  });
});

describe("R-03 · «¿En qué sala?» contra un documento importado", () => {
  // Una fixture mínima de lo que la ronda física vio: el documento del
  // usuario con su sala y dos señuelos de enciclopedia que comparten
  // la palabra «sala».
  const filas = [
    { title: "Sala Bosworth", body: "La Sala Bosworth es una sala de conciertos histórica con una sala principal y otra sala menor." },
    { title: "Sala de espera", body: "Una sala de espera es la sala donde se aguarda turno." },
    { title: "Cita de la reunión de vecinos", body: "La reunión de vecinos es el jueves a las siete en la sala 214 del centro cívico." },
  ];
  const historia = {
    turns: [
      { role: "user" as const, text: "¿Cuándo es la reunión de vecinos?" },
      { role: "assistant" as const, text: "El jueves a las siete." },
    ],
  };
  const cubre = (q: string) => {
    const lq = buildLexicalQuery(q)!;
    return filterByTermCoverage(filas, lq.terms, lq.lang).map((f) => f.title);
  };

  it("la pregunta sola deja pasar a los señuelos que solo comparten «sala»", () => {
    expect(cubre("¿En qué sala?")).toEqual(expect.arrayContaining(["Sala Bosworth", "Sala de espera"]));
  });

  it("contextualizada con la pregunta anterior, la consulta va primero y la cobertura deja solo el documento", () => {
    const q = contextualizeQuery("¿En qué sala?", historia);
    expect(q.startsWith("¿En qué sala?")).toBe(true);
    expect(cubre(q)).toEqual(["Cita de la reunión de vecinos"]);
  });

  it("un seguimiento que ya se basta solo no se toca", () => {
    const q = "¿En qué sala es la reunión de vecinos del jueves?";
    expect(contextualizeQuery(q, historia)).toBe(q);
  });
});
