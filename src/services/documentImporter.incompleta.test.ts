/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * documentImporter.incompleta.test.ts — la batería de la
 * ronda 15 para H-1 (caza post-E12 15): la colección que una
 * importación muerta dejó a medias no se sirve, no se lista,
 * no se huella y no cuenta como documento de la persona; el
 * resolvedor la retira entera al desbloquear y en la cabeza
 * de cada importación, antes de que el registro de huellas
 * pueda coser su prefijo. El estado se siembra con las
 * funciones de db.ts (la fila que nace marcada y un prefijo
 * de trozos insertado): es la ventana (a) de la caza
 * construida a mano, sin matar ningún proceso.
 *
 * El motor de embeddings es el doble de vectores constantes
 * de la batería del paso 5: lo que se juzga es la marca, sus
 * puertas y el resolvedor, no la calidad semántica.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("../rag/embed.js", () => {
  const vector = () => {
    const v = new Float32Array(384).fill(1);
    const norm = Math.hypot(...v);
    return v.map((x) => x / norm);
  };
  return {
    embeddingEngine: {
      get loadedModelSha256() {
        return null;
      },
      embedPassage: async () => vector(),
      embedPassageTagged: async () => ({ vector: vector(), modelSha256: null }),
      embedQueryTagged: async () => ({ vector: vector(), modelSha256: null }),
    },
  };
});

import { importDocuments, type PickedDocumentFile } from "./documentImporter.js";
import { chunkText, CHUNK_CHARS, OVERLAP_CHARS } from "./pageChunker.js";
import { retrieve } from "../rag/retrieve.js";
import { getDocStoreStats } from "../rag/docStorageBudget.js";
import { researchScopeCounts } from "./researchPlan.js";
import { listLibraryCollections } from "./libraryDocs.js";
import * as dbAll from "../rag/db.js";
import {
  createCustomCollection,
  insertChunkWithoutEmbedding,
  listAllCollectionDocFingerprints,
  listCollectionChunks,
  listCustomCollections,
  resetDatabase,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
} from "../rag/db.js";
import { fixtureDekProvider } from "../rag/dbTestHarness.js";

/**
 * El resolvedor, leído del módulo con tolerancia a su
 * ausencia: antes de la cura no existe, y los casos que lo
 * nombran nacen rojos por su ausencia, no por un fallo de
 * fichero entero.
 */
type ResolverFn = (opts?: {
  excludeCollectionIds?: readonly string[];
  lifecycleEpoch?: number;
}) => Promise<number>;
const resolverOf = (): ResolverFn => {
  const fn = (dbAll as unknown as Record<string, unknown>)["deleteIncompleteCollections"];
  if (typeof fn !== "function") throw new Error("deleteIncompleteCollections aún no existe");
  return fn as ResolverFn;
};

let dir = "";
let seq = 0;

function write(name: string, content: string): PickedDocumentFile {
  const path = join(dir, `${seq++}-${name}`);
  writeFileSync(path, content);
  return { uri: path, name, size: null };
}

/** Un cuerpo de `chunks` trozos exactos, por la aritmética del troceador. */
function bodyOfChunks(chunks: number): string {
  const unit =
    "La presion de la caldera se revisa cada primavera con el tecnico de siempre y queda anotada en el parte firmado. ";
  const len = CHUNK_CHARS + (chunks - 1) * (CHUNK_CHARS - OVERLAP_CHARS);
  let body = "";
  while (body.length < len) body += unit;
  return body.slice(0, len);
}

/** La marca de completitud tal como se lee hoy (antes de la cura no existe: undefined no es «incompleta»). */
const markOf = (c: { importComplete?: boolean }): boolean | undefined => c.importComplete;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-r15-incompleta-"));
  setKnowledgeDbDir(join(dir, "db"));
  setKnowledgeDbDekProvider(fixtureDekProvider);
});
beforeEach(async () => {
  await resetDatabase();
});
afterAll(async () => {
  await resetDatabase();
  setKnowledgeDbDekProvider(null);
  setKnowledgeDbDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-1 · la marca de incompleta y su resolvedor (ronda 15)", () => {
  it("la resolución: la mitad sembrada se retira entera y el conteo de «tus documentos» ya la excluía por la puerta", async () => {
    const body = bodyOfChunks(3);
    const created = await importDocuments([write("entero.txt", body)], "Entero");
    expect((await researchScopeCounts()).documents).toBe(1);

    // La muerte simulada: la colección queda marcada a medias
    // con su cuerpo dentro (la vuelta de la marca nunca corrió).
    const db = await dbAll.getDb();
    await db.runAsync(`UPDATE custom_collections SET import_complete = 0 WHERE id = ?`, [created.id]);

    // La puerta manda antes que el resolvedor: el documento
    // parcial no cuenta como documento de la persona.
    expect((await researchScopeCounts()).documents).toBe(0);

    const removed = await resolverOf()();
    expect(removed).toBe(1);
    expect((await listCustomCollections()).map((c) => c.id)).not.toContain(created.id);
    expect(await listCollectionChunks(created.id)).toEqual([]);
    expect((await getDocStoreStats()).collectionCount).toBe(0);
  }, 60_000);

  it("la huella no se envenena: importar el fichero entero tras su mitad entra como nuevo, sin aviso ni huella del prefijo", async () => {
    const full = bodyOfChunks(10);
    const pieces = chunkText(full);
    expect(pieces).toHaveLength(10);
    // La mitad: la fila nacida (marcada tras la cura) y los
    // nueve primeros trozos del documento, sin huellas — el
    // cuerpo parcial de una importación muerta en el bucle.
    const halfId = "custom-mitad";
    await createCustomCollection({
      id: halfId,
      name: "Mitad",
      sourceFilename: "entero.txt",
      docCount: 1,
      chunkCount: 9,
      sizeBytes: 0,
    });
    for (let i = 0; i < 9; i++) {
      await insertChunkWithoutEmbedding({
        chunkId: `${halfId}-doc0-entero-c${i}`,
        docId: `${halfId}-doc0-entero`,
        title: "entero",
        body: pieces[i],
        source: "entero.txt",
        collectionId: halfId,
      });
    }

    const result = await importDocuments([write("entero.txt", full)], "Entero");
    expect(result.duplicateImport ?? false).toBe(false);
    expect(result.importWarnings).toEqual([]);
    // La mitad ya no está: el resolvedor de la cabeza la retiró
    // antes de que el registro pudiera huellar su prefijo.
    expect((await listCustomCollections()).map((c) => c.id)).not.toContain(halfId);
    const rows = await listAllCollectionDocFingerprints();
    expect(rows.some((r) => r.collectionId === halfId)).toBe(false);
    expect(rows.some((r) => r.collectionId === result.id)).toBe(true);
  }, 60_000);

  it("la exclusión en vuelo: con su id excluido, la pasada del resolvedor no toca la mitad", async () => {
    const halfId = "custom-en-vuelo";
    await createCustomCollection({
      id: halfId,
      name: "En vuelo",
      sourceFilename: "vivo.txt",
      docCount: 1,
      chunkCount: 1,
      sizeBytes: 0,
    });
    await insertChunkWithoutEmbedding({
      chunkId: `${halfId}-doc0-vivo-c0`,
      docId: `${halfId}-doc0-vivo`,
      title: "vivo",
      body: "trozo de una importación que aún corre",
      source: "vivo.txt",
      collectionId: halfId,
    });
    const removed = await resolverOf()({ excludeCollectionIds: [halfId] });
    expect(removed).toBe(0);
    expect((await listCustomCollections()).map((c) => c.id)).toContain(halfId);
    expect(await listCollectionChunks(halfId)).toHaveLength(1);
  }, 60_000);

  it("la importación sana: completa, sirve por los dos brazos, se lista en la Biblioteca y sobrevive al resolvedor con sus conteos", async () => {
    const body = bodyOfChunks(3);
    const created = await importDocuments([write("sano.txt", body)], "Sano");
    expect(markOf(created)).not.toBe(false);
    expect(created.chunkCount).toBe(3);

    const hits = await retrieve("¿Que presion lleva la caldera segun la revision de primavera?", 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.collectionId === created.id)).toBe(true);

    const { rows } = await listLibraryCollections();
    expect(rows.map((r) => r.id)).toContain(created.id);

    // El resolvedor corre (su silla de la cabeza, ejercida por
    // una segunda importación) y la sana queda intacta.
    await importDocuments([write("otro.txt", "Otro documento breve y completo.")], "Otro");
    const after = (await listCustomCollections()).find((c) => c.id === created.id);
    expect(after).toBeDefined();
    expect(after?.chunkCount).toBe(3);
    expect(after?.docCount).toBe(1);
  }, 60_000);

  it("la desactivada completa: sobrevive al resolvedor sin tocar; la marca no se confunde con el interruptor de la persona", async () => {
    const created = await importDocuments(
      [write("propia.txt", "Documento que la persona desactiva a sabiendas.")],
      "Propia",
    );
    await dbAll.setCustomCollectionActive(created.id, false);
    // La pasada del resolvedor, por su silla de la cabeza de
    // una importación posterior: la completa desactivada no
    // es una importación muerta y no se retira.
    await importDocuments([write("despues.txt", "El documento que llega después.")], "Después");
    const after = (await listCustomCollections()).find((c) => c.id === created.id);
    expect(after).toBeDefined();
    expect(after?.active).toBe(false);
    expect(after ? markOf(after) : undefined).not.toBe(false);
  }, 60_000);
});
