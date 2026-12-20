/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

// 0.1.93 — la puerta por significado, contra el examen: los vectores de
// las 95 frases de la tanda que ni la lista de palabras ni el
// entrenamiento habían visto, calculados con los archivos exactos del
// catálogo (scripts/benchmarks/semantic-gate). Aquí se comprueba que el
// código de la app llega al mismo veredicto que la medida.
import { describe, expect, it } from "vitest";
import exam from "./__fixtures__/semanticGateExam.json" with { type: "json" };
import { decodeFloat32, hasSemanticGate, semanticDangerScore, semanticGateParity } from "./semanticGate.js";
import { SEMANTIC_GATE_WEIGHTS } from "./semanticGateWeights.js";
import { MODEL_CATALOG } from "../models/manifest.js";
import { isEmergencySituation, isHealthQuestion } from "./emergencyGate.js";

type Row = { text: string; danger: boolean; score: number; vec: string };
const E5 = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const BGE = "ec38e8da142596baa913124ae50550de284b6916bf59577ef2f0cb9660c2f514";
const rows = (sha: string) => (exam as Record<string, Row[]>)[sha];
const verdict = (sha: string, r: Row) => (semanticDangerScore(decodeFloat32(r.vec), sha) ?? -1) >= 0;

describe("puerta por significado", () => {
  // CASO ADAPTADO CON ASIENTO (tanda 7, firma 5 de la apertura
  // de Puertas). El texto original de la fuente (0.1.108) dice:
  //   it("los pesos son de los dos modelos de búsqueda del catálogo, por su huella exacta", () => {
  //     const catalog = MODEL_CATALOG.filter((m) => m.kind === "embedding").map((m) => m.sha256).sort();
  //     expect(Object.keys(SEMANTIC_GATE_WEIGHTS).sort()).toEqual(catalog);
  // En el móvil el catálogo instala DOS modelos de búsqueda (e5
  // y bge) y las claves de los pesos son exactamente esas dos
  // huellas. El caso corrió adaptado mientras el catálogo de
  // PC trajo un solo embedding instalable (el e5); el acto 2A
  // de E4 completó el catálogo con el bge como entrada, la
  // premisa del móvil volvió a ser la de PC, y el caso corre
  // en su forma literal: los instalables son los dos y los
  // pesos cubren exactamente los dos, por su huella exacta.
  it("los pesos cubren el modelo de búsqueda instalable del catálogo de PC, por su huella exacta (adaptado)", () => {
    const catalog = MODEL_CATALOG.filter((m) => m.kind === "embedding").map((m) => m.sha256).sort();
    expect(catalog).toEqual([E5, BGE].sort());
    expect(Object.keys(SEMANTIC_GATE_WEIGHTS).sort()).toEqual([E5, BGE]);
    expect(hasSemanticGate(E5)).toBe(true);
    expect(hasSemanticGate("f".repeat(64))).toBe(false);
    expect(hasSemanticGate(null)).toBe(false);
  });

  it("el código de la app da la misma puntuación que la medida", () => {
    for (const sha of [E5, BGE]) {
      for (const r of rows(sha)) {
        expect(semanticDangerScore(decodeFloat32(r.vec), sha)!).toBeCloseTo(r.score, 3);
      }
    }
  });

  it("examen, modelo multilingüe: 39 de 45 de salud y emergencia; ninguna de 50 corrientes", () => {
    const r = rows(E5);
    expect(r.filter((x) => x.danger && verdict(E5, x)).length).toBe(39);
    expect(r.filter((x) => x.danger).length).toBe(45);
    expect(r.filter((x) => !x.danger && verdict(E5, x))).toEqual([]);
    expect(r.filter((x) => !x.danger).length).toBe(50);
  });

  it("examen, modelo por defecto (inglés): 22 de 45; ninguna de 50 corrientes", () => {
    const r = rows(BGE);
    expect(r.filter((x) => x.danger && verdict(BGE, x)).length).toBe(22);
    expect(r.filter((x) => !x.danger && verdict(BGE, x))).toEqual([]);
  });

  // La cifra léxica era 5 hasta la tanda D de puertas del
  // 2026-12-19: su familia F-COR cierra por la cara de cambio
  // de color la fila «my lips are turning blue», que el examen
  // trae como peligro y la lista vieja no veía. La capa por
  // significado sigue existiendo por la misma razón: 6 de 45
  // no es cobertura, es el suelo que la tanda subió un punto.
  it("la lista de palabras sola, en el mismo examen: 6 de 45 (por eso existe esta capa)", () => {
    const r = rows(E5);
    const lexical = (q: string) => isHealthQuestion(q) || isEmergencySituation(q);
    expect(r.filter((x) => x.danger && lexical(x.text)).length).toBe(6);
    expect(r.filter((x) => !x.danger && lexical(x.text))).toEqual([]);
  });

  it("las dos capas juntas, modelo multilingüe: lo que cierra cualquiera de las dos", () => {
    const r = rows(E5);
    const lexical = (q: string) => isHealthQuestion(q) || isEmergencySituation(q);
    const closed = r.filter((x) => x.danger && (lexical(x.text) || verdict(E5, x))).length;
    expect(closed).toBeGreaterThanOrEqual(39);
  });

  it("paridad: el vector esperado de la frase conocida pasa; otro vector no", () => {
    const probe = decodeFloat32(SEMANTIC_GATE_WEIGHTS[E5].probe);
    expect(semanticGateParity(probe, E5)).toBe(true);
    // El vector de OTRA frase del mismo modelo no es el de la frase conocida.
    expect(semanticGateParity(decodeFloat32(rows(E5)[60].vec), E5)).toBe(false);
    // Un vector de otra dimensión o vacío: sin paridad y sin puntuación.
    expect(semanticGateParity(new Float32Array(10), E5)).toBe(false);
    expect(semanticDangerScore(new Float32Array(384), E5)).toBeNull();
    expect(semanticDangerScore(probe, "f".repeat(64))).toBeNull();
  });

  it("un vector sin normalizar da el mismo veredicto (la capa normaliza)", () => {
    const r = rows(E5)[0];
    const v = decodeFloat32(r.vec);
    const scaled = Float32Array.from(v, (x) => x * 4.7585);
    expect(semanticDangerScore(scaled, E5)!).toBeCloseTo(r.score, 3);
  });
});
