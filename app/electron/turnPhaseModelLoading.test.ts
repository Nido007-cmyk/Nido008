/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * ARRANQUE-1b + E-EST-9 (repetición 2 del barrido pre-E12;
 * ESTUDIO-ARRANQUE-PC §3 y E-EST §E-EST-9): la fase
 * «cargando el modelo» del turno, y la fila del gestor que
 * la comparte. Hoy el tipo de fase solo conoce «searching»
 * y toda carga fría — la del LLM en el ejecutor, la del e5
 * en el ayudante del pipeline — cae en el «escribiendo» del
 * renderizador: la cara miente mientras espera. La batería
 * corre el turno entero sobre el arnés de la familia del
 * pipeline (la fachada del motor y la recuperación en
 * dobles) y cobra las dos ventanas por separado, la guarda
 * de turno caliente, y el contrato de la vista (la rama del
 * renderizador, la clave en los tres locales con su letra,
 * y la fila del gestor durante la carga).
 *
 * Nacimientos predichos por la prep: las dos ventanas y el
 * contrato en rojo; la guarda caliente en verde.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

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

vi.mock("../../src/inference/LlamaEngine.js", () => ({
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

vi.mock("../../src/rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => retrieval.chunks),
  activeRetrievalProfile: () => null,
}));

import { MODEL_CATALOG } from "../../src/models/manifest.js";
import { productionTurnDeps, runTurn, type TurnDeps } from "../../src/turn/turnPipeline.js";
import { readAppSource } from "../src/App/appSource.testkit.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

// La sonda de residencia de embeddings entra en los deps
// por el parcial: antes de la cura el tipo no la conoce y
// el traspaso va sin chequeo de exceso; con la cura es un
// campo más de TurnDeps y el parcial lo trae igual.
type DepsPartial = Partial<TurnDeps> & { embeddingsResident?: () => boolean };

async function deps(partial: DepsPartial = {}): Promise<TurnDeps> {
  return await productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => true,
    buildSemanticContext: async () => null,
    semanticDanger: async () => false,
    verifiedImportedPackIds: async () => new Set<string>(),
    ...partial,
  } as Partial<TurnDeps>);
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

describe("ARRANQUE-1b · la fase «cargando el modelo»", () => {
  it("(a) la ventana del LLM: con el motor frío, «model-loading» llega antes del primer token", async () => {
    facade.isLoaded = false;
    facade.modelInfo = null;
    // El doble emite sus piezas por el onToken que el
    // ejecutor le entrega, como el contrato real del motor
    // (la forma del caso C-4 de la familia del pipeline).
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      args?.onToken?.("La capital ");
      args?.onToken?.("de Francia es París.");
      return "La capital de Francia es París.";
    });
    const events: string[] = [];
    const r = await runTurn(
      {
        ...baseInput,
        query: "¿Cuál es la capital de Francia?",
        onPhase: (phase: string) => {
          events.push(`phase:${phase}`);
        },
        onToken: () => {
          events.push("token");
        },
      },
      // La ventana de embeddings queda residente a propósito:
      // esta pierna cobra solo la del LLM.
      await deps({ embeddingsResident: () => true }),
    );
    expect(r.route).toBe("model");
    expect(facade.load).toHaveBeenCalled();
    expect(events).toContain("phase:model-loading");
    expect(events.indexOf("phase:model-loading")).toBeLessThan(events.indexOf("token"));
  });

  it("(b) la ventana del e5: sin residencia al entrar en la garantía, la fase se emite", async () => {
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial:riego-tomates",
        docId: "pack:nido-esencial:riego-tomates",
        title: "Riego de tomates — Cada cuánto regar",
        body:
          "Los tomates necesitan un riego profundo dos veces por semana durante el verano. " +
          "Riega siempre al pie de la planta, temprano por la mañana.",
        score: 0.91,
        rawScore: 0.91,
        matchType: "semantic",
      },
    ];
    const phases: string[] = [];
    const r = await runTurn(
      {
        ...baseInput,
        query: "¿Cada cuánto riego los tomates?",
        onPhase: (phase: string) => {
          phases.push(phase);
        },
      },
      await deps({ embeddingsResident: () => false, ensureEmbeddings: async () => true }),
    );
    expect(r.route).toBe("model");
    expect(phases).toContain("model-loading");
  });

  it("(c) la guarda caliente: con los dos motores residentes, ninguna ventana emite la fase", async () => {
    const phases: string[] = [];
    const r = await runTurn(
      {
        ...baseInput,
        query: "¿Cuál es la capital de Francia?",
        onPhase: (phase: string) => {
          phases.push(phase);
        },
      },
      await deps({ embeddingsResident: () => true }),
    );
    expect(r.route).toBe("model");
    expect(phases).not.toContain("model-loading");
    expect(phases).toContain("searching");
  });

  it("(d) el contrato de la vista: la rama del renderizador, la clave ×3 con su letra y la fila del gestor (E-EST-9)", () => {
    const app = readAppSource();
    // La rama que pinta la fase nueva con su clave propia,
    // en vez de caer en el «escribiendo» de hoy.
    expect(app).toContain('p.phase === "model-loading"');
    expect(app).toContain('setPhase("phaseModelLoading")');
    // E-EST-9: mientras la carga del gestor corre, la fila
    // pinta su letra de carga y no el «en disco» anterior.
    expect(app).toContain('if (loadingId === m.id) return P("modelLoading");');
    const letters: Record<string, string> = {
      es: "cargando el modelo",
      en: "loading the model",
      pt: "carregando o modelo",
    };
    for (const [lang, letter] of Object.entries(letters)) {
      const locale = JSON.parse(
        readFileSync(path.join(process.cwd(), `src/i18n/locales/${lang}.json`), "utf8"),
      ) as { pcSurface: Record<string, string> };
      expect(locale.pcSurface.phaseModelLoading).toBe(letter);
    }
  });
});
