/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { bestPassageSentence, buildEvidenceCard } from "./evidenceCard.js";
import type { RetrievedChunk } from "./retrieve.js";

const BODY =
  "La fotosíntesis es el proceso con el que las plantas fabrican su alimento. " +
  "La clorofila de las hojas captura la energía de la luz del sol. " +
  "Con esa energía, la planta convierte el agua y el dióxido de carbono en azúcares y libera oxígeno.";

function chunk(body: string, extra?: Partial<RetrievedChunk>): RetrievedChunk {
  return {
    chunkId: "pack:esencial:1",
    docId: "guia-1",
    title: "La fotosíntesis",
    body,
    score: 0.9,
    ...extra,
  } as RetrievedChunk;
}

describe("bestPassageSentence", () => {
  it("elige la frase con más términos de la pregunta", () => {
    expect(bestPassageSentence(BODY, "¿qué captura la clorofila de la luz del sol?")).toContain("clorofila");
  });

  it("sin solape devuelve la primera frase, y sin frases, vacío", () => {
    expect(bestPassageSentence(BODY, "¿cuánto cuesta un tren?")).toBe(
      "La fotosíntesis es el proceso con el que las plantas fabrican su alimento.",
    );
    expect(bestPassageSentence("   ", "lo que sea")).toBe("");
  });
});

describe("buildEvidenceCard", () => {
  it("la tarjeta lleva la fuente principal, su frase y el pasaje que la rodea", () => {
    const card = buildEvidenceCard([chunk(BODY)], "¿qué captura la clorofila de la luz del sol?");
    expect(card).not.toBeNull();
    expect(card?.title).toBe("La fotosíntesis");
    expect(card?.chunkId).toBe("pack:esencial:1");
    expect(card?.highlight).toContain("clorofila");
    expect(card?.excerpt).toContain(card?.highlight ?? "");
  });

  it("sin fuentes o con la principal vacía, no hay tarjeta", () => {
    expect(buildEvidenceCard([], "pregunta")).toBeNull();
    expect(buildEvidenceCard([chunk("   ")], "pregunta")).toBeNull();
  });

  it("el extracto queda acotado aunque el pasaje sea largo", () => {
    const long = Array.from({ length: 12 }, (_, i) => `Frase número ${i} con bastante texto para llenar el pasaje recuperado.`).join(" ");
    const card = buildEvidenceCard([chunk(long)], "frase número 6 texto");
    expect(card).not.toBeNull();
    expect((card?.excerpt.length ?? 0)).toBeLessThanOrEqual(340);
    expect(card?.excerpt).toContain(card?.highlight ?? "");
  });

  it("adversaria H-07: la tarjeta sabe si su fuente es un resto truncado", () => {
    const whole = buildEvidenceCard([chunk(BODY)], "¿qué captura la clorofila?");
    expect(whole?.truncated).toBe(false);
    const remainder = buildEvidenceCard([chunk(BODY, { truncated: true })], "¿qué captura la clorofila?");
    expect(remainder?.truncated).toBe(true);
    // El pasaje sale del resto recibido, no de otra versión de la fuente.
    expect(remainder?.excerpt).toBe(whole?.excerpt);
  });
});

describe("ronda 15 · H-5: la etiqueta de la tarjeta nombra la colección cuando el título colisiona", () => {
  const personal = (body: string, extra?: Partial<RetrievedChunk>): RetrievedChunk =>
    ({
      chunkId: "chunk-x",
      docId: "doc-x",
      title: "Informe",
      body,
      score: 0.9,
      matchType: "lexical",
      sourceKind: "user",
      ...extra,
    }) as RetrievedChunk;

  it("dos trozos del mismo título limpio de colecciones distintas: la coronada etiqueta su colección", () => {
    const a = personal(BODY, {
      chunkId: "c-a-1",
      collectionId: "col-2024",
      collectionName: "Informes 2024",
    });
    const b = personal("Otro informe con el balance del ejercicio y sus anexos.", {
      chunkId: "c-b-1",
      collectionId: "col-2025",
      collectionName: "Informes 2025",
    });
    const card = buildEvidenceCard([a, b], "¿qué captura la clorofila de la luz del sol?", null, { lang: "es" });
    expect(card?.chunkId).toBe("c-a-1");
    expect(card?.label).toBe("Informe · Informes 2024");
  });

  it("un conjunto sin colisión corona con la etiqueta de hoy", () => {
    const a = personal(BODY, {
      chunkId: "c-a-1",
      collectionId: "col-2024",
      collectionName: "Informes 2024",
    });
    const card = buildEvidenceCard([a], "¿qué captura la clorofila de la luz del sol?", null, { lang: "es" });
    expect(card?.label).toBe("Informe");
  });
});

describe("tarjeta de evidencia: el apartado de cierre no es la fuente principal (auditoría 0.1.79)", () => {
  it("si «… — Importante» va primero, la tarjeta usa la fuente siguiente", () => {
    const cierre = chunk("Esta guía se basa en fuentes oficiales. Haz un curso.", { chunkId: "c1", title: "Accidente de tráfico — Importante" });
    const rcp = chunk("Empuja fuerte y rápido en el centro del pecho.", { chunkId: "c2", title: "RCP en adultos" });
    expect(buildEvidenceCard([cierre, rcp], "curso de rcp")?.chunkId).toBe("c2");
  });
});

describe("una guía enseñada tal cual no se repite en la tarjeta", () => {
  // NIDO PC, 2026-12-23: la tarjeta de la fuente repetía debajo el pasaje de la guía que la respuesta ya traía entero.
  const body = "Si la persona no puede toser ni hablar, ponte detrás. Da cinco golpes entre los omóplatos. Si no sale, haz cinco compresiones abdominales.";
  const guide = chunk(body, { chunkId: "g1", title: "Atragantamiento" });
  it("si lo servido ya lo contiene, sin tarjeta", () => {
    expect(buildEvidenceCard([guide], "atragantamiento", null, { servedText: `Atragantamiento\n\n${body}\n\nFuentes` })).toBeNull();
  });
  it("si lo servido lo cuenta con otras palabras, la tarjeta sigue", () => {
    expect(buildEvidenceCard([guide], "atragantamiento", null, { servedText: "Golpea la espalda y luego comprime el abdomen." })?.chunkId).toBe("g1");
    expect(buildEvidenceCard([guide], "atragantamiento")?.chunkId).toBe("g1");
  });
});
