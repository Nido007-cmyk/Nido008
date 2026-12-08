/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Paridad con el móvil: la guarda de bucles de repetición en la
 * fachada. Un modelo pequeño que entra en bucle («La respuesta es
 * X. La respuesta es X. …») quemaba la generación entera hasta el
 * plazo y llenaba la burbuja de la misma frase. Ahora la fachada
 * deja de reenviar al detectarlo, corta la generación y recorta el
 * texto asentado a la primera aparición; la salida con formato
 * estructurado se corta pero no se recorta. El arnés es el de
 * LlamaEngine.telemetry.test.ts: doble nativo en la costura del
 * módulo y verifiedModelPath en la suya.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  behavior: "loop" as "loop" | "complete",
  intro: "Claro. ",
  unit: "La respuesta correcta es cuarenta y dos. ",
  answer: "",
  emitted: 0,
}));

vi.mock("node-llama-cpp", () => {
  const stream = async (opts: { onTextChunk?: (chunk: string) => void; signal?: AbortSignal }): Promise<string> => {
    fake.emitted = 0;
    if (fake.behavior === "complete") {
      for (const chunk of fake.answer.match(/\S+\s*/g) ?? []) {
        await new Promise((r) => setTimeout(r, 1));
        opts.onTextChunk?.(chunk);
      }
      return fake.answer;
    }
    // Bucle sin fin: el único final posible es el aborto, como un
    // modelo real atascado con un presupuesto de tokens enorme.
    const words = (fake.intro + fake.unit.repeat(10_000)).match(/\S+\s*/g) ?? [];
    for (const w of words) {
      if (opts.signal?.aborted) throw new Error("motor falso: generación abortada");
      await new Promise((r) => setTimeout(r, 0));
      opts.onTextChunk?.(w);
      fake.emitted += 1;
    }
    return "";
  };
  class FakeSession {
    constructor(_opts: unknown) {}
    setChatHistory(_h: unknown): void {}
    getChatHistory(): unknown[] {
      return [];
    }
    async prompt(_t: string, opts: { onTextChunk?: (c: string) => void; signal?: AbortSignal }) {
      return stream(opts);
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(_t: string, opts: { onTextChunk?: (c: string) => void; signal?: AbortSignal }) {
      return stream(opts);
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
    getLlama: async () => ({
      loadModel: async () => fakeModel,
      createGrammarForJsonSchema: async () => ({}),
    }),
    LlamaChatSession: FakeSession,
    LlamaCompletion: FakeCompletion,
  };
});

vi.mock("../core/loadPath.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../core/loadPath.js")>();
  return { ...real, verifiedModelPath: async (_d: string, e: { id: string }) => `/fake/${e.id}.gguf` };
});

import { llamaEngine, setLlamaModelsDir } from "./LlamaEngine.js";
import { clearTelemetry, getRecentTelemetry } from "./telemetry.js";

beforeAll(async () => {
  setLlamaModelsDir("/fake-models");
  await llamaEngine.load("qwen3-0.6b-q4km.gguf");
});

afterAll(async () => {
  await llamaEngine.unload();
});

beforeEach(() => {
  clearTelemetry();
  fake.behavior = "loop";
  fake.answer = "";
});

describe("guarda de bucles de repetición (paridad con el móvil)", () => {
  it("corta el bucle, deja de reenviar y asienta la primera aparición con «stopped»", async () => {
    const shown: string[] = [];
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "¿cuál es la respuesta?" }],
      nPredict: 100_000,
      onToken: (c) => shown.push(c),
    });
    // Cortó pronto: ni de lejos las ~70.000 palabras del bucle.
    expect(fake.emitted).toBeLessThan(400);
    // El texto asentado empieza como el modelo y no repite la unidad
    // más allá de su primera aparición (más el «…» del recorte).
    expect(text.startsWith("Claro. La respuesta correcta es cuarenta y dos.")).toBe(true);
    expect(text.split("cuarenta y dos").length - 1).toBe(1);
    // Lo mostrado en vivo se detuvo al marcar el bucle.
    expect(shown.length).toBeLessThan(fake.emitted);
    const e = getRecentTelemetry(1)[0]!;
    expect(e.stopReason).toBe("stopped");
  });

  it("también corta por la vía sin plantilla (prompt)", async () => {
    const text = await llamaEngine.generate({ prompt: "Respuesta:", nPredict: 100_000 });
    expect(fake.emitted).toBeLessThan(400);
    expect(text.split("cuarenta y dos").length - 1).toBe(1);
  });

  it("la salida estructurada se corta pero NO se recorta", async () => {
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "json" }],
      nPredict: 100_000,
      responseFormat: { type: "json_schema", json_schema: { schema: { type: "object" } } },
    } as never);
    expect(fake.emitted).toBeLessThan(400);
    expect(text.split("cuarenta y dos").length - 1).toBeGreaterThan(1);
  });

  it("una respuesta que termina sola no se toca aunque repita algo", async () => {
    fake.behavior = "complete";
    fake.answer = "Sí. Sí. Sí. Hecho.";
    const text = await llamaEngine.generate({ messages: [{ role: "user", content: "ok" }], nPredict: 64 });
    expect(text).toBe("Sí. Sí. Sí. Hecho.");
    expect(getRecentTelemetry(1)[0]!.stopReason).toBe("completed");
  });
});
