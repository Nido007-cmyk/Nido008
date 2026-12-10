/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Editar respuestas · pieza 2 — el canal
 * `nido:conversation-edit-answer` contra los servicios
 * reales: el arnés de la casa (doble de Electron con
 * `ipcMain.handle` capturado, bóveda real en temporal),
 * el de `conversationDeleteUndoWiring.test.ts`. La
 * escena es una sola y en orden: la bóveda nace, dos
 * conversaciones conversan, y la edición se cobra
 * entera sobre el mismo mundo: su guarda de sesión y
 * la de turno en vuelo, el sellado verdadero (la
 * recarga desde el blob enseña el texto nuevo con la
 * tarjeta idéntica y la marca), el índice rehecho en
 * sus dos direcciones, la vecina intacta y el
 * not-found que no reescribe el blob.
 *
 * Gobierno: estudios/PREP-SUPERFICIE-EDITAR-RESPUESTA.md
 * §6, pieza 2 (nacimiento firmado: +6 casos, 4R/2V).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
import { sceneSkipped } from "../../src/test/sceneGate.js";

const event = {
  sender: {
    send: (channel: string, payload: { id?: string }) => {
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

type Turn = {
  role: string;
  text: string;
  editedAt?: string;
  [key: string]: unknown;
};
type Conv = { id: string; title: string; updatedAt: string; turns: Turn[] };
type Reply = {
  ok: boolean;
  reason?: string;
  hits?: { conversationId: string; messageIndex: number }[];
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

async function bootstrap(): Promise<{ conversations: Conv[] }> {
  const fn = harness.handlers.get("nido:bootstrap");
  if (!fn) throw new Error("sin manejador registrado: nido:bootstrap");
  return fn(event, undefined) as Promise<{ conversations: Conv[] }>;
}

const convOf = async (id: string): Promise<Conv> => {
  const boot = await bootstrap();
  const conv = boot.conversations.find((c) => c.id === id);
  if (!conv) throw new Error(`la conversación ${id} no está en el bootstrap`);
  return conv;
};

const PASSWORD = "sonda-editar-respuesta";
const ID = "qwen3-0.6b-q4km";
const A = "editar-a";
const B = "editar-b";
const CORTA_A = "¿Cuál es la capital de Francia? Contesta en una frase.";
const CORTA_B = "¿Cuál es la capital de Italia? Contesta en una frase.";
const ENSAYO = "Escribe un ensayo breve sobre la fotosíntesis.";
const NUEVO_TEXTO = "La respuesta queda corregida con el zxqvort asentado.";

/** Una palabra que solo existe en el texto dado: la de
 * la respuesta vieja que la edición tiene que borrar
 * del índice. Se elige contra los demás textos de la
 * escena Y contra el texto nuevo que la sustituirá
 * (si la palabra viviera también en el nuevo, el
 * buscador la seguiría encontrando con razón), de la
 * más larga a la más corta, para que su desaparición
 * sea atribuible solo a la edición. */
function onlyWord(text: string, others: string[]): string {
  const tokens = (text.toLowerCase().match(/[a-záéíóúñü]{4,}/g) ?? []).sort(
    (a, b) => b.length - a.length,
  );
  for (const t of tokens) {
    if (!others.some((o) => o.toLowerCase().includes(t))) return t;
  }
  throw new Error(`sin palabra exclusiva en: ${text}`);
}

let oldWord = "";
let snapshotA: Turn[] = [];
let snapshotB: Turn[] = [];

const SCENE_OFF = sceneSkipped("answerEditWiring", [
  path.join(process.cwd(), "models", `${ID}.gguf`),
]);

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-answer-edit-"));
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

describe.skipIf(SCENE_OFF)("Editar respuestas · el canal, el sellado y el índice", () => {
  it("sin sesión, el canal responde locked; la escena nace tras él (R)", async () => {
    expect(
      await call("nido:conversation-edit-answer", { conversationId: A, turnIndex: 1, text: "x" }),
    ).toEqual({ ok: false, reason: "locked" });
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    const loaded = await call("nido:model-load", { id: ID });
    expect(loaded.ok).toBe(true);
    const turnA = await call("nido:turn-send", { conversationId: A, text: CORTA_A });
    expect(turnA.ok).toBe(true);
    const turnB = await call("nido:turn-send", { conversationId: B, text: CORTA_B });
    expect(turnB.ok).toBe(true);
    // La palabra exclusiva de la respuesta vieja de A,
    // contra su pregunta y contra la conversación
    // vecina entera: su rastro es solo de ese texto.
    const a = await convOf(A);
    const b = await convOf(B);
    snapshotA = structuredClone(a.turns);
    snapshotB = structuredClone(b.turns);
    oldWord = onlyWord(a.turns[1].text, [
      a.turns[0].text,
      NUEVO_TEXTO,
      ...b.turns.map((t) => t.text),
    ]);
    const found = await call("nido:conversation-search", { query: oldWord });
    expect(found.ok).toBe(true);
    expect(found.hits?.some((h) => h.conversationId === A)).toBe(true);
  }, 600_000);

  it("con turno en vuelo, turn-in-flight y el texto guardado no cambia (R)", async () => {
    const flight = call("nido:turn-send", { conversationId: B, text: ENSAYO });
    // El vuelo tarda en asentarse: la edición llega
    // mientras tanto y el principal la rehúsa entera.
    const r = await call("nido:conversation-edit-answer", {
      conversationId: A,
      turnIndex: 1,
      text: NUEVO_TEXTO,
    });
    expect(r).toEqual({ ok: false, reason: "turn-in-flight" });
    const settled = await flight;
    expect(settled.ok).toBe(true);
    const a = await convOf(A);
    expect(a.turns).toEqual(snapshotA);
  }, 600_000);

  it("guardar sella de verdad: la recarga enseña el texto nuevo con la tarjeta idéntica y la marca (R)", async () => {
    const r = await call("nido:conversation-edit-answer", {
      conversationId: A,
      turnIndex: 1,
      text: NUEVO_TEXTO,
    });
    expect(r).toEqual({ ok: true });
    await call("nido:vault-lock");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    const a = await convOf(A);
    expect(a.turns.length).toBe(snapshotA.length);
    const edited = a.turns[1];
    expect(edited.text).toBe(NUEVO_TEXTO);
    expect(typeof edited.editedAt).toBe("string");
    // La tarjeta idéntica: el turno recargado, sin el
    // texto ni la marca, es el asentado comparado entero.
    const { text: _t, editedAt: _e, ...restEdited } = edited;
    const { text: _t0, ...restBefore } = snapshotA[1];
    expect(restEdited).toEqual(restBefore);
    expect(a.turns[0]).toEqual(snapshotA[0]);
  }, 300_000);

  it("el índice se rehace: encuentra la palabra del texto nuevo y ya no la del viejo (R)", async () => {
    const fresh = await call("nido:conversation-search", { query: "zxqvort" });
    expect(fresh.ok).toBe(true);
    expect(fresh.hits).toContainEqual({ conversationId: A, messageIndex: 1 });
    const stale = await call("nido:conversation-search", { query: oldWord });
    expect(stale.ok).toBe(true);
    expect(stale.hits?.some((h) => h.conversationId === A)).toBe(false);
  }, 120_000);

  it("la conversación vecina no se entera: sus turnos y sus aciertos quedan como estaban (V)", async () => {
    const b = await convOf(B);
    // B creció con el ensayo del caso del vuelo: sus dos
    // primeros turnos son los de la foto, palabra a palabra.
    expect(b.turns[0]).toEqual(snapshotB[0]);
    expect(b.turns[1]).toEqual(snapshotB[1]);
    const found = await call("nido:conversation-search", { query: "Italia" });
    expect(found.ok).toBe(true);
    expect(found.hits?.some((h) => h.conversationId === B)).toBe(true);
  }, 120_000);

  it("conversación o índice desconocidos rehúsan not-found y el blob no se reescribe (V)", async () => {
    const blobPath = path.join(harness.userData, "store", "conversations.sealed");
    const before = readFileSync(blobPath);
    expect(
      await call("nido:conversation-edit-answer", { conversationId: "no-existe", turnIndex: 1, text: "x" }),
    ).toEqual({ ok: false, reason: "not-found" });
    expect(
      await call("nido:conversation-edit-answer", { conversationId: A, turnIndex: 99, text: "x" }),
    ).toEqual({ ok: false, reason: "not-found" });
    expect(readFileSync(blobPath).equals(before)).toBe(true);
    // Y el texto vigente sigue siendo el de la edición.
    const a = await convOf(A);
    expect(a.turns[1].text).toBe(NUEVO_TEXTO);
  }, 120_000);
});
