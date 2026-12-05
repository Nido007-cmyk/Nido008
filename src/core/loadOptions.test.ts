/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * loadOptions.test.ts — la batería de opciones de carga de
 * VEL-1 (el bloque VELOCIDAD): flash attention expresa, leída
 * de vuelta y con cascada, sobre las dos vías de carga del
 * chat (el núcleo `LocalEngine` y la fachada `LlamaEngine`).
 *
 * Hasta esta tanda ninguna vía pedía flash attention ni leía
 * lo que la librería resolvía: corría el defecto de
 * node-llama-cpp sin que la casa lo pidiera ni lo supiera. La
 * cura nace en «auto» a nivel de modelo (la forma del móvil:
 * su perfil CPU la corre en «auto» y cae al perfil siguiente
 * si la creación falla), intenta el contexto con ella y, si
 * la creación lanza, reintenta sin ella y sin error. Lo que
 * corrió se lee de vuelta de los getters del motor y queda
 * registrado en el resultado de carga (`LoadReadback`), que
 * VEL-4 consumirá junto a las capas.
 *
 * La batería cobra el llamante real: las dos vías corren
 * enteras, con node-llama-cpp sustituido en la costura del
 * módulo y `verifiedModelPath` en la suya (los precedentes de
 * engine.test.ts y de LlamaEngine.telemetry.test.ts). El
 * doble del modelo resuelve su defecto como la librería real
 * (lo pedido, o «auto» si nadie pide, o false si el modelo no
 * la soporta) y su creación de contexto puede fallar a la
 * primera cuando se le pide flash attention, para cobrar la
 * cascada. Ningún modelo real se carga aquí.
 */

import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  faSupported: true,
  failFirstFaContext: false,
  failKvContexts: false,
  loadModelCalls: [] as Array<Record<string, unknown>>,
  createContextCalls: [] as Array<Record<string, unknown>>,
  contextAttempts: 0,
  filePath: "",
}));

vi.mock("node-llama-cpp", () => {
  class FakeSession {
    constructor(_opts: unknown) {}
    async prompt(
      _prompt: string,
      opts: { onToken?: () => void },
    ): Promise<string> {
      opts.onToken?.();
      return " respuesta ";
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(
      _text: string,
      opts: { onTextChunk?: (chunk: string) => void },
    ): Promise<string> {
      opts.onTextChunk?.(" respuesta ");
      return " respuesta ";
    }
  }
  const makeModel = (loadOpts: Record<string, unknown>) => {
    const requested = loadOpts.defaultContextFlashAttention as
      | boolean
      | "auto"
      | undefined;
    // La resolución de la librería real (LlamaModel.js de la
    // 3.22.3): lo pedido, o «auto» si nadie pide, o false si
    // el modelo no la soporta.
    const resolvedDefault: boolean | "auto" = fake.faSupported
      ? (requested ?? "auto")
      : false;
    return {
      tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
      get flashAttentionSupported(): boolean {
        return fake.faSupported;
      },
      get defaultContextFlashAttention(): boolean | "auto" {
        return resolvedDefault;
      },
      get gpuLayers(): number {
        return 0;
      },
      fileInfo: { metadata: {} },
      createContext: async (opts: Record<string, unknown>) => {
        fake.createContextCalls.push(opts);
        fake.contextAttempts += 1;
        if (
          fake.failFirstFaContext &&
          opts.flashAttention === true &&
          fake.contextAttempts === 1
        ) {
          throw new Error(
            "modelo falso: este modelo no crea contexto con flash attention",
          );
        }
        if (fake.failKvContexts && opts.experimentalKvCacheKeyType === "Q8_0") {
          throw new Error(
            "modelo falso: este modelo no crea contexto con la KV a q8",
          );
        }
        // La herencia de la librería real: lo pedido al
        // contexto, o el defecto resuelto del modelo.
        const effective = (opts.flashAttention as boolean | "auto" | undefined) ?? resolvedDefault;
        // Los tipos de KV leídos de vuelta, en la enumeración
        // ggml de la librería real (F16 = 1, Q8_0 = 8): lo
        // pedido con las opciones experimentales, o F16.
        const kvType = opts.experimentalKvCacheKeyType === "Q8_0" ? 8 : 1;
        return {
          contextSize: opts.contextSize,
          get flashAttention(): boolean | "auto" {
            return effective;
          },
          get kvCacheKeyType(): number {
            return kvType;
          },
          get kvCacheValueType(): number {
            return kvType;
          },
          getSequence: () => ({ dispose: async () => undefined }),
          dispose: async () => undefined,
        };
      },
      dispose: async () => undefined,
    };
  };
  return {
    getLlama: async () => ({
      loadModel: async (opts: Record<string, unknown>) => {
        fake.loadModelCalls.push(opts);
        return makeModel(opts);
      },
    }),
    LlamaChatSession: FakeSession,
    LlamaCompletion: FakeCompletion,
  };
});

vi.mock("./loadPath.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./loadPath.js")>();
  return {
    ...real,
    verifiedModelPath: async () => fake.filePath,
  };
});

import type { CatalogEntry } from "./catalog.js";
import { LocalEngine } from "./engine.js";
import { llamaEngine, setLlamaModelsDir } from "../inference/LlamaEngine.js";

const payload = Buffer.from("gguf falso pero con su huella en regla");
const entry: CatalogEntry = {
  id: "motor-falso",
  label: "Motor falso",
  kind: "llm",
  fileBytes: payload.length,
  arch: { layers: 1, kvHeads: 1, headDim: 8, vocab: 100 },
  maxContext: 2048,
  license: "MIT",
  sourceUrl: "https://example.invalid/motor-falso.gguf",
  revision: "test",
  sha256: createHash("sha256").update(payload).digest("hex"),
  role: "light",
  internalNote: "fixture",
};

const dir = await mkdtemp(path.join(os.tmpdir(), "nido-load-options-"));
fake.filePath = path.join(dir, "motor-falso.gguf");
await writeFile(fake.filePath, payload);
setLlamaModelsDir(dir);
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => {
  fake.faSupported = true;
  fake.failFirstFaContext = false;
  fake.failKvContexts = false;
  fake.loadModelCalls = [];
  fake.createContextCalls = [];
  fake.contextAttempts = 0;
});

describe("VEL-1 · la vía del núcleo: flash attention expresa, leída y en cascada", () => {
  it("pide flash attention expresa: el modelo nace en «auto» y el contexto se intenta con ella, sin tocar lote ni hilos", async () => {
    const engine = await LocalEngine.load(dir, entry, 2048);
    expect(fake.loadModelCalls).toHaveLength(1);
    expect(fake.loadModelCalls[0]!.defaultContextFlashAttention).toBe("auto");
    expect(fake.createContextCalls).toHaveLength(1);
    expect(fake.createContextCalls[0]!.flashAttention).toBe(true);
    expect(fake.createContextCalls[0]!.batchSize).toBe(512);
    expect(fake.createContextCalls[0]!.threads).toBe(0);
    expect(fake.createContextCalls[0]!.contextSize).toBe(2048);
    await engine.unload();
  });

  it("registra la lectura de vuelta en el resultado de carga", async () => {
    const engine = await LocalEngine.load(dir, entry, 2048);
    expect(engine.loadReadback).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: true,
      kvCacheKeyType: 1,
      kvCacheValueType: 1,
      gpuLayers: 0,
    });
    await engine.unload();
  });

  it("cae en cascada sin flash attention cuando la creación con ella lanza, y la lectura registra lo que corrió", async () => {
    fake.failFirstFaContext = true;
    const engine = await LocalEngine.load(dir, entry, 2048);
    expect(fake.createContextCalls).toHaveLength(2);
    expect(fake.createContextCalls[0]!.flashAttention).toBe(true);
    expect(fake.createContextCalls[1]!.flashAttention).toBe(false);
    expect(engine.loadReadback).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: false,
      kvCacheKeyType: 1,
      kvCacheValueType: 1,
      gpuLayers: 0,
    });
    await engine.unload();
  });
});

describe("VEL-3B · la vía del núcleo: la KV nace con el tipo que el plan declara", () => {
  it("con plan q8 pide el par homogéneo Q8_0 y la lectura de vuelta lo registra (8/8)", async () => {
    const engine = await LocalEngine.load(dir, entry, 2048, "Q8_0");
    expect(fake.createContextCalls).toHaveLength(1);
    expect(fake.createContextCalls[0]!.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(fake.createContextCalls[0]!.experimentalKvCacheValueType).toBe("Q8_0");
    expect(engine.loadReadback).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: true,
      kvCacheKeyType: 8,
      kvCacheValueType: 8,
      gpuLayers: 0,
    });
    await engine.unload();
  });

  it("cae en cascada a F16 cuando la creación con la KV del plan lanza, y la lectura registra lo que corrió", async () => {
    fake.failKvContexts = true;
    const engine = await LocalEngine.load(dir, entry, 2048, "Q8_0");
    expect(fake.createContextCalls).toHaveLength(3);
    expect(fake.createContextCalls[0]!.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(fake.createContextCalls[1]!.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(fake.createContextCalls[2]!.experimentalKvCacheKeyType).toBeUndefined();
    expect(fake.createContextCalls[2]!.flashAttention).toBe(false);
    expect(engine.loadReadback).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: false,
      kvCacheKeyType: 1,
      kvCacheValueType: 1,
      gpuLayers: 0,
    });
    await engine.unload();
  });
});

describe("VEL-1 · la fachada: flash attention expresa, leída y en cascada", () => {
  it("pide flash attention expresa: el modelo nace en «auto» y el contexto se intenta con ella, sin tocar lote ni hilos", async () => {
    await llamaEngine.load("qwen3-0.6b-q4km.gguf");
    expect(fake.loadModelCalls).toHaveLength(1);
    expect(fake.loadModelCalls[0]!.defaultContextFlashAttention).toBe("auto");
    expect(fake.createContextCalls).toHaveLength(1);
    expect(fake.createContextCalls[0]!.flashAttention).toBe(true);
    expect(fake.createContextCalls[0]!.batchSize).toBe(512);
    expect(fake.createContextCalls[0]!.threads).toBe(0);
    await llamaEngine.unload();
  });

  it("registra la lectura de vuelta en el resultado de carga", async () => {
    await llamaEngine.load("qwen3-0.6b-q4km.gguf");
    expect(llamaEngine.getLoadReadback()).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: true,
      kvCacheKeyType: 1,
      kvCacheValueType: 1,
      gpuLayers: 0,
    });
    await llamaEngine.unload();
  });

  it("cae en cascada sin flash attention cuando la creación con ella lanza, y la lectura registra lo que corrió", async () => {
    fake.failFirstFaContext = true;
    await llamaEngine.load("qwen3-0.6b-q4km.gguf");
    expect(fake.createContextCalls).toHaveLength(2);
    expect(fake.createContextCalls[0]!.flashAttention).toBe(true);
    expect(fake.createContextCalls[1]!.flashAttention).toBe(false);
    expect(llamaEngine.getLoadReadback()).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: false,
      kvCacheKeyType: 1,
      kvCacheValueType: 1,
      gpuLayers: 0,
    });
    await llamaEngine.unload();
  });
});

describe("VEL-3B · la fachada: la KV nace con el tipo que el plan declara", () => {
  it("con el tipo q8 del gestor pide el par homogéneo Q8_0 y la lectura de vuelta lo registra (8/8)", async () => {
    await llamaEngine.load("qwen3-0.6b-q4km.gguf", "Q8_0");
    expect(fake.createContextCalls).toHaveLength(1);
    expect(fake.createContextCalls[0]!.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(fake.createContextCalls[0]!.experimentalKvCacheValueType).toBe("Q8_0");
    expect(llamaEngine.getLoadReadback()).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: true,
      kvCacheKeyType: 8,
      kvCacheValueType: 8,
      gpuLayers: 0,
    });
    await llamaEngine.unload();
  });

  it("cae en cascada a F16 cuando la creación con la KV del plan lanza, y la lectura registra lo que corrió", async () => {
    fake.failKvContexts = true;
    await llamaEngine.load("qwen3-0.6b-q4km.gguf", "Q8_0");
    expect(fake.createContextCalls).toHaveLength(3);
    expect(fake.createContextCalls[0]!.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(fake.createContextCalls[1]!.experimentalKvCacheKeyType).toBe("Q8_0");
    expect(fake.createContextCalls[2]!.experimentalKvCacheKeyType).toBeUndefined();
    expect(fake.createContextCalls[2]!.flashAttention).toBe(false);
    expect(llamaEngine.getLoadReadback()).toEqual({
      flashAttentionSupported: true,
      defaultContextFlashAttention: "auto",
      contextFlashAttention: false,
      kvCacheKeyType: 1,
      kvCacheValueType: 1,
      gpuLayers: 0,
    });
    await llamaEngine.unload();
  });
});
