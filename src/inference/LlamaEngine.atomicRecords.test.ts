/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * LlamaEngine.atomicRecords.test.ts — la escritura atómica de
 * los dos registros del motor (cura de la cola de PC, espejo
 * del #473 del móvil y de su atomicFile.test.ts).
 *
 * El CrashGuard (nido-crash-guard.json) y la sesión nativa
 * (nido-native-session.json) se escriben justo antes de
 * cargar un modelo, el momento de más riesgo. Escritos
 * directos, un corte a mitad dejaba el JSON roto y el parse
 * de la siguiente lectura caía al registro vacío: la cuenta
 * de cierres se perdía y la muerte generando no contaba —
 * el fallo que el móvil curó en sus registros gemelos (el de
 * PC no tiene guarda de aceleradores ni cargas probadas: su
 * motor es node-llama-cpp).
 *
 * El arnés es el de LlamaEngine.crashGuard.test.ts (doble
 * nativo en la costura del módulo, verifiedModelPath en la
 * suya, foto de máquina fija, directorio de modelos real y
 * temporal). La muerte se simula como en la casa: los
 * temporales de writeFileDurable (`<destino>.tmp-<pid>`)
 * plantados como DIRECTORIOS. Las escrituras del motor son
 * de mejor esfuerzo, así que la carga tiene que completar
 * igual y los dos registros sembrados quedar byte a byte.
 */
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const GIB = 1024 * 1024 * 1024;

const world = vi.hoisted(() => ({
  created: [] as number[],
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
      const answer = "uno dos tres";
      const chunks = answer.match(/\S+\s*/g) ?? [];
      for (const chunk of chunks) opts.onTextChunk?.(chunk);
      return answer;
    }
    dispose(): void {}
  }
  class FakeCompletion {
    constructor(_opts: unknown) {}
    async generateCompletion(
      _text: string,
      opts: { onTextChunk?: (chunk: string) => void },
    ): Promise<string> {
      const answer = "uno dos tres";
      const chunks = answer.match(/\S+\s*/g) ?? [];
      for (const chunk of chunks) opts.onTextChunk?.(chunk);
      return answer;
    }
  }
  const fakeModel = {
    tokenize: (text: string) => text.split(/\s+/).filter(Boolean).map(() => 0),
    createContext: async (opts: { contextSize: number }) => {
      world.created.push(opts.contextSize);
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
import { parseNativeSessionRecord } from "../diagnostics/nativeSession.js";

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

const tmpOf = (name: string) => path.join(dir, `${name}.tmp-${process.pid}`);

beforeEach(async () => {
  await llamaEngine.unload().catch(() => undefined);
  facadeResets();
  world.created = [];
  dir = await mkdtemp(path.join(os.tmpdir(), "nido-atomic-records-"));
  dirs.push(dir);
  setLlamaModelsDir(dir);
});

afterAll(async () => {
  await llamaEngine.unload().catch(() => undefined);
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe("los registros del motor se escriben atómicos", () => {
  it("la carga y la generación dejan los dos registros legibles y ningún temporal colgando", async () => {
    await llamaEngine.load(FILENAME);
    const text = await llamaEngine.generate({
      messages: [{ role: "user", content: "cuenta algo" }],
      nPredict: 64,
    });
    expect(text).toBe("uno dos tres");
    // Tras una generación asentada, el CrashGuard queda
    // confirmado y la sesión marcada y cerrada: los dos
    // ficheros parsean con sus formas.
    const guard = parseCrashGuardRecord(await readFile(path.join(dir, GUARD_FILE), "utf8"));
    expect(guard).toEqual({ crashes: 0, pending: null });
    const session = parseNativeSessionRecord(await readFile(path.join(dir, SESSION_FILE), "utf8"));
    expect(session).not.toBeNull();
    expect(session!.model).toBe(FILENAME);
    expect(session!.generating).toBe(false);
    const residue = (await readdir(dir)).filter((n) => n.includes(".tmp-"));
    expect(residue).toEqual([]);
  });

  it("muerte antes del renombrado en los dos registros: la carga completa y los sembrados quedan byte a byte", async () => {
    const guardSeed: CrashGuardRecord = { crashes: 0, pending: null };
    await writeFile(path.join(dir, GUARD_FILE), JSON.stringify(guardSeed), "utf8");
    // Sesión con la salida limpia estampada: el cruce la
    // reescribe (queda cruzada) sin contar choque, así que
    // la carga ejercita la escritura de los dos registros.
    await writeFile(
      path.join(dir, SESSION_FILE),
      JSON.stringify({
        at: T0,
        model: FILENAME,
        nCtx: 8192,
        memoryProfile: "F16",
        reembed: { running: false, done: 3, total: 9 },
        generating: true,
        cleanExitAt: T0 + 5000,
        crossedAt: null,
        verdict: null,
      }),
      "utf8",
    );
    const guardBefore = readFileSync(path.join(dir, GUARD_FILE));
    const sessionBefore = readFileSync(path.join(dir, SESSION_FILE));
    // Los dos temporales plantados como directorios: cada
    // escritura muere al escribir el suyo, antes del
    // renombrado, y su try/catch de mejor esfuerzo la traga.
    mkdirSync(tmpOf(GUARD_FILE));
    mkdirSync(tmpOf(SESSION_FILE));
    await llamaEngine.load(FILENAME);
    expect(world.created).toEqual([8192]);
    expect(readFileSync(path.join(dir, GUARD_FILE)).equals(guardBefore)).toBe(true);
    expect(readFileSync(path.join(dir, SESSION_FILE)).equals(sessionBefore)).toBe(true);
  });
});
