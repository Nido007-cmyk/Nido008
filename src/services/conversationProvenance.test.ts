/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * CM-1 en PC (espejo del móvil): la procedencia por frase se
 * calculaba (rag/provenance.ts, devuelta por grounding.ts en
 * GroundingResult.sentences) pero ningún almacén de
 * conversaciones la guardaba junto al mensaje: al reabrir
 * una conversación la línea «de dónde sale cada frase» se
 * perdía entera. Esta batería cierra el ciclo de la guarda
 * de la pieza: lo que el almacén asienta y lo que al cargar
 * el blob sellado vuelve tiene que ser la misma procedencia,
 * y cualquier forma ajena cae a «sin insignia», nunca a una
 * insignia inventada — la batería de formas es la del móvil
 * (su auditoría 0.1.138, H-08), y el ciclo guardar → cerrar
 * → reabrir se cobra sobre la forma real del almacén de PC:
 * el turno entero serializado y vuelto a parsear, como el
 * blob sellado lo guarda y lo lee.
 */
import { describe, it, expect } from "vitest";
import type { SentenceProvenance } from "../rag/provenance.js";
import { summarizeProvenance } from "../rag/provenance.js";
import { provenanceForStorage, validateSentenceProvenance } from "./conversationProvenance.js";

const SENTENCES: SentenceProvenance[] = [
  { text: "El agua hierve a 100 grados.", origin: { kind: "source", n: 1, support: 0.92, replaced: true } },
  { text: "Recuerdo que vives en Tucson.", origin: { kind: "memory" } },
  { text: "Esto lo digo sin fuente.", origin: { kind: "model", reason: "unverified-language" } },
];

describe("CM-1 en PC: la procedencia por frase sobrevive a cerrar y reabrir", () => {
  it("guardar → reabrir: la procedencia vuelve idéntica y la insignia es la misma", () => {
    // El turno tal como vive en el blob: la procedencia
    // asentada, el blob serializado y vuelto a parsear, y la
    // lectura validada del almacén.
    const stored = provenanceForStorage(SENTENCES);
    expect(stored).toEqual(SENTENCES);
    const blob = JSON.stringify([{ role: "assistant", text: "…", provenance: stored }]);
    const reopened = JSON.parse(blob) as { provenance?: unknown }[];
    const back = validateSentenceProvenance(reopened[0].provenance);
    expect(back).toEqual(SENTENCES);
    // La línea que la superficie pinta es este resumen: tiene
    // que salir idéntico con la procedencia viva y con la
    // restaurada, en los tres idiomas.
    for (const lang of ["es", "en", "pt"] as const) {
      expect(summarizeProvenance(back!, lang)).toBe(summarizeProvenance(SENTENCES, lang));
      expect(summarizeProvenance(back!, lang).length).toBeGreaterThan(0);
    }
  });

  it("sin procedencia, el turno no lleva el campo (sin insignia inventada)", () => {
    expect(provenanceForStorage(undefined)).toBeUndefined();
    expect(provenanceForStorage(null)).toBeUndefined();
    expect(provenanceForStorage([])).toBeUndefined();
    expect(validateSentenceProvenance(undefined)).toBeUndefined();
    expect(validateSentenceProvenance(null)).toBeUndefined();
    expect(validateSentenceProvenance([])).toBeUndefined();
  });

  it("un valor guardado roto o con forma ajena reabre sin insignia, nunca con una falsa", () => {
    expect(validateSentenceProvenance("{roto")).toBeUndefined();
    expect(validateSentenceProvenance([{ texto: "sin origin" }])).toBeUndefined();
    expect(validateSentenceProvenance([{ text: "Frase." }])).toBeUndefined();
    expect(validateSentenceProvenance(["una frase suelta"])).toBeUndefined();
    expect(validateSentenceProvenance([null])).toBeUndefined();
    // Una sola frase mala tumba la lista entera: la insignia
    // restaurada es la guardada o no es.
    expect(
      validateSentenceProvenance([...SENTENCES, { text: "x", origin: { kind: "inventado" } }]),
    ).toBeUndefined();
  });

  it("auditoría 0.1.138 (H-08): solo vuelven los orígenes que ProvenanceOrigin define, con sus campos", () => {
    const one = (origin: unknown) => [{ text: "Frase.", origin }];
    // Formas que los productores nunca escriben: sin insignia.
    expect(validateSentenceProvenance(one({ kind: "inventado" }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "source" }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "source", n: 0, support: 0.8 }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "source", n: 1.5, support: 0.8 }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "source", n: 1, support: "alto" }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "source", n: 1, support: 0.8, replaced: "sí" }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "tool" }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "model", reason: "porque sí" }))).toBeUndefined();
    expect(validateSentenceProvenance(one({ kind: "guide", chunkId: 7 }))).toBeUndefined();
    // Las que sí escriben, todas vuelven.
    for (const origin of [
      { kind: "guide" },
      { kind: "guide", chunkId: "pack:esencial:3" },
      { kind: "source", n: 2, support: 0.75, replaced: true },
      { kind: "source", n: 1, support: 0.5, negationFixed: true },
      { kind: "memory" },
      { kind: "tool", tool: "time" },
      { kind: "fixed" },
      { kind: "abstain" },
      { kind: "model", reason: "no-sources" },
      { kind: "model", reason: "too-short-to-check" },
      { kind: "model", reason: "unverified-language" },
    ]) {
      expect(validateSentenceProvenance(one(origin)), JSON.stringify(origin)).toEqual([
        { text: "Frase.", origin },
      ]);
    }
  });

  it("la guarda de guardado cobra la misma forma: un productor con una forma ajena deja el turno sin insignia", () => {
    const ajena = [{ text: "Frase.", origin: { kind: "inventado" } }] as unknown as SentenceProvenance[];
    expect(provenanceForStorage(ajena)).toBeUndefined();
    expect(provenanceForStorage(SENTENCES)).toEqual(SENTENCES);
  });
});
