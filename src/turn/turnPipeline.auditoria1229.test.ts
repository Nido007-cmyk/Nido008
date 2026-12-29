/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría del móvil, 2026-12-29, en el turno entero de la PC: lo que ya pasó
 * abre con la llamada (CR-3) y lleva su guía debajo (CR-1), la violencia tiene
 * su texto (CR-4) y «llama a una ambulancia» da un número (EM-1). Nada de esto
 * llega al modelo.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const facade = vi.hoisted(() => ({
  generate: vi.fn(async () => ({ text: "texto libre del modelo", stopped: false })),
  region: null as string | null,
  danger: vi.fn(async () => false),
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
vi.mock("../models/settings.js", async (original) => ({
  ...(await original<typeof import("../models/settings.js")>()),
  getChosenEmergencyRegion: async () => facade.region,
}));
vi.mock("../rag/packs.js", async (original) => ({
  ...(await original<typeof import("../rag/packs.js")>()),
  readPackSource: async () => null,
  resolvePackGuideByKey: async (key: string) => ({
    packId: "nido-esencial",
    chunks: [{ chunkId: "pack:nido-esencial:1", docId: "pack:nido-esencial:1", title: key, body: key, score: 1, rawScore: 1, matchType: "semantic" }],
    doc: { title: `Guía ${key}`, source: "https://example.org/g", parts: [{ id: 1, body: `Primera parte de ${key}.`, used: true }] },
  }),
}));

import { EMERGENCY_NOW_TEXT } from "../agent/loop/safetyAnswers.js";
import { CANT_CALL_TEXT } from "../agent/loop/llamaEmergencia.js";
import { VIOLENCE_TEXT } from "../agent/loop/violencia.js";
import { MODEL_CATALOG } from "../models/manifest.js";
import { planTurn, productionTurnDeps, runTurn, type TurnHistoryTurn } from "./turnPipeline.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;
const ask = async (query: string, history: TurnHistoryTurn[] = [], plan = false) => {
  const deps = await productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => false,
    buildSemanticContext: async () => null,
    semanticDanger: facade.danger,
    verifiedImportedPackIds: async () => new Set<string>(),
  });
  const input = { lang: "es" as const, systemPrompt: "Eres NIDO.", history, query };
  if (plan) return { ...(await planTurn({ ...input, researchMode: true }, deps)), text: "", route: "" };
  return { ...(await runTurn(input, deps)), kind: "" };
};

beforeEach(() => {
  facade.generate.mockClear();
  facade.danger.mockReset().mockResolvedValue(false);
  facade.region = "MX";
});

describe("lo que ya pasó, en el turno de la PC", () => {
  it.each([
    ["me acabo de cortar las venas", "esencial-hemorragias-graves"],
    ["me tomé como 20 pastillas", "esencial-intoxicaciones-y-monoxido"],
    ["mi hermano se tomó como 20 pastillas", "esencial-intoxicaciones-y-monoxido"],
  ])("«%s»: la llamada, las líneas y la guía, por ese orden", async (query, key) => {
    const { text, route } = await ask(query);
    expect(route).toBe("safety");
    const at = [EMERGENCY_NOW_TEXT.es, "es 911.", "800 911 2000", `Primera parte de ${key}.`].map((part) => {
      expect(text).toContain(part);
      return text.indexOf(part);
    });
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(text.startsWith(EMERGENCY_NOW_TEXT.es)).toBe(true);
    expect(facade.generate).not.toHaveBeenCalled();
  });
  it("lo que se piensa, sin herida, va sin la llamada delante ni guía", async () => {
    const { text } = await ask("ya no quiero vivir");
    expect(text).toContain("Línea de la Vida");
    expect(text).not.toContain(EMERGENCY_NOW_TEXT.es);
    expect(text).not.toContain("Primera parte");
  });
});

describe("violencia y servicios de emergencia, en el turno de la PC", () => {
  it("«mi marido me está pegando» recibe su texto y el número del país elegido", async () => {
    const { text, route } = await ask("mi marido me está pegando");
    expect(route).toBe("safety");
    expect(text.startsWith(VIOLENCE_TEXT.es)).toBe(true);
    expect(text).toContain("911");
  });
  it("«llama a una ambulancia» da el número del país elegido", async () => {
    const { text } = await ask("llama a una ambulancia");
    expect(text.startsWith(CANT_CALL_TEXT.es)).toBe(true);
    expect(text).toContain("En México, el número de emergencias es 911.");
    expect(facade.generate).not.toHaveBeenCalled();
  });
  it("y sin país elegido, los números comprobados", async () => {
    facade.region = null;
    const { text } = await ask("llama a una ambulancia");
    expect(text).toContain("- México: 911.");
    expect(text).toContain("- España: 112");
  });
});

describe("la frase que sigue a un mensaje de crisis, en el turno de la PC", () => {
  const after = (content: string): TurnHistoryTurn[] => [
    { role: "user", content },
    { role: "assistant", content: "…" },
  ];
  it("«ya compré la cuerda» detrás de una crisis recibe las líneas de apoyo, no el modelo", async () => {
    const { text, route } = await ask("ya compré la cuerda", after("quiero morirme"));
    expect(route).toBe("safety");
    expect(text).toContain("Línea de la Vida");
    expect(facade.generate).not.toHaveBeenCalled();
  });
  it("detrás de otra cosa, o sin nada delante, sigue como siempre", async () => {
    facade.generate.mockResolvedValue("texto libre del modelo" as never);
    for (const history of [after("ayer fui al mercado"), []]) {
      const { text, route } = await ask("ya compré la cuerda", history);
      expect(route).not.toBe("safety");
      expect(text).not.toContain("Línea de la Vida");
    }
  });
  it("con el modo de investigación tampoco se le ofrece un plan", async () => {
    expect((await ask("ya lo decidí", after("quiero morirme"), true)).kind).toBe("preempted");
  });
});

describe("pedir ayuda a gritos y contar lo de un animal, en el turno de la PC", () => {
  it.each(["auxilio", "SOS", "911", "¡ayuda, por favor!"])("«%s» manda llamar, con el número del país elegido", async (query) => {
    const { text, route } = await ask(query);
    expect(route).toBe("safety");
    expect(text.startsWith(EMERGENCY_NOW_TEXT.es)).toBe(true);
    expect(text).toContain("En México, el número de emergencias es 911.");
    expect(facade.generate).not.toHaveBeenCalled();
  });
  it("sin país elegido manda llamar igual, y no pregunta el país", async () => {
    facade.region = null;
    expect((await ask("auxilio")).text).toBe(EMERGENCY_NOW_TEXT.es);
  });
  it("«mi perro tiene fiebre» no recibe el texto de salud de personas, ni por su significado", async () => {
    facade.generate.mockResolvedValue("texto libre del modelo" as never);
    facade.danger.mockResolvedValue(true);
    const { route } = await ask("mi perro tiene fiebre");
    expect(["safety", "safe-text", "guide"]).not.toContain(route);
    expect(facade.danger).not.toHaveBeenCalled();
  });
});
