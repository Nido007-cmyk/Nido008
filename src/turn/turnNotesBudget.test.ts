/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 16 (H-2 de la caza post-E12 16) · la guarda del
 * presupuesto de notas del turno. La cura quita el tope de
 * 50 de la superficie de gestión (el canal de la vista de
 * Memoria sirve las notas y los recordatorios enteros),
 * pero el presupuesto del turno NO se mueve: los
 * listadores de `productionTurnDeps` son la silla que
 * compone el contexto y su 50 es de presupuesto, declarado
 * en el llamador. Este caso lo cobra sobre la silla real
 * con el almacén real sembrado por encima del tope: 51
 * notas dentro, 50 títulos y 50 notas llenas fuera. Si se
 * cobrara sobre un doble, el 50 que se guarda no sería el
 * del llamador real.
 *
 * El arnés es el de la batería de persistencia de la
 * memoria (H-01): base cifrada real en un directorio
 * temporal, módulos reimportados por encarnación.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    hasEmbeddedChatTemplate: () => true,
    countTokens: (text: string) => Math.max(1, Math.ceil(text.length / 4)),
    get isLoaded() {
      return false;
    },
    getModelInfo: () => null,
    get lastPromptSent() {
      return null;
    },
    load: async () => undefined,
    stop: () => undefined,
    generate: async () => "",
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => null,
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: async () => [],
  assemblePrompt: (q: string) => q,
}));

vi.mock("../rag/semanticContext.js", () => ({
  buildJudgeSemanticContext: async () => null,
}));

type Store = typeof import("../agent/memory/memoryStore.js");
type Dbm = typeof import("../security/databaseManager.js");
type AppStore = typeof import("../security/appStore.js");
type Pipeline = typeof import("./turnPipeline.js");
import type { TurnDeps } from "./turnPipeline.js";

let dir: string;
const KEY = randomBytes(32);
let store: Store;
let dbm: Dbm;
let appStore: AppStore;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "nido-r16-presupuesto-"));
  vi.resetModules();
  appStore = await import("../security/appStore.js");
  dbm = await import("../security/databaseManager.js");
  appStore.setAppStoreDir(dir);
  appStore.setAppStoreDekProvider(() => Buffer.from(KEY));
  store = await import("../agent/memory/memoryStore.js");
});

afterEach(async () => {
  await dbm.closeDatabase();
  appStore.setAppStoreDekProvider(null);
  appStore.setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("Ronda 16 · el presupuesto de notas del turno no se mueve (H-2)", () => {
  it("con 51 notas en el almacén real, los deps de producción sirven 50 títulos y 50 notas llenas", async () => {
    for (let i = 1; i <= 51; i++) {
      await store.saveNote({ title: `Nota de presupuesto ${i}`, body: `Cuerpo de la nota ${i}` });
    }
    const pipeline: Pipeline = await import("./turnPipeline.js");
    const deps = await pipeline.productionTurnDeps({
      handlers: {} as TurnDeps["handlers"],
      packFacts: async () => ({ regions: [], facts: [] }),
    });
    expect(await deps.listNoteTitles!()).toHaveLength(50);
    expect(await deps.listNotesFull!()).toHaveLength(50);
  }, 120_000);
});
