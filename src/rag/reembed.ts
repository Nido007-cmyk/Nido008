/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Rebuilds missing vectors in the knowledge base with the loaded embedding
 * model: after a model switch (embeddingSwitch.ts drops every vector), or
 * for chunks that were indexed while embeddings were unavailable.
 *
 * - Background and resumable: it only ever looks at chunks with no vector,
 *   so an interrupted run continues where it stopped on the next start.
 * - Keyword search keeps working the whole time; semantic search covers the
 *   chunks done so far.
 * - Never mixes models: each vector is written only if the base is still
 *   stamped with the model that computed it (insertEmbeddingForModel).
 * - One run at a time (single flight).
 * - Native gate (M1, crash diagnosis): never computes while a generation
 *   is in flight — parks per chunk and resumes when it settles
 *   (src/inference/nativeGate.ts).
 */
import { embeddingEngine } from "./embed.js";
import { countChunkVectors, getDbEpoch, insertEmbeddingForModel, listChunksWithoutEmbedding } from "./db.js";
import { isNativeGateTaken, waitForNativeGateFree } from "../inference/nativeGate.js";
import { isBackgroundIndexingHeld } from "../diagnostics/nativeSession.js";

export interface ReembedProgress {
  done: number;
  total: number;
  running: boolean;
  /** Trozos saltados en la corrida por lanzar por su contenido (unidad 19). */
  skipped: number;
}

const BATCH = 24;

type Listener = (p: ReembedProgress) => void;
const listeners = new Set<Listener>();
let current: Promise<ReembedProgress> | null = null;
let last: ReembedProgress = { done: 0, total: 0, running: false, skipped: 0 };

/**
 * El conjunto de trozos saltados de la última corrida completada,
 * con el sello y la época a los que pertenece (unidad 19). Nace y
 * muere en memoria: ninguna lista negra toca el disco, y la
 * apertura siguiente rejuzga cada saltado con el tokenizador del
 * modelo que esté cargado entonces.
 */
let lastSkipped: { sha: string; epoch: number; ids: ReadonlySet<string> } | null = null;
const EMPTY_SKIPPED: ReadonlySet<string> = new Set();

/**
 * Los ids saltados en la última corrida completada, si esa corrida
 * juzgó con el modelo cargado ahora y bajo la época de base
 * vigente; bajo otro sello u otra época el conjunto no dice nada
 * de este mundo y el lector devuelve vacío.
 */
export function lastReembedSkipped(): ReadonlySet<string> {
  if (!lastSkipped) return EMPTY_SKIPPED;
  if (lastSkipped.sha !== embeddingEngine.loadedModelSha256) return EMPTY_SKIPPED;
  if (lastSkipped.epoch !== getDbEpoch()) return EMPTY_SKIPPED;
  return lastSkipped.ids;
}

function emit(p: ReembedProgress) {
  last = p;
  for (const l of listeners) {
    try {
      l(p);
    } catch {
      /* a listener's bug never stops the work */
    }
  }
}

export function onReembedProgress(listener: Listener): () => void {
  listeners.add(listener);
  listener(last);
  return () => listeners.delete(listener);
}

export function lastReembedProgress(): ReembedProgress {
  return last;
}

/** Starts (or joins) the background re-embedding. Resolves when there is nothing left or it had to stop. */
export function reembedMissing(): Promise<ReembedProgress> {
  if (current) return current;
  current = run().finally(() => {
    current = null;
    // P-01 paso 1: con los vectores completos, la migración de formato
    // (float32 → int8) recoge lo que quede por convertir en la misma
    // apertura, sin tocar ninguna pantalla. Import dinámico y errores
    // tragados a propósito: la migración nunca puede romper el arranque
    // ni el reembebido — si no corre en esta apertura, corre en la
    // siguiente, porque su progreso es el conteo de filas float32.
    void import("./vectorFormatMigration.js")
      .then((m) => m.migrateVectorStorageFormat())
      .catch(() => undefined);
  });
  return current;
}

async function run(): Promise<ReembedProgress> {
  const sha = embeddingEngine.loadedModelSha256;
  if (!sha) return last;
  // M3 (crash nativo): si el arranque cruzó una muerte CRASH_NATIVE
  // con una generación en vuelo, el indexado de fondo queda
  // desactivado toda la sesión — no se repite contra la siguiente
  // generación la tormenta que pudo firmar aquella muerte. La deuda
  // sigue ahí y el próximo arranque la recoge, como tras cualquier
  // parada.
  if (isBackgroundIndexingHeld()) return last;
  const epoch = getDbEpoch();
  const counts = await countChunkVectors();
  let done = counts.withVector;
  const total = counts.chunks;
  if (done >= total) {
    emit({ done, total, running: false, skipped: 0 });
    return last;
  }
  // M1 (crash nativo): con una generación en vuelo, este arranque no
  // empieza — computar embeddings a la vez que el otro contexto
  // decodifica es el solape que la puerta existe para evitar. La
  // deuda sigue ahí y el siguiente arranque la recoge, como tras
  // cualquier parada.
  if (isNativeGateTaken()) return last;
  emit({ done, total, running: true, skipped: 0 });
  // Unidad 19: los trozos que esta corrida salta por su contenido.
  // El conjunto es de la corrida: la siguiente apertura los
  // rejuzga todos, sin memoria entre aperturas.
  const skipped = new Set<string>();
  let previousFirst: string | null = null;
  try {
    for (;;) {
      // Clear All Data or a model switch since we started: stop; the next
      // start picks up whatever is still missing.
      if (getDbEpoch() !== epoch || embeddingEngine.loadedModelSha256 !== sha) break;
      // La ventana descuenta los saltados de esta corrida: siguen
      // sin vector y encabezan la lista por rowid, así que sin el
      // descuento la tanda nunca vería más allá de ellos. La tanda
      // sigue siendo de BATCH trozos frescos por rowid.
      const batch = await listChunksWithoutEmbedding(BATCH + skipped.size);
      if (batch.length === 0) break;
      const firstLive = batch.find((c) => !skipped.has(c.chunkId));
      // Terminación (unidad 19): si la tanda ya no trae ningún
      // trozo fuera de skipped, solo queda lo saltado en esta
      // corrida: la pasada termina en vez de girar sobre ellos.
      if (!firstLive) break;
      // A chunk that keeps coming back means its vector isn't being stored:
      // stop instead of looping forever. La guarda se computa sobre
      // el primer trozo NO saltado, para que las dos no se pisen.
      if (firstLive.chunkId === previousFirst) break;
      previousFirst = firstLive.chunkId;
      for (const chunk of batch) {
        if (skipped.has(chunk.chunkId)) continue;
        // M1: si una generación arrancó a mitad de tanda, aparcarse
        // ANTES del siguiente embedding y reanudar cuando la puerta
        // se libere. La generación nunca espera a este bucle: cede
        // en ≤ 1 embedding (el que ya estuviera en vuelo).
        if (isNativeGateTaken()) {
          await waitForNativeGateFree();
          // La espera pudo cruzar un borrado total o un cambio de
          // modelo: revalidar con la misma regla del bucle exterior.
          if (getDbEpoch() !== epoch || embeddingEngine.loadedModelSha256 !== sha) return finish(done, total, skipped, sha, epoch);
        }
        // Unidad 19: la captura por trozo envuelve SOLO esta
        // llamada. Lo que lanza se clasifica con el par gobernado
        // del importador (documentImporter.ts): lo ambiental
        // («native embedding unavailable», «model not loaded») se
        // relanza a la captura de pasada y para en silencio como
        // hoy — el motor caído no es un trozo malo —; lo de
        // contenido se salta, se cuenta y se nombra, y la tanda
        // sigue con el siguiente trozo. Fuera de la captura
        // quedan el control de sello, el false de la inserción y
        // un lanzamiento de la propia inserción, que sigue
        // parando la pasada: un error de escritura de la base no
        // es envenenamiento por contenido.
        let vec: Float32Array;
        try {
          vec = await embeddingEngine.embedPassage(`${chunk.title}\n${chunk.body}`);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (/native embedding unavailable/i.test(msg) || /model not loaded/i.test(msg)) throw e;
          skipped.add(chunk.chunkId);
          console.warn(`[reembed] skipped ${chunk.chunkId}:`, msg);
          continue;
        }
        if (embeddingEngine.loadedModelSha256 !== sha) return finish(done, total, skipped, sha, epoch);
        const ok = await insertEmbeddingForModel(chunk.chunkId, vec, sha, { lifecycleEpoch: epoch });
        if (!ok) return finish(done, total, skipped, sha, epoch);
        done += 1;
      }
      emit({ done: Math.min(done, total), total, running: true, skipped: skipped.size });
    }
  } catch (e) {
    // Native embeddings unavailable, DB reset mid-run, etc.: stop quietly,
    // keyword search is unaffected and the next start retries.
    console.warn("[reembed] stopped:", e instanceof Error ? e.message : String(e));
  }
  return finish(done, total, skipped, sha, epoch);
}

function finish(
  done: number,
  total: number,
  skipped: ReadonlySet<string>,
  sha: string,
  epoch: number,
): ReembedProgress {
  // La corrida completada deja su conjunto de saltados, sellado
  // por su modelo y su época; una corrida nueva lo sustituye,
  // nunca lo mezcla (unidad 19).
  lastSkipped = { sha, epoch, ids: new Set(skipped) };
  emit({ done: Math.min(done, total), total, running: false, skipped: skipped.size });
  return last;
}
