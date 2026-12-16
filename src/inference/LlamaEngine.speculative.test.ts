/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * LlamaEngine.speculative.test.ts — la fachada del motor con la
 * decodificación especulativa (speculative.ts): cuándo carga el
 * borrador, que la generación lleve su predictor y lo suelte,
 * que la aceptación quede leída y asentada, y que cualquier
 * fallo deje el objetivo solo.
 *
 * node-llama-cpp se sustituye en la costura del módulo, como en
 * LlamaEngine.telemetry.test.ts; la foto de la máquina, en la de
 * node:os; la huella, en la de verifiedModelPath. El fichero del
 * borrador existe de verdad en un directorio temporal, con su
 * tamaño firmado (disperso), porque la presencia se mira en
 * disco.
 */

import { closeSync, mkdtempSync, openSync, rmSync, ftruncateSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const GIB = 1024 * 1024 * 1024;

const fake = vi.hoisted(() => ({
  totalRam: 16 * 1024 * 1024 * 1024,
  freeRam: 15 * 1024 * 1024 * 1024,
  failDraftLoad: false,
  incompatible: false,
  loadedPaths: [] as string[],
  contexts: [] as Array<{ path: string; opts: Record<string, unknown>; disposed: boolean }>,
  models: [] as Array<{ path: string; disposed: boolean }>,
  sequences: [] as Array<{ owner: string; opts: unknown; disposed: boolean }>,
  predictors: [] as Array<{ draftSequenceOwner: string; options: unknown }>,
  predictions: { used: 7, unused: 1, validated: 7, refuted: 2 },
}));

vi.mock("node:os", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:os")>();
  return {
    ...real,
    totalmem: () => fake.totalRam,
    freemem: () => fake.freeRam,
  };
});

vi.mock("node-llama-cpp", () => {
  class FakeSession {
    constructor(_opts: unknown) {}
    setChatHistory(_history: unknown): void {}
    getChatHistory(): unknown[] {
      return [];
    }
    async prompt(_text: string, opts: { onTextChunk?: (chunk: string) => void }): Promise<string> {
      for (const chunk of ["uno ", "dos ", "tres."]) opts.onTextChunk?.(chunk);
      return "uno dos tres.";
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(_text: string, opts: { onTextChunk?: (chunk: string) => void }): Promise<string> {
      opts.onTextChunk?.("hola.");
      return "hola.";
    }
  }
  class DraftSequenceTokenPredictor {
    constructor(draftSequence: { owner: string }, options: unknown) {
      fake.predictors.push({ draftSequenceOwner: draftSequence.owner, options });
    }
  }
  const makeModel = (path: string) => {
    const model = { path, disposed: false };
    fake.models.push(model);
    return {
      tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      gpuLayers: 0,
      fileInfo: { metadata: {} },
      createContext: async (opts: Record<string, unknown>) => {
        const ctx = { path, opts, disposed: false };
        fake.contexts.push(ctx);
        return {
          // El chequeo nativo de compatibilidad que el predictor
          // hace al empezar (ensureDraftContextIsCompatibleForSpeculative).
          _ctx: {
            path,
            ensureDraftContextIsCompatibleForSpeculative: (draft: { path: string }) => {
              if (fake.incompatible) {
                throw new Error(`motor falso: ${draft.path} no casa con ${path}`);
              }
            },
          },
          contextSize: opts.contextSize,
          flashAttention: opts.flashAttention ?? false,
          kvCacheKeyType: opts.experimentalKvCacheKeyType === "Q8_0" ? 8 : 1,
          kvCacheValueType: opts.experimentalKvCacheValueType === "Q8_0" ? 8 : 1,
          getSequence: (seqOpts?: unknown) => {
            const seq = { owner: path, opts: seqOpts, disposed: false };
            fake.sequences.push(seq);
            return {
              owner: path,
              get tokenPredictions() {
                return fake.predictions;
              },
              dispose: async () => {
                seq.disposed = true;
              },
            };
          },
          dispose: async () => {
            ctx.disposed = true;
          },
        };
      },
      dispose: async () => {
        model.disposed = true;
      },
    };
  };
  return {
    getLlama: async () => ({
      loadModel: async (opts: { modelPath: string }) => {
        fake.loadedPaths.push(opts.modelPath);
        if (fake.failDraftLoad && opts.modelPath.includes("0.5b")) {
          throw new Error("motor falso: el borrador no carga");
        }
        return makeModel(opts.modelPath);
      },
    }),
    LlamaChatSession: FakeSession,
    LlamaCompletion: FakeCompletion,
    DraftSequenceTokenPredictor,
  };
});

vi.mock("../core/loadPath.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../core/loadPath.js")>();
  return {
    ...real,
    verifiedModelPath: async (_dir: string, entry: { id: string }) => `/fake/${entry.id}.gguf`,
  };
});

import { DESKTOP_CATALOG } from "../core/catalog.js";
import { estimateWorkingSet, KV_FP16_BYTES } from "../core/ram.js";
import { llamaEngine, setLlamaModelsDir, setSpeculativeSettingReader } from "./LlamaEngine.js";
import { _setSpeculativeDraftsForTests } from "./speculative.js";
import { clearTelemetry, getRecentTelemetry } from "./telemetry.js";

const TARGET = "qwen2.5-7b-instruct-q4km";
const DRAFT = "qwen2.5-0.5b-instruct-q4km";
const TARGET_FILE = `${TARGET}.gguf`;
const draftEntry = DESKTOP_CATALOG.find((e) => e.id === DRAFT)!;
const targetEntry = DESKTOP_CATALOG.find((e) => e.id === TARGET)!;

let dir = "";

function writeDraftFile(bytes: number): void {
  const fd = openSync(join(dir, `${DRAFT}.gguf`), "w");
  try {
    ftruncateSync(fd, bytes);
  } finally {
    closeSync(fd);
  }
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-spec-"));
  setLlamaModelsDir(dir);
  // El catálogo de PC no ofrece ninguna pareja (la medida del
  // 2026-12-16 no dejó ninguna más rápida): la del móvil, solo aquí,
  // para ejercer la carga con borrador.
  _setSpeculativeDraftsForTests({ [TARGET]: DRAFT });
});

afterAll(() => {
  _setSpeculativeDraftsForTests(null);
  setSpeculativeSettingReader(null);
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  fake.totalRam = 16 * GIB;
  fake.freeRam = 15 * GIB;
  fake.failDraftLoad = false;
  fake.incompatible = false;
  fake.loadedPaths = [];
  fake.contexts = [];
  fake.models = [];
  fake.sequences = [];
  fake.predictors = [];
  writeDraftFile(draftEntry.fileBytes);
  setSpeculativeSettingReader(async () => true);
  clearTelemetry();
});

afterEach(async () => {
  await llamaEngine.unload();
});

describe("la carga del borrador", () => {
  it("ajuste encendido, pareja, máquina grande y borrador en disco: carga los dos al mismo contexto", async () => {
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toEqual([`/fake/${TARGET}.gguf`, `/fake/${DRAFT}.gguf`]);
    const draftCtx = fake.contexts.find((c) => c.path.includes(DRAFT))!;
    expect(draftCtx.opts.contextSize).toBe(4096);
    expect(llamaEngine.getSpeculativeState()).toEqual({ draftId: DRAFT, skipped: null });
  });

  it("con la KV del objetivo en q8, el borrador nace también en q8", async () => {
    await llamaEngine.load(TARGET_FILE, "Q8_0", { contextSize: 4096 });
    const draftCtx = fake.contexts.find((c) => c.path.includes(DRAFT))!;
    expect(draftCtx.opts.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(draftCtx.opts.experimentalKvCacheValueType).toBe("Q8_0");
  });

  it("apagado (el valor por defecto, sin lector): el objetivo va solo", async () => {
    setSpeculativeSettingReader(null);
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toEqual([`/fake/${TARGET}.gguf`]);
    expect(llamaEngine.getSpeculativeState()).toEqual({ draftId: null, skipped: "off" });
  });

  it("si leer el ajuste falla, cuenta como apagado", async () => {
    setSpeculativeSettingReader(async () => {
      throw new Error("bóveda cerrada");
    });
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(llamaEngine.getSpeculativeState().skipped).toBe("off");
  });

  it("con las parejas reales del catálogo (ninguna), hasta el Qwen2.5-7B va solo", async () => {
    _setSpeculativeDraftsForTests(null);
    try {
      await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
      expect(fake.loadedPaths).toEqual([`/fake/${TARGET}.gguf`]);
      expect(llamaEngine.getSpeculativeState()).toEqual({ draftId: null, skipped: "no-pair" });
    } finally {
      _setSpeculativeDraftsForTests({ [TARGET]: DRAFT });
    }
  });

  it("un modelo sin pareja medida va solo", async () => {
    await llamaEngine.load("qwen3-0.6b-q4km.gguf", undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toHaveLength(1);
    expect(llamaEngine.getSpeculativeState().skipped).toBe("no-pair");
  });

  it("menos de 8 GiB de RAM total: va solo", async () => {
    fake.totalRam = 7 * GIB;
    fake.freeRam = 6 * GIB;
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toHaveLength(1);
    expect(llamaEngine.getSpeculativeState().skipped).toBe("small-device");
  });

  it("borrador sin descargar, o con otro tamaño: va solo", async () => {
    writeDraftFile(draftEntry.fileBytes - 1);
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toHaveLength(1);
    expect(llamaEngine.getSpeculativeState().skipped).toBe("no-draft");
  });

  it("si los dos no caben juntos, va solo y no se quita contexto", async () => {
    // Cabe el objetivo (el contexto aprobado manda) pero no el par.
    fake.freeRam = estimateWorkingSet(targetEntry, 4096, KV_FP16_BYTES).totalBytes + 1024;
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toHaveLength(1);
    expect(llamaEngine.getModelInfo()?.nCtx).toBe(4096);
    expect(llamaEngine.getSpeculativeState().skipped).toBe("no-room");
  });

  it("si el borrador falla al cargar, el objetivo sigue solo y genera", async () => {
    fake.failDraftLoad = true;
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(llamaEngine.isLoaded).toBe(true);
    expect(llamaEngine.getSpeculativeState()).toEqual({ draftId: null, skipped: "load-failed" });
    const text = await llamaEngine.generate({ messages: [{ role: "user", content: "hola" }], nPredict: 32 });
    expect(text).toBe("uno dos tres.");
    expect(fake.predictors).toHaveLength(0);
  });

  it("si la librería no da el borrador por compatible, lo suelta y el objetivo va solo", async () => {
    fake.incompatible = true;
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    expect(fake.loadedPaths).toHaveLength(2);
    expect(llamaEngine.getSpeculativeState()).toEqual({ draftId: null, skipped: "incompatible" });
    const draftCtx = fake.contexts.find((c) => c.path.includes(DRAFT))!;
    const draftModel = fake.models.find((m) => m.path.includes(DRAFT))!;
    expect(draftCtx.disposed).toBe(true);
    expect(draftModel.disposed).toBe(true);
    await llamaEngine.generate({ messages: [{ role: "user", content: "hola" }], nPredict: 16 });
    expect(fake.predictors).toHaveLength(0);
  });

  it("descargar suelta también el borrador", async () => {
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    await llamaEngine.unload();
    expect(fake.contexts.every((c) => c.disposed)).toBe(true);
    expect(fake.models.every((m) => m.disposed)).toBe(true);
    expect(llamaEngine.getSpeculativeState()).toEqual({ draftId: null, skipped: null });
  });
});

describe("la generación con borrador", () => {
  it("la secuencia lleva el predictor del borrador, la aceptación queda leída y las dos secuencias se sueltan", async () => {
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    const text = await llamaEngine.generate({ messages: [{ role: "user", content: "hola" }], nPredict: 32 });
    expect(text).toBe("uno dos tres.");
    expect(fake.predictors).toHaveLength(1);
    expect(fake.predictors[0]!.draftSequenceOwner).toContain(DRAFT);
    expect(fake.predictors[0]!.options).toEqual({ minTokens: 0, maxTokens: 4, minConfidence: 0.6 });
    const targetSeq = fake.sequences.find((s) => s.owner.includes(TARGET))!;
    expect((targetSeq.opts as { tokenPredictor?: unknown }).tokenPredictor).toBeDefined();
    expect(fake.sequences.every((s) => s.disposed)).toBe(true);
    expect(llamaEngine.lastSpeculativeStats).toEqual({ proposed: 9, accepted: 7 });
    const event = getRecentTelemetry(5)[0]!;
    expect(event.draftProposed).toBe(9);
    expect(event.draftAccepted).toBe(7);
  });

  it("sin borrador, la secuencia va sin predictor y no hay cifra de aceptación", async () => {
    setSpeculativeSettingReader(async () => false);
    await llamaEngine.load(TARGET_FILE, undefined, { contextSize: 4096 });
    await llamaEngine.generate({ prompt: "di hola", nPredict: 16 });
    expect(fake.predictors).toHaveLength(0);
    expect(fake.sequences).toHaveLength(1);
    expect(fake.sequences[0]!.opts).toBeUndefined();
    expect(llamaEngine.lastSpeculativeStats).toBeNull();
    const event = getRecentTelemetry(5)[0]!;
    expect(event.draftProposed).toBeUndefined();
  });
});
