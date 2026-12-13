/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería del registro del CrashGuard en la fachada
 * (ronda 9, paso 3): la pieza de memoryLadder.ts estaba
 * entera y probada y nadie la llamaba (H-1) — una muerte
 * nativa al cargar se reintentaba idéntica en cada arranque.
 * La fachada pasa a ser la dueña del registro, en la forma
 * del móvil: el asentamiento corre al abrir la carga (con el
 * cruce de la sesión nativa primero, H-5), la marca va tras
 * planear y antes de crear el contexto, y la confirmación
 * llega tras una generación asentada o una descarga con
 * orden de un modelo vivo (la justicia del móvil: la
 * descarga sin residente no confirma nada).
 *
 * El arnés es el de LlamaEngine.telemetry.test.ts (doble
 * nativo en la costura del módulo, verifiedModelPath en la
 * suya) con dos diferencias: el directorio de modelos es
 * real y temporal, porque los registros viven en ficheros
 * junto a los modelos; y la foto de la máquina se fija
 * (node:os sustituido en sus dos lecturas de RAM) para que
 * los peldaños cobrados sean los de la foto construida:
 * 8 GiB de total y 2.200.000.000 libres → presupuesto
 * 2.200.000.000, techo 8192, plan sin factor 8192, plan con
 * factor 0,8 → 6144, plan con factor 0,5 → 2048.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const GIB = 1024 * 1024 * 1024;

const world = vi.hoisted(() => ({
  modelsDir: "",
  created: [] as number[],
  pendingAtCreate: null as null | { crashes: number; pending: { model: string; nCtx: number; at: number } | null },
  answer: "uno dos tres",
}));

vi.mock("node:os", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:os")>();
  return {
    ...real,
    default: real,
    totalmem: () => 8 * GIB,
    freemem: () => 2_200_000_000,
  };
});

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
    createContext: async (opts: { contextSize: number }) => {
      world.created.push(opts.contextSize);
      // El doble lee el registro dentro de su createContext:
      // la marca tiene que estar ya en el fichero (caso 1).
      try {
        world.pendingAtCreate = JSON.parse(
          readFileSync(path.join(world.modelsDir, "nido-crash-guard.json"), "utf8"),
        );
      } catch {
        world.pendingAtCreate = null;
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
import { parseCrashGuardRecord, type CrashGuardRecord } from "./memoryLadder.js";
import { clearTelemetry, getRecentTelemetry } from "./telemetry.js";
import {
  isBackgroundIndexingHeld,
  parseNativeSessionRecord,
  resetBackgroundIndexingHold,
} from "../diagnostics/nativeSession.js";
import { readServicesSource } from "../../app/electron/servicesSource.testkit.js";

const FILENAME = "qwen3-0.6b-q4km.gguf";
const GUARD_FILE = "nido-crash-guard.json";
const SESSION_FILE = "nido-native-session.json";
const T0 = 1_735_000_000_000;

let dir = "";
const dirs: string[] = [];

function facadeResets(): void {
  const facade = llamaEngine as unknown as {
    resetCrashGuardMemory?: () => void;
    resetNativeSessionMemory?: () => void;
  };
  facade.resetCrashGuardMemory?.();
  facade.resetNativeSessionMemory?.();
}

async function readGuard(): Promise<CrashGuardRecord> {
  try {
    return parseCrashGuardRecord(await readFile(path.join(dir, GUARD_FILE), "utf8"));
  } catch {
    return parseCrashGuardRecord(null);
  }
}

async function seedGuard(record: CrashGuardRecord): Promise<void> {
  await writeFile(path.join(dir, GUARD_FILE), JSON.stringify(record), "utf8");
}

async function seedSession(generating: boolean, cleanExitAt: number | null): Promise<void> {
  await writeFile(
    path.join(dir, SESSION_FILE),
    JSON.stringify({
      at: T0,
      model: FILENAME,
      nCtx: 8192,
      memoryProfile: "F16",
      reembed: { running: false, done: 3, total: 9 },
      generating,
      cleanExitAt,
      crossedAt: null,
      verdict: null,
    }),
    "utf8",
  );
}

beforeEach(async () => {
  await llamaEngine.unload().catch(() => undefined);
  facadeResets();
  resetBackgroundIndexingHold();
  clearTelemetry();
  world.created = [];
  world.pendingAtCreate = null;
  world.answer = "uno dos tres";
  dir = await mkdtemp(path.join(os.tmpdir(), "nido-crashguard-"));
  dirs.push(dir);
  world.modelsDir = dir;
  setLlamaModelsDir(dir);
});

afterEach(() => {
  resetBackgroundIndexingHold();
});

afterAll(async () => {
  await llamaEngine.unload().catch(() => undefined);
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe("la fachada es dueña del registro del CrashGuard (ronda 9, paso 3)", () => {
  it("la carga deja el pendiente junto a los modelos ANTES de que el doble cree el contexto", async () => {
    await llamaEngine.load(FILENAME);
    expect(world.created).toEqual([8192]);
    expect(world.pendingAtCreate).not.toBeNull();
    expect(world.pendingAtCreate!.pending).toMatchObject({ model: FILENAME, nCtx: 8192 });
  });

  it("pendiente de un proceso muerto y sin modelo vivo: la carga siguiente crea el contexto en el peldaño del factor y el registro queda asentado", async () => {
    await seedGuard({ crashes: 0, pending: { model: FILENAME, nCtx: 8192, at: T0 } });
    await llamaEngine.load(FILENAME);
    expect(world.created).toEqual([6144]);
    const guard = await readGuard();
    expect(guard.crashes).toBe(1);
    expect(guard.pending).toMatchObject({ model: FILENAME, nCtx: 6144 });
  });

  it("el cruce corre dentro del asentamiento: la sesión que murió generando cuenta el choque y levanta la bandera M3", async () => {
    await seedSession(true, null);
    await llamaEngine.load(FILENAME);
    const guard = await readGuard();
    expect(guard.crashes).toBe(1);
    expect(isBackgroundIndexingHeld()).toBe(true);
    const session = parseNativeSessionRecord(
      await readFile(path.join(dir, SESSION_FILE), "utf8"),
    );
    expect(session.crossedAt).toBe(T0);
    expect(session.generating).toBe(false);
    expect(session.verdict).toMatchObject({ diedGenerating: true, model: FILENAME, nCtx: 8192 });
  });

  it("con la salida limpia estampada, la misma sesión no cuenta ni levanta la bandera, pero queda cruzada", async () => {
    await seedSession(true, T0 + 5000);
    await llamaEngine.load(FILENAME);
    const guard = await readGuard();
    expect(guard.crashes).toBe(0);
    expect(isBackgroundIndexingHeld()).toBe(false);
    const session = parseNativeSessionRecord(
      await readFile(path.join(dir, SESSION_FILE), "utf8"),
    );
    expect(session.crossedAt).toBe(T0);
    expect(session.generating).toBe(false);
  });

  it("una generación asentada confirma: tras generate(), el fichero queda sin choques y sin pendiente", async () => {
    await seedGuard({ crashes: 2, pending: { model: FILENAME, nCtx: 8192, at: T0 } });
    await llamaEngine.load(FILENAME);
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
    });
    expect(text).toBe("uno dos tres");
    expect(await readGuard()).toEqual({ crashes: 0, pending: null });
  });

  it("la justicia del conteo: la descarga con orden de un modelo vivo confirma; la descarga sin modelo vivo NO confirma", async () => {
    await seedGuard({ crashes: 1, pending: { model: FILENAME, nCtx: 8192, at: T0 } });
    await llamaEngine.unload();
    expect(await readGuard()).toEqual({
      crashes: 1,
      pending: { model: FILENAME, nCtx: 8192, at: T0 },
    });
    await llamaEngine.load(FILENAME);
    await llamaEngine.unload();
    expect(await readGuard()).toEqual({ crashes: 0, pending: null });
  });

  it("resetCrashGuardMemory() olvida la copia: con un registro sucio en memoria y el fichero borrado, la siguiente carga parte del registro vacío", async () => {
    await seedGuard({ crashes: 3, pending: null });
    await llamaEngine.load(FILENAME);
    // La carga leyó el registro sucio: su plan es el del factor 0,5.
    expect(world.created).toEqual([2048]);
    await rm(path.join(dir, GUARD_FILE), { force: true });
    (llamaEngine as unknown as { resetCrashGuardMemory: () => void }).resetCrashGuardMemory();
    await llamaEngine.unload();
    world.created = [];
    await llamaEngine.load(FILENAME);
    expect(world.created).toEqual([8192]);
    expect((await readGuard()).crashes).toBe(0);
  });

  it("guarda: primera vez, sin ficheros previos, la carga crea el contexto del plan sin factor y la generación asienta su telemetría como hoy", async () => {
    await llamaEngine.load(FILENAME);
    expect(world.created).toEqual([8192]);
    expect(llamaEngine.getModelInfo()).toEqual({ filename: FILENAME, nCtx: 8192 });
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
    });
    expect(text).toBe("uno dos tres");
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    expect(events[0]!.modelId).toBe(FILENAME);
    expect(events[0]!.stopReason).toBe("completed");
  });
});

describe("contrato sobre la fuente: el borrado total resetea la memoria de la fachada", () => {
  it("el manejador de nido:vault-wipe llama a los dos resets tras wipeAllState", async () => {
    const source = await readServicesSource();
    const a = source.indexOf('handle("nido:vault-wipe"');
    const b = source.indexOf('handle("', a + 1);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThan(a);
    const region = source.slice(a, b);
    const wipe = region.indexOf("wipeAllState");
    const resetGuard = region.indexOf("llamaEngine.resetCrashGuardMemory()");
    const resetSession = region.indexOf("llamaEngine.resetNativeSessionMemory()");
    expect(wipe).toBeGreaterThanOrEqual(0);
    expect(resetGuard).toBeGreaterThan(wipe);
    expect(resetSession).toBeGreaterThan(wipe);
  });
});
