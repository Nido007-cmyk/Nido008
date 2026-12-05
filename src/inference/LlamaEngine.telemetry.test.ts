/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * LlamaEngine.telemetry.test.ts — la batería de la sub-pieza
 * de registro de G-1 (D-1 del PREVUELO-G1, dirimen §9): la
 * fachada del motor asienta cada generación real en la
 * telemetría, en la forma del móvil (su LlamaEngine.ts:1811
 * de la 0.1.112), porque hasta esta tanda el único llamante
 * de recordInferenceEvent en PC era el evento determinista
 * y modelSpeedSummaries() agregaría el vacío.
 *
 * La batería cobra el llamante real: la fachada corre
 * entera, con node-llama-cpp sustituido en la costura del
 * módulo y verifiedModelPath en la suya (los precedentes
 * de engine.test.ts y embed.test.ts). El doble de sesión
 * transmite por trozos con reloj real, para que los tiempos
 * del evento sean medidos y no declarados; el tokenizador
 * del doble cuenta una palabra por token, para que la
 * cifra de tokens del evento sea comprobable al número.
 *
 * Todo el fichero corre sin la base cifrada configurada:
 * el registro es no-op de persistencia y nunca lanza, y
 * el anillo en memoria es la lectura que cobra los casos
 * (la disciplina del módulo de telemetría).
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  behavior: "complete" as "complete" | "hang" | "error",
  answer: "uno dos tres cuatro cinco",
  streamedBeforeHang: [] as string[],
}));

vi.mock("node-llama-cpp", () => {
  const streamAnswer = async (
    opts: { onTextChunk?: (chunk: string) => void; signal?: AbortSignal },
    text: string,
  ): Promise<string> => {
    if (fake.behavior === "error") {
      throw new Error("motor falso: fallo de generación");
    }
    if (fake.behavior === "hang") {
      for (const chunk of fake.streamedBeforeHang) opts.onTextChunk?.(chunk);
      await new Promise<void>((resolve) => {
        if (opts.signal?.aborted) return resolve();
        opts.signal?.addEventListener("abort", () => resolve(), { once: true });
      });
      throw new Error("motor falso: generación abortada");
    }
    const chunks = text.match(/\S+\s*/g) ?? [];
    for (const chunk of chunks) {
      await new Promise((r) => setTimeout(r, 3));
      opts.onTextChunk?.(chunk);
    }
    return text;
  };
  class FakeSession {
    constructor(_opts: unknown) {}
    setChatHistory(_history: unknown): void {}
    getChatHistory(): unknown[] {
      return [];
    }
    async prompt(
      _text: string,
      opts: { onTextChunk?: (chunk: string) => void; signal?: AbortSignal },
    ): Promise<string> {
      return streamAnswer(opts, fake.answer);
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(
      _text: string,
      opts: { onTextChunk?: (chunk: string) => void; signal?: AbortSignal },
    ): Promise<string> {
      return streamAnswer(opts, fake.answer);
    }
  }
  const fakeModel = {
    tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
    createContext: async (opts: { contextSize: number }) => ({
      contextSize: opts.contextSize,
      getSequence: () => ({ dispose: async () => undefined }),
      dispose: async () => undefined,
    }),
    dispose: async () => undefined,
    fileInfo: { metadata: {} },
  };
  return {
    getLlama: async () => ({ loadModel: async () => fakeModel }),
    LlamaChatSession: FakeSession,
    LlamaCompletion: FakeCompletion,
  };
});

vi.mock("../core/loadPath.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../core/loadPath.js")>();
  return {
    ...real,
    verifiedModelPath: async (_dir: string, entry: { id: string }) => `/fake/${entry.id}.gguf`,
  };
});

import { llamaEngine, setLlamaModelsDir } from "./LlamaEngine.js";
import { clearTelemetry, getRecentTelemetry } from "./telemetry.js";
import { runAgentLoop, type AgentEngine } from "../agent/loop/agentLoop.js";
import i18n from "../i18n/index.js";

const FILENAME = "qwen3-0.6b-q4km.gguf";
// Un prompt mucho más largo que la respuesta: si la cifra de
// tokens del evento contara el prompt (o lo cacheado, que vive
// de su lado), el caso 1 lo caza al número.
const LONG_PROMPT = Array.from({ length: 120 }, (_, i) => `palabra${i}`).join(" ");

beforeAll(async () => {
  setLlamaModelsDir("/fake-models");
  await llamaEngine.load(FILENAME);
});

afterAll(async () => {
  await llamaEngine.unload();
});

beforeEach(() => {
  clearTelemetry();
  fake.behavior = "complete";
  fake.answer = "uno dos tres cuatro cinco";
  fake.streamedBeforeHang = [];
});

describe("sub-pieza de registro de G-1: la fachada asienta cada generación real", () => {
  it("la generación completada deja su evento con el modelo, sus tokens generados y su velocidad en la forma del móvil", async () => {
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: LONG_PROMPT }],
      nPredict: 64,
      telemetryContext: { taskType: "research-generate" },
    });
    expect(text).toBe("uno dos tres cuatro cinco");
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    const e = events[0]!;
    expect(e.modelId).toBe(FILENAME);
    expect(e.taskType).toBe("research-generate");
    expect(e.deterministic).toBeUndefined();
    // Solo tokens generados en el acto: el texto asentado tiene
    // 5 palabras y el prompt 120; ni el prompt ni su caché
    // entran en la cifra (hueco de rivales nº 4, Anexo A.2).
    expect(e.promptChars).toBeGreaterThan(600);
    expect(e.completionTokens).toBe(5);
    expect(e.ttftMs).not.toBeNull();
    expect(e.totalMs).toBeGreaterThan(0);
    // La forma del móvil: tokens / tiempo tras el primer token.
    // Paridad 0.1.118/0.1.123: dentro de esa ventana se
    // producen tokenCount − 1 tokens (el primero ES el ttft).
    const genMs = e.totalMs - (e.ttftMs ?? 0);
    expect(genMs).toBeGreaterThan(0);
    expect(e.tokensPerSec).toBeCloseTo((4 / genMs) * 1000, 3);
    expect(e.stopReason).toBe("completed");
  });

  it("la vía determinista no gana un segundo registro: su evento sigue siendo solo el de su llamante, con su marca", async () => {
    i18n.changeLanguage("es");
    const engine: AgentEngine = {
      generate: vi.fn(async () => "NO DEBERÍA USARSE"),
    } as unknown as AgentEngine;
    const result = await runAgentLoop("hola", {
      engine,
      handlers: {},
      loadMemory: async () => null,
    });
    expect(result.deterministic).toBe(true);
    expect(engine.generate).not.toHaveBeenCalled();
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    expect(events[0]!.deterministic).toBe(true);
    expect(events[0]!.modelId).toBeNull();
    expect(events[0]!.tokensPerSec).toBeNull();
  });

  it("la parada del llamador resuelve con el parcial y el evento trae «stopped» con los tokens del parcial", async () => {
    fake.behavior = "hang";
    fake.streamedBeforeHang = ["uno ", "dos "];
    const controller = new AbortController();
    const pending = llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
      signal: controller.signal,
    });
    await new Promise((r) => setTimeout(r, 25));
    controller.abort();
    const text = await pending;
    expect(text).toBe("uno dos ");
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    expect(events[0]!.stopReason).toBe("stopped");
    expect(events[0]!.completionTokens).toBe(2);
    expect(events[0]!.modelId).toBe(FILENAME);
  });

  it("el plazo vencido resuelve con el parcial y el evento trae «timeout», sin primer token ni velocidad", async () => {
    fake.behavior = "hang";
    fake.streamedBeforeHang = [];
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
      timeoutMs: 40,
    });
    expect(text).toBe("");
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    expect(events[0]!.stopReason).toBe("timeout");
    expect(events[0]!.ttftMs).toBeNull();
    expect(events[0]!.completionTokens).toBe(0);
    expect(events[0]!.tokensPerSec).toBeNull();
  });

  it("el error del motor relanza y su evento queda asentado con «error» en el anillo, sin base", async () => {
    fake.behavior = "error";
    await expect(
      llamaEngine.generate({
        messages: [{ role: "user", content: "cuenta algo" }],
        nPredict: 64,
      }),
    ).rejects.toThrow("fallo de generación");
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    expect(events[0]!.stopReason).toBe("error");
    expect(events[0]!.modelId).toBe(FILENAME);
    expect(events[0]!.completionTokens).toBe(0);
  });

  it("cargada con la forma del catálogo del pipeline («models/<id>.gguf»), el evento trae el nombre base: la agregación cose contra el id", async () => {
    // La RC de la tanda lo cazó en la app real: el
    // ejecutor de turnos carga la fachada con el filename
    // del catálogo del pipeline, que lleva el prefijo
    // «models/» (manifest.ts), y el gestor la carga con el
    // nombre pelado. Si el asiento guardara la forma con
    // prefijo, la mediana de G-1 nunca casaría con la
    // tarjeta en la vía principal del chat.
    await llamaEngine.unload();
    await llamaEngine.load(`models/${FILENAME}`);
    try {
      const text = await llamaEngine.generate({
        messages: [{ role: "user", content: "cuenta algo" }],
        nPredict: 64,
      });
      expect(text).toBe("uno dos tres cuatro cinco");
      const events = getRecentTelemetry(10);
      expect(events).toHaveLength(1);
      expect(events[0]!.modelId).toBe(FILENAME);
      expect(events[0]!.stopReason).toBe("completed");
    } finally {
      await llamaEngine.unload();
      await llamaEngine.load(FILENAME);
    }
  });
});
