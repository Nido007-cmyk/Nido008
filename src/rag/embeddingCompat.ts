/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La puerta de compatibilidad de embeddings para subir el motor.
 *
 * Los paquetes oficiales (los mismos del móvil) se incrustaron con el
 * modelo de búsqueda sobre el motor VIGENTE (node-llama-cpp 3.22.4,
 * fijado exacto). Subir el motor puede cambiar, sin ningún error, los
 * números que el mismo modelo produce para las preguntas: si derivan,
 * los vectores de los paquetes dejan de significar lo que el índice
 * cree y la búsqueda semántica empeora en silencio.
 *
 * La puerta: antes de que un motor nuevo se publique, se incrusta un
 * conjunto sonda fijo (src/rag/embeddingProbes.json) con el motor
 * vigente y con el candidato (scripts/embed-probes.ts) y se exige que
 * el coseno de CADA sonda entre las dos capturas pase el suelo
 * (0,99988) (scripts/check-embedding-compat.ts). Por debajo, el motor
 * no se publica, o los paquetes se re-incrustan antes. CONTRIBUTING
 * («Releasing») la hace obligatoria y Dependabot no propone el motor.
 * Es la misma pieza que el móvil (#494, #500, #506), código de NIDO;
 * llega en la auditoría del PC (2026-12-09): aquí no había ninguna.
 *
 * Cerrada ante el fallo en todo: un conjunto vacío, un número de
 * sondas o una dimensión distintos, o un valor no finito en cualquier
 * sitio es puerta no superada, nunca superada.
 */

export const EMBEDDING_COMPAT_FLOOR = 0.99988;

export interface EmbeddingCompatResult {
  ok: boolean;
  /** How many probe texts were compared. */
  probes: number;
  /** Lowest cosine across the probes (0 when the gate failed closed). */
  minCosine: number;
  /** Mean cosine across the probes (0 when the gate failed closed). */
  meanCosine: number;
  /** Index of the probe with the lowest cosine, or -1 when none ran. */
  worstProbe: number;
}

const FAILED: EmbeddingCompatResult = { ok: false, probes: 0, minCosine: 0, meanCosine: 0, worstProbe: -1 };

/** Cosine similarity of two equal-length vectors; NaN on any bad input. */
export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length === 0) return NaN;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return NaN;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return NaN;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Compares the baseline embeddings (current engine) against the
 * candidate's (upgraded engine) over the same probe set, in the same
 * order. The gate passes only when EVERY probe clears `floor` — the
 * mean is reported for the record, never used to pass a bad probe.
 */
export function embeddingCompatibility(
  baseline: readonly ArrayLike<number>[],
  candidate: readonly ArrayLike<number>[],
  floor: number = EMBEDDING_COMPAT_FLOOR
): EmbeddingCompatResult {
  if (baseline.length === 0 || baseline.length !== candidate.length) return FAILED;
  let min = Infinity;
  let sum = 0;
  let worst = -1;
  for (let i = 0; i < baseline.length; i++) {
    const cos = cosineSimilarity(baseline[i], candidate[i]);
    if (!Number.isFinite(cos)) return FAILED;
    sum += cos;
    if (cos < min) {
      min = cos;
      worst = i;
    }
  }
  return {
    ok: min >= floor,
    probes: baseline.length,
    minCosine: min,
    meanCosine: sum / baseline.length,
    worstProbe: worst,
  };
}
