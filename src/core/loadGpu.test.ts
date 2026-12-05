/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * loadGpu.test.ts — la batería de VEL-4 (el bloque
 * VELOCIDAD): la descarga a GPU expresa, leída de vuelta y
 * visible, sobre las dos vías de carga del chat (el núcleo
 * `LocalEngine` y la fachada `LlamaEngine`), más su
 * visibilidad en la medición de G-1 que el gestor asienta.
 *
 * Hasta esta tanda ningún `loadModel` pedía `gpuLayers` ni
 * nadie leía `model.gpuLayers` tras cargar: la aceleración
 * era una esperanza escrita en un comentario. La cura pide
 * `gpuLayers: "auto"` expreso en las dos vías y deja las
 * capas que la librería resolvió de verdad en la lectura
 * de vuelta (`LoadReadback.gpuLayers`), de donde el gestor
 * las asienta en la medición que la superficie de G-1
 * enseña («corrió en el procesador» / «N capas en la
 * tarjeta gráfica», hechos leídos, nunca prometidos).
 *
 * La batería cobra también el fallo del dirimen de
 * `useMmap` (medido en el acto 0 de VEL-4 y asentado en el
 * checkpoint: sin ganancia clara más allá del ruido y, en
 * la vía staged, con un cambio al mecanismo D-4 que la
 * ganancia no paga): ningún `loadModel` del chat lo pasa.
 *
 * La forma es la de loadOptions.test.ts: las dos vías
 * corren enteras con node-llama-cpp sustituido en la
 * costura del módulo; el doble del modelo resuelve sus
 * capas configurables para cobrar que la lectura registra
 * lo resuelto y no un cero fijo. El gestor corre con sus
 * dependencias sustituidas, como en modelManager.test.ts.
 */

import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  gpuLayersResolved: 0,
  loadModelCalls: [] as Array<Record<string, unknown>>,
  createContextCalls: [] as Array<Record<string, unknown>>,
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
  const makeModel = (_loadOpts: Record<string, unknown>) => ({
    tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
    get flashAttentionSupported(): boolean {
      return true;
    },
    get defaultContextFlashAttention(): "auto" {
      return "auto";
    },
    get gpuLayers(): number {
      return fake.gpuLayersResolved;
    },
    fileInfo: { metadata: {} },
    createContext: async (opts: Record<string, unknown>) => {
      fake.createContextCalls.push(opts);
      const kvType = opts.experimentalKvCacheKeyType === "Q8_0" ? 8 : 1;
      return {
        contextSize: opts.contextSize,
        get flashAttention(): boolean {
          return true;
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
  });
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

import type { GgmlType } from "node-llama-cpp";
import type { CatalogEntry } from "./catalog.js";
import { LocalEngine, type LoadReadback } from "./engine.js";
import { llamaEngine, setLlamaModelsDir } from "../inference/LlamaEngine.js";
import { ModelManager, type ModelManagerDeps } from "../../app/electron/modelManager.js";
import type { DiskState } from "../../app/electron/core/library.js";

const GiB = 1024 * 1024 * 1024;
const MiB = 1024 * 1024;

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

const dir = await mkdtemp(path.join(os.tmpdir(), "nido-load-gpu-"));
fake.filePath = path.join(dir, "motor-falso.gguf");
await writeFile(fake.filePath, payload);
setLlamaModelsDir(dir);
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => {
  fake.gpuLayersResolved = 0;
  fake.loadModelCalls = [];
  fake.createContextCalls = [];
});

describe("VEL-4 · la vía del núcleo: la descarga a GPU, expresa y leída", () => {
  it("pide gpuLayers «auto» expreso al cargar y, por el dirimen medido, no pasa useMmap", async () => {
    const engine = await LocalEngine.load(dir, entry, 2048);
    expect(fake.loadModelCalls).toHaveLength(1);
    expect(fake.loadModelCalls[0]!.gpuLayers).toBe("auto");
    expect(fake.loadModelCalls[0]).not.toHaveProperty("useMmap");
    await engine.unload();
  });

  it("la lectura de vuelta registra las capas que el modelo resolvió, no la esperanza", async () => {
    fake.gpuLayersResolved = 7;
    const engine = await LocalEngine.load(dir, entry, 2048);
    expect(engine.loadReadback?.gpuLayers).toBe(7);
    await engine.unload();
    // Y en una máquina sin GPU la lectura dice 0: la verdad
    // de la máquina, no un null que la esconda.
    fake.gpuLayersResolved = 0;
    const engineCpu = await LocalEngine.load(dir, entry, 2048);
    expect(engineCpu.loadReadback?.gpuLayers).toBe(0);
    await engineCpu.unload();
  });
});

describe("VEL-4 · la fachada: la descarga a GPU, expresa y leída", () => {
  it("pide gpuLayers «auto» expreso al cargar y, por el dirimen medido, no pasa useMmap", async () => {
    await llamaEngine.load("qwen3-0.6b-q4km.gguf");
    expect(fake.loadModelCalls).toHaveLength(1);
    expect(fake.loadModelCalls[0]!.gpuLayers).toBe("auto");
    expect(fake.loadModelCalls[0]).not.toHaveProperty("useMmap");
    await llamaEngine.unload();
  });

  it("la lectura de vuelta registra las capas que el modelo resolvió, no la esperanza", async () => {
    fake.gpuLayersResolved = 12;
    await llamaEngine.load("qwen3-0.6b-q4km.gguf");
    expect(llamaEngine.getLoadReadback()?.gpuLayers).toBe(12);
    await llamaEngine.unload();
  });
});

describe("VEL-4 · la visibilidad: la medición de G-1 se asienta con lo leído", () => {
  const A = "qwen3-0.6b-q4km";
  const installed = (id: string): DiskState => ({
    kind: "installed",
    bytes: 1,
    verified: true,
    source: "scan",
  });

  function depsWith(readback: LoadReadback | undefined): Partial<ModelManagerDeps> {
    let rss = 500 * MiB;
    return {
      // La carga falsa hace crecer el RSS durante la carga:
      // es el delta que la medición de G-1 asienta.
      loadEngine: async () => {
        rss += 400 * MiB;
        return {
          unload: async () => undefined,
          countTokens: () => 0,
          ...(readback ? { loadReadback: readback } : {}),
        };
      },
      census: async () => new Map([[A, installed(A)]]),
      snapshot: () => ({ totalRamBytes: 16 * GiB }),
      rssBytes: () => rss,
    };
  }

  it("con lectura del motor, la medición lleva las capas y la flash attention que corrieron", async () => {
    const manager = await ModelManager.open(
      dir,
      depsWith({
        flashAttentionSupported: true,
        defaultContextFlashAttention: "auto",
        contextFlashAttention: true,
        kvCacheKeyType: 1 as GgmlType,
        kvCacheValueType: 1 as GgmlType,
        gpuLayers: 0,
      }),
    );
    await manager.activate(A);
    const m = manager.measurementFor(A);
    expect(m).not.toBeNull();
    expect(m!.gpuLayers).toBe(0);
    expect(m!.flashAttention).toBe(true);
  });

  it("sin lectura del motor, la medición deja los dos campos a null: el hueco se declara, no se inventa", async () => {
    const manager = await ModelManager.open(dir, depsWith(undefined));
    await manager.activate(A);
    const m = manager.measurementFor(A);
    expect(m).not.toBeNull();
    expect(m!.gpuLayers).toBeNull();
    expect(m!.flashAttention).toBeNull();
  });
});
