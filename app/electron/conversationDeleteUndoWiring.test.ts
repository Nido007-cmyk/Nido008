/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI B · B1 (paso 17) — UI-5: los canales
 * `nido:conversation-delete-pending` y
 * `nido:conversation-delete-undo` contra los servicios
 * reales: el arnés de la casa (doble de Electron con
 * `ipcMain.handle` capturado, bóveda real en temporal),
 * el de `modelDeleteWiring.test.ts`, con la ventana de
 * deshacer acortada por el interior de tests que la
 * pieza exporta. La escena es una sola y en orden: la
 * bóveda nace, dos conversaciones conversan, y el
 * pendiente las esconde, las devuelve, las borra al
 * expirar, se cancela al bloquear y espera al turno en
 * vuelo, sobre el mismo mundo.
 *
 * Gobierno: estudios/PREP-UI-TANDAS.md §B·UI-5
 * (nacimiento firmado: +8 casos, 8R/0V).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { linkSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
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

import { installServices, setDeleteUndoWindowMsForTests } from "./services.ts";
import { sceneSkipped } from "../../src/test/sceneGate.js";

const event = {
  sender: {
    send: (channel: string, payload: { conversationId?: string; id?: string }) => {
      if (channel === "nido:turn-token" && typeof payload?.conversationId === "string") {
        harness.tokens.push(payload.conversationId);
      }
      // Sin renderizador no hay quien responda a una
      // petición de confirmación: el arnés la deniega al
      // momento, como el drenaje de la parada hace.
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
  undoWindowMs?: number;
  hits?: { conversationId: string; messageIndex: number }[];
};
type Boot = { conversations: { id: string }[] };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

async function bootstrap(): Promise<Boot> {
  const fn = harness.handlers.get("nido:bootstrap");
  if (!fn) throw new Error("sin manejador registrado: nido:bootstrap");
  return fn(event, undefined) as Promise<Boot>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, timeoutMs: number, label: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`espera agotada: ${label}`);
    await sleep(120);
  }
}

const PASSWORD = "sonda-borrado-deshacer";
const ID = "qwen3-0.6b-q4km";
const A = "deshacer-a";
const B = "deshacer-b";
const C = "deshacer-c";
const D = "deshacer-d";
const CORTA_A = "¿Cuál es la capital de Francia? Contesta en una frase.";
const CORTA_B = "¿Cuál es la capital de Italia? Contesta en una frase.";
const ENSAYO = "Escribe un ensayo breve sobre la fotosíntesis.";

const bootIds = async (): Promise<string[]> =>
  (await bootstrap()).conversations.map((c) => c.id);

const SCENE_OFF = sceneSkipped("conversationDeleteUndoWiring", [
  path.join(process.cwd(), "models", `${ID}.gguf`),
]);

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-delete-undo-"));
  const modelsDir = path.join(harness.userData, "models");
  mkdirSync(modelsDir, { recursive: true });
  linkSync(
    path.join(process.cwd(), "models", `${ID}.gguf`),
    path.join(modelsDir, `${ID}.gguf`),
  );
  await installServices();
}, 120_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("UI B · UI-5 · el borrado pendiente y su deshacer", () => {
  it("sin sesión, los dos canales responden locked; la escena nace tras ellos (R)", async () => {
    expect(await call("nido:conversation-delete-pending", { id: A })).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(await call("nido:conversation-delete-undo", { id: A })).toEqual({
      ok: false,
      reason: "locked",
    });
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    const loaded = await call("nido:model-load", { id: ID });
    expect(loaded.ok).toBe(true);
    // Las dos conversaciones de la escena, por la vía
    // real del turno, asentadas enteras.
    const turnA = await call("nido:turn-send", { conversationId: A, text: CORTA_A });
    expect(turnA.ok).toBe(true);
    const turnB = await call("nido:turn-send", { conversationId: B, text: CORTA_B });
    expect(turnB.ok).toBe(true);
    expect(await bootIds()).toEqual(expect.arrayContaining([A, B]));
  }, 600_000);

  it("el pendiente esconde: el bootstrap ya no trae la conversación (R)", async () => {
    // La línea base: la búsqueda encuentra a A antes
    // del pendiente (su caso hermano lo cobra después).
    const before = await call("nido:conversation-search", { query: "Francia" });
    expect(before.ok).toBe(true);
    expect(before.hits?.some((h) => h.conversationId === A)).toBe(true);
    // Ventana larga: este caso y el siguiente cobran el
    // escondite, no la expiración.
    setDeleteUndoWindowMsForTests(60_000);
    const r = await call("nido:conversation-delete-pending", { id: A });
    expect(r.ok).toBe(true);
    expect(r.undoWindowMs).toBe(60_000);
    const ids = await bootIds();
    expect(ids).not.toContain(A);
    expect(ids).toContain(B);
  }, 120_000);

  it("la búsqueda también: sus aciertos desaparecen durante la ventana (R)", async () => {
    const r = await call("nido:conversation-search", { query: "Francia" });
    expect(r.ok).toBe(true);
    expect(r.hits?.some((h) => h.conversationId === A)).toBe(false);
  }, 60_000);

  it("deshacer la devuelve: el bootstrap la trae y el blob sellado, releído, la contiene (R)", async () => {
    const r = await call("nido:conversation-delete-undo", { id: A });
    expect(r).toEqual({ ok: true });
    expect(await bootIds()).toContain(A);
    // La relectura del almacén sellado: bloquear y
    // desbloquear relee el blob, y la conversación
    // sigue ahí, como si el borrado no se hubiera pedido.
    await call("nido:vault-lock");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    expect(await bootIds()).toContain(A);
  }, 120_000);

  it("al expirar, el borrado es el de verdad: sale del bootstrap y de la relectura del almacén (R)", async () => {
    setDeleteUndoWindowMsForTests(80);
    const r = await call("nido:conversation-delete-pending", { id: A });
    expect(r.ok).toBe(true);
    // La ventana vence y la finalización corre: la
    // sonda de deshacer ya no encuentra pendiente.
    await sleep(3_000);
    expect(await call("nido:conversation-delete-undo", { id: A })).toEqual({
      ok: false,
      reason: "not-pending",
    });
    expect(await bootIds()).not.toContain(A);
    await call("nido:vault-lock");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    expect(await bootIds()).not.toContain(A);
  }, 180_000);

  it("el bloqueo cancela: tras desbloquear la conversación está de vuelta y ningún temporizador la borra después (R)", async () => {
    // Ventana de 5 s: el bloqueo llega con la ventana
    // viva de sobra, y la espera posterior la supera
    // entera: si el temporizador sobreviviera al
    // bloqueo, la conversación caería en la espera.
    setDeleteUndoWindowMsForTests(5_000);
    const r = await call("nido:conversation-delete-pending", { id: B });
    expect(r.ok).toBe(true);
    await call("nido:vault-lock");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    expect(await bootIds()).toContain(B);
    await sleep(6_000);
    expect(await bootIds()).toContain(B);
  }, 180_000);

  it("expirar con un turno en vuelo espera: la finalización llega cuando el turno se asienta (R)", async () => {
    // La conversación del turno nace con un turno corto
    // asentado, como sus hermanas.
    const seed = await call("nido:turn-send", { conversationId: C, text: CORTA_A });
    expect(seed.ok).toBe(true);
    const turn = call("nido:turn-send", { conversationId: C, text: ENSAYO });
    try {
      await waitFor(
        () => harness.tokens.includes(C),
        240_000,
        "el primer token del turno en vuelo",
      );
      setDeleteUndoWindowMsForTests(80);
      const r = await call("nido:conversation-delete-pending", { id: B });
      expect(r.ok).toBe(true);
      // La ventana vence varias veces contra el turno
      // en vuelo: la finalización espera, no pelea con
      // la guarda del turno, y el pendiente sigue vivo.
      await sleep(3_500);
      expect(await call("nido:conversation-delete-undo", { id: B })).toEqual({ ok: true });
      // De nuevo pendiente, el turno se para y se
      // asienta: la finalización llega tras él.
      const again = await call("nido:conversation-delete-pending", { id: B });
      expect(again.ok).toBe(true);
      await call("nido:turn-stop");
      await Promise.race([turn.catch(() => undefined), sleep(180_000)]);
      await sleep(4_000);
      expect(await call("nido:conversation-delete-undo", { id: B })).toEqual({
        ok: false,
        reason: "not-pending",
      });
      expect(await bootIds()).not.toContain(B);
    } finally {
      await call("nido:turn-stop").catch(() => undefined);
      await Promise.race([turn.catch(() => undefined), sleep(60_000)]);
    }
  }, 900_000);

  it("idempotencia y no-pendiente: el segundo pendiente no duplica el temporizador y deshacer lo no pendiente responde su razón (R)", async () => {
    const seed = await call("nido:turn-send", { conversationId: D, text: CORTA_B });
    expect(seed.ok).toBe(true);
    expect(await call("nido:conversation-delete-undo", { id: D })).toEqual({
      ok: false,
      reason: "not-pending",
    });
    expect(await call("nido:conversation-delete-pending", { id: "no-existe" })).toEqual({
      ok: false,
      reason: "not-found",
    });
    setDeleteUndoWindowMsForTests(60_000);
    expect((await call("nido:conversation-delete-pending", { id: D })).ok).toBe(true);
    expect((await call("nido:conversation-delete-pending", { id: D })).ok).toBe(true);
    // Un solo pendiente: un deshacer lo agota, y el
    // segundo ya no encuentra nada.
    expect(await call("nido:conversation-delete-undo", { id: D })).toEqual({ ok: true });
    expect(await call("nido:conversation-delete-undo", { id: D })).toEqual({
      ok: false,
      reason: "not-pending",
    });
    expect(await bootIds()).toContain(D);
  }, 600_000);
});
