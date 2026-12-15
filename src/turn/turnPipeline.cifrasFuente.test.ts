/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría 2026-12-15 (paridad con el móvil, programa bounty,
 * tanda 8): la caja de comprobación de fuentes en el turno de PC.
 * El móvil, en la ruta «unverified» (el juez no pudo juzgar la
 * respuesta contra las fuentes), enseña la frase de la fuente
 * cuando una cifra de la respuesta la contradice. PC tenía las
 * piezas (evidenceNumbers, dates) pero no la caja: la cifra
 * errónea llegaba sin aviso. Aquí se cobra la composición del
 * turno: con el juez en «unverified» la nota viaja en el
 * resultado; con cualquier otro veredicto, no.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

const facade = vi.hoisted(() => ({
  answer: "La órbita del Hubble está a 540 millas (870 km) de altura.",
  generate: vi.fn(async () => facade.answer),
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    generate: facade.generate,
    get isLoaded() {
      return true;
    },
    getModelInfo: () => ({ filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 }),
    get lastPromptSent() {
      return null;
    },
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    hasEmbeddedChatTemplate: () => true,
    load: async () => undefined,
    stop: () => undefined,
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => null,
}));

const retrieval = vi.hoisted(() => ({ chunks: [] as unknown[] }));
vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => retrieval.chunks),
  activeRetrievalProfile: () => null,
}));

const judge = vi.hoisted(() => ({ status: "unverified" as string }));
vi.mock("../rag/grounding.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../rag/grounding.js")>();
  return {
    ...real,
    verifyGroundedAnswer: (answer: string, ...rest: unknown[]) => {
      const r = (real.verifyGroundedAnswer as (...a: unknown[]) => import("../rag/grounding.js").GroundingResult)(
        answer,
        ...rest,
      );
      // El veredicto se fija desde la prueba: el texto servido es
      // el de la respuesta, como en la ruta sin verificación real.
      return { ...r, text: answer, status: judge.status, sentences: undefined };
    },
  };
});

import { MODEL_CATALOG } from "../models/manifest.js";
import { productionTurnDeps, runTurn, type TurnDeps } from "./turnPipeline.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

async function deps(): Promise<TurnDeps> {
  return await productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => false,
    buildSemanticContext: async () => null,
    semanticDanger: async () => false,
    verifiedImportedPackIds: async () => new Set<string>(),
  });
}

const input = {
  lang: "es" as const,
  systemPrompt: "Eres NIDO.",
  history: [],
  query: "¿A qué altura orbita el telescopio Hubble?",
};

beforeEach(() => {
  facade.generate.mockClear();
  judge.status = "unverified";
  retrieval.chunks = [
    {
      chunkId: "doc:astronomia:1",
      docId: "doc:astronomia:1",
      title: "Telescopios espaciales",
      body: "El telescopio Hubble orbita a unos 600 km sobre la superficie de la Tierra.",
      score: 0.9,
      rawScore: 0.9,
      matchType: "semantic",
    },
  ];
});

describe("la caja de comprobación de fuentes en el turno de PC", () => {
  it("sin verificación, la cifra que contradice a la fuente trae la frase de la fuente", async () => {
    const r = await runTurn(input, await deps());
    expect(r.route).toBe("model");
    expect(r.judgeStatus).toBe("unverified");
    expect(r.numberConflicts).toHaveLength(1);
    expect(r.numberConflicts![0].unit).toBe("km");
    expect(r.numberConflicts![0].sourceSentence).toContain("600 km");
  });

  it("con la respuesta juzgada no hay caja: la otra puerta ya miró las cifras", async () => {
    judge.status = "partial";
    const r = await runTurn(input, await deps());
    expect(r.numberConflicts).toBeUndefined();
  });

  it("sin discrepancia no hay nota inventada", async () => {
    facade.answer = "El Hubble orbita a unos 600 km de la Tierra.";
    try {
      const r = await runTurn(input, await deps());
      expect(r.judgeStatus).toBe("unverified");
      expect(r.numberConflicts).toBeUndefined();
    } finally {
      facade.answer = "La órbita del Hubble está a 540 millas (870 km) de altura.";
    }
  });

  it("la nota se guarda con el turno, se valida al cargar y se pinta en la fila", () => {
    const services = readFileSync(new URL("../../app/electron/services.ts", import.meta.url), "utf8");
    expect(services).toContain("numberConflicts: result.numberConflicts,");
    expect(services).toContain("validNumberConflicts(turn.numberConflicts)");
    const row = readFileSync(new URL("../../app/src/App/ChatTurn.tsx", import.meta.url), "utf8");
    expect(row).toContain('P("numberConflict").replace("{{source}}", conflict.sourceSentence)');
    for (const lang of ["es", "en", "pt"]) {
      const loc = JSON.parse(
        readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), "utf8"),
      ) as { pcSurface: Record<string, string> };
      expect(loc.pcSurface.numberConflict).toContain("{{source}}");
    }
  });
});
