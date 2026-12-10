/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI A · UI-4 (paso 16) — el canal `nido:model-delete`
 * contra los servicios reales: el arnés de la casa (doble
 * de Electron con `ipcMain.handle` capturado, bóveda real
 * en temporal), el de `modelDownloadLock.test.ts`, con la
 * escena de modelos reales enlazados de
 * `modelActiveSetting.test.ts` y la escena de turno de
 * `turnSendDoor.test.ts`. La escena es una sola y en
 * orden: la bóveda nace, la descarga vuela, el residente
 * carga y conversa, y el borrado cobra al final sobre el
 * mismo mundo.
 *
 * Gobierno: estudios/PREP-UI-TANDAS.md §A·UI-4
 * (nacimiento firmado: +7 casos, 7R/0V).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  tokens: [] as string[],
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

// La bendición de origen entra por su sede real (appUrl.ts),
// como en el resto de la familia.
vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { DESKTOP_CATALOG } from "../../src/core/catalog.ts";
import { getActiveModelId, setActiveModelId } from "../../src/models/settings.ts";
import { embeddingEngine } from "../../src/rag/embed.ts";
import { sceneSkipped } from "../../src/test/sceneGate.js";

const event = {
  sender: {
    send: (channel: string, payload: { conversationId?: string; id?: string }) => {
      if (channel === "nido:turn-token" && typeof payload?.conversationId === "string") {
        harness.tokens.push(payload.conversationId);
      }
      // Sin renderizador no hay quien responda a una
      // petición de confirmación: el arnés la deniega al
      // momento, como en la familia del turno.
      if (channel === "nido:confirm-request" && typeof payload?.id === "string") {
        const id = payload.id;
        setTimeout(() => {
          const fn = harness.listeners.get("nido:confirm-response");
          fn?.(
            { sender: { getURL: () => "nido://app/index.html" } },
            { id, approved: false },
          );
        }, 10);
      }
    },
  },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = {
  ok: boolean;
  reason?: string;
  paused?: boolean;
  models?: { id: string; state: string; installed: boolean }[];
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, timeoutMs: number, label: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`espera agotada: ${label}`);
    await sleep(100);
  }
}

const ID = "qwen3-0.6b-q4km";
const BIG = "qwen3-1.7b-q4km";
const E5 = "multilingual-e5-small-q8";
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const PASSWORD = "sonda-borrado-modelos";
const bigEntry = DESKTOP_CATALOG.find((e) => e.id === BIG)!;

const modelsDir = () => path.join(harness.userData, "models");
const fileOf = (id: string) => path.join(modelsDir(), `${id}.gguf`);
const partOf = (id: string) => `${fileOf(id)}.part`;

const realFetch = globalThis.fetch;

const SCENE_OFF = sceneSkipped("modelDeleteWiring", [
  path.join(process.cwd(), "models", `${ID}.gguf`),
  path.join(process.cwd(), "models", E5_FILE),
]);

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-model-delete-"));
  const dir = modelsDir();
  mkdirSync(dir, { recursive: true });
  linkSync(path.join(process.cwd(), "models", `${ID}.gguf`), fileOf(ID));
  linkSync(path.join(process.cwd(), "models", E5_FILE), fileOf(E5));
  await installServices();
}, 120_000);

afterAll(() => {
  if (SCENE_OFF) return;
  globalThis.fetch = realFetch;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("UI-4 · el canal nido:model-delete", () => {
  it("sin sesión responde locked, y la bóveda de la escena nace tras él (R)", async () => {
    const locked = await call("nido:model-delete", { id: ID });
    expect(locked).toEqual({ ok: false, reason: "locked" });
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
  }, 120_000);

  it("id desconocido responde unknown-model (R)", async () => {
    const r = await call("nido:model-delete", { id: "modelo-que-no-existe" });
    expect(r).toEqual({ ok: false, reason: "unknown-model" });
  }, 60_000);

  it("descargando ese id responde transfer-in-flight y el .part se queda (R)", async () => {
    // La red sustituida: cuerpo lento del tamaño exacto
    // del catálogo, con Range honrado y el aborto cobrado
    // en el cuerpo, como en modelDownloadLock.
    const TOTAL = bigEntry.fileBytes;
    const chunk = new Uint8Array(128 * 1024);
    globalThis.fetch = (async (_url: unknown, opts?: { headers?: Record<string, string>; signal?: AbortSignal }) => {
      let start = 0;
      let status = 200;
      const headers = new Headers();
      const range = opts?.headers?.Range;
      if (range) {
        const m = /^bytes=(\d+)-$/.exec(range);
        if (m) {
          start = Number(m[1]);
          status = 206;
          headers.set("content-range", `bytes ${start}-${TOTAL - 1}/${TOTAL}`);
        }
      }
      headers.set("content-length", String(TOTAL - start));
      let sent = start;
      let stopped = false;
      const bodyStream = new ReadableStream<Uint8Array>({
        start(controller) {
          opts?.signal?.addEventListener("abort", () => {
            stopped = true;
            try {
              controller.error(new Error("aborted"));
            } catch {
              /* ya cerrada */
            }
          });
        },
        async pull(controller) {
          if (stopped || sent >= TOTAL) {
            try {
              controller.close();
            } catch {
              /* ya cerrada */
            }
            return;
          }
          await sleep(8);
          const n = Math.min(chunk.length, TOTAL - sent);
          sent += n;
          try {
            controller.enqueue(chunk.subarray(0, n) as Uint8Array);
          } catch {
            /* cerrada por el consumidor */
          }
        },
        cancel() {
          stopped = true;
        },
      });
      return new Response(bodyStream, { status, headers });
    }) as typeof fetch;

    try {
      const downloadReply = call("nido:model-download", { id: BIG });
      await waitFor(
        () => existsSync(partOf(BIG)) && statSync(partOf(BIG)).size >= 1_048_576,
        60_000,
        "el .part del 1.7B supera 1 MiB",
      );
      await call("nido:model-download-pause", { id: BIG });
      const settled = await downloadReply;
      expect(settled.paused).toBe(true);
      const r = await call("nido:model-delete", { id: BIG });
      expect(r.ok).toBe(false);
      expect(r.reason).toBe("transfer-in-flight");
      expect(existsSync(partOf(BIG))).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  }, 180_000);

  it("residente con un turno en vuelo responde turn-in-flight (R)", async () => {
    const loaded = await call("nido:model-load", { id: ID });
    expect(loaded.ok).toBe(true);
    const turn = call("nido:turn-send", {
      conversationId: "borrado-turno",
      text: "Escribe un ensayo breve sobre la fotosíntesis.",
    });
    try {
      // El testigo de la generación viva: el primer token
      // de esta conversación. Con él, el turno es dueño de
      // su señal y la guarda del canal es la que cobra.
      await waitFor(
        () => harness.tokens.includes("borrado-turno"),
        240_000,
        "el primer token del turno de la escena",
      );
      const r = await call("nido:model-delete", { id: ID });
      expect(r).toEqual({ ok: false, reason: "turn-in-flight" });
      expect(existsSync(fileOf(ID))).toBe(true);
    } finally {
      await call("nido:turn-stop").catch(() => undefined);
      await Promise.race([turn.catch(() => undefined), sleep(180_000)]);
    }
  }, 420_000);

  it("el camino entero: responde ok con la foto, la fila vuelve a no descargado y el fichero no está (R)", async () => {
    // El activo quedó escrito por la carga del caso
    // anterior: es la foto previa que el caso siguiente
    // cobra olvidada.
    expect(await getActiveModelId("llm")).toBe(ID);
    const r = await call("nido:model-delete", { id: ID });
    expect(r.ok).toBe(true);
    const row = r.models?.find((m) => m.id === ID);
    expect(row?.state).toBe("not-downloaded");
    expect(existsSync(fileOf(ID))).toBe(false);
  }, 180_000);

  it("el activo se olvida: el ajuste ya no nombra el fichero borrado (R)", async () => {
    expect(await getActiveModelId("llm")).toBeNull();
  }, 60_000);

  it("el de búsqueda descarga su motor antes del borrado y su ajuste también se olvida (R)", async () => {
    await setActiveModelId("embedding", E5);
    expect(await getActiveModelId("embedding")).toBe(E5);
    // El espía cobra la llamada y, en el momento de la
    // llamada, si el fichero aún estaba: la descarga del
    // motor precede al borrado, nunca lo sigue.
    let filePresentAtUnload: boolean | null = null;
    const spy = vi.spyOn(embeddingEngine, "unload").mockImplementation(async () => {
      filePresentAtUnload = existsSync(fileOf(E5));
    });
    try {
      const r = await call("nido:model-delete", { id: E5 });
      expect(r.ok).toBe(true);
    } finally {
      spy.mockRestore();
    }
    expect(filePresentAtUnload).toBe(true);
    expect(existsSync(fileOf(E5))).toBe(false);
    expect(await getActiveModelId("embedding")).toBeNull();
  }, 180_000);
});
