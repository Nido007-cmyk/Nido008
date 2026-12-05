/**
 * #118-B · El adaptador del banco de velocidad
 * (`speedBenchService.ts`): cablea el núcleo puro al
 * motor residente por la vía real de generación.
 *
 * El arnés (acto 0 de la ronda de curas de la auditoría
 * de #118-B): la fachada sustituida EN LA INSTANCIA (los
 * métodos de `llamaEngine` — getModelInfo, load,
 * generate — sustituidos sobre el singleton importado,
 * sin tocar producción), la telemetría real del árbol
 * (la generate falsa asienta sus eventos por
 * recordInferenceEvent, como hace el motor, y el anillo
 * se vacía entre casos con clearTelemetry()), y el
 * modelo activo de los ajustes conducido por la costura
 * de la casa: el `vi.mock` de la hoja de ficheros (la
 * forma de `settings.concurrency.test.ts`), sembrando
 * `settings.json` en el mapa falso.
 *
 * Nacimiento: el caso de E-2 nace rojo (la parada no
 * existía); los cinco de E-5 nacen verdes (cobran la
 * conducta que la sonda de la auditoría ya probó buena).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

interface BenchWorld {
  files: Map<string, string>;
}
const world = ((globalThis as Record<string, unknown>).__nidoBenchWorld ??= {
  files: new Map<string, string>(),
}) as BenchWorld;

vi.mock("../../src/security/fileSystem.js", () => {
  // El mundo se auto-inicializa dentro de la fábrica: el
  // grafo del adaptador carga la hoja al importar, antes
  // de que el cuerpo de esta batería ejecute su `??=`.
  const w = ((globalThis as Record<string, unknown>).__nidoBenchWorld ??= {
    files: new Map<string, string>(),
  }) as BenchWorld;
  return {
    documentDirectory: "file:///nido-app/",
    AppFilePathRefusal: class extends Error {},
    getInfoAsync: async (path: string) => ({ exists: w.files.has(path) }),
    readAsStringAsync: async (path: string) => {
      const v = w.files.get(path);
      if (v === undefined) throw new Error(`no existe: ${path}`);
      return v;
    },
    writeAsStringAsync: async (path: string, content: string) => {
      w.files.set(path, content);
    },
    deleteAsync: async (path: string) => {
      w.files.delete(path);
    },
    moveAsync: async ({ from, to }: { from: string; to: string }) => {
      const v = w.files.get(from);
      if (v === undefined) throw new Error(`no existe: ${from}`);
      w.files.set(to, v);
      w.files.delete(from);
    },
  };
});

import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import {
  recordInferenceEvent,
  clearTelemetry,
  type InferenceTelemetryEvent,
} from "../../src/inference/telemetry.js";
import { runProductionSpeedBench } from "./speedBenchService.ts";

const SETTINGS_PATH = "file:///nido-app/settings.json";
const MODEL_FILE = "modelo-banco.gguf";

const realGetModelInfo = llamaEngine.getModelInfo;
const realLoad = llamaEngine.load;
const realGenerate = llamaEngine.generate;

interface EngineFake {
  /** El fichero residente que la fachada dice tener, o null. */
  info: { filename: string } | null;
  load?: (filename: string) => Promise<void>;
  generate: (args: { signal?: AbortSignal }) => Promise<unknown>;
}

function stubEngine(fake: EngineFake): void {
  const e = llamaEngine as unknown as Record<string, unknown>;
  e.getModelInfo = () => fake.info;
  e.load = fake.load ?? (async () => undefined);
  e.generate = fake.generate;
}

function benchEvent(over: Partial<InferenceTelemetryEvent> = {}): void {
  recordInferenceEvent({
    ts: Date.now(),
    modelId: MODEL_FILE,
    taskType: "speed-bench",
    promptChars: 100,
    promptTokensEst: 34,
    completionTokens: 64,
    ttftMs: 10,
    totalMs: 1000,
    tokensPerSec: 20,
    stopReason: "completed",
    nPredict: 128,
    ...over,
  });
}

beforeEach(() => {
  clearTelemetry();
  world.files.clear();
});

afterEach(() => {
  const e = llamaEngine as unknown as Record<string, unknown>;
  e.getModelInfo = realGetModelInfo;
  e.load = realLoad;
  e.generate = realGenerate;
  clearTelemetry();
  world.files.clear();
});

describe("#118-B · el adaptador del banco de velocidad", () => {
  it("una pasada parada no cuenta como medida aunque su evento traiga cifra (R, curas #118-B E-2)", async () => {
    const controller = new AbortController();
    stubEngine({
      info: { filename: MODEL_FILE },
      generate: async () => {
        // La parada llega a mitad de pasada: el motor
        // asienta su evento con stopReason «stopped» y,
        // aun así, con cifra positiva.
        controller.abort();
        benchEvent({ stopReason: "stopped", tokensPerSec: 25 });
        return "";
      },
    });
    const result = await runProductionSpeedBench(controller.signal);
    expect(result).not.toBeNull();
    expect(result!.runs).toHaveLength(0);
    expect(result!.mean).toBeNull();
  });

  it("el tiempo de carga se cuenta aparte de la generación (V, curas #118-B E-5)", async () => {
    world.files.set(
      SETTINGS_PATH,
      JSON.stringify({ activeModelId: { llm: "modelo-banco" } }),
    );
    let loads = 0;
    stubEngine({
      info: null,
      load: async () => {
        loads++;
        await new Promise((r) => setTimeout(r, 30));
      },
      generate: async () => {
        benchEvent({ tokensPerSec: 20 });
        return "";
      },
    });
    const result = await runProductionSpeedBench();
    expect(result).not.toBeNull();
    expect(loads).toBe(1);
    expect(result!.alreadyLoaded).toBe(false);
    expect(result!.loadMs).toBeGreaterThanOrEqual(20);
    expect(result!.modelId).toBe("modelo-banco");
    expect(result!.runs).toHaveLength(3);
    expect(result!.mean).toBe(20);
  });

  it("ya estaba cargado: no hay carga que cronometrar (V, curas #118-B E-5)", async () => {
    let loads = 0;
    stubEngine({
      info: { filename: MODEL_FILE },
      load: async () => {
        loads++;
      },
      generate: async () => {
        benchEvent({ tokensPerSec: 20 });
        return "";
      },
    });
    const result = await runProductionSpeedBench();
    expect(result).not.toBeNull();
    expect(loads).toBe(0);
    expect(result!.alreadyLoaded).toBe(true);
    expect(result!.loadMs).toBe(0);
    expect(result!.runs).toHaveLength(3);
  });

  it("lee su propio evento y no roba el viejo (V, curas #118-B E-5)", async () => {
    // Un evento «speed-bench» viejo, asentado antes de
    // arrancar: si la pasada no asienta el suyo, el viejo
    // no entra en ningún runs.
    benchEvent({ tokensPerSec: 99 });
    stubEngine({
      info: { filename: MODEL_FILE },
      generate: async () => "",
    });
    const result = await runProductionSpeedBench();
    expect(result).not.toBeNull();
    expect(result!.runs).toHaveLength(0);
    expect(result!.failures).toBe(3);
    expect(result!.mean).toBeNull();
  });

  it("no confunde eventos de chat con los de sus pasadas (V, curas #118-B E-5)", async () => {
    stubEngine({
      info: { filename: MODEL_FILE },
      generate: async () => {
        benchEvent({ taskType: "chat", tokensPerSec: 77 });
        return "";
      },
    });
    const result = await runProductionSpeedBench();
    expect(result).not.toBeNull();
    expect(result!.runs).toHaveLength(0);
    expect(result!.failures).toBe(3);
    expect(result!.mean).toBeNull();
  });

  it("una pasada que lanza cuenta fallo y el banco sigue (V, curas #118-B E-5)", async () => {
    let calls = 0;
    stubEngine({
      info: { filename: MODEL_FILE },
      generate: async () => {
        calls++;
        if (calls === 2) throw new Error("la pasada se cayó");
        benchEvent({ tokensPerSec: calls === 1 ? 10 : 30 });
        return "";
      },
    });
    const result = await runProductionSpeedBench();
    expect(result).not.toBeNull();
    expect(result!.runs).toHaveLength(2);
    expect(result!.failures).toBe(1);
    expect(result!.mean).toBe(20);
  });
});
