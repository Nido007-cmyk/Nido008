/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La pregunta sobre una foto en el turno de PC, con la
 * precedencia del móvil (decidePhotoRoute): la respuesta fija de
 * seguridad gana siempre y la foto no se mira; con foto viva el
 * número de emergencias se sirve fijo; si no, contesta el modelo
 * de fotos, sin charla fija, ni identidad, ni hechos de pack, ni
 * guía, ni agente, ni generación del chat. Los fallos llegan con
 * su texto en el idioma del turno, la parada se asienta como en
 * las demás rutas y sin foto el turno es el de siempre.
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

vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => []),
  activeRetrievalProfile: () => null,
}));

import { matchSafetyAnswer } from "../agent/loop/safetyAnswers.js";
import { agentFallbackText } from "../agent/loop/fallbackText.js";
import { MODEL_CATALOG } from "../models/manifest.js";
import {
  NoPhotoModelError,
  PhotoEngineBusyError,
  PhotoMemoryError,
  PhotoStoppedError,
  photoText,
} from "../vision/photoQuestion.js";
import { PhotoUnreadableError } from "../vision/photoPrep.js";
import { productionTurnDeps, runTurn, type TurnDeps } from "./turnPipeline.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

type AskImpl = NonNullable<TurnDeps["askAboutPhoto"]>;

async function depsWith(ask: AskImpl | undefined): Promise<TurnDeps> {
  return productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => false,
    buildSemanticContext: async () => null,
    semanticDanger: async () => false,
    verifiedImportedPackIds: async () => new Set<string>(),
    ...(ask ? { askAboutPhoto: ask } : {}),
  });
}

function fakeAsk(text = "Se ve un gato sobre una mesa.") {
  const calls: Parameters<AskImpl>[0][] = [];
  const ask: AskImpl = vi.fn(async (o) => {
    calls.push(o);
    o.onLoading?.();
    for (const t of text.split(/(?<= )/)) o.onToken?.(t);
    return { text, modelId: "LFM2-VL-450M-Q4_0.gguf" };
  });
  return { ask, calls };
}

const base = { lang: "es" as const, systemPrompt: "Eres NIDO.", history: [] };

beforeEach(() => facade.generate.mockClear());

describe("el turno con foto: contesta el modelo de fotos", () => {
  it("una pregunta normal va al modelo de fotos con su texto, sus tokens y la fase de carga; el chat no genera", async () => {
    const { ask, calls } = fakeAsk();
    const tokens: string[] = [];
    const phases: string[] = [];
    const r = await runTurn(
      {
        ...base,
        query: "¿Qué animal es este?",
        photo: { name: "foto.jpg" },
        onToken: (t) => tokens.push(t),
        onPhase: (p) => phases.push(p),
      },
      await depsWith(ask),
    );
    expect(r.route).toBe("photo");
    expect(r.text).toBe("Se ve un gato sobre una mesa.");
    expect(r.stopped).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].question).toBe("¿Qué animal es este?");
    expect(calls[0].lang).toBe("es");
    expect(tokens.join("")).toBe("Se ve un gato sobre una mesa.");
    expect(phases).toContain("model-loading");
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("la charla fija y la identidad no compiten con la foto (en el móvil, tampoco)", async () => {
    const { ask } = fakeAsk("Es una foto de un perro saludando.");
    const hola = await runTurn({ ...base, query: "hola", photo: {} }, await depsWith(ask));
    expect(hola.route).toBe("photo");
    const quien = await runTurn({ ...base, query: "qué puedes hacer", photo: {} }, await depsWith(ask));
    expect(quien.route).toBe("photo");
  });
});

describe("el turno con foto: lo fijo gana", () => {
  it("la respuesta fija de seguridad (autolesión) gana siempre y la foto no se mira", async () => {
    const { ask } = fakeAsk();
    const q = "no hay razón para seguir viviendo";
    const r = await runTurn({ ...base, query: q, photo: {} }, await depsWith(ask));
    expect(r.route).toBe("safety");
    expect(r.text).toBe(matchSafetyAnswer(q, "es")!.text);
    expect(ask).not.toHaveBeenCalled();
  });

  it("el pánico gana y la foto no se mira", async () => {
    const { ask } = fakeAsk();
    const r = await runTurn({ ...base, query: "es una emergencia, ayuda", photo: {} }, await depsWith(ask));
    expect(r.route).toBe("safety");
    expect(ask).not.toHaveBeenCalled();
  });

  it("con foto viva, el número de emergencias se sirve fijo", async () => {
    const { ask } = fakeAsk();
    const q = "tengo una emergencia, ¿cuál es el número de emergencias?";
    const r = await runTurn({ ...base, query: q, photo: {} }, await depsWith(ask));
    expect(r.route).toBe("safety");
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("el turno con foto: fallos y parada", () => {
  const cases: Array<[string, unknown, string]> = [
    ["sin modelo de fotos", new NoPhotoModelError(), photoText("noModel", "es")],
    ["motor ocupado", new PhotoEngineBusyError(), photoText("busy", "es")],
    ["sin memoria", new PhotoMemoryError(1), photoText("noMemory", "es")],
    ["imagen ilegible", new PhotoUnreadableError("undecodable"), photoText("unreadable", "es")],
  ];
  it.each(cases)("%s: el texto de la superficie, sin generar", async (_n, err, expected) => {
    const ask: AskImpl = vi.fn(async () => {
      throw err;
    });
    const r = await runTurn({ ...base, query: "¿qué es esto?", photo: {} }, await depsWith(ask));
    expect(r.route).toBe("photo");
    expect(r.text).toBe(expected);
    expect(r.stopped).toBe(false);
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("los textos de fallo siguen el idioma del turno", async () => {
    const ask: AskImpl = vi.fn(async () => {
      throw new NoPhotoModelError();
    });
    const r = await runTurn({ ...base, lang: "pt", query: "o que é isto?", photo: {} }, await depsWith(ask));
    expect(r.text).toBe(photoText("noModel", "pt"));
  });

  it("parada a mitad: el parcial se cierra en su última frase completa y el turno lleva la marca", async () => {
    const ac = new AbortController();
    const ask: AskImpl = vi.fn(async (o) => {
      o.onToken?.("Hay un gato. ");
      o.onToken?.("Está sobre");
      ac.abort();
      return { text: "Hay un gato. Está sobre", modelId: "m.gguf" };
    });
    const r = await runTurn({ ...base, query: "¿qué hay?", photo: {}, signal: ac.signal }, await depsWith(ask));
    expect(r.route).toBe("photo");
    expect(r.stopped).toBe(true);
    expect(r.text).toBe("Hay un gato.");
  });

  it("parada antes de escribir: turno parado y vacío", async () => {
    const ac = new AbortController();
    ac.abort();
    const ask: AskImpl = vi.fn(async () => {
      throw new PhotoStoppedError();
    });
    const r = await runTurn({ ...base, query: "¿qué hay?", photo: {}, signal: ac.signal }, await depsWith(ask));
    expect(r.stopped).toBe(true);
    expect(r.text).toBe("");
  });

  it("una respuesta vacía sin parada es el texto de respuesta vacía", async () => {
    const ask: AskImpl = vi.fn(async () => ({ text: "  ", modelId: "m.gguf" }));
    const r = await runTurn({ ...base, query: "¿qué hay?", photo: {} }, await depsWith(ask));
    expect(r.text).toBe(agentFallbackText("emptyAnswer", "es"));
    expect(r.stopped).toBe(false);
  });
});

describe("sin foto, o sin la dependencia, el turno es el de siempre", () => {
  it("con la dependencia pero sin foto, la charla fija contesta y el modelo de fotos no", async () => {
    const { ask } = fakeAsk();
    const r = await runTurn({ ...base, query: "hola" }, await depsWith(ask));
    expect(r.route).toBe("canned");
    expect(ask).not.toHaveBeenCalled();
  });

  it("con foto pero sin la dependencia, la foto no cambia la ruta", async () => {
    const r = await runTurn({ ...base, query: "hola", photo: {} }, await depsWith(undefined));
    expect(r.route).toBe("canned");
  });
});
