/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de nacimiento de las curas 3 y 4 de la caza
 * post-E12 (ronda 1) y de la pieza del hallazgo 23 de la
 * ronda 2, que corre dentro de esta tanda:
 *
 * - Cura 3: el bloqueo de la bóveda no cortaba el dictado
 *   en vivo: `onLocked()` nunca tocaba el gestor de voz y
 *   el oyente de audio `nido:voice-dictation-audio` solo
 *   comprobaba el origen. La cura para la sesión de
 *   dictado en el bloqueo (por la variable anulable, nunca
 *   por `voiceManager()`, que crearía el gestor en pleno
 *   bloqueo) y descarta el audio en la puerta sin sesión.
 * - Cura 4: la guarda de longitud del mismo oyente: solo
 *   muestras Float32 enteras; una longitud que no es
 *   múltiplo de 4 hacía lanzar al constructor de la vista
 *   dentro del proceso principal.
 * - Hallazgo 23 (ronda 2): la lectura en voz alta seguía
 *   tras el bloqueo; el bloqueo suelta también Kokoro
 *   (`releaseSpeech`), con la misma disciplina.
 *
 * El doble de Electron de esta batería captura también
 * `ipcMain.on` (el oyente ES el sujeto). Los espías van
 * sobre `VoiceProcessManager.prototype`: la clase es la
 * misma que servicios usa. La escena es ordenada: primero
 * el audio con la bóveda abierta, después el bloqueo.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, chunk: unknown) => void>(),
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
import { VoiceProcessManager } from "./voiceProcess.ts";

const event = {
  sender: {
    send: () => undefined,
    getURL: () => "nido://app/index.html",
    isDestroyed: () => false,
  },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

function fireAudio(chunk: ArrayBuffer): void {
  const fn = harness.listeners.get("nido:voice-dictation-audio");
  if (!fn) throw new Error("sin oyente de audio registrado");
  fn(event, chunk);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, timeoutMs: number): Promise<boolean> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) return false;
    await sleep(100);
  }
  return true;
}

const stopSessionSpy = vi.spyOn(VoiceProcessManager.prototype, "stopSession");
const pushAudioSpy = vi.spyOn(VoiceProcessManager.prototype, "pushAudio");
const releaseSpeechSpy = vi.spyOn(VoiceProcessManager.prototype, "releaseSpeech");

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-voice-lock-"));
  await installServices();
  const created = await call("nido:vault-create", { password: "sonda-voz-bloqueo" });
  expect(created.ok).toBe(true);
  // El gestor de voz nace por su canal de estado, como en
  // la app al abrir la sección Voz.
  const state = await call("nido:voice-engine-state");
  expect(state.ok).toBe(true);
}, 120_000);

afterAll(() => {
  stopSessionSpy.mockRestore();
  pushAudioSpy.mockRestore();
  releaseSpeechSpy.mockRestore();
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("curas 3+4 y hallazgo 23 · la voz vive y muere con la sesión de bóveda", () => {
  it("guarda: con la bóveda abierta, un buffer válido llega como Float32Array", () => {
    pushAudioSpy.mockClear();
    fireAudio(new ArrayBuffer(8));
    expect(pushAudioSpy).toHaveBeenCalledTimes(1);
    const arg = pushAudioSpy.mock.calls[0][0];
    expect(arg).toBeInstanceOf(Float32Array);
    expect(arg.length).toBe(2);
  });

  it("un buffer de 6 bytes no lanza ni llega (cura 4)", () => {
    pushAudioSpy.mockClear();
    expect(() => fireAudio(new ArrayBuffer(6))).not.toThrow();
    expect(pushAudioSpy).not.toHaveBeenCalled();
  });

  it("al bloquear, la sesión de dictado se para (cura 3)", async () => {
    stopSessionSpy.mockClear();
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const paro = await waitFor(() => stopSessionSpy.mock.calls.length >= 1, 5_000);
    expect(paro).toBe(true);
    expect(stopSessionSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
  }, 30_000);

  it("al bloquear, la lectura se suelta: releaseSpeech se invoca (hallazgo 23)", async () => {
    const solto = await waitFor(() => releaseSpeechSpy.mock.calls.length >= 1, 5_000);
    expect(solto).toBe(true);
    expect(releaseSpeechSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
  }, 30_000);

  it("con la bóveda bloqueada, el audio no llega: se descarta en la puerta (cura 3)", async () => {
    // La sesión de módulo ya es null: un canal con guarda
    // responde locked.
    const probe = await call("nido:model-discard", { id: "ninguno" });
    expect(probe).toEqual({ ok: false, reason: "locked" });
    pushAudioSpy.mockClear();
    fireAudio(new ArrayBuffer(8));
    expect(pushAudioSpy).not.toHaveBeenCalled();
  });
});
