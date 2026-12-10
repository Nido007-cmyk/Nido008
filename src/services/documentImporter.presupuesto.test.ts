/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * documentImporter.presupuesto.test.ts — la batería de la
 * ronda 15 para H-2 (caza post-E12 15): la pasada de
 * presupuesto que corre tras una importación ya no descarta
 * su resultado en silencio. Las colecciones que expulsa para
 * hacer sitio llegan nombradas en el resultado de la
 * importación (`evictedNames`), en el orden en que la
 * expulsión las retiró; y bajo presupuesto, el silencio es
 * el bueno: ninguna expulsión y ninguna fila tocada.
 *
 * Las dos colecciones sembradas llevan su `sizeBytes`
 * GUARDADO (30 MB cada una): la estadística del presupuesto
 * suma lo guardado, así que la escena no necesita 60 MB de
 * trozos reales. Se marcan completas por SQL tras sembrar:
 * representan colecciones asentadas de la persona, no una
 * importación en vuelo (la marca de H-1 manda sobre su
 * siembra, como la migración manda sobre lo heredado).
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("../rag/embed.js", () => ({
  embeddingEngine: {
    embedPassageTagged: async () => ({
      vector: new Float32Array([0.1, 0.2, 0.3]),
      modelSha256: null,
    }),
  },
}));

import { importDocuments, type PickedDocumentFile } from "./documentImporter.js";
import {
  createCustomCollection,
  getDb,
  listCustomCollections,
  resetDatabase,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
} from "../rag/db.js";
import { fixtureDekProvider } from "../rag/dbTestHarness.js";

let dir = "";
let seq = 0;

function write(name: string, content: string): PickedDocumentFile {
  const path = join(dir, `${seq++}-${name}`);
  writeFileSync(path, content);
  return { uri: path, name, size: null };
}

const MB = 1024 * 1024;

async function seedSettled(id: string, name: string, sizeBytes: number, lastAccessed: number): Promise<void> {
  await createCustomCollection({
    id,
    name,
    sourceFilename: null,
    docCount: 1,
    chunkCount: 10,
    sizeBytes,
  });
  const db = await getDb();
  await db.runAsync(`UPDATE custom_collections SET last_accessed = ? WHERE id = ?`, [lastAccessed, id]);
  // La siembra representa una colección asentada: la marca de
  // completitud queda en su estado de asentada (antes de la
  // cura la columna no existe y esta línea es la que hace
  // nacer rojo el caso R, como manda su defecto).
  await db.runAsync(`UPDATE custom_collections SET import_complete = 1 WHERE id = ?`, [id]);
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-r15-presupuesto-"));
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

describe("H-2 · la expulsión del presupuesto se nombra (ronda 15)", () => {
  it("la expulsión nombrada: la pasada retira la más vieja por acceso y el resultado la trae por su nombre", async () => {
    await seedSettled("custom-vieja", "Vieja", 30 * MB, 1);
    await seedSettled("custom-nueva", "Nueva", 30 * MB, 2);
    const result = await importDocuments([write("pequeno.txt", "documento pequeno que entra")], "Pequeña");
    // 30 + 30 + la pequeña pasa de los 50 MB del presupuesto:
    // la expulsión se lleva la de acceso más antiguo y el
    // resultado la nombra; la otra asentada queda.
    expect(result.evictedNames).toEqual(["Vieja"]);
    const ids = (await listCustomCollections()).map((c) => c.id);
    expect(ids).not.toContain("custom-vieja");
    expect(ids).toContain("custom-nueva");
    expect(ids).toContain(result.id);
  }, 60_000);

  it("el silencio bueno: bajo presupuesto no hay expulsión nombrada ni fila tocada", async () => {
    const result = await importDocuments([write("solo.txt", "documento breve y solo")], "Sola");
    expect((result as { evictedNames?: string[] }).evictedNames ?? []).toEqual([]);
    const collections = await listCustomCollections();
    expect(collections.map((c) => c.id)).toEqual([result.id]);
  }, 60_000);
});
