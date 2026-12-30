/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Los paquetes de conocimiento: ficheros SQLite que se
 * construyen en un ordenador con
 * scripts/build-knowledge-pack.mjs (docs/KNOWLEDGE_PACKS.md),
 * cada uno con su índice FTS5 propio y sus embeddings
 * int8 hechos con el modelo de embeddings de la app. Se
 * abren en solo lectura y se buscan junto a la base de
 * conocimiento que la app trae.
 *
 * La búsqueda va por palabras primero: FTS5 elige hasta
 * PACK_CANDIDATES trozos y solo esos se comparan con el
 * embedding de la pregunta. Recorrer todos los embeddings
 * de un paquete grande en cada pregunta costaría
 * segundos en el motor JS del aparato.
 *
 * Recreación de PC (E3, tanda 4 · J-3), por la vía A de
 * estudios/E5-PACKS-FRONTERA.md §3.1 firmada en la apertura de la
 * tanda: la pieza se construye UNA sola vez, aquí, entera como
 * lector (las once exportaciones del gemelo), y E5 no la
 * reconstruye. Adaptaciones de PC asentadas en la apertura:
 * - La plataforma es Node: los paquetes se abren con `node:sqlite`
 *   en solo lectura (la clase PackDb de abajo, con la superficie
 *   asíncrona que la pieza consume) y los ficheros viven bajo la
 *   costura del directorio de datos (src/models/dataDir.ts), el
 *   análogo del documentDirectory del móvil.
 * - El catálogo de paquetes vive en src/models/packCatalog.ts
 *   (adelanto de E5): de allí sale CORPUS_CATALOG, no del
 *   manifiesto de modelos.
 * - El índice `.nvi` no se porta: sin módulo nativo en PC,
 *   `packIndexIfReady` reporta no disponible por su propio
 *   contrato y la vía vectorial corre por el buscador exacto; su
 *   generalización al Vital es construcción del paso 6 de E5
 *   contra su medición. (Construida en ese paso:
 *   `prepareVectorIndexes` carga en segundo plano las filas
 *   exactas de los packs grandes — loadExactRows en modo forzado
 *   — y la medición O-05.2 de su asiento la cobra.)
 * - `prepareVectorIndexes` se recrea sin las guardas
 *   `nativeGate`/`nativeSession` (no tienen pieza en PC): lo que
 *   prepara en PC son las filas exactas de los packs grandes (la
 *   generalización del paso 6), no un índice `.nvi`.
 * - El defecto de modelo de `searchPacks` en PC es el e5 del
 *   catálogo de PC (perfil MULTILINGUAL_E5_SMALL_PROFILE y la
 *   huella requerida que de él se deriva), porque ningún
 *   consumidor de producción usa el defecto: retrieve.ts pasa
 *   siempre perfil y huella explícitos.
 */
import { DatabaseSync } from "node:sqlite";
import { statSync } from "node:fs";
import { CORPUS_CATALOG, type PackCatalogEntry } from "../models/packCatalog.js";
import { MODEL_CATALOG, type CatalogModel } from "../models/manifest.js";
import { packFileState } from "../models/packTrust.js";
import { readImportedPacks } from "../models/importedPacksRegistry.js";
import { PACK_MAX_CHUNKS, PACK_MAX_FACTS, PACK_MAX_GUIDES, PACK_MAX_REGIONS } from "../models/packImport.js";
import { packsDataPath } from "../models/dataDir.js";
import { buildLexicalQuery, cosineSimilarityInt8, countMatchedTerms, distinctFloor, DISTINCT_BG_TO, EXACT_SEARCH_MAX_ROWS, exactVectorSearchFlat, exactVectorSearchDistinctFlat, dropUnfoundedCorpus, filterByMinScore, filterByTermCoverage, MIN_SEMANTIC_SIMILARITY, MIN_SEMANTIC_SIMILARITY_SINGLE_TERM, normalizeCorpusScores, pruneSemanticByMargin, pruneVectorHits, type FlatExactRows } from "./pure.js";
import type { RetrievedChunk } from "./retrieve.types.js";
import { guideTitleOf, markUsedPart, MAX_SOURCE_PARTS, parsePackChunkId, sectionLikePattern, type PackSourceDoc } from "./packSource.js";
import { isLiteralGuidePack } from "./guideAnswer.js";
import { BGE_SMALL_EN_PROFILE, MULTILINGUAL_E5_SMALL_PROFILE, packSemanticFloor, type EmbeddingProfile } from "./embeddingProfile.js";
import { packIndexIfReady, releaseAllIndexes, searchPackIndex, type PackVectorHits } from "./vectorIndex.js";
import { composeCrisisAnswer, composeFactsAnswer, composeMergedCrisisAnswer, emergencyRegions, markOutdated, mergePackFacts, type FactLang, type FactsAnswer, type PackFact, type PackRegion } from "./packFacts.js";

/**
 * La superficie asíncrona de base de datos que la pieza consume,
 * sobre `node:sqlite` en solo lectura (los paquetes son ficheros
 * publicados: esta pieza jamás escribe en ellos).
 */
class PackDb {
  private sqlite: DatabaseSync | null;
  constructor(path: string) {
    this.sqlite = new DatabaseSync(path, { readOnly: true });
  }
  async getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]> {
    if (!this.sqlite) throw new Error("pack database is closed");
    return this.sqlite.prepare(sql).all(...((params ?? []) as never[])) as T[];
  }
  async getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null> {
    if (!this.sqlite) throw new Error("pack database is closed");
    return (this.sqlite.prepare(sql).get(...((params ?? []) as never[])) as T | undefined) ?? null;
  }
  async closeAsync(): Promise<void> {
    this.sqlite?.close();
    this.sqlite = null;
  }
}

const PACK_CANDIDATES = 400;
const REQUIRED_EMBEDDING_SHA256 = MODEL_CATALOG.find((m) => m.kind === "embedding" && m.required)!.sha256;

interface OpenPack {
  db: PackDb;
  /** meta.formatVersion: 2 adds guides, regions, facts and chunks.keys (0.1.55). */
  formatVersion: number;
  /** Embedding model the pack's vectors were made with (meta.embeddingModelSha256). */
  modelSha256: string;
  sizeBytes: number;
  /** Vector size declared by the pack (meta.dims), 384 if absent. */
  dims: number;
  /** File mtime when opened: a replaced file (update promoted) is reopened. */
  mtime: number | null;
  /**
   * Vectors of a pack, read once, for the exact search while its
   * index is (re)built: loaded on demand for small packs, and by the
   * background preparation for big ones (PC generalization, step 6
   * of E5); null when a big pack has not been prepared yet.
   *
   * OPT-7: la forma residente es la plana de `pure.ts`
   * (`FlatExactRows`): los vectores concatenados en un solo
   * `Int8Array` con sus desplazamientos, longitudes e ids — la
   * misma residencia (vive y muere con este mango), sin un objeto
   * por fila.
   */
  exactRows?: FlatExactRows | null;
  /**
   * 0.1.57: an older verified version of a catalog pack (the app was updated
   * and the new pack isn't downloaded yet). Still used — offline it may be the
   * only copy — and answers say a newer version exists.
   */
  outdated: boolean;
}

const openPacks = new Map<string, OpenPack>();

/**
 * ESC-P3 · Los techos de residencia de los packs, derivados
 * en PREP-ESCALA-RESTO (§4): como mucho 12 packs abiertos
 * (LRU por uso: el mapa conserva el orden de uso, el más
 * reciente al final) y como mucho 32 MiB de filas de
 * vectores residentes entre todos (la suma de techos de la
 * familia, 96 MiB, es el 4,7 % de la reserva sellada de
 * 2 GiB). Sin estos techos, la preparación en segundo plano
 * cargaba forzadas las filas enteras de cada pack instalado
 * y la residencia era la suma de todos, sin más cota que el
 * tope de apertura de un millón de fragmentos por pack.
 */
export const PACK_OPEN_MAX = 12;
export const PACK_VECTOR_CACHE_MAX_BYTES = 32 * 1024 * 1024;

let packOpenMax = PACK_OPEN_MAX;
let packVectorCacheMaxBytes = PACK_VECTOR_CACHE_MAX_BYTES;

/**
 * La costura acreditada de la batería de escala: techos de
 * juguete para medir la residencia sin packs de 32 MiB.
 * Ningún llamador de producción la toca.
 */
export function setPackCapsForTests(openMax: number, vectorCacheMaxBytes: number): void {
  packOpenMax = openMax;
  packVectorCacheMaxBytes = vectorCacheMaxBytes;
}
export function resetPackCapsForTests(): void {
  packOpenMax = PACK_OPEN_MAX;
  packVectorCacheMaxBytes = PACK_VECTOR_CACHE_MAX_BYTES;
}

/**
 * ESC-P3 · Los bytes residentes de unas filas exactas: el
 * búfer plano entero más la tabla por fila (índice,
 * desplazamiento y longitud: 12 bytes por fila sobre
 * FlatExactRows). Cuenta bytes reales: un pack con
 * fragmentos de dimensión distinta paga la suma de sus
 * longitudes reales, no una cota por dimensión declarada.
 */
export function exactRowsBytes(rows: FlatExactRows): number {
  return rows.bytes.byteLength + rows.count * 12;
}

/** Los bytes de vectores residentes ahora mismo, sumados sobre los packs abiertos. */
export function residentVectorBytes(): number {
  let total = 0;
  for (const open of openPacks.values()) {
    if (open.exactRows) total += exactRowsBytes(open.exactRows);
  }
  return total;
}

/** Los ids de los packs abiertos, del menos al más reciente (para la batería de escala). */
export function openPackIds(): string[] {
  return [...openPacks.keys()];
}

/**
 * ESC-P3 · El techo de packs abiertos: al pasar de
 * PACK_OPEN_MAX se cierra el menos reciente que no sea el
 * protegido (el que acaba de abrir). Cerrar suelta de
 * verdad: la base se cierra y sus filas salen de la
 * residencia con el mango.
 */
async function enforcePackOpenCap(protectedId: string): Promise<void> {
  while (openPacks.size > packOpenMax) {
    const victim = [...openPacks.keys()].find((id) => id !== protectedId);
    if (victim === undefined) break;
    await closePack(victim);
  }
}

/**
 * ESC-P3 · El techo de bytes de vectores, en dos escalones:
 * el exceso suelta primero las FILAS del pack menos
 * reciente con filas cargadas (su conexión queda abierta;
 * el pack soltado cae a palabras primero hasta la siguiente
 * preparación — la degradación honesta, nombrada), sin
 * tocar el pack protegido (el que acaba de cargar). Regla
 * de suelo: si solo quedan las filas del protegido y aún
 * superan el techo solas, se quedan: un pack no se castiga
 * por su propio tamaño.
 */
function enforceVectorCacheCap(protectedOpen: OpenPack): void {
  let total = residentVectorBytes();
  if (total <= packVectorCacheMaxBytes) return;
  for (const open of openPacks.values()) {
    if (total <= packVectorCacheMaxBytes) break;
    if (open === protectedOpen) continue;
    if (open.exactRows) {
      total -= exactRowsBytes(open.exactRows);
      open.exactRows = undefined;
    }
  }
}

const CORPUS_DIR = "corpus/";

/**
 * Catalog packs, plus the packs the signed door imported — and nothing
 * else. M-35 (auditoría 2026-11-13, carril 07 · F-03): until 0.1.99 ANY
 * `.sqlite` file found in corpus/ was listed here with an empty pin
 * (sizeBytes 0, sha256 "") and opened as a pack, so presence in the
 * directory was itself the credential. Now an extra file counts only
 * when the door's registry (models/importedPacksRegistry.ts) holds a
 * record for it, and the entry is built FROM that record: the SHA-256
 * and size the door verified become the pack's pin, checked at open by
 * packFileState exactly like a catalog pin. A record under a catalog
 * file name is not an import: the file presents as the catalog entry
 * (and the door only lets the catalog's own bytes take that name).
 */
/** La identidad de un trozo de paquete, en un solo sitio: `pack:<pack>:<id>`. */
function packChunkId(packId: string, rowId: number): string {
  return `pack:${packId}:${rowId}`;
}

/** La identidad del documento de un trozo de paquete: `pack:<pack>:<título>`. */
function packDocId(packId: string, title: string): string {
  return `pack:${packId}:${title}`;
}

export async function knowledgePacks(): Promise<CatalogModel[]> {
  const catalog = CORPUS_CATALOG.filter((m) => m.format === "sqlite-pack");
  const registry = await readImportedPacks();
  const extra: PackCatalogEntry[] = [];
  for (const [filename, record] of Object.entries(registry)) {
    // Ronda 14 (H-4): el salto juzga el nombre sin
    // distinguir mayúsculas, como la guarda de la puerta
    // (packImporter): un asiento bajo la variante de caso
    // de un nombre de catálogo no crea un pack local
    // añadido, porque en Windows es el mismo fichero.
    if (catalog.some((c) => c.filename.toLowerCase() === `${CORPUS_DIR}${filename}`.toLowerCase())) continue;
    extra.push({
      id: `local-${filename.replace(/\.sqlite$/, "")}`,
      kind: "corpus",
      format: "sqlite-pack",
      label: record.name || filename,
      filename: `${CORPUS_DIR}${filename}`,
      sizeBytes: record.sizeBytes,
      sha256: record.sha256,
      sourceUrl: "",
      license: "",
      description: "",
      required: false,
    });
  }
  return [...catalog, ...extra];
}

/** Ids of the signed catalog's packs: the deterministic-facts authority set (M-35/B3). */
const CATALOG_PACK_IDS = new Set(CORPUS_CATALOG.filter((m) => m.format === "sqlite-pack").map((m) => m.id));

/**
 * 0.1.55: la guía entera de la que salió un trozo de una respuesta, con la
 * parte usada marcada. Solo lectura, sin internet. null si el pack ya no
 * está, cambió o el trozo no es de un pack.
 */
export async function readPackSource(chunkId: string): Promise<PackSourceDoc | null> {
  const ref = parsePackChunkId(chunkId);
  if (!ref) return null;
  const pack = (await knowledgePacks()).find((p) => p.id === ref.packId);
  if (!pack) return null;
  const open = await openPack(pack);
  if (!open) return null;
  const head = await open.db
    .getFirstAsync<{ title: string; source: string | null }>(
      "SELECT title, source FROM chunks WHERE id = ?",
      [ref.rowId],
    )
    // La misma red que readPackGuide (partida J3S-4, cobrada en el
    // paso 4 del bloque puerta de E5 como hallazgo contra el
    // adelanto de J-3): ante un pack abrible con el esquema
    // desviado (su tabla chunks sin la columna source) la consulta
    // cabeza degrada al null del contrato, no rechaza.
    .catch(() => null);
  if (!head) return null;
  // La guía entera: el trozo sin apartado («Guía») y todos sus apartados
  // («Guía — Apartado»), en orden.
  const guide = guideTitleOf(head.title);
  const rows = await open.db.getAllAsync<{ id: number; body: string }>(
    "SELECT id, body FROM chunks WHERE title = ? OR title LIKE ? ESCAPE '\\' ORDER BY id LIMIT ?",
    [guide, sectionLikePattern(guide), MAX_SOURCE_PARTS],
  );
  return markUsedPart(guide, head.source ?? "", rows, ref.rowId);
}

/**
 * La clave de la guía de la que salió un trozo («ninos-quemaduras») y las
 * preguntas que esa guía lleva apuntadas. null si el pack no enlaza sus trozos
 * con sus guías. Solo lectura.
 */
export async function guideOfChunk(chunkId: string): Promise<{ key: string; questions: string[] } | null> {
  const ref = parsePackChunkId(chunkId);
  const pack = ref && (await knowledgePacks()).find((p) => p.id === ref.packId);
  const open = pack ? await openPack(pack) : null;
  if (!ref || !open || open.formatVersion < 2) return null;
  const guide = await open.db
    .getFirstAsync<{ id: number; key: string }>("SELECT g.id, g.key FROM chunks c JOIN guides g ON g.id = c.guide WHERE c.id = ?", [ref.rowId])
    .catch(() => null); // silencio-justificado: un pack con otro esquema no dice de qué guía es el trozo, y se sigue como antes
  if (!guide) return null;
  const rows = await open.db
    .getAllAsync<{ keys: string | null }>("SELECT keys FROM chunks WHERE guide = ? ORDER BY id", [guide.id])
    .catch(() => []); // silencio-justificado: un pack sin preguntas apuntadas sigue diciendo de qué guía es el trozo
  return { key: guide.key, questions: rows.flatMap((r) => (r.keys ?? "").split("\n")).filter((q) => q.trim().length > 0) };
}

export interface PackGuideEntry {
  id: number;
  key: string;
  lang: string;
  title: string;
  category: string;
  region: string;
  sources: string;
  verified: string;
}

export interface PackGuideDoc {
  title: string;
  source: string;
  /** Texto completo de la guía: sus trozos unidos en orden de lectura. */
  body: string;
}

/**
 * Guías de un pack instalado (solo packs de formato v2, que traen la tabla
 * de guías), en su orden. Lista vacía si el pack no está, no se puede abrir
 * o su formato no trae guías. Solo lectura: no carga ningún motor ni toca
 * la búsqueda; el lector de documentos vive de esto.
 */
export async function listPackGuides(packId: string): Promise<PackGuideEntry[]> {
  const pack = (await knowledgePacks()).find((p) => p.id === packId);
  if (!pack) return [];
  const open = await openPack(pack);
  if (!open || open.formatVersion < 2) return [];
  return open.db
    .getAllAsync<PackGuideEntry>(
      "SELECT id, key, lang, title, category, region, sources, verified FROM guides ORDER BY id",
    )
    .catch(() => [] as PackGuideEntry[]);
}

/**
 * El documento entero de una guía de un pack, para leerlo como un
 * documento: sus trozos unidos en orden, con la fila sin apartado primero
 * si la trae. null si el pack o la guía ya no están. Solo lectura, sin
 * internet y sin cargar ningún motor.
 */
export async function readPackGuide(packId: string, guideId: number): Promise<PackGuideDoc | null> {
  const pack = (await knowledgePacks()).find((p) => p.id === packId);
  if (!pack) return null;
  const open = await openPack(pack);
  if (!open || open.formatVersion < 2) return null;
  const head = await open.db
    .getFirstAsync<{ title: string }>("SELECT title FROM guides WHERE id = ?", [guideId])
    .catch(() => null);
  if (!head) return null;
  type ChunkRow = { id: number; title: string; body: string; source: string };
  let rows = await open.db
    .getAllAsync<ChunkRow>("SELECT id, title, body, source FROM chunks WHERE guide = ? ORDER BY id", [guideId])
    .catch(() => [] as ChunkRow[]);
  if (rows.length === 0) {
    // Packs sin enlace guía→trozo en los chunks: el mismo emparejamiento
    // por título que usa readPackSource (la guía y sus apartados).
    rows = await open.db
      .getAllAsync<ChunkRow>(
        "SELECT id, title, body, source FROM chunks WHERE title = ? OR title LIKE ? ESCAPE '\\' ORDER BY id LIMIT ?",
        [head.title, sectionLikePattern(head.title), MAX_SOURCE_PARTS],
      )
      .catch(() => [] as ChunkRow[]);
  }
  if (rows.length === 0) return null;
  const bare = rows.find((r) => r.title === head.title);
  const ordered = bare ? [bare, ...rows.filter((r) => r !== bare)] : rows;
  return {
    title: head.title,
    source: ordered[0].source ?? "",
    body: ordered.map((r) => r.body).join("\n\n"),
  };
}

/**
 * De una guía de NIDO Campo, por su clave y en el idioma de la persona: su
 * comienzo y su última parte, que es la de lo que NUNCA hay que hacer. Vacía si
 * el paquete no está. La de perros y gatos se pide así porque buscarla por su
 * nombre no siempre la traía (teléfono emulado en español, 2026-12-30).
 */
export async function fieldGuideEnds(guideKey: string, lang: string): Promise<RetrievedChunk[]> {
  for (const pack of await knowledgePacks()) {
    if (!/^nido-campo(?:-e5)?$/.test(pack.id)) continue;
    const mine = (await listPackGuides(pack.id)).filter((g) => g.key === guideKey);
    const guide = mine.find((g) => g.lang === lang) ?? mine.find((g) => g.lang === "en");
    const open = guide ? await openPack(pack) : null;
    if (!guide || !open) continue;
    const rows = await open.db.getAllAsync<{ id: number; title: string; body: string }>("SELECT id, title, body FROM chunks WHERE guide = ? ORDER BY id", [guide.id]);
    if (rows.length === 0) continue;
    const ends = rows.length > 1 ? [rows[0], rows[rows.length - 1]] : rows;
    return ends.map((c) => ({
      chunkId: packChunkId(pack.id, c.id),
      docId: packDocId(pack.id, c.title),
      title: c.title,
      body: c.body,
      score: 1,
      sourceKind: "pack" as const,
      matchType: "lexical" as const,
    }));
  }
  return [];
}

export interface ResolvedPackGuide {
  packId: string;
  doc: PackSourceDoc;
  /** Los fragmentos de la guía, en su orden, con la forma de los de searchPacks. */
  chunks: RetrievedChunk[];
}

/**
 * §1 pieza A del bloque del loop: el resolvedor clave → guía.
 * Los botones de Emergencia nombran su guía por su clave
 * (`esencial-rcp-adultos`, la moneda que cprCoach ya usa) y el
 * turno la sirve sin pasar por la elección: la clave se busca
 * en las guías de los packs instalados (la fila del idioma del
 * turno primero; si el pack no trae ese idioma, la española,
 * que es la caída de la propia elección; si no, la primera que
 * haya) y la guía se lee entera desde su primer fragmento con
 * readPackSource, la lectura de siempre. null si ningún pack
 * instalado trae la clave: el llamador sigue su camino normal.
 */
export async function resolvePackGuideByKey(key: string, lang: string): Promise<ResolvedPackGuide | null> {
  for (const pack of await knowledgePacks()) {
    // Ronda 14 (H-3): el filtro del móvil en la cabeza
    // del bucle: la clave de un botón de Emergencia solo
    // la sirve un pack del conjunto literal; un importado
    // o un pack de catálogo fuera del conjunto no puede
    // servirla aunque declare la clave.
    if (!isLiteralGuidePack(pack.id)) continue;
    const entries = (await listPackGuides(pack.id)).filter((e) => e.key === key);
    if (entries.length === 0) continue;
    const entry = entries.find((e) => e.lang === lang) ?? entries.find((e) => e.lang === "es") ?? entries[0];
    const open = await openPack(pack);
    if (!open) continue;
    type ChunkRow = { id: number; title: string; body: string };
    let rows = await open.db
      .getAllAsync<ChunkRow>("SELECT id, title, body FROM chunks WHERE guide = ? ORDER BY id", [entry.id])
      .catch(() => [] as ChunkRow[]);
    if (rows.length === 0) {
      // El mismo respaldo por título que readPackGuide: packs
      // sin enlace guía→trozo en los chunks.
      rows = await open.db
        .getAllAsync<ChunkRow>(
          "SELECT id, title, body FROM chunks WHERE title = ? OR title LIKE ? ESCAPE '\\' ORDER BY id LIMIT ?",
          [entry.title, sectionLikePattern(entry.title), MAX_SOURCE_PARTS],
        )
        .catch(() => [] as ChunkRow[]);
    }
    if (rows.length === 0) continue;
    const doc = await readPackSource(packChunkId(pack.id, rows[0].id));
    if (!doc) continue;
    return {
      packId: pack.id,
      doc,
      chunks: rows.map((r) => ({
        chunkId: packChunkId(pack.id, r.id),
        docId: packDocId(pack.id, r.title),
        title: r.title,
        body: r.body,
        score: 0,
        sourceKind: "pack" as const,
        matchType: "lexical" as const,
      })),
    };
  }
  return null;
}

export async function closePack(id: string): Promise<void> {
  const open = openPacks.get(id);
  openPacks.delete(id);
  factsCache.delete(id);
  await open?.db.closeAsync().catch(() => {});
}

export async function closeAllPacks(): Promise<void> {
  for (const id of [...openPacks.keys()]) await closePack(id);
  releaseAllIndexes();
}

/**
 * The pack's database if it's fully downloaded and a knowledge pack, else
 * null. Its vectors are usable only with the embedding model they were made
 * with (`modelSha256`); with another model the pack is still searched by
 * keywords (0.2.0 — before, it was skipped entirely, which never happened
 * with the single catalog model).
 */
/**
 * La versión de formato de pack más nueva que este lector
 * entiende (MIG-08). La v2 añade guías, regiones, hechos y
 * chunks.keys (0.1.55). Subir esta cota exige enseñar al lector
 * la semántica de la versión nueva en la misma PR: sin eso, un
 * pack futuro se serviría con la semántica de otra versión.
 */
export const MAX_PACK_FORMAT_VERSION = 2;

async function openPack(pack: CatalogModel): Promise<OpenPack | null> {
  // La contención de la resolución (J3S-2): un nombre que resuelve
  // fuera del directorio de datos no abre — degrada al null del
  // contrato, como un fichero ausente.
  let uri: string;
  try {
    uri = packsDataPath(pack.filename);
  } catch {
    await closePack(pack.id);
    return null;
  }
  let fileInfo: { size: number; mtimeMs: number } | null = null;
  try {
    const s = statSync(uri);
    if (s.isFile()) fileInfo = { size: s.size, mtimeMs: s.mtimeMs };
  } catch {
    fileInfo = null;
  }
  if (!fileInfo) {
    await closePack(pack.id);
    return null;
  }
  const size = fileInfo.size;
  const mtime = fileInfo.mtimeMs;
  const cached = openPacks.get(pack.id);
  if (cached && cached.sizeBytes === size && cached.mtime === mtime) {
    // ESC-P3: el uso refresca la recencia (el mapa es el LRU:
    // el más reciente va al final).
    openPacks.delete(pack.id);
    openPacks.set(pack.id, cached);
    return cached;
  }
  if (cached) await closePack(pack.id);
  // Every pack must be complete for its pin (the catalog's, or the
  // import registry's), or an older version whose bytes were verified
  // at install (0.1.57). A pack without a pin never reaches this line:
  // knowledgePacks() only builds entries that carry one (M-35/F-03).
  const state = await packFileState(pack).catch(() => "unusable" as const);
  if (state === "unusable") return null;

  const db = new PackDb(uri);
  const meta: Record<string, string> = {};
  const metaRows = await db
    .getAllAsync<{ key: string; value: string }>("SELECT key, value FROM meta")
    .catch(() => [] as Array<{ key: string; value: string }>);
  for (const row of metaRows) meta[row.key] = row.value;
  // Pack format: "nido-knowledge-pack" is the only format this door
  // opens; anything else is not a knowledge pack and is skipped.
  const format = meta.format as string | undefined;
  if (format !== "nido-knowledge-pack") {
    console.warn(`[packs] ${pack.filename} isn't a knowledge pack; skipping it`);
    await db.closeAsync().catch(() => {});
    return null;
  }
  // MIG-08: la cota superior nombrada de la versión de formato.
  // Sin ella, un hipotético v3 se servía por todas las ramas
  // >= 2 con la semántica de v2, un "2.5" se servía como v2 y
  // un "abc" o un "0" caían al defecto 1: una versión ilegible
  // no es un pack legado, es un pack corrupto, y una versión
  // futura no se sirve con la semántica de otra. Ausente = el
  // legado sin el campo, que abre como 1. Subir la cota exige
  // enseñar al lector la semántica nueva en la misma PR.
  const rawFormatVersion = meta.formatVersion as string | undefined;
  let formatVersion = 1;
  if (rawFormatVersion !== undefined) {
    const parsed = Number(rawFormatVersion);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      console.warn(`[packs] ${pack.filename} declares an unreadable formatVersion (${rawFormatVersion}); skipping it`);
      await db.closeAsync().catch(() => {}); // silencio-justificado: cierra la base de un pack que se salta por su versión; la causa ya va en el aviso y un fallo al cerrar no debe enmascararla
      return null;
    }
    if (parsed > MAX_PACK_FORMAT_VERSION) {
      console.warn(
        `[packs] ${pack.filename} declares formatVersion ${parsed}, newer than this reader understands (max ${MAX_PACK_FORMAT_VERSION}); skipping`,
      );
      await db.closeAsync().catch(() => {}); // silencio-justificado: cierra la base de un pack que se salta por su versión; la causa ya va en el aviso y un fallo al cerrar no debe enmascararla
      return null;
    }
    formatVersion = parsed;
  }
  // P-39 (auditoría 2026-11-13, carril 07 · B7): the byte size never
  // bounded the WORK of opening a pack — a signed file under the byte
  // cap can still declare millions of rows for the indexers and the
  // facts merge to walk. Row counts are four cheap COUNT(*) reads;
  // above the caps (models/packImport.ts) the pack does not open,
  // however it arrived. A chunks count that cannot even be read means
  // the table the search runs on is not there: not a pack.
  const rowCounts = await packRowCounts(db, formatVersion);
  if (
    !rowCounts ||
    rowCounts.chunks > PACK_MAX_CHUNKS ||
    rowCounts.guides > PACK_MAX_GUIDES ||
    rowCounts.regions > PACK_MAX_REGIONS ||
    rowCounts.facts > PACK_MAX_FACTS
  ) {
    console.warn(`[packs] ${pack.filename} exceeds the row caps or its chunks are unreadable; skipping it`);
    await db.closeAsync().catch(() => {});
    return null;
  }
  const open: OpenPack = {
    db,
    formatVersion,
    modelSha256: String(meta.embeddingModelSha256 ?? ""),
    sizeBytes: size,
    dims: Number(meta.dims) > 0 ? Number(meta.dims) : 384,
    mtime,
    outdated: state === "outdated",
  };
  openPacks.set(pack.id, open);
  // ESC-P3: el techo de abiertos se cobra al abrir.
  await enforcePackOpenCap(pack.id);
  return open;
}

/**
 * Row counts of a pack's content tables. Null only when the chunks
 * count is unreadable; the v2 tables degrade to 0 when unreadable
 * (their readers already tolerate a failed read the same way).
 */
async function packRowCounts(
  db: PackDb,
  formatVersion: number
): Promise<{ chunks: number; guides: number; regions: number; facts: number } | null> {
  const count = async (table: string): Promise<number | null> => {
    const row = await db
      .getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)
      .catch(() => null);
    return row && Number.isFinite(row.n) ? row.n : null;
  };
  const chunks = await count("chunks");
  if (chunks === null) return null;
  if (formatVersion < 2) return { chunks, guides: 0, regions: 0, facts: 0 };
  return {
    chunks,
    guides: (await count("guides")) ?? 0,
    regions: (await count("regions")) ?? 0,
    facts: (await count("facts")) ?? 0,
  };
}

type PackRow = { id: number; title: string; body: string; keys?: string; vec: Uint8Array; rank: number };

export interface PackSearchOptions {
  /** Search settings of the model that embedded the question. */
  profile?: EmbeddingProfile;
  /** That model's catalog SHA-256; packs made with another model are keyword-only. */
  modelSha256?: string | null;
}

/**
 * Lee las filas de vectores de un pack para el buscador exacto. Sin
 * forzar, solo los packs pequeños (el tope de la fuente): la pregunta
 * nunca espera la lectura de un pack grande, y sin índice el grande
 * cae a palabras primero, como la batería firmada manda. Forzado
 * —la preparación en segundo plano de `prepareVectorIndexes`— lee
 * también los grandes: es la generalización de PC del buscador
 * exacto al Vital (la cabecera de `vectorIndex.ts` la asentó como
 * construcción del paso 6 de E5), cobrada contra la medición O-05.2
 * del asiento de ese paso. El tope de apertura de la puerta
 * (PACK_MAX_CHUNKS) ya acota lo que un pack puede declarar, así que
 * la lectura forzada también está acotada.
 */
async function loadExactRows(open: OpenPack, force: boolean): Promise<void> {
  if (open.exactRows !== undefined && !(force && open.exactRows === null)) return;
  try {
    const count = (await open.db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM chunks"))?.n ?? 0;
    if (count > 0 && (force || count <= EXACT_SEARCH_MAX_ROWS)) {
      const raw = await open.db.getAllAsync<{ id: number; vec: Uint8Array }>("SELECT id, vec FROM chunks");
      // OPT-7: la forma plana se construye concatenando los `vec`
      // tal cual salen de la SELECT, conservando su orden de
      // iteración (las funciones de búsqueda desempatan por id, así
      // que el orden ni siquiera es load-bearing aquí) y guardando
      // la longitud de cada fila sin asumir uniformidad: una fila
      // de longitud distinta a la del paquete conserva la suya y
      // puntúa — o cae en el `Number.isFinite` — como con la forma
      // de objetos.
      let total = 0;
      for (const r of raw) total += r.vec.byteLength;
      const bytes = new Int8Array(total);
      const flatBytes = new Uint8Array(bytes.buffer);
      const offsets = new Uint32Array(raw.length);
      const lengths = new Uint32Array(raw.length);
      const ids = new Array<number>(raw.length);
      let at = 0;
      for (let i = 0; i < raw.length; i++) {
        offsets[i] = at;
        lengths[i] = raw[i].vec.byteLength;
        flatBytes.set(raw[i].vec, at);
        at += raw[i].vec.byteLength;
        ids[i] = raw[i].id;
      }
      open.exactRows = { count: raw.length, ids, bytes, offsets, lengths };
      // ESC-P3: el techo de bytes residentes se cobra al
      // cargar, con su escalera de dos escalones.
      enforceVectorCacheCap(open);
    } else {
      open.exactRows = null;
    }
  } catch {
    // Sin lectura: el camino de siempre (palabras primero).
    open.exactRows = null;
  }
}

/**
 * El buscador de un pack: la llamada de siempre (piso, cuántos) y,
 * solo en el buscador exacto, la pasada única de distintividad de
 * OPT-1 (`searchDistinct`). La vía de índice no la implementa: su
 * contrato nativo no puede devolver la banda sin una segunda
 * llamada, así que conserva intacta la composición de dos llamadas.
 */
type PackSearcher = ((floor: number, n: number) => Promise<PackVectorHits | null>) & {
  searchDistinct?: (
    baseFloor: number,
    gap: number,
    n: number,
  ) => Promise<(PackVectorHits & { floor: number }) | null>;
};

/** Exact search over a pack's vectors (no index yet), or null for a big pack not yet prepared. */
async function exactSearcherFor(open: OpenPack, queryVec: Float32Array): Promise<PackSearcher | null> {
  await loadExactRows(open, false);
  const rows = open.exactRows;
  if (!rows || rows.count === 0) return null;
  const searcher: PackSearcher = async (floor, n) => exactVectorSearchFlat(rows, queryVec, floor, n);
  searcher.searchDistinct = async (baseFloor, gap, n) =>
    exactVectorSearchDistinctFlat(rows, queryVec, baseFloor, gap, n);
  return searcher;
}

/** Los candidatos léxicos y semánticos de cada paquete instalado, puntuados como los de la casa. */
export async function searchPacks(
  query: string,
  queryVec: Float32Array | null,
  limit: number,
  options: PackSearchOptions = {}
): Promise<{ lexical: RetrievedChunk[]; semantic: RetrievedChunk[] }> {
  // Adaptación de PC asentada (apertura §6.3): el defecto es el e5
  // del catálogo de PC; en la fuente es el bge, que en PC no es
  // instalable. Ningún consumidor de producción usa el defecto.
  const profile = options.profile ?? MULTILINGUAL_E5_SMALL_PROFILE;
  const modelSha256 = options.modelSha256 ?? REQUIRED_EMBEDDING_SHA256;
  const lexicalQuery = buildLexicalQuery(query);
  const lexical: RetrievedChunk[] = [];
  const semantic: RetrievedChunk[] = [];
  // bge (the original model) keeps the original keyword-first search exactly.
  // Other models (multilingual) need a full vector search: a question in
  // Spanish shares no keywords with an English article.
  const fullVectorSearch = profile.id !== BGE_SMALL_EN_PROFILE.id;
  if (!lexicalQuery && !(fullVectorSearch && queryVec)) return { lexical, semantic };

  for (const pack of await knowledgePacks()) {
    try {
      const open = await openPack(pack);
      if (!open) continue;
      const { db } = open;
      // Same model AND same vector size as the question (a pack that
      // declares another size is never scored against it).
      const vectorsMatch = open.modelSha256 === modelSha256 && (!queryVec || queryVec.length === open.dims);
      const toChunk = (r: { id: number; title: string; body: string; keys?: string }, score: number, matchType: RetrievedChunk["matchType"], termCoverage?: number): RetrievedChunk => ({
        chunkId: packChunkId(pack.id, r.id),
        docId: packDocId(pack.id, r.title),
        title: r.title,
        body: r.body,
        ...(termCoverage !== undefined ? { termCoverage } : {}),
        // 0.1.87: las claves de pregunta del formato v2 viajan con
        // el fragmento: la vía léxica de la elección de la guía las
        // cuenta como texto, igual que la puerta de cobertura de
        // esta búsqueda (sin esto, el mapeo las dejaba en la fila).
        ...(r.keys ? { keys: r.keys } : {}),
        // R-03: provenance for the fusion's personal-corpus reserve.
        sourceKind: "pack" as const,
        score,
        matchType,
      });
      const rows = lexicalQuery
        ? await db.getAllAsync<PackRow>(
            `SELECT c.id, c.title, c.body, ${open.formatVersion >= 2 ? "c.keys," : ""} c.vec, bm25(chunks_fts) AS rank
             FROM chunks_fts f JOIN chunks c ON c.id = f.rowid
             WHERE chunks_fts MATCH ? ORDER BY rank LIMIT ?`,
            [lexicalQuery.match, PACK_CANDIDATES]
          )
        : [];
      if (lexicalQuery) {
        // C-05: presence signals PER PACK, over the gate's output — a
        // pack that does not contain the topic (or the datum type asked
        // for) serves nothing, so the question can reach the honest
        // no-source fall instead of citing a plausible neighbour. Packs
        // are always house corpus: signal B's user exemption never
        // applies here.
        const gated = filterByTermCoverage(rows, lexicalQuery.terms, lexicalQuery.lang);
        const founded = dropUnfoundedCorpus(rows, gated, lexicalQuery.terms, { query });
        // C-02: normalize PER PACK — each pack is its own corpus with
        // its own BM25 scale; normalizing over the union of packs (or
        // not at all) would re-create the cross-scale inversion this
        // normalization exists to cure.
        const packLexical = founded.slice(0, limit).map((r) =>
          toChunk(
            r,
            -r.rank,
            "lexical",
            lexicalQuery.terms.length > 0
              ? countMatchedTerms(r.keys ? `${r.title} ${r.body} ${r.keys}` : `${r.title} ${r.body}`, lexicalQuery.terms) / lexicalQuery.terms.length
              : undefined
          )
        );
        lexical.push(...normalizeCorpusScores(packLexical));
      }
      // F4-2026-10-06: sin queryVec (JSI de embedding ausente) se omite
      // la parte semántica; solo resultados léxicos.
      if (!queryVec || !vectorsMatch) continue;

      if (fullVectorSearch) {
        let floor = packSemanticFloor(profile, query);
        const indexUri = await packIndexIfReady(pack, open.sizeBytes, open.dims);
        // Sin índice todavía (se construye en segundo plano, p. ej. justo tras
        // actualizar el pack): un pack pequeño se recorre entero con el
        // mismo contrato que el índice, en vez de caer a «solo palabras».
        const search: PackSearcher | null = indexUri
          ? (floorArg: number, n: number) => searchPackIndex(indexUri, queryVec, floorArg, n)
          : await exactSearcherFor(open, queryVec);
        if (search) {
          // 0.1.36 distintividad: el fondo (puestos 10–50) sale de una
          // primera búsqueda sin piso; el piso efectivo sube a fondo+gap
          // cuando el mejor no destaca (pregunta sin respuesta en el pack).
          // OPT-1: sobre el buscador exacto, la pasada única
          // (`searchDistinct`) sustituye a las dos llamadas con el
          // mismo resultado al número; la vía de índice, que no trae
          // la propiedad, conserva la composición de dos llamadas.
          let hits: PackVectorHits | null;
          if (profile.packDistinctGap > 0 && search.searchDistinct) {
            const distinct = await search.searchDistinct(floor, profile.packDistinctGap, limit);
            if (distinct) floor = distinct.floor;
            hits = distinct;
          } else {
            if (profile.packDistinctGap > 0) {
              const top = await search(-1, DISTINCT_BG_TO + 1);
              if (top && top.scores.length > 0) {
                floor = distinctFloor(floor, [...top.scores].sort((a, b) => b - a), profile.packDistinctGap);
              }
            }
            hits = await search(floor, limit);
          }
          if (hits && hits.ids.length > 0) {
            // Same margin pruning as the built-in search, over the whole
            // range that passed the floor (gatedMin), not just the top hits.
            const kept = pruneVectorHits(hits, profile.margin);
            const ids = kept.map((h) => h.id);
            const placeholders = ids.map(() => "?").join(",");
            const texts = await db.getAllAsync<{ id: number; title: string; body: string }>(
              `SELECT id, title, body FROM chunks WHERE id IN (${placeholders})`,
              ids
            );
            const byId = new Map(texts.map((t) => [t.id, t]));
            for (const h of kept) {
              const t = byId.get(h.id);
              if (t) semantic.push(toChunk(t, h.score, "semantic"));
            }
          }
          continue;
        }
        // Un pack grande (la Wikipedia) sin índice todavía: palabras primero, abajo.
      }

      const scored = rows.map((r) => toChunk(r, cosineSimilarityInt8(queryVec, r.vec), "semantic"));
      scored.sort((a, b) => b.score - a.score);
      // H1-2026-10-06: umbral más alto para queries de un solo término.
      // "hola" (1 token, fuera del idioma del corpus) puntuaba 0.56 y pasaba
      // el 0.45. Un solo término necesita evidencia más fuerte.
      const threshold = fullVectorSearch
        ? packSemanticFloor(profile, query)
        : (lexicalQuery?.terms.length ?? 0) <= 1
          ? MIN_SEMANTIC_SIMILARITY_SINGLE_TERM
          : MIN_SEMANTIC_SIMILARITY;
      // BUG-2-2026-10-06: poda por margen sobre cosenos crudos.
      const gated = filterByMinScore(scored, threshold);
      semantic.push(...pruneSemanticByMargin(gated, profile.margin).slice(0, limit));
    } catch (e: any) {
      console.warn(`[packs] search failed in ${pack.id}:`, e?.message ?? e);
    }
  }
  return { lexical, semantic };
}

/**
 * Builds, in the background, the full-vector-search index of every installed
 * pack whose vectors match `modelSha256` (multilingual search). Cheap when
 * they already exist. Never throws.
 */
export async function prepareVectorIndexes(
  modelSha256: string | null,
  profile: EmbeddingProfile,
  embeddingLoaded = true,
): Promise<void> {
  if (!modelSha256 || profile.id === BGE_SMALL_EN_PROFILE.id) return;
  // Optimización 2026-11-08 (fase 4): el fondo no mantiene residente
  // el motor de embeddings — el llamador pasa si está cargado y, si
  // ya se descargó por inactividad, la deuda se recoge en el
  // siguiente arranque, como tras cualquier parada (el mismo
  // criterio que run() en reembed.ts). El parámetro mantiene a este
  // módulo fuera del grafo de imports del motor a propósito: la
  // biblioteca de guías importa packs.ts y su cadena no debe
  // alcanzar ningún motor.
  if (!embeddingLoaded) return;
  // Adaptación de PC asentada (apertura §6.3): las guardas M1/M3 de
  // la fuente (nativeGate y nativeSession) no tienen pieza en PC y
  // el índice `.nvi` no se porta: la función conserva su contrato
  // (nunca lanza) y su paseo por los packs, y packIndexIfReady
  // resuelve a no disponible por su propio contrato. El «índice»
  // que en PC sí se prepara es el del buscador exacto (generalización
  // del paso 6 de E5): las filas de cada pack quedan cargadas en
  // segundo plano, para que la vía vectorial completa sirva también
  // a los packs grandes sin que ninguna pregunta espere la lectura.
  try {
    for (const pack of await knowledgePacks()) {
      const open = await openPack(pack).catch(() => null);
      if (!open || open.modelSha256 !== modelSha256) continue;
      await packIndexIfReady(pack, open.sizeBytes, open.dims);
      await loadExactRows(open, true);
    }
  } catch (e) {
    console.warn("[packs] prepareVectorIndexes:", e instanceof Error ? e.message : String(e));
  }
}

/** Verified facts read once per open pack (they never change while it's installed). */
const factsCache = new Map<string, { regions: PackRegion[]; facts: PackFact[] }>();

async function packFacts(packId: string, open: OpenPack): Promise<{ regions: PackRegion[]; facts: PackFact[] }> {
  const cached = factsCache.get(packId);
  if (cached && openPacks.get(packId) === open) return cached;
  const empty = { regions: [], facts: [] };
  if (open.formatVersion < 2) return empty;
  const parse = (json: string): any => {
    try {
      return JSON.parse(json);
    } catch {
      return {};
    }
  };
  const regionRows = await open.db.getAllAsync<{ code: string; names: string; aliases: string; phrases: string }>(
    "SELECT code, names, aliases, phrases FROM regions"
  );
  const factRows = await open.db.getAllAsync<{
    region: string; key: string; value: string; label: string; note: string;
    source_title: string; source_url: string; quote: string; checked: string;
  }>("SELECT region, key, value, label, note, source_title, source_url, quote, checked FROM facts ORDER BY id");
  const out = {
    regions: regionRows.map((r) => {
      const aliases = parse(r.aliases);
      return { code: r.code, names: parse(r.names), phrases: parse(r.phrases), aliases: Array.isArray(aliases) ? aliases.map(String) : [] };
    }),
    facts: factRows.map((f) => ({
      region: f.region, key: f.key, value: f.value, label: parse(f.label), note: parse(f.note),
      sourceTitle: f.source_title, sourceUrl: f.source_url, quote: f.quote, checked: f.checked,
    })),
  };
  factsCache.set(packId, out);
  return out;
}

/**
 * 0.1.55: "what number do I call in X?" answered from the verified facts of
 * the installed packs (source and date cited), or null to follow the normal
 * path. The first pack that covers the country answers. A crisis-line
 * question is answered from the same tables (the `crisis.*` facts) when no
 * emergency number was asked for. Never throws.
 */
export async function answerFromPackFacts(text: string, lang: FactLang): Promise<FactsAnswer | null> {
  try {
    const perPack: Array<{ regions: PackRegion[]; facts: PackFact[] }> = [];
    const packMeta: Array<{ label: string; outdated: boolean }> = [];
    for (const pack of await knowledgePacks()) {
      // M-35/B3 (auditoría 2026-11-13, carril 07): deterministic emergency
      // answers — a number to call, a crisis line — are spoken with the
      // house's authority, so only the signed catalog's packs may be
      // their source. An imported pack's signature proves who published
      // it, not that the house stands behind its emergency numbers; it
      // still serves its guides and its search like any pack. A pack
      // imported under a catalog file name IS the catalog entry here
      // (knowledgePacks presents it as such, bytes pinned), so it keeps
      // the authority its verified bytes earn.
      if (!CATALOG_PACK_IDS.has(pack.id)) continue;
      const open = await openPack(pack).catch(() => null);
      if (!open || open.formatVersion < 2) continue;
      const { regions, facts } = await packFacts(pack.id, open).catch(() => ({ regions: [], facts: [] }));
      const answer = composeFactsAnswer(text, lang, regions, facts) ?? composeCrisisAnswer(text, lang, regions, facts);
      if (answer) return open.outdated ? markOutdated(answer, lang, pack.label) : answer;
      perPack.push({ regions, facts });
      packMeta.push({ label: pack.label, outdated: !!open.outdated });
    }
    // Auditoría completa 2026-10-31 (F1 S-1): la pestaña de
    // Emergencia fusiona los packs (la región es del primer pack
    // que la define y los hechos crisis.* de los demás se suman),
    // pero el chat componía pack a pack: una línea de crisis cuyo
    // hecho vive en un pack que no define esa región se veía en la
    // pestaña y el chat no la podía responder. Con los datos de
    // hoy no pasa (el pack de Crisis define sus 14 regiones y sus
    // 14 líneas), pero la divergencia es estructural: si ningún
    // pack responde solo, se compone la respuesta de crisis sobre
    // el conjunto fusionado, con la misma regla que la pestaña.
    if (perPack.length > 1) {
      const fallback = composeMergedCrisisAnswer(text, lang, perPack);
      if (fallback) {
        const meta = packMeta[fallback.ownerIndex];
        return meta?.outdated ? markOutdated(fallback.answer, lang, meta.label) : fallback.answer;
      }
    }
  } catch (e) {
    console.warn("[packs] answerFromPackFacts:", e instanceof Error ? e.message : String(e));
  }
  return null;
}

/**
 * 0.1.55: every verified fact of the installed catalog v2 packs, for the
 * Emergency tab (M-35/B3: imported packs are not a facts source — see
 * answerFromPackFacts). A country covered by two packs keeps the first
 * pack's numbers (the catalog order), so one screen never mixes two
 * sources; the merge rule itself (and its one exception, the `crisis.*`
 * family) lives in packFacts.ts › mergePackFacts. Never throws.
 */
export async function loadAllPackFacts(): Promise<{ regions: PackRegion[]; facts: PackFact[]; outdatedPacks: string[] }> {
  const perPack: Array<{ regions: PackRegion[]; facts: PackFact[] }> = [];
  /** Parallel to perPack: label and outdated flag of each pack read. */
  const packMeta: Array<{ label: string; outdated: boolean }> = [];
  try {
    for (const pack of await knowledgePacks()) {
      // M-35/B3: the Emergency tab shows the same deterministic facts
      // the chat answers from — catalog packs only, as in
      // answerFromPackFacts (see its note).
      if (!CATALOG_PACK_IDS.has(pack.id)) continue;
      const open = await openPack(pack).catch(() => null);
      if (!open || open.formatVersion < 2) continue;
      const data = await packFacts(pack.id, open).catch(() => ({ regions: [] as PackRegion[], facts: [] as PackFact[] }));
      perPack.push(data);
      packMeta.push({ label: pack.label, outdated: !!open.outdated });
    }
  } catch (e) {
    console.warn("[packs] loadAllPackFacts:", e instanceof Error ? e.message : String(e));
  }
  const merged = mergePackFacts(perPack);
  // 0.1.57: labels of the packs used here (owners of at least one region)
  // that have a newer version to download.
  const owners = new Set(merged.regionOwner);
  const outdatedPacks = packMeta.filter((m, i) => m.outdated && owners.has(i)).map((m) => m.label);
  return { regions: merged.regions, facts: merged.facts, outdatedPacks };
}

/**
 * 0.1.57: names of the countries the installed packs have checked numbers for,
 * sorted in the language — for the fixed "I won't guess" answer, whose own
 * list only has the 8 countries of the built-in table. Empty without packs.
 */
export async function packCountryNames(lang: FactLang): Promise<string[]> {
  const { regions, facts } = await loadAllPackFacts();
  return emergencyRegions(lang, regions, facts).map((r) => r.name);
}
