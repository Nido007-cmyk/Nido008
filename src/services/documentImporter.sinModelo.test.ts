/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * documentImporter.sinModelo.test.ts — la batería de la
 * tanda A-U4 (el hallazgo ALTA de la auditoría de usuario:
 * importar documentos no funciona en una instalación real).
 * En una instalación limpia el GGUF de embeddings nunca
 * llega a disco, el motor lanza «model not loaded» en cada
 * trozo y el importador — el único consumidor que no
 * recibió la regla de fase 4 que la búsqueda ya trae —
 * relanza el error: la importación entera muere, la
 * colección recién nacida se borra y la letra de salida
 * culpa al archivo de la persona.
 *
 * La forma D que esta batería cobra, en su pieza 1: el
 * catch por trozo degrada con la regex gemela de
 * retrieve.ts (ante «native embedding unavailable» O
 * «model not loaded») y sigue relanzando cualquier otro
 * error; y el hecho de la degradación por el modelo
 * ausente nace como propiedad de la colección
 * (`searchPending` en ImportedCollection), solo en esa
 * rama: la vía «native unavailable» es propiedad del
 * build, no un fichero que la persona pueda descargar,
 * y no levanta el hecho.
 *
 * El motor va en doble por su costura de la familia
 * (vi.mock de ../rag/embed.js, como en dedupe); la base
 * y los ficheros son reales, como en la familia.
 *
 * Nacimiento esperado: casos 1, 2 y 3 rojos (la muerte,
 * el hecho que no existe, la muerte a mitad de lote);
 * el caso 4 VERDE por diseño — es la guarda contra la
 * degradación que se come errores de verdad, y si la
 * cura la rompe es el primer rojo que detiene la tanda.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const engineScript = vi.hoisted(() => ({
  mode: "ok" as "ok" | "not-loaded" | "native" | "first-ok-then-not-loaded" | "disk-full",
  calls: 0,
}));

vi.mock("../rag/embed.js", () => ({
  embeddingEngine: {
    embedPassageTagged: async () => {
      engineScript.calls += 1;
      switch (engineScript.mode) {
        case "not-loaded":
          throw new Error("EmbeddingEngine: model not loaded");
        case "native":
          throw new Error("EmbeddingEngine: native embedding unavailable in this build");
        case "first-ok-then-not-loaded":
          if (engineScript.calls > 1) throw new Error("EmbeddingEngine: model not loaded");
          return { vector: new Float32Array([0.1, 0.2, 0.3]), modelSha256: null };
        case "disk-full":
          throw new Error("disk full");
        default:
          return { vector: new Float32Array([0.1, 0.2, 0.3]), modelSha256: null };
      }
    },
  },
}));

import {
  importDocuments,
  maxCharsForChunks,
  type PickedDocumentFile,
} from "./documentImporter.js";
import {
  countChunkVectors,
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

/** Texto legible con cifras, de un solo trozo. */
const CORTO =
  "Nota de la caldera: la presión de trabajo es de 3,5 bar y la " +
  "temperatura máxima del circuito es de 82 grados. La revisión " +
  "anual quedó fijada para el 14 de marzo.";

/** Texto largo: trocea en al menos tres trozos. */
function largo(): string {
  const frase =
    "El manual de la caldera indica que la presión de trabajo es de 3,5 bar, " +
    "que la temperatura máxima del circuito es de 82 grados y que la válvula " +
    "de seguridad se abre a 4 bar. ";
  let out = "";
  while (out.length <= maxCharsForChunks(3)) out += frase;
  return out;
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-e6-sinmodelo-"));
  setKnowledgeDbDir(join(dir, "db"));
  setKnowledgeDbDekProvider(fixtureDekProvider);
});
beforeEach(async () => {
  await resetDatabase();
  engineScript.mode = "ok";
  engineScript.calls = 0;
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("A-U4 · el importador sin el modelo de búsqueda (forma D, pieza 1)", () => {
  it("caso 1 · «model not loaded» en cada trozo: la importación entera entra en FTS, sin vectores, y el hecho nace", async () => {
    engineScript.mode = "not-loaded";
    const r = await importDocuments([write("carta.txt", CORTO)], "carta");
    // La colección vive y el resultado porta el hecho con
    // su nombre: la degradación fue por el modelo ausente,
    // un fichero que la persona sí puede descargar.
    expect(r.searchPending).toBe(true);
    const collections = await listCustomCollections();
    expect(collections).toHaveLength(1);
    expect(collections[0].id).toBe(r.id);
    // Todos los trozos están (la búsqueda léxica los sirve
    // desde el primer minuto) y ninguno trae vector.
    const counts = await countChunkVectors();
    expect(counts.chunks).toBeGreaterThan(0);
    expect(counts.chunks).toBe(r.chunkCount);
    expect(counts.withVector).toBe(0);
  });

  it("caso 2 · «native embedding unavailable»: entra entera en FTS como hoy y el hecho NO nace", async () => {
    engineScript.mode = "native";
    const r = await importDocuments([write("carta.txt", CORTO)], "carta");
    // La vía del build degrada igual que siempre, pero el
    // hecho queda en falso: no hay fichero descargable
    // que lo remedie y la letra de la pieza 3 no puede
    // prometer el remedio de Modelos por esta causa.
    expect(r.searchPending).toBe(false);
    const counts = await countChunkVectors();
    expect(counts.chunks).toBe(r.chunkCount);
    expect(counts.withVector).toBe(0);
  });

  it("caso 3 · el motor incrusta el primer trozo y lanza «model not loaded» después: no muere a mitad de lote", async () => {
    engineScript.mode = "first-ok-then-not-loaded";
    const r = await importDocuments([write("manual.txt", largo())], "manual");
    expect(r.searchPending).toBe(true);
    const counts = await countChunkVectors();
    // El lote entero entró: el primer trozo con su vector
    // y los restantes sin él, ninguno perdido por el camino.
    expect(counts.chunks).toBe(r.chunkCount);
    expect(counts.chunks).toBeGreaterThan(1);
    expect(counts.withVector).toBe(1);
  });

  it("caso 4 · un error de otra familia («disk full») sigue matando la importación y la colección se borra (guarda)", async () => {
    engineScript.mode = "disk-full";
    await expect(importDocuments([write("carta.txt", CORTO)], "carta")).rejects.toThrow(
      "disk full",
    );
    // La degradación no se come errores de verdad: la
    // colección recién nacida se borra, como hoy.
    expect(await listCustomCollections()).toHaveLength(0);
    const counts = await countChunkVectors();
    expect(counts.chunks).toBe(0);
  });
});
