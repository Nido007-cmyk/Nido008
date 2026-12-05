/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

// OPT-1 (cadena pre-E12, censo de optimización T-1): la pasada única
// de distintividad. La afirmación de la batería es la identidad del
// §2 de la prep: una sola pasada que conserva la lista entera de
// puntuaciones ordenada reproduce al número la banda, el piso
// efectivo y los aciertos de la composición de dos llamadas de hoy
// (la del fondo a piso −1 y la del piso efectivo). El oráculo es
// esa composición, escrita aquí con las piezas vigentes tal cual
// las consume `searchPacks`; cualquier divergencia es un defecto
// de la cura, nunca una calibración nueva: ningún umbral se toca.
import { describe, expect, it } from "vitest";
import {
  DISTINCT_BG_TO,
  cosineSimilarityInt8,
  distinctFloor,
  exactVectorSearch,
  exactVectorSearchDistinct,
} from "./pure.js";

const vec = (...xs: number[]) => new Uint8Array(Int8Array.from(xs).buffer);

/** La composición de dos llamadas de hoy, verbatim de `packs.ts`. */
function oracleTwoPass(
  rows: ReadonlyArray<{ id: number; vec: Uint8Array }>,
  query: Float32Array,
  baseFloor: number,
  gap: number,
  limit: number,
) {
  let floor = baseFloor;
  const top = exactVectorSearch(rows, query, -1, DISTINCT_BG_TO + 1);
  if (top && top.scores.length > 0) {
    floor = distinctFloor(floor, [...top.scores].sort((a, b) => b - a), gap);
  }
  const hits = exactVectorSearch(rows, query, floor, limit);
  return { ...hits, floor };
}

function expectIdentity(
  rows: ReadonlyArray<{ id: number; vec: Uint8Array }>,
  query: Float32Array,
  baseFloor: number,
  gap: number,
  limit: number,
) {
  const expected = oracleTwoPass(rows, query, baseFloor, gap, limit);
  const got = exactVectorSearchDistinct(rows, query, baseFloor, gap, limit);
  expect(got.floor).toBe(expected.floor);
  expect(got.ids).toEqual(expected.ids);
  expect(got.scores).toEqual(expected.scores);
  expect(got.gatedCount).toBe(expected.gatedCount);
  expect(got.gatedMin).toBe(expected.gatedMin);
  return got;
}

/** PRNG de semilla fija (mulberry32): el corpus es el mismo en cada corrida. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VITAL_ROWS = 115_813;
const DIMS = 384;

/** Corpus aleatorio de la forma del Vital, con 5 filas plantadas en la dirección de la consulta. */
function vitalLikeCorpus() {
  const rnd = mulberry32(0x9e3779b9);
  const query = new Float32Array(DIMS);
  for (let i = 0; i < DIMS; i++) query[i] = rnd() * 2 - 1;
  const rows: Array<{ id: number; vec: Uint8Array }> = [];
  for (let id = 1; id <= VITAL_ROWS; id++) {
    const v = new Int8Array(DIMS);
    for (let i = 0; i < DIMS; i++) v[i] = Math.floor(rnd() * 255) - 127;
    rows.push({ id, vec: new Uint8Array(v.buffer) });
  }
  const maxAbs = Math.max(...Array.from(query, (x) => Math.abs(x)));
  const plantedIds: number[] = [];
  for (let k = 0; k < 5; k++) {
    const v = new Int8Array(DIMS);
    for (let i = 0; i < DIMS; i++) v[i] = Math.round((query[i] / maxAbs) * 127);
    const id = VITAL_ROWS + 1 + k;
    plantedIds.push(id);
    rows.push({ id, vec: new Uint8Array(v.buffer) });
  }
  return { rows, query, plantedIds };
}

/** Corpus plano: todas las filas a casi el mismo coseno de la consulta. */
function flatCorpus() {
  const rnd = mulberry32(0x51ab3);
  const query = new Float32Array(DIMS);
  query[0] = 1;
  const rows: Array<{ id: number; vec: Uint8Array }> = [];
  for (let id = 1; id <= VITAL_ROWS; id++) {
    const v = new Int8Array(DIMS);
    v[0] = 100;
    for (let i = 1; i < DIMS; i++) v[i] = Math.floor(rnd() * 9) - 4;
    rows.push({ id, vec: new Uint8Array(v.buffer) });
  }
  return { rows, query };
}

describe("pasada única de distintividad (OPT-1)", () => {
  const q3 = Float32Array.from([1, 0, 0]);

  it("el mejor destaca: el piso efectivo es el base y el resultado es el de las dos pasadas", () => {
    const rows = [
      { id: 1, vec: vec(100, 0, 0) },
      { id: 2, vec: vec(99, 14, 0) },
      { id: 3, vec: vec(50, 86, 0) },
      { id: 4, vec: vec(20, 98, 0) },
    ];
    const got = expectIdentity(rows, q3, 0.84, 0.03, 20);
    expect(got.floor).toBe(0.84);
    expect(got.ids).toEqual([1, 2]);
    expect(got.gatedCount).toBe(2);
  });

  it("fondo plano y alto: el piso sube por encima del mejor y no se sirve nada, idéntico", () => {
    const rows: Array<{ id: number; vec: Uint8Array }> = [];
    for (let i = 0; i < 60; i++) rows.push({ id: i + 1, vec: vec(100, 46 + (i % 5), 0) });
    const got = expectIdentity(rows, q3, 0.84, 0.03, 20);
    expect(got.floor).toBeGreaterThan(0.9);
    expect(got.ids).toEqual([]);
    expect(got.gatedCount).toBe(0);
    expect(got.gatedMin).toBeNull();
  });

  it("N = 50 exacto: no hay fondo fiable y el piso no se mueve", () => {
    const rows: Array<{ id: number; vec: Uint8Array }> = [];
    for (let i = 0; i < 50; i++) rows.push({ id: i + 1, vec: vec(100, i, 0) });
    const got = expectIdentity(rows, q3, 0.5, 0.03, 20);
    expect(got.floor).toBe(0.5);
    expect(got.gatedCount).toBe(50);
  });

  it("N = 51 exacto: el fondo nace (media de los puestos 11–50) y el piso es el calculado a mano", () => {
    const rows: Array<{ id: number; vec: Uint8Array }> = [];
    for (let i = 0; i < 51; i++) rows.push({ id: i + 1, vec: vec(100, i, 0) });
    const got = expectIdentity(rows, q3, 0.5, 0.03, 20);
    // Cálculo a mano, sin pasar por backgroundScore ni distinctFloor:
    // las puntuaciones ordenadas descienden con i (el coseno baja al
    // crecer la segunda componente), así que los puestos 11–50 son
    // las filas de i = 10..49.
    const scores = rows.map((r) => cosineSimilarityInt8(q3, r.vec)).sort((a, b) => b - a);
    let sum = 0;
    for (let i = 10; i < 50; i++) sum += scores[i];
    const expectedFloor = Math.max(0.5, sum / 40 + 0.03);
    expect(got.floor).toBeCloseTo(expectedFloor, 12);
    expect(got.floor).toBeGreaterThan(0.5);
  });

  it("empates en el piso efectivo: la puerta conserva los mismos ids en el mismo orden", () => {
    const tied = vec(60, 80, 0);
    const floor = cosineSimilarityInt8(q3, tied);
    const rows = [
      { id: 10, vec: tied },
      { id: 1, vec: vec(100, 0, 0) },
      { id: 5, vec: vec(60, 80, 0) },
      { id: 2, vec: vec(80, 60, 0) },
      { id: 7, vec: vec(60, 80, 0) },
      { id: 3, vec: vec(28, 96, 0) },
    ];
    const got = expectIdentity(rows, q3, floor, 0.03, 20);
    expect(got.ids).toEqual([1, 2, 5, 7, 10]);
    expect(got.gatedCount).toBe(5);
    expect(got.gatedMin).toBe(floor);
  });

  it("vector cero y puntuación no finita: fuera del universo en las dos composiciones", () => {
    const rows: Array<{ id: number; vec: Uint8Array }> = [];
    for (let i = 0; i < 55; i++) rows.push({ id: i + 1, vec: vec(100, 46 + (i % 5), 0) });
    rows.push({ id: 900, vec: vec(0, 0, 0) });
    rows.push({ id: 901, vec: vec(0, 0, 0) });
    // Con piso positivo el vector cero (coseno 0) queda fuera, y la
    // banda y el piso son los del oráculo, sin contaminación.
    const got = expectIdentity(rows, q3, 0.84, 0.03, 20);
    expect(got.ids).not.toContain(900);
    expect(got.ids).not.toContain(901);
    expect(Number.isFinite(got.floor)).toBe(true);
    // Una consulta con NaN no produce ni una puntuación finita: las
    // dos composiciones devuelven vacío y el piso queda el base.
    const nanQ = Float32Array.from([Number.NaN, 0, 0]);
    const gotNan = exactVectorSearchDistinct(rows, nanQ, 0.84, 0.03, 20);
    expect(gotNan).toEqual({ ids: [], scores: [], gatedCount: 0, gatedMin: null, floor: 0.84 });
    expect(oracleTwoPass(rows, nanQ, 0.84, 0.03, 20)).toEqual(gotNan);
  });

  it(
    "corpus de la forma del Vital, consulta con respuesta: identidad entera del resultado",
    () => {
      const { rows, query, plantedIds } = vitalLikeCorpus();
      const got = expectIdentity(rows, query, 0.84, 0.03, 20);
      expect(got.ids.slice().sort((a, b) => a - b)).toEqual(plantedIds);
      expect(got.floor).toBe(0.84);
    },
    60_000,
  );

  it(
    "el mismo corpus, consulta de un solo término (piso base 0,88): identidad entera",
    () => {
      const { rows, query, plantedIds } = vitalLikeCorpus();
      const got = expectIdentity(rows, query, 0.88, 0.03, 20);
      expect(got.ids.slice().sort((a, b) => a - b)).toEqual(plantedIds);
      expect(got.floor).toBe(0.88);
    },
    60_000,
  );

  it(
    "corpus plano sin respuesta: identidad entera, con el piso subido por el fondo",
    () => {
      const { rows, query } = flatCorpus();
      const got = expectIdentity(rows, query, 0.84, 0.03, 20);
      expect(got.floor).toBeGreaterThan(0.84);
      expect(got.ids).toEqual([]);
      expect(got.gatedCount).toBe(0);
      expect(got.gatedMin).toBeNull();
    },
    60_000,
  );

  it("conteo de barridos: la composición de dos llamadas lee cada fila 2 veces; la pasada única, 1", () => {
    let reads = 0;
    const rows: Array<{ id: number; vec: Uint8Array }> = [];
    for (let i = 0; i < 60; i++) {
      const v = vec(100, 46 + (i % 5), 0);
      const row: { id: number; vec: Uint8Array } = {
        id: i + 1,
        get vec() {
          reads++;
          return v;
        },
      };
      rows.push(row);
    }
    oracleTwoPass(rows, q3, 0.84, 0.03, 20);
    expect(reads).toBe(120);
    reads = 0;
    exactVectorSearchDistinct(rows, q3, 0.84, 0.03, 20);
    expect(reads).toBe(60);
  });
});
