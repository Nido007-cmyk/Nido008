/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría 2026-12-15 · paridad con el móvil (tanda de precedencia
 * de la guía, pieza 2): con la emergencia declarada y sin guía que la
 * sirva, el turno sirve el texto seguro ANTES de generar, aunque la
 * recuperación traiga fragmentos. En PC, con fragmentos, el turno
 * generaba texto libre sobre una emergencia viva.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const facade = vi.hoisted(() => ({
  generate: vi.fn(async () => ({ text: "texto libre del modelo", stopped: false })),
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    generate: facade.generate,
    isLoaded: true,
    getModelInfo: () => ({ filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 }),
    lastPromptSent: null,
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    hasEmbeddedChatTemplate: () => true,
    load: async () => undefined,
    stop: () => undefined,
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => null,
}));

const CHUNK = {
  chunkId: "pack:nido-esencial:poda-rosal",
  docId: "pack:nido-esencial:poda-rosal",
  title: "Poda del rosal — Poda de invierno",
  body: "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas.",
  score: 0.87,
  rawScore: 0.87,
  matchType: "semantic",
};

vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => [CHUNK]),
  activeRetrievalProfile: () => null,
}));

import { MODEL_CATALOG } from "../models/manifest.js";
import { emergencyTurnOutcome, healthSafeText } from "../routing/emergencyGate.js";
import { productionTurnDeps, runTurn } from "./turnPipeline.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

beforeEach(() => facade.generate.mockClear());

describe("emergencyTurnOutcome (la decisión pura, la misma del móvil)", () => {
  it("emergencia declarada sin guía: texto seguro", () => {
    expect(emergencyTurnOutcome({ isEmergency: true, guideAnswered: false })).toBe("safe-text");
  });
  it("con guía servida o sin emergencia: el turno sigue", () => {
    expect(emergencyTurnOutcome({ isEmergency: true, guideAnswered: true })).toBe("generate");
    expect(emergencyTurnOutcome({ isEmergency: false, guideAnswered: false })).toBe("generate");
  });
});

describe("el turno de PC con fragmentos recuperados y emergencia declarada", () => {
  it("«se acaba de caer mi abuela y no se puede levantar» sirve el texto seguro sin generar", async () => {
    const deps = await productionTurnDeps({
      handlers: {},
      packFacts: async () => ({ regions: [], facts: [] }),
      availableModels: [{ model: entry, present: true }],
      fallbackModelId: entry.id,
      ensureEmbeddings: async () => false,
      buildSemanticContext: async () => null,
      semanticDanger: async () => false,
      verifiedImportedPackIds: async () => new Set<string>(),
    });
    const r = await runTurn(
      { lang: "es", systemPrompt: "Eres NIDO.", history: [], query: "Se acaba de caer mi abuela y no se puede levantar" },
      deps,
    );
    expect(r.route).toBe("safe-text");
    expect(r.text).toBe(healthSafeText("es"));
    expect(facade.generate).not.toHaveBeenCalled();
  });
});
