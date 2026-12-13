/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * modelLoadPlanWiring.test.ts — la batería de H-3 (ronda 9,
 * Enmienda R9 §3): un solo plan manda en la carga.
 *
 * Hasta aquí el gestor juzgaba un plan y la fachada planeaba
 * otro: la inyección descartaba el contexto aprobado y el
 * motor cargaba con el plan de la fachada, juzgado sobre una
 * foto sin el crédito del residente saliente (la asimetría
 * inversa de H-4), y un plan rojo de la fachada ni siquiera
 * frenaba la carga: el suelo de 2048 cargaba en silencio.
 *
 * El arnés combina los dos precedentes: el de la fachada de
 * LlamaEngine.crashGuard.test.ts (doble nativo en la costura
 * del módulo, verifiedModelPath en la suya, foto de la
 * máquina fijada sustituyendo node:os, directorio de modelos
 * real y temporal porque el registro del CrashGuard vive en
 * un fichero junto a los modelos) y, para el caso 5, el
 * gestor real cableado a la fachada real con la inyección
 * en su forma de producción (la de services.ts).
 *
 * Las escenas están medidas por sonda contra la punta:
 * foto {8 GiB, 2,2 GB libres} → el 0.6B planea green@8192;
 * foto {8 GiB, 300 MB libres} → el 0.6B planea red@2048;
 * el 0.6B residente desde una foto limpia de 16 GiB (@32768,
 * huella 5,16 GiB) y el 1.7B sobre {16 GiB, 2 GiB libres}:
 * sin crédito yellow@4096, con el crédito simétrico
 * green@16384.
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const GIB = 1024 * 1024 * 1024;
const MIB = 1024 * 1024;

const world = vi.hoisted(() => ({
  modelsDir: "",
  created: [] as number[],
  pendingAtCreate: null as null | {
    crashes: number;
    pending: { model: string; nCtx: number; at: number } | null;
  },
  totalBytes: 8 * 1024 * 1024 * 1024,
  freeBytes: 2_200_000_000,
  failAbove: Number.POSITIVE_INFINITY,
}));

vi.mock("node:os", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:os")>();
  return {
    ...real,
    default: real,
    totalmem: () => world.totalBytes,
    freemem: () => world.freeBytes,
  };
});

// El doble se registra contra la ruta resuelta de la copia
// de la raíz: este fichero vive en app/electron y el nombre
// desnudo resolvería a la copia de app/node_modules, que no
// es la que la fachada (src/inference) importa.
vi.mock("../../node_modules/node-llama-cpp/dist/index.js", () => {
  class FakeSession {
    constructor(_opts: unknown) {}
    setChatHistory(_history: unknown): void {}
    getChatHistory(): unknown[] {
      return [];
    }
    async prompt(): Promise<string> {
      return "";
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(): Promise<string> {
      return "";
    }
  }
  const fakeModel = {
    tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
    createContext: async (opts: { contextSize: number }) => {
      world.created.push(opts.contextSize);
      // El doble lee el registro dentro de su createContext:
      // la marca tiene que estar ya en el fichero.
      try {
        world.pendingAtCreate = JSON.parse(
          readFileSync(path.join(world.modelsDir, "nido-crash-guard.json"), "utf8"),
        );
      } catch {
        world.pendingAtCreate = null;
      }
      if (opts.contextSize > world.failAbove) {
        throw new Error(
          `fake native: context size ${opts.contextSize} too large for this device`,
        );
      }
      return {
        contextSize: opts.contextSize,
        flashAttention: true,
        kvCacheKeyType: "F16",
        kvCacheValueType: "F16",
        getSequence: () => ({ dispose: async () => undefined }),
        dispose: async () => undefined,
      };
    },
    dispose: async () => undefined,
    fileInfo: { metadata: {} },
    flashAttentionSupported: true,
    defaultContextFlashAttention: "auto",
    gpuLayers: 0,
  };
  return {
    getLlama: async () => ({ loadModel: async () => fakeModel }),
    LlamaChatSession: FakeSession,
    LlamaCompletion: FakeCompletion,
  };
});

vi.mock("../../src/core/loadPath.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/core/loadPath.js")>();
  return {
    ...real,
    verifiedModelPath: async (_dir: string, entry: { id: string }) =>
      `/fake/${entry.id}.gguf`,
  };
});

import { llamaEngine, setLlamaModelsDir } from "../../src/inference/LlamaEngine.js";
import { DESKTOP_CATALOG } from "../../src/core/catalog.js";
import {
  estimateWorkingSet,
  kvBytesPerElement,
  planDesktopContext,
} from "../../src/core/ram.js";
import { ModelManager } from "./modelManager.ts";
import { readServicesSource } from "./servicesSource.testkit.js";

const A = "qwen3-0.6b-q4km";
const B = "qwen3-1.7b-q4km";
const entry = (id: string) => DESKTOP_CATALOG.find((e) => e.id === id)!;

beforeAll(async () => {
  world.modelsDir = await mkdtemp(path.join(os.tmpdir(), "nido-load-plan-"));
  setLlamaModelsDir(world.modelsDir);
});

afterEach(async () => {
  await llamaEngine.unload();
  world.created = [];
  world.pendingAtCreate = null;
  world.totalBytes = 8 * GIB;
  world.freeBytes = 2_200_000_000;
  world.failAbove = Number.POSITIVE_INFINITY;
});

afterAll(async () => {
  await rm(world.modelsDir, { recursive: true, force: true });
});

describe("tanda del rojo · paso 7 · H-3: un solo plan manda en la carga (Enmienda R9)", () => {
  it("1 · el contexto aprobado llega verbatim a createContext y la marca del CrashGuard nombra ese contexto", async () => {
    // La foto de la fachada daría 8192; el aprobado es 4096.
    await llamaEngine.load(`${A}.gguf`, "F16", { contextSize: 4096 });
    expect(world.created).toEqual([4096]);
    expect(world.pendingAtCreate?.pending?.nCtx).toBe(4096);
    expect(world.pendingAtCreate?.pending?.model).toBe(`${A}.gguf`);
    expect(llamaEngine.getModelInfo()?.nCtx).toBe(4096);
  });

  it("2 · sin segundo juicio: la foto propia en rojo no frena una carga aprobada que no lo está", async () => {
    // La foto de la fachada juzga al 0.6B en rojo (red@2048);
    // el plan aprobado manda y la carga corre a su contexto.
    world.freeBytes = 300 * MIB;
    await llamaEngine.load(`${A}.gguf`, "F16", { contextSize: 4096 });
    expect(world.created).toEqual([4096]);
    expect(llamaEngine.isLoaded).toBe(true);
  });

  it("3 · la vía sin aprobación en rojo rechaza y el doble no recibe createContext", async () => {
    world.freeBytes = 300 * MIB;
    await expect(llamaEngine.load(`${A}.gguf`)).rejects.toThrow(
      "no cabe en la memoria de esta máquina ni en su contexto mínimo",
    );
    expect(world.created).toEqual([]);
    expect(llamaEngine.isLoaded).toBe(false);
  });

  it("4 · crédito simétrico: la vía sin aprobación cuenta la huella del residente y el entrante sube de peldaño", async () => {
    // Fase 1: el 0.6B reside desde una foto generosa.
    world.totalBytes = 16 * GIB;
    world.freeBytes = 12 * GIB;
    await llamaEngine.load(`${A}.gguf`);
    const planA = planDesktopContext(entry(A), {
      totalRamBytes: 16 * GIB,
      freeRamBytes: 12 * GIB,
    })!;
    expect(world.created).toEqual([planA.contextSize]);
    const footA = estimateWorkingSet(
      entry(A),
      planA.contextSize,
      kvBytesPerElement(planA.kvCacheType),
    ).totalBytes;
    // Fase 2: la foto se estrecha y el 1.7B entra por la vía
    // del ejecutor, sin aprobación: su plan cobra el crédito
    // del residente, como el del gestor cobra el suyo.
    world.freeBytes = 2 * GIB;
    world.created = [];
    await llamaEngine.load(`${B}.gguf`);
    const photo = { totalRamBytes: 16 * GIB, freeRamBytes: 2 * GIB };
    const withoutCredit = planDesktopContext(entry(B), photo)!;
    const withCredit = planDesktopContext(entry(B), {
      ...photo,
      releasableBytes: footA,
    })!;
    expect(withCredit.contextSize).toBeGreaterThan(withoutCredit.contextSize);
    expect(world.created).toEqual([withCredit.contextSize]);
  });

  it("5 · el reintento del gestor es real: el segundo loadEngine baja el peldaño y la fachada crea en ese peldaño", async () => {
    // El doble nativo rechaza todo contexto mayor de 16384:
    // el plan del gestor (foto limpia de 16 GiB) aprueba
    // 32768, la fachada lo intenta verbatim, el motor no
    // puede y el reintento de peldaño crea a 16384.
    world.failAbove = 16384;
    const loadCalls: number[] = [];
    const stateDir = await mkdtemp(path.join(os.tmpdir(), "nido-load-plan-mgr-"));
    try {
      const manager = await ModelManager.open(stateDir, {
        stateDir,
        census: () =>
          new Map([
            [
              B,
              {
                kind: "installed" as const,
                bytes: entry(B).fileBytes,
                sha256: entry(B).sha256,
              },
            ],
          ]),
        snapshot: () => ({ totalRamBytes: 16 * GIB }),
        rssBytes: () => 500 * MIB,
        download: async function* () {},
        sha256File: async () => entry(B).sha256,
        // La inyección en su forma de producción (services.ts).
        loadEngine: async (e, contextSize, kvCacheType) => {
          loadCalls.push(contextSize);
          await llamaEngine.load(`${e.id}.gguf`, kvCacheType, { contextSize });
          return {
            unload: () => llamaEngine.unload(),
            countTokens: (text: string) => llamaEngine.countTokens(text),
            contextSize: llamaEngine.getModelInfo()?.nCtx,
          };
        },
      });
      await manager.activate(B);
      expect(loadCalls).toEqual([32768, 16384]);
      expect(world.created[0]).toBe(32768);
      expect(world.created[world.created.length - 1]).toBe(16384);
      expect(llamaEngine.getModelInfo()?.nCtx).toBe(16384);
      expect(manager.residentId()).toBe(B);
      // Y la inyección de producción pasa el aprobado: su
      // forma queda fijada aquí, no solo la de este arnés.
      const services = await readServicesSource();
      expect(services).toContain(
        "await llamaEngine.load(`${entry.id}.gguf`, kvCacheType, { contextSize });",
      );
    } finally {
      await rm(stateDir, { recursive: true, force: true });
    }
  });

  it("6 · guarda: recargar el fichero ya residente sigue siendo un no-op y la descarga con orden conserva su forma", async () => {
    await llamaEngine.load(`${A}.gguf`);
    expect(world.created).toEqual([8192]);
    await llamaEngine.load(`${A}.gguf`);
    expect(world.created).toEqual([8192]);
    await llamaEngine.unload();
    expect(llamaEngine.isLoaded).toBe(false);
  });
});
