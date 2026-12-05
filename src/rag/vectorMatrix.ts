/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * vectorMatrix.ts — OPT-4′: la matriz residente de la base propia.
 *
 * Hasta esta tanda, cada búsqueda semántica releía `chunk_embeddings`
 * entera por SQL (415–811 ms de lectura a 50.000 filas, medidos en la
 * prep de optimización post-E12) y puntuaba sobre un objeto y un
 * `Uint8Array` por fila, hasta 4 veces por turno de guía. Aquí los
 * vectores de la base propia viven residentes en UNA matriz plana por
 * proceso, construida perezosamente en la primera búsqueda semántica
 * de cada pareja (mango, época de contenido) y servida desde memoria
 * hasta que la pareja cambia.
 *
 * La identidad de puntuaciones es por construcción, no por
 * calibración: la matriz guarda los mismos bytes que la SELECT de
 * producción devuelve, bit a bit, y el barrido llama a las mismas
 * funciones de `pure.ts` (`cosineSimilarity` /
 * `cosineSimilarityInt8`, sin tocar) sobre vistas de esos bytes, en
 * el orden de `rowid` de la tabla. Nada se recuantiza, nada se
 * redondea, ningún umbral se mueve: cambia el almacenamiento del que
 * se puntúa, nunca la aritmética. La vía SQL queda en `retrieve.ts`
 * como reserva (la válvula de la construcción no abrazada) y como
 * oráculo vivo de la guarda de identidad de la batería.
 *
 * La validez de la matriz cuelga de dos claves: la identidad del
 * mango (`KnowledgeDbHandle` de `getDb()`) y la `vectorEpoch` de
 * `db.ts`. La construcción va abrazada por la época (se captura
 * antes de la consulta y se re-lee al cerrar; si difieren, se
 * descarta y se reconstruye una vez; si volvieran a diferir, esta
 * llamada no sirve matriz y la búsqueda va por la vía SQL, con su
 * aviso). Tras puntuar se re-lee la época: si una mutación aterrizó
 * a mitad de barrido, lo puntuado se descarta y la llamada va por la
 * vía SQL sobre el estado nuevo. Una matriz cuya época no abrazó su
 * construcción nunca se sirve.
 *
 * Cargo nombrado por la prep (no un defecto de esta tanda): la
 * identidad del ORDEN entre puntuaciones exactamente empatadas
 * depende del orden de iteración, porque la ordenación posterior es
 * estable y la SELECT de producción no lleva ORDER BY. La matriz
 * fija el orden de `rowid`, que es el del plan que la consulta
 * produce hoy; la guarda es el caso R10 de la batería, no una
 * demostración desde el texto SQL. Añadir el ORDER BY a la vía de
 * producción cambiaría el comportamiento servido entre empates y es
 * un dirimen de comportamiento, fuera de esta tanda.
 */

import { getVectorEpoch, type KnowledgeDbHandle } from "./db.js";
import { cosineSimilarity, cosineSimilarityInt8 } from "./pure.js";

/** Una fila ya puntuada del brazo semántico de la base propia. */
export interface OwnScoredChunk {
  chunkId: string;
  docId: string;
  collectionId: string | null;
  sourceKind: "user" | "builtin";
  score: number;
  matchType: "semantic";
}

/**
 * La matriz residente: los blobs tal cual salen de la base,
 * concatenados en un único `Uint8Array` plano, con el desplazamiento
 * y la longitud de cada fila y su identidad (trozo, documento,
 * colección) en arreglos paralelos, en el orden del `rowid` de
 * `chunk_embeddings`.
 */
export interface OwnVectorMatrix {
  handle: KnowledgeDbHandle;
  epoch: number;
  count: number;
  bytes: Uint8Array;
  offsets: Uint32Array;
  lengths: Uint32Array;
  chunkIds: string[];
  docIds: string[];
  collectionIds: Array<string | null>;
}

const BUILD_SQL = `SELECT e.rowid AS rid, e.chunk_id, c.doc_id, c.collection_id, e.embedding
FROM chunk_embeddings e
JOIN chunks c ON c.chunk_id = e.chunk_id
ORDER BY e.rowid`;

// Una sola ranura: nunca conviven dos matrices; la vieja se libera
// al ser sustituida (su único referente es esta variable).
let slot: OwnVectorMatrix | null = null;
let building: Promise<OwnVectorMatrix | null> | null = null;
/** Construcciones completadas y servidas (la batería lo lee: R1, V1, V3). */
let buildCount = 0;

// ---------------------------------------------------------------------------
// Costuras de la batería (el precedente de `setKnowledgeDbTestDriver`:
// viven en el módulo y en producción nadie las llama)
// ---------------------------------------------------------------------------

/**
 * Ganchos de guion para los casos de carrera de la batería: la
 * mutación que aterriza dentro de la construcción (R11) y la que
 * aterriza entre el barrido y la relectura de la época (R12). En
 * producción son null y los caminos no pagan ni el condicional de
 * más allá de la comprobación.
 */
export interface VectorMatrixTestHooks {
  afterBuild?: () => void | Promise<void>;
  afterScan?: () => void | Promise<void>;
}

let testHooks: VectorMatrixTestHooks | null = null;

export function setVectorMatrixTestHooks(hooks: VectorMatrixTestHooks | null): void {
  testHooks = hooks;
}

/** Interruptor de la batería: con la matriz apagada, toda búsqueda va por la vía SQL (el oráculo de R9/R10). */
let disabledForTests = false;

export function setVectorMatrixDisabledForTests(disabled: boolean): void {
  disabledForTests = disabled;
}

/** Cuántas matrices se han construido y servido desde que nació el proceso. */
export function getVectorMatrixBuildCount(): number {
  return buildCount;
}

// ---------------------------------------------------------------------------
// Construcción (perezosa, abrazada por la época)
// ---------------------------------------------------------------------------

async function buildMatrix(db: KnowledgeDbHandle): Promise<OwnVectorMatrix | null> {
  // Dos intentos: si una mutación aterriza durante la primera
  // construcción, se descarta lo leído y se reconstruye una vez; si
  // la época volviera a moverse, esta llamada no sirve matriz.
  for (let attempt = 0; attempt < 2; attempt++) {
    const epochBefore = getVectorEpoch();
    const rows = await db.getAllAsync<{
      rid: number;
      chunk_id: string;
      doc_id: string;
      collection_id: string | null;
      embedding: Uint8Array;
    }>(BUILD_SQL);
    if (testHooks?.afterBuild) await testHooks.afterBuild();
    if (getVectorEpoch() !== epochBefore) continue;
    const count = rows.length;
    let total = 0;
    for (const r of rows) total += r.embedding.byteLength;
    const bytes = new Uint8Array(total);
    const offsets = new Uint32Array(count);
    const lengths = new Uint32Array(count);
    const chunkIds = new Array<string>(count);
    const docIds = new Array<string>(count);
    const collectionIds = new Array<string | null>(count);
    let at = 0;
    for (let i = 0; i < count; i++) {
      const r = rows[i];
      offsets[i] = at;
      lengths[i] = r.embedding.byteLength;
      bytes.set(r.embedding, at);
      at += r.embedding.byteLength;
      chunkIds[i] = r.chunk_id;
      docIds[i] = r.doc_id;
      collectionIds[i] = r.collection_id;
    }
    buildCount += 1;
    return {
      handle: db,
      epoch: epochBefore,
      count,
      bytes,
      offsets,
      lengths,
      chunkIds,
      docIds,
      collectionIds,
    };
  }
  console.warn(
    "[rag] matriz de vectores no abrazada por la época tras dos construcciones; esta búsqueda va por la vía SQL.",
  );
  return null;
}

/**
 * La matriz vigente para este mango, o null si esta llamada no debe
 * servir matriz (construcción no abrazada, o el interruptor de la
 * batería). La pareja (mango, época) manda: cualquiera de las dos que
 * cambie deja la matriz fuera de servicio sin que nadie la invalide
 * a mano.
 */
export async function getOwnVectorMatrix(
  db: KnowledgeDbHandle,
): Promise<OwnVectorMatrix | null> {
  if (disabledForTests) return null;
  if (slot && slot.handle === db && slot.epoch === getVectorEpoch()) return slot;
  if (!building) {
    building = buildMatrix(db)
      .then((m) => {
        if (m) slot = m;
        return m;
      })
      .finally(() => {
        building = null;
      });
  }
  const m = await building;
  if (m && m.handle === db && m.epoch === getVectorEpoch()) return m;
  return null;
}

// ---------------------------------------------------------------------------
// El barrido
// ---------------------------------------------------------------------------

/**
 * Puntúa la matriz contra la consulta, reproduciendo el bucle de la
 * vía SQL operación a operación: primero el filtro de colecciones
 * activas (el conjunto leído fresco al abrir la búsqueda; una fila
 * de colección inactiva — o huérfana, sin fila — se salta ANTES de
 * decodificar, como hoy la excluye el WHERE), después la
 * decodificación por longitud contra la dimensión de la consulta
 * (dim*4 = float32, dim = int8, otra = corrupta y excluida con el
 * aviso literal de la vía SQL).
 */
export function scanOwnMatrix(
  matrix: OwnVectorMatrix,
  queryVec: Float32Array,
  activeIds: ReadonlySet<string>,
): OwnScoredChunk[] {
  const dim = queryVec.length;
  const scored: OwnScoredChunk[] = [];
  for (let i = 0; i < matrix.count; i++) {
    const collectionId = matrix.collectionIds[i];
    if (collectionId !== null && !activeIds.has(collectionId)) continue;
    const offset = matrix.offsets[i];
    const len = matrix.lengths[i];
    let score: number;
    if (len === dim * 4) {
      const viewAt = matrix.bytes.byteOffset + offset;
      let vec: Float32Array;
      if (viewAt % 4 === 0) {
        vec = new Float32Array(matrix.bytes.buffer, viewAt, dim);
      } else {
        // Guarda de alineación: una fila corrupta de longitud impar
        // desplazaría a las siguientes fuera de múltiplo de 4 y la
        // vista lanzaría. La fila se copia a un apoyo y la vista
        // nace de la copia; la base sana no produce este caso.
        const copy = new Uint8Array(len);
        copy.set(matrix.bytes.subarray(offset, offset + len));
        vec = new Float32Array(copy.buffer, 0, dim);
      }
      score = cosineSimilarity(queryVec, vec);
    } else if (len === dim) {
      score = cosineSimilarityInt8(queryVec, matrix.bytes.subarray(offset, offset + len));
    } else {
      // El mismo aviso de la vía SQL: mismo texto, mismo chunk_id,
      // mismas longitudes esperadas.
      console.warn(
        `[rag] vector excluido: chunk ${matrix.chunkIds[i]} trae ${len} B; se esperaban ${dim * 4} B (float32) o ${dim} B (int8).`,
      );
      continue;
    }
    scored.push({
      chunkId: matrix.chunkIds[i],
      docId: matrix.docIds[i],
      collectionId,
      // R-03: provenance for the fusion's personal-corpus reserve.
      sourceKind: collectionId ? ("user" as const) : ("builtin" as const),
      score,
      matchType: "semantic" as const,
    });
  }
  return scored;
}

/**
 * La entrada que `semanticSearch` consume: la lista puntuada desde
 * la matriz, o null cuando esta llamada debe ir por la vía SQL (sin
 * matriz servible, o la época se movió entre el barrido y su
 * relectura — lo puntuado se descarta entero y la vía SQL sirve
 * sobre el estado nuevo).
 */
export async function scoreOwnSemantic(
  db: KnowledgeDbHandle,
  queryVec: Float32Array,
): Promise<OwnScoredChunk[] | null> {
  const matrix = await getOwnVectorMatrix(db);
  if (!matrix) return null;
  // El filtro de activas se lee fresco al abrir la búsqueda, como
  // hoy lo evalúa el JOIN en cada recuperación: activar o desactivar
  // cobra en la siguiente búsqueda sin reconstruir la matriz.
  // Ronda 15 (H-1): el conjunto servible es el de las
  // colecciones activas Y completas — la misma condición que
  // la vía SQL evalúa en su WHERE, para que las dos vías
  // sigan siendo la misma búsqueda (la guarda de identidad
  // de OPT-4′ manda sobre esta línea también).
  const activeRows = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM custom_collections WHERE active = 1 AND import_complete = 1",
  );
  const activeIds = new Set(activeRows.map((r) => r.id));
  const scored = scanOwnMatrix(matrix, queryVec, activeIds);
  if (testHooks?.afterScan) await testHooks.afterScan();
  if (getVectorEpoch() !== matrix.epoch) return null;
  return scored;
}
