/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Paridad con el móvil: nunca asentar una frase cortada
 * (completeSentences, tanda 8 + M-39) y el hecho del tope dicho por
 * la librería (generationCut, 0.1.92). El doble nativo ofrece las
 * vías con meta (promptWithMeta / generateCompletionWithMeta), como
 * node-llama-cpp 3.x, y el caso de respaldo sin meta.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  answer: "",
  stopReason: "eogToken" as string,
  withMeta: true,
}));

vi.mock("node-llama-cpp", () => {
  const stream = async (opts: { onTextChunk?: (c: string) => void }) => {
    for (const chunk of fake.answer.match(/\S+\s*/g) ?? []) opts.onTextChunk?.(chunk);
    return fake.answer;
  };
  class FakeSession {
    constructor(_opts: unknown) {}
    setChatHistory(_h: unknown): void {}
    getChatHistory(): unknown[] {
      return [];
    }
    async prompt(_t: string, opts: { onTextChunk?: (c: string) => void }) {
      return stream(opts);
    }
    get promptWithMeta() {
      if (!fake.withMeta) return undefined;
      return async (_t: string, opts: { onTextChunk?: (c: string) => void }) => ({
        responseText: await stream(opts),
        response: [],
        stopReason: fake.stopReason,
      });
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(_t: string, opts: { onTextChunk?: (c: string) => void }) {
      return stream(opts);
    }
    async generateCompletionWithMeta(_t: string, opts: { onTextChunk?: (c: string) => void }) {
      return { response: await stream(opts), metadata: { stopReason: fake.stopReason } };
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
    getLlama: async () => ({ loadModel: async () => fakeModel, createGrammarForJsonSchema: async () => ({}) }),
    LlamaChatSession: FakeSession,
    LlamaCompletion: FakeCompletion,
  };
});

vi.mock("../core/loadPath.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../core/loadPath.js")>();
  return { ...real, verifiedModelPath: async (_d: string, e: { id: string }) => `/fake/${e.id}.gguf` };
});

import { llamaEngine, setLlamaModelsDir } from "./LlamaEngine.js";

const CUT = "El agua hierve a cien grados. Al nivel del mar la presión es de una atmósfera y por eso el";

beforeAll(async () => {
  setLlamaModelsDir("/fake-models");
  await llamaEngine.load("qwen3-0.6b-q4km.gguf");
});
afterAll(async () => {
  await llamaEngine.unload();
});
beforeEach(() => {
  fake.answer = CUT;
  fake.stopReason = "eogToken";
  fake.withMeta = true;
});

const ask = (extra: Record<string, unknown> = {}) =>
  llamaEngine.generate({ messages: [{ role: "user", content: "¿a cuánto hierve?" }], nPredict: 512, ...extra } as never);

describe("frase completa y tope de tokens (paridad con el móvil)", () => {
  it("tope de la librería (maxTokens): se asienta hasta la última frase completa y lastCut lo dice", async () => {
    fake.stopReason = "maxTokens";
    expect(await ask()).toBe("El agua hierve a cien grados.");
    expect(llamaEngine.lastCut).toBe(true);
  });

  it("fin natural (eogToken): el texto del modelo no se toca aunque no cierre en punto", async () => {
    expect(await ask()).toBe(CUT);
    expect(llamaEngine.lastCut).toBe(false);
  });

  it("vía sin plantilla con meta: el mismo veredicto", async () => {
    fake.stopReason = "maxTokens";
    const text = await llamaEngine.generate({ prompt: "Respuesta:", nPredict: 512 });
    expect(text).toBe("El agua hierve a cien grados.");
  });

  it("salida estructurada: nunca se recorta, ni con tope", async () => {
    fake.stopReason = "maxTokens";
    const text = await ask({ responseFormat: { type: "json_schema", json_schema: { schema: { type: "object" } } } });
    expect(text).toBe(CUT);
  });

  it("sin meta, el respaldo es la cuenta del tokenizador contra nPredict", async () => {
    fake.withMeta = false;
    const words = CUT.split(/\s+/).length;
    expect(await ask({ nPredict: words })).toBe("El agua hierve a cien grados.");
    expect(await ask({ nPredict: words + 50 })).toBe(CUT);
  });
});
