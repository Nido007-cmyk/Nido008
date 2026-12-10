/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de nacimiento de la cura 5 de la caza
 * post-E12 (ronda 1): los dos canales que faltaban por
 * llevar la guarda de sesión de su familia.
 * `model-download-pause` sin sesión ABRÍA el gestor de
 * modelos (con su directorio y su censo) en pleno
 * bloqueo, y `copy` sin sesión escribía en el
 * portapapeles del sistema. La cura es la primera línea
 * gemela de su familia en cada manejador. El único
 * llamador de `copy` en el renderizador vive en la
 * pestaña «Acerca de», dentro de la carcasa desbloqueada:
 * no hay camino de copiado en la pantalla de bloqueo que
 * la guarda pueda romper.
 *
 * La escena es ordenada: primero sin sesión (sin bóveda
 * creada), después con la bóveda abierta.
 *
 * Extensión de la ronda 17 ordinaria (H-5): el hermano
 * de pestaña y de clase, `nido:open-external`, quedaba
 * sin la guarda que `copy` ganó en aquella cura 5: su
 * asimetría se cierra en la dirección de la guarda. El
 * describe nuevo corre en el mismo orden de la escena:
 * bloquea la bóveda que el primero abrió, cobra el
 * caso sin sesión y desbloquea para los dos verdes. Su
 * arnés gana el registro de aperturas del doble de
 * `shell.openExternal` (la lista `externalOpens`), sin
 * el cual el caso rojo no puede cobrar que no se abrió
 * nada.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  clipboardWrites: [] as string[],
  externalOpens: [] as string[],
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
    on: () => undefined,
  },
  clipboard: {
    writeText: (text: string) => {
      harness.clipboardWrites.push(text);
    },
  },
  shell: {
    openExternal: async (url: string) => {
      harness.externalOpens.push(url);
    },
  },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-channel-guards-"));
  await installServices();
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("cura 5 · la guarda de sesión en los dos canales que faltaban", () => {
  it("model-download-pause sin sesión responde locked (y el gestor no nace)", async () => {
    const reply = await call("nido:model-download-pause", { id: "qwen3-0.6b-q4km" });
    expect(reply).toEqual({ ok: false, reason: "locked" });
  });

  it("copy sin sesión responde locked y el portapapeles queda intacto", async () => {
    const antes = harness.clipboardWrites.length;
    const reply = await call("nido:copy", { text: "no debe copiarse" });
    expect(reply).toEqual({ ok: false, reason: "locked" });
    expect(harness.clipboardWrites.length).toBe(antes);
  });

  it("guarda: model-download-pause con sesión sigue respondiendo ok", async () => {
    const created = await call("nido:vault-create", { password: "sonda-guardas-canal" });
    expect(created.ok).toBe(true);
    const reply = await call("nido:model-download-pause", { id: "qwen3-0.6b-q4km" });
    expect(reply).toEqual({ ok: true });
  }, 60_000);

  it("guarda: copy con sesión escribe y responde ok", async () => {
    const reply = await call("nido:copy", { text: "sí se copia" });
    expect(reply).toEqual({ ok: true });
    expect(harness.clipboardWrites).toContain("sí se copia");
  });
});

describe("ronda 17 · H-5 — la guarda de sesión llega a open-external", () => {
  it("sin sesión responde locked y no se abre nada", async () => {
    await call("nido:vault-lock");
    const antes = harness.externalOpens.length;
    const reply = await call("nido:open-external", {
      url: "https://github.com/Nido007-cmyk/Nido008",
    });
    expect(reply).toEqual({ ok: false, reason: "locked" });
    expect(harness.externalOpens.length).toBe(antes);
  });

  it("guarda: con sesión, la URL de la lista abre", async () => {
    const un = await call("nido:vault-unlock", { password: "sonda-guardas-canal" });
    expect(un.ok).toBe(true);
    const reply = await call("nido:open-external", {
      url: "https://github.com/Nido007-cmyk/Nido008",
    });
    expect(reply).toEqual({ ok: true });
    expect(harness.externalOpens).toContain(
      "https://github.com/Nido007-cmyk/Nido008");
  });

  it("guarda: con sesión, fuera de la lista sigue not-allowed y no se abre", async () => {
    const antes = harness.externalOpens.length;
    const reply = await call("nido:open-external", {
      url: "https://example.com/fuera-de-la-lista",
    });
    expect(reply).toEqual({ ok: false, reason: "not-allowed" });
    expect(harness.externalOpens.length).toBe(antes);
  });
});
