/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect } from "vitest";
import { detectLexicalLang, fuseRetrievalResults } from "./pure.js";
import { detectTextLang } from "./grounding.js";
import type { RetrievedChunk } from "./retrieve.types.js";

// Auditoría del PC (2026-12-09): curas probadas en el móvil que
// aplican al PC, con los casos de las auditorías del móvil.

describe("portugués por sus letras propias (móvil #493 + #499)", () => {
  const both = (t: string) => [detectLexicalLang(t), detectTextLang(t)];

  it("una pregunta PT que empieza con palabra compartida queda en portugués", () => {
    expect(both("Compare a Revolução Francesa com a americana")).toEqual(["pt", "pt"]);
    expect(both("Compare a Revolução Francesa com a americana".normalize("NFD"))).toEqual(["pt", "pt"]);
    expect(both("COMPARE A REVOLUÇÃO FRANCESA COM AMERICANA")).toEqual(["pt", "pt"]);
    expect(both("quais as funções renais básicas")).toEqual(["pt", "pt"]);
  });

  it("los parecidos del inglés y del español no se vuelven portugueses", () => {
    for (const t of [
      "tomatoes potatoes nutrition facts",
      "mosquitoes malaria symptoms treatment",
      "tornadoes texas oklahoma kansas season",
      "Dominoes rules beginners guide",
      "hoteles baratos Macao centro",
      "vuelos Lima Macao precios",
      "heroes villains movies ranking",
      "primeros auxilios quemaduras grado dos",
    ]) {
      expect(both(t), t).toEqual([null, null]);
    }
  });

  it("la señal solo decide en textos de hasta 20 palabras", () => {
    const filler = Array.from({ length: 20 }, (_, i) => `palabra${i}`).join(" ");
    expect(detectLexicalLang(`${filler} revolução`)).toBeNull();
    expect(detectTextLang(`${filler} revolução`)).toBeNull();
  });
});

describe("un artículo da como mucho dos fuentes entre todos los paquetes (móvil 0.1.142)", () => {
  const chunk = (pack: string, n: number, title: string, score: number): RetrievedChunk => ({
    chunkId: `pack:${pack}:${n}`,
    docId: `pack:${pack}:${title}`,
    title,
    body: `${title} ${n}`,
    score,
    sourceKind: "pack",
    matchType: "lexical",
  } as RetrievedChunk);

  it("el mismo artículo en tres paquetes no echa fuera el segundo tema", () => {
    const lexical = [
      chunk("a", 1, "Agua potable", 1.0),
      chunk("b", 1, "Agua potable", 0.99),
      chunk("c", 1, "Agua potable", 0.98),
      chunk("a", 2, "Agua potable", 0.97),
      chunk("b", 2, "Agua potable", 0.96),
      chunk("a", 3, "Hipotermia", 0.5),
    ];
    const out = fuseRetrievalResults(lexical, [], 4);
    expect(out.filter((c) => c.title === "Agua potable")).toHaveLength(2);
    expect(out.some((c) => c.title === "Hipotermia")).toBe(true);
  });

  it("los documentos propios se siguen contando por documento", () => {
    const user = (doc: string, n: number, score: number): RetrievedChunk => ({
      chunkId: `doc:${doc}:${n}`,
      docId: doc,
      title: "Notas",
      body: `${doc} ${n}`,
      score,
      sourceKind: "user",
      matchType: "lexical",
    } as RetrievedChunk);
    const out = fuseRetrievalResults([user("d1", 1, 1), user("d1", 2, 0.9), user("d2", 1, 0.8), user("d2", 2, 0.7)], [], 4);
    expect(out).toHaveLength(4);
  });
});
