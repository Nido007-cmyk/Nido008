/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { getDb } from "./db.js";
import { embeddingEngine } from "./embed.js";
import {
  buildLexicalQuery,
  cosineSimilarity,
  countMatchedTerms,
  cosineSimilarityInt8,
  distinctFloor,
  dropUnfoundedCorpus,
  filterByMinScore,
  filterByTermCoverage,
  fuseRetrievalResults,
  normalizeCorpusScores,
  pruneSemanticByMargin,
} from "./pure.js";
import { BGE_SMALL_EN_PROFILE, embeddingProfileForSha, semanticFloor, type EmbeddingProfile } from "./embeddingProfile.js";
import { scoreOwnSemantic, type OwnScoredChunk } from "./vectorMatrix.js";
import type { RetrievedChunk } from "./retrieve.types.js";
import { searchPacks } from "./packs.js";
import { dedupeArticleCopies } from "./dedupe.js";
import { touchCollectionLastAccessed } from "./docStorageBudget.js";

export type { RetrievedChunk } from "./retrieve.types.js";

// Candidatos BM25 extra que se traen para que la puerta de
// cobertura de términos tenga entre qué elegir; el resultado
// sigue cortado en `limit`.
const LEXICAL_CANDIDATE_MULTIPLIER = 4;

/**
 * Búsqueda léxica BM25 sobre el FTS5 de la base local. La consulta
 * se reduce a sus palabras de contenido y se unen con OR
 * (`buildLexicalQuery`), y un resultado solo cuenta si cubre
 * bastantes de esas palabras (`filterByTermCoverage`): esa
 * cobertura es la puerta de relevancia de esta búsqueda. No se
 * aplica ningún suelo numérico de bm25, porque su escala depende
 * del corpus y de la consulta.
 */
async function lexicalSearch(query: string, limit: number): Promise<RetrievedChunk[]> {
  const lexicalQuery = buildLexicalQuery(query);
  if (!lexicalQuery) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{
    chunk_id: string;
    doc_id: string;
    title: string;
    body: string;
    collection_id: string | null;
    collection_name: string | null;
    page: number | null;
    origen: string | null;
    rank: number;
  }>(
    `SELECT f.chunk_id, f.doc_id, f.title, f.body, c.collection_id, cc.name AS collection_name, c.page, c.origen, bm25(chunks_fts) AS rank
     FROM chunks_fts f
     JOIN chunks c ON c.chunk_id = f.chunk_id
     LEFT JOIN custom_collections cc ON cc.id = c.collection_id
     WHERE chunks_fts MATCH ? AND (c.collection_id IS NULL OR (cc.active = 1 AND cc.import_complete = 1))
     ORDER BY rank LIMIT ?`,
    [lexicalQuery.match, limit * LEXICAL_CANDIDATE_MULTIPLIER]
  );
  // C-05: presence signals over the gate's output — if this corpus does
  // not contain the topic (or the datum type asked for), it serves
  // nothing, so the honest no-source fall downstream can be reached
  // instead of a plausible neighbour being cited. Signal B exempts the
  // user's own documents: they can carry the datum without naming it.
  const gated = filterByTermCoverage(rows, lexicalQuery.terms, lexicalQuery.lang);
  const founded = dropUnfoundedCorpus(rows, gated, lexicalQuery.terms, {
    query,
    servedFromUser: gated.map((r) => r.collection_id !== null),
  });
  // C-02: this index is ONE corpus — normalize its BM25 scores against
  // its own distribution (z-score + sigmoid) before the list is merged
  // with the packs' lists, whose raw BM25 scales are not comparable.
  return normalizeCorpusScores(
    founded.slice(0, limit).map((r) => ({
      chunkId: r.chunk_id,
      docId: r.doc_id,
      title: r.title,
      body: r.body,
      // E6 (paso 5): la procedencia entera viaja con el fragmento —
      // colección, página y origen — para que la cita del paso 7
      // se ponga desde el metadato, nunca desde el texto.
      collectionId: r.collection_id ?? undefined,
      // Ronda 15 (H-5): el nombre de su colección, del JOIN
      // que la puerta ya hace; los trozos sin colección
      // (corpus y paquetes) nunca lo ganan.
      collectionName: r.collection_id ? (r.collection_name ?? undefined) : undefined,
      page: r.page,
      origen: (r.origen === "ocr" ? "ocr" : "texto") as "texto" | "ocr",
      // R-03: provenance for the fusion's personal-corpus reserve.
      sourceKind: r.collection_id ? ("user" as const) : ("builtin" as const),
      // CL-12: cobertura absoluta para la puerta post-fusión.
      termCoverage: lexicalQuery.terms.length > 0
        ? countMatchedTerms(`${r.title} ${r.body}`, lexicalQuery.terms) / lexicalQuery.terms.length
        : undefined,
      score: -r.rank, // bm25() ordena al revés (menor es mejor): se niega para que en todo el árbol mayor sea mejor
      matchType: "lexical" as const,
    }))
  );
}

/**
 * Brute-force cosine search over stored embeddings; fine at knowledge-base
 * scale on-device.
 *
 * P-01 paso 1: el formato almacenado se autodescribe por la longitud de la
 * fila — `dim * 4` bytes = float32, `dim` bytes = int8 — y cada fila se
 * decodifica con su precisión. La base mixta (migración a medias) es un
 * estado válido y permanente, no un error: el lector sirve igual sobre
 * ella. La consulta queda siempre en float32; en el brazo int8 la escala
 * por vector se cancela en el coseno (cosineSimilarityInt8).
 */
/**
 * La vía SQL de la puntuación semántica de la base propia: la de
 * siempre, conservada como reserva de la matriz residente (OPT-4′)
 * y como su oráculo vivo. P-01 paso 1 (cuerpos desacoplados): la
 * pasada de puntuación NO trae title/body — arrastrar el texto de
 * cada fila para puntuar vectores multiplicaba el coste de cruzar
 * el puente por consulta. Se puntúa sobre (chunk_id, doc_id,
 * collection_id, embedding) y el texto de los supervivientes se
 * hidrata después, por chunk_id.
 */
async function scoreOwnSemanticSql(
  db: Awaited<ReturnType<typeof getDb>>,
  queryVec: Float32Array
): Promise<OwnScoredChunk[]> {
  const rows = await db.getAllAsync<{
    chunk_id: string;
    doc_id: string;
    collection_id: string | null;
    embedding: Uint8Array;
  }>(
    `SELECT e.chunk_id, c.doc_id, c.collection_id, e.embedding
     FROM chunk_embeddings e
     JOIN chunks c ON c.chunk_id = e.chunk_id
     LEFT JOIN custom_collections cc ON cc.id = c.collection_id
     WHERE c.collection_id IS NULL OR (cc.active = 1 AND cc.import_complete = 1)`
  );

  const dim = queryVec.length;
  const scored: OwnScoredChunk[] = [];
  for (const r of rows) {
    const len = r.embedding.byteLength;
    let score: number;
    if (len === dim * 4) {
      const vec = new Float32Array(r.embedding.buffer, r.embedding.byteOffset, dim);
      score = cosineSimilarity(queryVec, vec);
    } else if (len === dim) {
      score = cosineSimilarityInt8(queryVec, r.embedding);
    } else {
      // Ni float32 ni int8 para la dimensión vigente: la fila está
      // corrupta. Se excluye con aviso — jamás un coseno calculado sobre
      // una longitud equivocada, que puntuaría basura en silencio.
      console.warn(
        `[rag] vector excluido: chunk ${r.chunk_id} trae ${len} B; se esperaban ${dim * 4} B (float32) o ${dim} B (int8).`
      );
      continue;
    }
    scored.push({
      chunkId: r.chunk_id,
      docId: r.doc_id,
      collectionId: r.collection_id,
      // R-03: provenance for the fusion's personal-corpus reserve.
      sourceKind: r.collection_id ? ("user" as const) : ("builtin" as const),
      score,
      matchType: "semantic" as const,
    });
  }
  return scored;
}

async function semanticSearch(
  query: string,
  queryVec: Float32Array,
  limit: number,
  profile: EmbeddingProfile
): Promise<RetrievedChunk[]> {
  const db = await getDb();

  // OPT-4′: el origen de la lista puntuada es la matriz residente
  // (vectorMatrix.ts) cuando puede servirse; la vía SQL de siempre
  // es la reserva (construcción no abrazada, mutación a mitad de
  // barrido) y el oráculo de la guarda de identidad. Todo lo que
  // sigue — ordenación, piso, distintividad, poda, corte e
  // hidratación — es el mismo código compartido sobre la misma
  // lista, venga de donde venga.
  const scored =
    (await scoreOwnSemantic(db, queryVec)) ?? (await scoreOwnSemanticSql(db, queryVec));

  scored.sort((a, b) => b.score - a.score);
  // H1-2026-10-06: umbral más alto para queries de un solo término.
  // 0.2.0: los umbrales son del modelo cargado (embeddingProfile.ts); para
  // bge son los mismos de siempre (0.60 / 0.70, margen 0.4).
  // 0.1.36: además del piso absoluto, el mejor tiene que destacar sobre el
  // fondo (distintividad; 0 en bge = sin cambio).
  const floor = distinctFloor(
    semanticFloor(profile, query),
    scored.map((s) => s.score),
    profile.distinctGap
  );
  const gated = filterByMinScore(scored, floor);
  // BUG-2-2026-10-06 (structural): poda por margen sobre cosenos crudos.
  // El gap predice relevancia mejor que el valor absoluto. La poda y el
  // corte trabajan sobre puntuaciones: la lógica no cambia por no
  // arrastrar el texto.
  const survivors = pruneSemanticByMargin(gated, profile.margin).slice(0, limit);
  if (survivors.length === 0) return [];
  // Hidratación: solo los supervivientes cruzan con su texto.
  const ids = survivors.map((s) => s.chunkId);
  const textRows = await db.getAllAsync<{
    chunk_id: string;
    title: string | null;
    body: string;
    page: number | null;
    origen: string | null;
    collection_name: string | null;
  }>(
    // Ronda 15 (H-5): la hidratación trae también el nombre
    // de la colección, que es donde el texto del superviviente
    // nace en este brazo.
    `SELECT c.chunk_id, c.title, c.body, c.page, c.origen, cc.name AS collection_name
     FROM chunks c
     LEFT JOIN custom_collections cc ON cc.id = c.collection_id
     WHERE c.chunk_id IN (${ids.map(() => "?").join(",")})`,
    ids
  );
  const textById = new Map(textRows.map((t) => [t.chunk_id, t]));
  return survivors.map((s) => ({
    ...s,
    collectionId: s.collectionId ?? undefined,
    collectionName: s.collectionId
      ? (textById.get(s.chunkId)?.collection_name ?? undefined)
      : undefined,
    page: textById.get(s.chunkId)?.page ?? null,
    origen: (textById.get(s.chunkId)?.origen === "ocr" ? "ocr" : "texto") as "texto" | "ocr",
    title: textById.get(s.chunkId)?.title ?? "",
    body: textById.get(s.chunkId)?.body ?? "",
  }));
}

/**
 * Recuperación híbrida: la unión de lo léxico (BM25, con su puerta
 * de cobertura) y lo semántico (coseno, con su puerta
 * `MIN_SEMANTIC_SIMILARITY`), reordenada por la fusión de suma
 * ponderada (`fuseRetrievalResults`, en `src/rag/pure.ts`: vive
 * allí para que la mecánica de fusión y umbrales se pruebe sin
 * aparato real; su batería es `retrieve.relevance.test.ts`). Sin
 * llamadas de red. Si ninguna de las dos fuentes trae nada
 * relevante, devuelve `[]`: nunca un top-K forzado con lo menos
 * irrelevante que hubiera.
 */
/**
 * 0.1.87: el perfil de embeddings con el que la última recuperación
 * corrió de verdad (o el integrado por defecto si el motor no estaba
 * disponible). La vía literal (guideAnswerRun.ts) juzga las guías de
 * packs importados con la vara de ESTE perfil: sin esto, la elección
 * tendría que adivinar qué modelo puntuó los fragmentos. Es estado
 * de lectura, no una segunda fuente de verdad: lo escribe retrieve()
 * en cada llamada, del mismo `tagged.modelSha256` que ya decide los
 * pisos de la búsqueda.
 */
let lastRetrievalProfile: EmbeddingProfile = BGE_SMALL_EN_PROFILE;

export function activeRetrievalProfile(): EmbeddingProfile {
  return lastRetrievalProfile;
}

/**
 * E10 (paso 4): el ámbito de una búsqueda de investigación —
 * los paquetes instalados, los documentos personales de la
 * base de conocimiento, o ambos (el defecto, que es el
 * comportamiento de siempre de esta función). La elección de
 * ámbito es de la superficie de investigación (estudio §3.0);
 * los demás consumidores no pasan ámbito y no cambian.
 */
export type RetrievalScope = "packs" | "documents" | "both";

export async function retrieve(
  query: string,
  topK = 6,
  scope: RetrievalScope = "both",
): Promise<RetrievedChunk[]> {
  // F4-2026-10-06: degradación graceful a FTS-only cuando el JSI de
  // embedding no está disponible. seedCorpus ya soporta indexar sin
  // embeddings; retrieve() no debe fallar en duro en ese mismo build.
  let queryVec: Float32Array | null = null;
  let profile: EmbeddingProfile = BGE_SMALL_EN_PROFILE;
  let modelSha256: string | null = null;
  try {
    const tagged = await embeddingEngine.embedQueryTagged(query);
    queryVec = tagged.vector;
    modelSha256 = tagged.modelSha256;
    profile = embeddingProfileForSha(modelSha256);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Optimización 2026-11-08 (fase 4): «model not loaded» también
    // degrada a léxico — con la residencia bajo demanda puede pasar
    // si la recarga no fue posible (sin proveedor y sin memoria de
    // la sesión); la búsqueda no debe romperse por ello.
    if (!/native embedding unavailable/i.test(msg) && !/model not loaded/i.test(msg)) throw err;
    // Sin embeddings: solo búsqueda léxica (built-in + packs).
  }
  const [lexical, semantic, packs] = await Promise.all([
    scope === "packs" ? Promise.resolve([] as RetrievedChunk[]) : lexicalSearch(query, topK * 2),
    scope === "packs" || !queryVec
      ? Promise.resolve([] as RetrievedChunk[])
      : semanticSearch(query, queryVec, topK * 2, profile),
    // Los packs de conocimiento descargados (`src/rag/packs.ts`): el pack que falla se salta, nunca tumba la recuperación.
    scope === "documents"
      ? Promise.resolve({ lexical: [] as RetrievedChunk[], semantic: [] as RetrievedChunk[] })
      : searchPacks(query, queryVec, topK * 2, { profile, modelSha256 }).catch(() => ({ lexical: [], semantic: [] })),
  ]);

  lastRetrievalProfile = profile;
  const fused = fuseRetrievalResults(
    [...lexical, ...packs.lexical],
    [...semantic, ...packs.semantic],
    topK,
    undefined,
    profile.minSimilarity
  );
  // Dedupe cross-library copies: same article in multiple
  // sources should appear once, not waste context.
  const served = dedupeArticleCopies(fused);
  // Ronda 15 (H-2): servir es el uso que la cabecera de
  // touchCollectionLastAccessed nombra («when a collection's
  // documents are retrieved or used»), y su last_accessed no
  // se escribía en ningún sitio desde la creación — el orden
  // de expulsión del presupuesto corría con la fecha de
  // nacimiento, no con el uso. El toque va en vuelo olvidado
  // con catch, sobre las colecciones de los trozos DEVUELTOS
  // (no de los candidatos): un toque que falla no cambia
  // nada de lo servido, que es su contrato. Con la puerta de
  // H-1 solo se sirve lo completo: el toque nunca aterriza
  // en una colección a medias.
  const usedCollections = new Set(
    served.map((c) => c.collectionId).filter((id): id is string => typeof id === "string"),
  );
  for (const id of usedCollections) {
    void touchCollectionLastAccessed(id).catch(() => {});
  }
  return served;
}

export { assemblePrompt } from "./pure.js";
export type { ConversationTurn, ConversationHistory } from "./pure.js";
