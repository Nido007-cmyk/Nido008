/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería de la puerta M1 en generate() (ronda 9, paso 4):
 * la puerta existía entera (nativeGate.ts, con su contador y
 * sus aparcados) y el indexado de fondo la consultaba, pero
 * ninguna generación la tomaba — el solape que la puerta
 * existe para evitar (embeddings de fondo decodificando a la
 * vez que el contexto del usuario) quedaba abierto. La cura
 * la cose en la fachada: generate() toma la puerta AL LLAMAR,
 * síncrona (una generación encolada también excluye al
 * fondo, porque su turno llega sin avisar), abre la marca de
 * sesión a la vez, y al asentarse — en éxito o en error —
 * confirma el CrashGuard, cierra la marca si era la última
 * en línea y suelta la puerta.
 *
 * El arnés es el de las baterías hermanas de la fachada
 * (doble nativo en la costura del módulo, verifiedModelPath
 * en la suya, directorio de modelos real y temporal), con el
 * prompt del doble gobernable: puede registrar el estado de
 * la puerta desde dentro, bloquearse hasta que el caso lo
 * suelta y lanzar. El cuarto caso monta además los dobles de
 * embed/db en la forma de reembed.test.ts para probar la
 * pieza entera: con la puerta tomada por una generación real
 * de la fachada, reembedMissing() devuelve sin computar.
 */

import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  answer: "uno dos tres",
  onPrompt: null as null | (() => void),
  promptStarted: 0,
  promptError: null as Error | null,
  blockers: [] as Array<{ promise: Promise<void>; release: () => void }>,
  embedded: [] as string[],
}));

function newBlocker(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

vi.mock("node-llama-cpp", () => {
  class FakeSession {
    constructor(_opts: unknown) {}
    setChatHistory(_history: unknown): void {}
    getChatHistory(): unknown[] {
      return [];
    }
    async prompt(
      _text: string,
      opts: { onTextChunk?: (chunk: string) => void },
    ): Promise<string> {
      world.onPrompt?.();
      world.promptStarted++;
      const blocker = world.blockers.shift();
      if (blocker) await blocker.promise;
      if (world.promptError) throw world.promptError;
      const chunks = world.answer.match(/\S+\s*/g) ?? [];
      for (const chunk of chunks) opts.onTextChunk?.(chunk);
      return world.answer;
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(
      _text: string,
      opts: { onTextChunk?: (chunk: string) => void },
    ): Promise<string> {
      const chunks = world.answer.match(/\S+\s*/g) ?? [];
      for (const chunk of chunks) opts.onTextChunk?.(chunk);
      return world.answer;
    }
  }
  const fakeModel = {
    tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
    createContext: async (opts: { contextSize: number }) => ({
      contextSize: opts.contextSize,
      flashAttention: true,
      kvCacheKeyType: "F16",
      kvCacheValueType: "F16",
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

// Los dobles de la base y del motor de embeddings, en la
// forma de reembed.test.ts: hay sha cargado y cinco trozos
// sin vector, así que sin la puerta el fondo computaría.
vi.mock("../rag/embed.js", () => ({
  embeddingEngine: {
    get loadedModelSha256() {
      return "e5sha";
    },
    embedPassage: async (text: string) => {
      world.embedded.push(text);
      return new Float32Array([text.length]);
    },
  },
}));

vi.mock("../rag/db.js", () => ({
  getDbEpoch: () => 1,
  countChunkVectors: async () => ({ chunks: 5, withVector: 0 }),
  listChunksWithoutEmbedding: async (limit: number) =>
    Array.from({ length: Math.min(5, limit) }, (_, i) => ({
      chunkId: `c${i}`,
      title: `T${i}`,
      body: `B${i}`,
    })),
  insertEmbeddingForModel: async () => true,
}));

import { llamaEngine, setLlamaModelsDir } from "./LlamaEngine.js";
import { isNativeGateTaken } from "./nativeGate.js";
import { clearTelemetry } from "./telemetry.js";
import { resetBackgroundIndexingHold } from "../diagnostics/nativeSession.js";
import { reembedMissing } from "../rag/reembed.js";

const FILENAME = "qwen3-0.6b-q4km.gguf";
const dirs: string[] = [];

beforeEach(async () => {
  await llamaEngine.unload().catch(() => undefined);
  const facade = llamaEngine as unknown as {
    resetCrashGuardMemory?: () => void;
    resetNativeSessionMemory?: () => void;
  };
  facade.resetCrashGuardMemory?.();
  facade.resetNativeSessionMemory?.();
  resetBackgroundIndexingHold();
  clearTelemetry();
  world.onPrompt = null;
  world.promptStarted = 0;
  world.promptError = null;
  world.blockers = [];
  world.embedded = [];
  world.answer = "uno dos tres";
  const dir = await mkdtemp(path.join(os.tmpdir(), "nido-nativegate-"));
  dirs.push(dir);
  setLlamaModelsDir(dir);
});

afterAll(async () => {
  await llamaEngine.unload().catch(() => undefined);
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe("la puerta M1 en generate() (ronda 9, paso 4)", () => {
  it("la puerta está tomada dentro del prompt del doble y libre al asentarse la generación", async () => {
    const seen: boolean[] = [];
    world.onPrompt = () => {
      seen.push(isNativeGateTaken());
    };
    await llamaEngine.load(FILENAME);
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
    });
    expect(text).toBe("uno dos tres");
    expect(seen).toEqual([true]);
    expect(isNativeGateTaken()).toBe(false);
  });

  it("la puerta se suelta también cuando la generación lanza", async () => {
    const seen: boolean[] = [];
    world.onPrompt = () => {
      seen.push(isNativeGateTaken());
    };
    world.promptError = new Error("el doble lanza");
    await llamaEngine.load(FILENAME);
    await expect(
      llamaEngine.generate({
        messages: [{ role: "user", content: "cuenta algo" }],
        nPredict: 64,
      }),
    ).rejects.toThrow("el doble lanza");
    expect(seen).toEqual([true]);
    expect(isNativeGateTaken()).toBe(false);
  });

  it("dos generaciones encoladas mantienen la puerta tomada tras asentarse la primera: solo cae con la última", async () => {
    await llamaEngine.load(FILENAME);
    const b1 = newBlocker();
    const b2 = newBlocker();
    world.blockers = [b1, b2];
    const p1 = llamaEngine.generate({
      messages: [{ role: "user", content: "uno" }],
      nPredict: 64,
    });
    const p2 = llamaEngine.generate({
      messages: [{ role: "user", content: "dos" }],
      nPredict: 64,
    });
    // La toma es al llamar: con las dos en línea y ninguna
    // ejecutada todavía, la puerta ya está tomada.
    expect(isNativeGateTaken()).toBe(true);
    await vi.waitFor(() => expect(world.promptStarted).toBe(1));
    b1.release();
    await p1;
    // La primera se asentó y la segunda sigue en línea: la
    // puerta no cae entre generaciones de la misma cola.
    expect(isNativeGateTaken()).toBe(true);
    await vi.waitFor(() => expect(world.promptStarted).toBe(2));
    b2.release();
    await p2;
    expect(isNativeGateTaken()).toBe(false);
  });

  it("con la puerta tomada por una generación real de la fachada, reembedMissing() devuelve sin computar", async () => {
    await llamaEngine.load(FILENAME);
    const b1 = newBlocker();
    world.blockers = [b1];
    const p1 = llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
    });
    await vi.waitFor(() => expect(world.promptStarted).toBe(1));
    expect(isNativeGateTaken()).toBe(true);
    const progress = await reembedMissing();
    expect(world.embedded).toEqual([]);
    expect(progress.running).toBe(false);
    b1.release();
    await p1;
    expect(isNativeGateTaken()).toBe(false);
  });
});

describe("isGenerating: la pregunta sobre una foto no descarga el chat mientras escribe", () => {
  it("es true con una generación en línea (encolada o corriendo) y false al asentarse", async () => {
    await llamaEngine.load(FILENAME);
    expect(llamaEngine.isGenerating).toBe(false);
    const b1 = newBlocker();
    world.blockers = [b1];
    const p1 = llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
    });
    // Al llamar ya cuenta, antes de que el doble arranque.
    expect(llamaEngine.isGenerating).toBe(true);
    await vi.waitFor(() => expect(world.promptStarted).toBe(1));
    expect(llamaEngine.isGenerating).toBe(true);
    b1.release();
    await p1;
    expect(llamaEngine.isGenerating).toBe(false);
  });
});
