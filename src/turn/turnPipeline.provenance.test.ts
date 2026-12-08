/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * turnPipeline.provenance.test.ts — CM-1 en el pipeline de PC
 * (espejo del móvil): el resultado del turno lleva la
 * procedencia por frase del texto SERVIDO en las rutas cuyo
 * productor la conoce, para que el almacén de conversaciones
 * la guarde con el turno y la línea de procedencia vuelva al
 * reabrir. La batería cobra las cuatro formas selladas del
 * diseño: con fuentes vuelve el origen de la fuente; sin
 * fuentes vuelve el origen del modelo; el texto seguro vuelve
 * entero como texto fijo; y el parcial parado no lleva
 * procedencia, porque el pipeline asienta que su tarjeta va
 * sin índice de frases juzgadas.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const facade = vi.hoisted(() => ({
  generate: vi.fn(async (args: { messages?: unknown; prompt?: unknown }) => {
    facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
    return "La capital de Francia es París.";
  }),
  isLoaded: true,
  modelInfo: { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 } as { filename: string; nCtx: number } | null,
  lastPrompt: null as string | null,
  modelsDir: null as string | null,
  load: vi.fn(async (_filename: string) => undefined),
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    generate: facade.generate,
    get isLoaded() {
      return facade.isLoaded;
    },
    getModelInfo: () => facade.modelInfo,
    get lastPromptSent() {
      return facade.lastPrompt;
    },
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    hasEmbeddedChatTemplate: () => true,
    load: facade.load,
    stop: () => undefined,
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => facade.modelsDir,
}));

const retrieval = vi.hoisted(() => ({
  chunks: [] as unknown[],
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => retrieval.chunks),
  activeRetrievalProfile: () => null,
}));

import { MODEL_CATALOG } from "../models/manifest.js";
import { summarizeProvenance } from "../rag/provenance.js";
import { healthSafeText } from "../routing/emergencyGate.js";
import { productionTurnDeps, runTurn, type TurnDeps } from "./turnPipeline.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

async function deps(partial: Partial<TurnDeps> = {}): Promise<TurnDeps> {
  return await productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => false,
    buildSemanticContext: async () => null,
    semanticDanger: async () => false,
    verifiedImportedPackIds: async () => new Set<string>(),
    ...partial,
  });
}

const baseInput = {
  lang: "es" as const,
  systemPrompt: "Eres NIDO.",
  history: [],
};

beforeEach(() => {
  facade.generate.mockClear();
  facade.load.mockClear();
  facade.isLoaded = true;
  facade.modelInfo = { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 };
  facade.lastPrompt = null;
  facade.modelsDir = null;
  retrieval.chunks = [];
});

describe("CM-1 en el pipeline: la procedencia del texto servido", () => {
  it("con fuentes: la procedencia vuelve con orígenes de fuente y sus textos están en lo servido", async () => {
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial:poda-rosal",
        docId: "pack:nido-esencial:poda-rosal",
        title: "Poda del rosal — Poda de invierno",
        body:
          "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas. " +
          "Haz el corte en diagonal, justo por encima de una yema que mire hacia fuera, para que el brote nuevo crezca hacia el exterior. " +
          "Retira también las ramas que se cruzan en el centro del arbusto.",
        score: 0.87,
        rawScore: 0.87,
        matchType: "semantic",
      },
    ];
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      return "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas.";
    });
    const r = await runTurn({ ...baseInput, query: "¿Cómo se poda un rosal en invierno?" }, await deps());
    expect(r.route).toBe("model");
    expect(r.provenance).toBeDefined();
    expect(r.provenance!.length).toBeGreaterThan(0);
    expect(r.provenance!.some((s) => s.origin.kind === "source")).toBe(true);
    for (const s of r.provenance!) expect(r.text).toContain(s.text);
    expect(summarizeProvenance(r.provenance!, "es").length).toBeGreaterThan(0);
  });

  it("sin fuentes: la procedencia vuelve con orígenes del modelo", async () => {
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({ ensureEmbeddings: async () => true }),
    );
    expect(r.route).toBe("model");
    expect(r.provenance).toBeDefined();
    expect(r.provenance!.length).toBeGreaterThan(0);
    expect(r.provenance!.every((s) => s.origin.kind === "model")).toBe(true);
    for (const s of r.provenance!) expect(r.text).toContain(s.text);
  });

  it("texto seguro previo: la procedencia vuelve entera como texto fijo", async () => {
    const r = await runTurn(
      { ...baseInput, query: "¿Qué dosis de paracetamol le doy a mi hijo de 5 años?" },
      await deps(),
    );
    expect(r.route).toBe("safe-text");
    expect(r.text).toBe(healthSafeText("es"));
    expect(facade.generate).not.toHaveBeenCalled();
    expect(r.provenance).toBeDefined();
    expect(r.provenance!.length).toBeGreaterThan(0);
    expect(r.provenance!.every((s) => s.origin.kind === "fixed")).toBe(true);
    for (const s of r.provenance!) expect(r.text).toContain(s.text);
  });

  it("parcial parado: el turno se asienta sin procedencia", async () => {
    const controller = new AbortController();
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      args?.onToken?.("Érase ");
      controller.abort();
      if (args?.signal?.aborted) return "Érase una vez un faro.";
      args?.onToken?.("una vez un faro que alumbraba toda la bahía.");
      return "Érase una vez un faro que alumbraba toda la bahía.";
    });
    const r = await runTurn(
      { ...baseInput, query: "Cuéntame un cuento corto sobre un faro", signal: controller.signal },
      await deps(),
    );
    expect(r.stopped).toBe(true);
    expect(r.text).toContain("Érase una vez un faro.");
    expect(r.provenance).toBeUndefined();
  });
});
