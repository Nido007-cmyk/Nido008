/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "../security/appStore.js";
import { closeDatabase } from "../security/databaseManager.js";
import {
  clearTelemetry,
  getRecentTelemetry,
  listModelLoadMeasurements,
  modelSpeedSummaries,
  parseStoredRamRejection,
  ramRejectionEvent,
  recordInferenceEvent,
  recordModelLoadMeasurement,
  recordRamRejection,
  type InferenceTelemetryEvent,
} from "./telemetry.js";

const base: InferenceTelemetryEvent = {
  ts: 1234567890,
  modelId: "models/qwen2.5-0.5b-instruct-q4km.gguf",
  taskType: "test",
  promptChars: 100,
  promptTokensEst: 34,
  completionTokens: 10,
  ttftMs: 50,
  totalMs: 200,
  tokensPerSec: 50,
  stopReason: "completed",
  nPredict: 512,
};

beforeEach(() => clearTelemetry());

describe("telemetry ring buffer", () => {
  it("records and returns events", () => {
    recordInferenceEvent(base);
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ taskType: "test", completionTokens: 10 });
  });

  it("respects the limit", () => {
    recordInferenceEvent({ ...base, taskType: "a" });
    recordInferenceEvent({ ...base, taskType: "b" });
    recordInferenceEvent({ ...base, taskType: "c" });
    expect(getRecentTelemetry(2).map((e) => e.taskType)).toEqual(["b", "c"]);
  });

  it("caps the ring at 500 (oldest evicted)", () => {
    for (let i = 0; i < 600; i++) recordInferenceEvent({ ...base, ts: i });
    const events = getRecentTelemetry(1000);
    expect(events).toHaveLength(500);
    expect(events[0].ts).toBe(100);
  });

  it("never throws, even on malformed input", () => {
    expect(() => recordInferenceEvent(undefined as never)).not.toThrow();
    expect(() => recordInferenceEvent(null as never)).not.toThrow();
  });

  it("marks deterministic (canned) events", () => {
    recordInferenceEvent({ ...base, deterministic: true, completionTokens: 0, modelId: null });
    const [e] = getRecentTelemetry(1);
    expect(e.deterministic).toBe(true);
    expect(e.modelId).toBeNull();
  });
});

describe("telemetry: rechazos del pre-flight (fase 2, reapertura 2026-11-08)", () => {
  const GiB = 1024 ** 3;

  it("el evento de rechazo lleva stopReason rejected y todas las cifras que vio el pre-flight", () => {
    const e = ramRejectionEvent(
      {
        modelId: "models/qwen3-0.6b-q4km.gguf",
        totalRamBytes: 3.54 * GiB,
        rssBytes: 0.4 * GiB,
        availBytes: 1.2 * GiB,
        thresholdBytes: 0.35 * GiB,
        availableBytes: 0.6 * GiB,
        neededBytes: 0.714 * GiB,
        nCtxChosen: 2048,
        nCtxRequested: 3072,
        crashSafety: 0.5,
      },
      4242,
    );
    expect(e.ts).toBe(4242);
    expect(e.stopReason).toBe("rejected");
    expect(e.taskType).toBe("model-load");
    expect(e.modelId).toBe("models/qwen3-0.6b-q4km.gguf");
    expect(e.completionTokens).toBe(0);
    expect(e.ttftMs).toBeNull();
    expect(e.ramRejection).toEqual({
      totalRamBytes: 3.54 * GiB,
      rssBytes: 0.4 * GiB,
      availBytes: 1.2 * GiB,
      thresholdBytes: 0.35 * GiB,
      availableBytes: 0.6 * GiB,
      neededBytes: 0.714 * GiB,
      nCtxChosen: 2048,
      nCtxRequested: 3072,
      crashSafety: 0.5,
      readFailure: null,
    });
  });

  it("0.1.85: un rechazo juzgado sin la lectura en vivo lo dice (readFailure live), no pasa por memoria insuficiente a secas", () => {
    const e = ramRejectionEvent({
      modelId: "models/qwen2.5-0.5b-instruct-q4km.gguf",
      totalRamBytes: 3.54 * GiB,
      rssBytes: 0.4 * GiB,
      availableBytes: 0.3 * GiB,
      neededBytes: 0.519 * GiB,
      nCtxChosen: 2048,
      nCtxRequested: 4096,
      crashSafety: null,
      readFailure: "live",
    });
    expect(e.ramRejection?.readFailure).toBe("live");
    const stored = {
      totalRamBytes: 3800000000,
      rssBytes: 400000000,
      availBytes: 1200000000,
      thresholdBytes: 350000000,
      availableBytes: 600000000,
      neededBytes: 714000000,
      nCtxChosen: 2048,
      nCtxRequested: 4096,
      crashSafety: 0.65,
    };
    const parsed = parseStoredRamRejection({
      id: 9,
      ts: 101,
      model_id: "models/qwen2.5-0.5b-instruct-q4km.gguf",
      task_type: "model-load",
      detail: JSON.stringify({ ...stored, readFailure: "live" }),
    });
    expect(parsed?.ramRejection.readFailure).toBe("live");
    // Las filas viejas (sin la clave) se leen como foto completa: null.
    const legacy = parseStoredRamRejection({
      id: 10,
      ts: 102,
      model_id: "models/qwen2.5-0.5b-instruct-q4km.gguf",
      task_type: "model-load",
      detail: JSON.stringify(stored),
    });
    expect(legacy?.ramRejection.readFailure).toBeNull();
  });

  it("un rechazo del motor de embeddings se marca como tal y sin CrashGuard", () => {
    const e = ramRejectionEvent({
      modelId: "models/embedding-multilingual.gguf",
      totalRamBytes: 3.54 * GiB,
      rssBytes: 0.4 * GiB,
      availableBytes: 0.1 * GiB,
      neededBytes: 0.169 * GiB,
      nCtxChosen: 512,
      nCtxRequested: 512,
      crashSafety: null,
      embedding: true,
    });
    expect(e.taskType).toBe("model-load-embedding");
    expect(e.ramRejection?.availBytes).toBeNull();
    expect(e.ramRejection?.crashSafety).toBeNull();
  });

  it("recordRamRejection deja el evento en el anillo, junto a las generaciones", () => {
    recordInferenceEvent(base);
    recordRamRejection({
      modelId: "models/qwen2.5-0.5b-instruct-q4km.gguf",
      totalRamBytes: 3.54 * GiB,
      rssBytes: 0.4 * GiB,
      availableBytes: 0.3 * GiB,
      neededBytes: 0.519 * GiB,
      nCtxChosen: 2048,
      nCtxRequested: 4096,
      crashSafety: 0.5,
    });
    const events = getRecentTelemetry(10);
    expect(events).toHaveLength(2);
    expect(events[1].stopReason).toBe("rejected");
    expect(events[1].ramRejection?.neededBytes).toBeCloseTo(0.519 * GiB, -5);
  });
});

describe("telemetry: el lector de rechazos persistidos (0.1.84)", () => {
  const detail = {
    totalRamBytes: 3800000000,
    rssBytes: 400000000,
    availBytes: 1200000000,
    thresholdBytes: 350000000,
    availableBytes: 600000000,
    neededBytes: 714000000,
    nCtxChosen: 2048,
    nCtxRequested: 4096,
    crashSafety: 0.65,
  };

  it("parsea una fila del JOIN con todas sus cifras y la marca de motor", () => {
    const parsed = parseStoredRamRejection({
      id: 7,
      ts: 99,
      model_id: "models/qwen3-0.6b-q4km.gguf",
      task_type: "model-load",
      detail: JSON.stringify(detail),
    });
    expect(parsed).toEqual({
      id: 7,
      ts: 99,
      modelId: "models/qwen3-0.6b-q4km.gguf",
      embedding: false,
      ramRejection: { ...detail, readFailure: null },
    });
    const emb = parseStoredRamRejection({
      id: 8,
      ts: 100,
      model_id: "models/e5.gguf",
      task_type: "model-load-embedding",
      detail: JSON.stringify({ ...detail, availBytes: null, thresholdBytes: null, crashSafety: null }),
    });
    expect(emb?.embedding).toBe(true);
    expect(emb?.ramRejection.availBytes).toBeNull();
    expect(emb?.ramRejection.crashSafety).toBeNull();
  });

  it("una fila ilegible o incompleta se descarta sin romper la lista", () => {
    const row = { id: 1, ts: 1, model_id: null, task_type: "model-load" };
    expect(parseStoredRamRejection({ ...row, detail: "no es json" })).toBeNull();
    expect(parseStoredRamRejection({ ...row, detail: JSON.stringify({ totalRamBytes: 1 }) })).toBeNull();
    expect(
      parseStoredRamRejection({ ...row, detail: JSON.stringify({ ...detail, neededBytes: "mucho" }) }),
    ).toBeNull();
  });
});

describe("telemetry: la medición por modelo de G-1 (agregación y almacén de cargas)", () => {
  const KEY = randomBytes(32);
  let dir: string;

  beforeEach(async () => {
    await closeDatabase();
    dir = mkdtempSync(join(tmpdir(), "nido-g1-telemetry-"));
    setAppStoreDir(dir);
    setAppStoreDekProvider(() => Buffer.from(KEY));
    clearTelemetry();
  });

  afterEach(async () => {
    await closeDatabase();
    setAppStoreDekProvider(null);
    setAppStoreDir(null);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const ev = (modelId: string, over: Partial<InferenceTelemetryEvent>): InferenceTelemetryEvent => ({
    ...base,
    modelId,
    completionTokens: 100,
    ...over,
  });

  it("la mediana sale de los eventos que califican: ni la media ni el último", async () => {
    const M = "qwen3-0.6b-q4km.gguf";
    const speeds = [10, 20, 30, 40, 100];
    speeds.forEach((tps, i) => {
      recordInferenceEvent(
        ev(M, {
          ts: 1_000 + i,
          tokensPerSec: tps,
          // La frontera también califica: 32 tokens exactos y
          // una parada a mitad («stopped») cuentan como
          // generación medida.
          ...(i === 0 ? { completionTokens: 32 } : {}),
          ...(i === 4 ? { stopReason: "stopped" as const } : {}),
        }),
      );
    });
    await vi.waitFor(
      async () => {
        const s = (await modelSpeedSummaries()).find((x) => x.modelId === M);
        expect(s).toBeDefined();
        expect(s!.generations).toBe(5);
      },
      { timeout: 30_000, interval: 50 },
    );
    const s = (await modelSpeedSummaries()).find((x) => x.modelId === M)!;
    expect(s.speedTokPerSec).toBe(30);
    expect(s.lastTs).toBe(1_004);
  });

  it("los deterministas, los de velocidad nula o cero, los de menos de 32 tokens y los de error no entran", async () => {
    const M = "modelo-solo-ruido.gguf";
    recordInferenceEvent(ev(M, { ts: 1, deterministic: true, tokensPerSec: 999 }));
    recordInferenceEvent(ev(M, { ts: 2, tokensPerSec: null }));
    recordInferenceEvent(ev(M, { ts: 3, tokensPerSec: 0 }));
    recordInferenceEvent(ev(M, { ts: 4, tokensPerSec: 500, completionTokens: 10 }));
    recordInferenceEvent(ev(M, { ts: 5, tokensPerSec: 500, stopReason: "error" }));
    recordInferenceEvent(ev(M, { ts: 6, tokensPerSec: 500, stopReason: "timeout" }));
    // Un modelo testigo que sí califica: cuando su resumen
    // aterriza, los asientos del ruidoso ya aterrizaron.
    const W = "modelo-testigo.gguf";
    recordInferenceEvent(ev(W, { ts: 7, tokensPerSec: 42 }));
    recordInferenceEvent(ev(W, { ts: 8, tokensPerSec: 42 }));
    await vi.waitFor(
      async () => {
        const all = await modelSpeedSummaries();
        expect(all.find((x) => x.modelId === W)).toBeDefined();
      },
      { timeout: 30_000, interval: 50 },
    );
    const all = await modelSpeedSummaries();
    expect(all.find((x) => x.modelId === M)).toBeUndefined();
  });

  it("con un solo evento que califica no hay velocidad: el resumen trae el conteo y la velocidad nula", async () => {
    const M = "modelo-una-muestra.gguf";
    recordInferenceEvent(ev(M, { ts: 10, tokensPerSec: 77 }));
    await vi.waitFor(
      async () => {
        const s = (await modelSpeedSummaries()).find((x) => x.modelId === M);
        expect(s).toBeDefined();
      },
      { timeout: 30_000, interval: 50 },
    );
    const s = (await modelSpeedSummaries()).find((x) => x.modelId === M)!;
    expect(s.generations).toBe(1);
    expect(s.speedTokPerSec).toBeNull();
    expect(s.lastTs).toBe(10);
  });

  it("el resumen ignora las pasadas del banco: la mediana sale solo del uso de chat (V, curas #118-B E-5)", async () => {
    const M = "modelo-con-banco.gguf";
    recordInferenceEvent(ev(M, { ts: 1, taskType: "chat", tokensPerSec: 20 }));
    recordInferenceEvent(ev(M, { ts: 2, taskType: "chat", tokensPerSec: 40 }));
    recordInferenceEvent(ev(M, { ts: 3, taskType: "speed-bench", tokensPerSec: 999 }));
    recordInferenceEvent(ev(M, { ts: 4, taskType: "speed-bench", tokensPerSec: 999 }));
    // El testigo de siempre: cuando su resumen aterriza,
    // los asientos del modelo medido ya aterrizaron.
    const W = "modelo-testigo-banco.gguf";
    recordInferenceEvent(ev(W, { ts: 5, taskType: "chat", tokensPerSec: 42 }));
    recordInferenceEvent(ev(W, { ts: 6, taskType: "chat", tokensPerSec: 42 }));
    await vi.waitFor(
      async () => {
        const all = await modelSpeedSummaries();
        expect(all.find((x) => x.modelId === W)).toBeDefined();
      },
      { timeout: 30_000, interval: 50 },
    );
    const s = (await modelSpeedSummaries()).find((x) => x.modelId === M)!;
    expect(s).toBeDefined();
    expect(s.generations).toBe(2);
    expect(s.speedTokPerSec).toBe(30);
  });

  it("la medición de carga se guarda y se lee de vuelta: la última por modelo manda y las columnas de aceleración vuelven a null", async () => {
    recordModelLoadMeasurement({
      modelId: "qwen3-0.6b-q4km",
      ts: 100,
      rssDeltaBytes: 111_000,
      contextSize: 8192,
      gpuLayers: null,
      flashAttention: null,
    });
    recordModelLoadMeasurement({
      modelId: "qwen3-0.6b-q4km",
      ts: 200,
      rssDeltaBytes: 222_000,
      contextSize: 4096,
      gpuLayers: null,
      flashAttention: null,
    });
    recordModelLoadMeasurement({
      modelId: "qwen3-1.7b-q4km",
      ts: 150,
      rssDeltaBytes: 333_000,
      contextSize: 8192,
      gpuLayers: null,
      flashAttention: null,
    });
    await vi.waitFor(
      async () => {
        const all = await listModelLoadMeasurements();
        expect(all).toHaveLength(2);
      },
      { timeout: 30_000, interval: 50 },
    );
    const all = await listModelLoadMeasurements();
    const m = all.find((x) => x.modelId === "qwen3-0.6b-q4km")!;
    expect(m.rssDeltaBytes).toBe(222_000);
    expect(m.contextSize).toBe(4096);
    expect(m.ts).toBe(200);
    expect(m.gpuLayers).toBeNull();
    expect(m.flashAttention).toBeNull();
  });

  it("sin base, ambos lectores devuelven vacío y el registro no lanza", async () => {
    await closeDatabase();
    setAppStoreDekProvider(null);
    setAppStoreDir(null);
    await expect(modelSpeedSummaries()).resolves.toEqual([]);
    await expect(listModelLoadMeasurements()).resolves.toEqual([]);
    expect(() =>
      recordModelLoadMeasurement({
        modelId: "qwen3-0.6b-q4km",
        ts: 1,
        rssDeltaBytes: 1,
        contextSize: 1,
        gpuLayers: null,
        flashAttention: null,
      }),
    ).not.toThrow();
  });
});
