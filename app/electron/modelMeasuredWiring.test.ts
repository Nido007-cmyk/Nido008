/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * modelMeasuredWiring.test.ts — el arnés de superficie de
 * G-1: la carga útil de `nido:models-list` trae lo medido
 * en esta computadora junto a cada modelo (PREP-G1 §3.4).
 *
 * La escena instala los servicios reales sobre el doble
 * de Electron de la casa, crea la bóveda y siembra la
 * telemetría por sus propios registradores ANTES de la
 * primera lectura del gestor (el mapa de mediciones del
 * gestor se hidrata al abrir: la siembra es la historia
 * de una corrida anterior). Los cargos:
 *
 * 1. El modelo con historia trae `measured` entero: la
 *    mediana de su velocidad (de los eventos asentados
 *    con el nombre de fichero, como la fachada los
 *    asienta), su conteo, la memoria medida al cargarlo
 *    y su contexto real (asentados con el id del
 *    catálogo, como el gestor los asienta): el DTO cose
 *    las dos formas del mismo modelo.
 * 2. El modelo sin historia trae `measured` null
 *    entero, nunca un objeto de ceros.
 * 3. El contrato del hueco de VEL-4: una medición cuyo
 *    registro trae `gpuLayers: 12` llega al DTO con 12,
 *    y una con null llega con null (la superficie no
 *    inventa la cifra ni la pierde).
 * 4. La medición de sesión manda sobre la guardada:
 *    tras activar el modelo por el canal real, la
 *    carga útil ya trae la medición nueva sin esperar
 *    a reabrir el gestor. (Escena con el GGUF genuino
 *    del 0.6B sembrado por enlace duro; sin él, el
 *    caso se salta declarado, como en la casa.)
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: {
    fromWebContents: () => ({
      isDestroyed: () => false,
      webContents: { send: () => undefined },
    }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: (channel: string, fn: unknown) => {
      harness.listeners.set(channel, fn as never);
    },
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import {
  listModelLoadMeasurements,
  modelSpeedSummaries,
  recordInferenceEvent,
  recordModelLoadMeasurement,
} from "../../src/inference/telemetry.js";
import { sceneSkipped } from "../../src/test/sceneGate.js";

const SPEED_ID = "qwen3-0.6b-q4km";
const NONE_ID = "qwen3-4b-instruct-2507-q4km";
const GPU12_ID = "qwen3-1.7b-q4km";
const GPUNULL_ID = "qwen2.5-1.5b-instruct-q4km";
const GENUINE_06B = path.join(process.cwd(), "models", "qwen3-0.6b-q4km.gguf");
const CASE4_OFF = sceneSkipped("modelMeasuredWiring#caso4", [GENUINE_06B]);

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

interface MeasuredDto {
  speedTokPerSec: number | null;
  generations: number;
  memoryBytes: number | null;
  contextSize: number | null;
  gpuLayers: number | null;
  flashAttention: boolean | null;
  measuredAt: number;
}
interface CardDto {
  id: string;
  measured: MeasuredDto | null;
}
interface ModelsDto {
  ok: boolean;
  models: CardDto[];
}

async function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

const cardOf = (dto: ModelsDto, id: string): CardDto => {
  const c = dto.models.find((m) => m.id === id);
  if (!c) throw new Error(`sin tarjeta para ${id}`);
  return c;
};

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-g1-wiring-"));
  if (existsSync(GENUINE_06B)) {
    const modelsDir = path.join(harness.userData, "models");
    mkdirSync(modelsDir, { recursive: true });
    linkSync(GENUINE_06B, path.join(modelsDir, "qwen3-0.6b-q4km.gguf"));
  }
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", {
    password: "sonda-g1-medido",
  });
  expect(created.ok).toBe(true);

  // La historia sembrada: tres generaciones que califican
  // del 0.6B (con su nombre de fichero, como la fachada las
  // asienta desde G-1) y su carga medida (con el id del
  // catálogo, como el gestor la asienta).
  for (const [i, tps] of [20, 30, 40].entries()) {
    recordInferenceEvent({
      ts: 5_000 + i,
      modelId: `${SPEED_ID}.gguf`,
      taskType: "chat",
      promptChars: 900,
      promptTokensEst: 300,
      completionTokens: 100,
      ttftMs: 50,
      totalMs: 2_000,
      tokensPerSec: tps,
      stopReason: "completed",
      nPredict: 512,
    });
  }
  recordModelLoadMeasurement({
    modelId: SPEED_ID,
    ts: 6_000,
    rssDeltaBytes: 456_789,
    contextSize: 8192,
    gpuLayers: null,
    flashAttention: null,
  });
  recordModelLoadMeasurement({
    modelId: GPU12_ID,
    ts: 7_000,
    rssDeltaBytes: 777,
    contextSize: 4096,
    gpuLayers: 12,
    flashAttention: null,
  });
  recordModelLoadMeasurement({
    modelId: GPUNULL_ID,
    ts: 7_001,
    rssDeltaBytes: 888,
    contextSize: 4096,
    gpuLayers: null,
    flashAttention: null,
  });
  // La siembra aterriza antes de la primera lectura del
  // gestor: su hidratación al abrir la cobra entera.
  await vi.waitFor(
    async () => {
      expect(await listModelLoadMeasurements()).toHaveLength(3);
      const s = (await modelSpeedSummaries()).find((x) => x.modelId === `${SPEED_ID}.gguf`);
      expect(s?.generations).toBe(3);
    },
    { timeout: 60_000, interval: 50 },
  );
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("G-1 · la carga útil de nido:models-list trae lo medido", () => {
  it("el modelo con historia trae measured entero: mediana, conteo, memoria y contexto", async () => {
    const dto = await call<ModelsDto>("nido:models-list", {});
    const m = cardOf(dto, SPEED_ID).measured;
    expect(m).not.toBeNull();
    expect(m!.speedTokPerSec).toBe(30);
    expect(m!.generations).toBe(3);
    expect(m!.memoryBytes).toBe(456_789);
    expect(m!.contextSize).toBe(8192);
    expect(m!.gpuLayers).toBeNull();
    expect(m!.flashAttention).toBeNull();
    expect(m!.measuredAt).toBe(6_000);
  }, 30_000);

  it("el modelo sin historia trae measured null entero, no un objeto de ceros", async () => {
    const dto = await call<ModelsDto>("nido:models-list", {});
    expect(cardOf(dto, NONE_ID).measured).toBeNull();
  }, 30_000);

  it("el contrato del hueco de VEL-4: un gpuLayers 12 asentado llega como 12 y un null llega como null", async () => {
    const dto = await call<ModelsDto>("nido:models-list", {});
    const conCapas = cardOf(dto, GPU12_ID).measured;
    expect(conCapas).not.toBeNull();
    expect(conCapas!.gpuLayers).toBe(12);
    expect(conCapas!.memoryBytes).toBe(777);
    const sinCapas = cardOf(dto, GPUNULL_ID).measured;
    expect(sinCapas).not.toBeNull();
    expect(sinCapas!.gpuLayers).toBeNull();
    expect(sinCapas!.memoryBytes).toBe(888);
  }, 30_000);

  it.skipIf(CASE4_OFF)(
    "la medición de sesión manda sobre la guardada: tras la activación real, la carga útil trae la medición nueva",
    async () => {
      const before = await call<ModelsDto>("nido:models-list", {});
      expect(cardOf(before, SPEED_ID).measured!.memoryBytes).toBe(456_789);
      const loaded = await call<{ ok: boolean; models?: CardDto[] }>("nido:model-load", {
        id: SPEED_ID,
      });
      expect(loaded.ok).toBe(true);
      const m = cardOf(loaded as ModelsDto, SPEED_ID).measured;
      expect(m).not.toBeNull();
      // La medición de la activación que acaba de pasar:
      // ni el valor guardado sembrado ni cero.
      expect(m!.memoryBytes).not.toBe(456_789);
      expect(m!.memoryBytes!).toBeGreaterThan(1_000_000);
      expect(m!.contextSize!).toBeGreaterThan(0);
      // Y sigue ahí en la lectura siguiente, sin reabrir
      // el gestor.
      const after = await call<ModelsDto>("nido:models-list", {});
      expect(cardOf(after, SPEED_ID).measured!.memoryBytes).toBe(m!.memoryBytes);
    },
    180_000,
  );
});
