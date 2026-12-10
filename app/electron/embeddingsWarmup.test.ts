/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * ARRANQUE-1a (repetición 2 del barrido pre-E12; ESTUDIO-
 * ARRANQUE-PC §4 opción A): al completar el desbloqueo, la
 * carcasa calienta el e5 en vuelo olvidado, para que la
 * primera carga no la pague el primer turno en línea. La
 * batería instala los servicios reales sobre el doble de
 * Electron de la familia de la Pieza 3, con sus dos piernas
 * en un solo registro: la negativa corre primero sobre la
 * escena sin sembrar (el proveedor no resuelve fichero y el
 * desbloqueo degrada como hoy), y la positiva siembra el
 * GGUF genuino, bloquea y vuelve a desbloquear — el segundo
 * desbloqueo es el que tiene que dejar el motor residente
 * sin ningún turno y sin que nadie llame a la garantía.
 *
 * Nacimientos predichos por la prep: la pierna positiva en
 * rojo (hoy nadie calienta: tras el desbloqueo el motor no
 * reside hasta que un turno cobra la garantía) y la
 * negativa en verde (guarda de la degradación intacta).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { linkSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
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
    fromWebContents: () => ({ isDestroyed: () => false }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: () => undefined,
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { embeddingEngine } from "../../src/rag/embed.js";
import { sceneSkipped } from "../../src/test/sceneGate.js";

const E5_SHA256 = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const E5_GENUINE = process.env.NIDO_E5_GENUINE ?? "multilingual-e5-small-q8_0.gguf";
const SCENE_OFF = sceneSkipped("embeddingsWarmup", [E5_GENUINE]);

const event = { sender: {}, senderFrame: { url: "nido://app/index.html" } };
const PASSWORD = "sonda-calentamiento-1a";

function call(channel: string, args?: unknown): Promise<{ ok: boolean; reason?: string }> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<{ ok: boolean; reason?: string }>;
}

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-emb-warm-"));
  mkdirSync(path.join(harness.userData, "models"), { recursive: true });
  await installServices();
}, 60_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("ARRANQUE-1a · el desbloqueo calienta el e5", () => {
  it("(b) sin e5 activo: el desbloqueo completa, el motor no reside y nada lanza", async () => {
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    // El disparo es en vuelo olvidado: la pierna deja que el
    // vuelo (que aquí no puede cargar nada) se asiente antes
    // de cobrar la foto.
    await new Promise((r) => setTimeout(r, 3_000));
    expect(embeddingEngine.isLoaded).toBe(false);
  }, 180_000);

  it("(a) con el e5 sembrado: tras el desbloqueo, y sin ningún turno, el motor queda residente por el calentamiento", async () => {
    // La siembra va por enlace duro, como en la familia: la
    // vía de carga rechaza por lstat todo fichero no regular.
    linkSync(
      E5_GENUINE,
      path.join(harness.userData, "models", "multilingual-e5-small-q8.gguf"),
    );
    const locked = await call("nido:vault-lock");
    expect(locked.ok).toBe(true);
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    // Nadie llama a ensureLoaded en esta pierna: la
    // residencia solo puede venir del disparo del propio
    // desbloqueo. Antes de la cura, esta espera vence.
    await vi.waitFor(
      () => {
        expect(embeddingEngine.isLoaded).toBe(true);
      },
      { timeout: 60_000, interval: 250 },
    );
    expect(embeddingEngine.loadedModelSha256).toBe(E5_SHA256);
  }, 180_000);
});
