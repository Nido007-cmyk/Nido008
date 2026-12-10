/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de nacimiento del paso 1 de la tanda combinada
 * de las rondas 6+7 de la caza post-E12 (PREP-CURAS-CAZA-
 * POST-E12-6-7): los canales de voz del principal cobran
 * con servicios reales y el doble de Electron de la casa
 * (la forma de voiceLockWiring) lo que la prep firma:
 *
 * - Cura V11: los tres canales de metadatos de voz
 *   (engine-state, speak-state, assets) cobran la guarda
 *   de sesión de su familia: sin sesión contestan
 *   { ok: false, reason: "locked" }.
 * - Cura V1 (su pierna del principal): el gobierno del
 *   dictado se impone también en el principal: con
 *   voiceInputEnabled apagado por el canal de ajustes,
 *   nido:voice-dictation-start contesta
 *   { ok: false, reason: "voice-input-disabled" }; con el
 *   ajuste encendido, el canal contesta como hoy.
 * - Cura V4 (su pierna del principal): sin Kokoro en el
 *   directorio de activos, nido:voice-synth distingue la
 *   causa que la letra de la reserva anuncia:
 *   { ok: false, reason: "not-installed" }.
 * - Cura V5 (su pierna del canal): nido:voice-assets
 *   sirve solo el conjunto de superficie (Parakeet,
 *   Kokoro, Silero VAD): exactamente 3 filas con el
 *   catálogo entero en el árbol.
 *
 * La escena es ordenada: primero la bóveda abierta (la
 * admisión y las razones), al final el bloqueo (las
 * guardas de V11). El directorio de activos nace vacío:
 * ningún activo está instalado en esta escena.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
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

const event = {
  sender: {
    send: () => undefined,
    getURL: () => "nido://app/index.html",
    isDestroyed: () => false,
  },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };
type AssetsReply = Reply & { rows?: { id: string }[] };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-voice-channels-"));
  await installServices();
  const created = await call("nido:vault-create", { password: "sonda-voz-canales" });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("rondas 6+7 paso 1 · los canales de voz del principal", () => {
  it("cura V5: la tarjeta ofrece solo lo que funciona: exactamente 3 filas, los ids con función", async () => {
    const reply = (await call("nido:voice-assets")) as AssetsReply;
    expect(reply.ok).toBe(true);
    const ids = (reply.rows ?? []).map((r) => r.id).sort();
    expect(ids).toEqual(
      ["kokoro-multi-lang-v1_0", "parakeet-tdt-0.6b-v3-int8", "silero_vad"].sort(),
    );
  });

  it("cura V1: el dictado apagado no abre en el principal: voice-input-disabled", async () => {
    const off = await call("nido:settings-set", { voiceInputEnabled: false });
    expect(off.ok).toBe(true);
    const reply = await call("nido:voice-dictation-start");
    expect(reply).toEqual({ ok: false, reason: "voice-input-disabled" });
  });

  it("cura V1 (guarda): el dictado encendido no nota la cura: ok como hoy", async () => {
    const on = await call("nido:settings-set", { voiceInputEnabled: true });
    expect(on.ok).toBe(true);
    const reply = await call("nido:voice-dictation-start");
    expect(reply.ok).toBe(true);
  });

  it("cura V4: sin Kokoro, la razón de la síntesis es la ausencia: not-installed", async () => {
    const reply = await call("nido:voice-synth", { text: "hola", lang: "es" });
    expect(reply).toEqual({ ok: false, reason: "not-installed" });
  });

  it("cura V11: el estado de escucha, con guarda: sin sesión, locked", async () => {
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const reply = await call("nido:voice-engine-state");
    expect(reply).toEqual({ ok: false, reason: "locked" });
  });

  it("cura V11: el estado de lectura, con guarda: sin sesión, locked", async () => {
    const reply = await call("nido:voice-speak-state");
    expect(reply).toEqual({ ok: false, reason: "locked" });
  });

  it("cura V11: el catálogo, con guarda: sin sesión no salen ni las filas", async () => {
    const reply = (await call("nido:voice-assets")) as AssetsReply;
    expect(reply).toEqual({ ok: false, reason: "locked" });
  });
});
