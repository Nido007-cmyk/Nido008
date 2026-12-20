/**
 * guideVisitedSurface.test.ts — H-P7 (PREP-HUECOS §15.1):
 * el fallo de lectura de las marcas de la guía.
 *
 * El mundo feliz de estos dos canales ya lo afirma
 * guideVisitedLive.test.ts (la verdad viva, el locked, la
 * lista fresca tras marcar). Esto es solo el caso de
 * cierre: si getGuideVisited muere, hoy AMBOS canales
 * responden {ok: true, guideVisited: []} y la guía se ve
 * como nunca visitada, con el estado olvidado en silencio.
 * La respuesta tiene que distinguir «vacío» de «falló»:
 * {ok: false, reason: "read-failed"}.
 *
 * Inyección: vi.mock de src/models/settings.js con
 * importOriginal y getGuideVisited saboteada por mundo; el
 * caso de fallo afirma que el doble fue llamado.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const fx = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  failVisited: false,
  visitedCalls: 0,
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => fx.userData,
    getAppPath: () => fx.userData,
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
      fx.handlers.set(channel, fn as never);
    },
    on: (channel: string, fn: unknown) => {
      fx.listeners.set(channel, fn as never);
    },
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

vi.mock("../../src/models/settings.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/models/settings.js");
  return {
    ...real,
    getGuideVisited: async () => {
      fx.visitedCalls += 1;
      if (fx.failVisited) throw new Error("sonda H-P7: getGuideVisited muere");
      return real.getGuideVisited();
    },
  };
});

import { installServices } from "./services.ts";

const PASSWORD = "sonda-hp7-guia-guia";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type GuideReply = { ok: boolean; reason?: string; guideVisited?: string[] };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = fx.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  fx.userData = mkdtempSync(path.join(fixtureBase, "nido-hp7-guia-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(fx.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-P7 · las marcas de la guía con fallo de lectura", () => {
  it("mundo feliz: marcar una clave y leerla de vuelta por los dos canales", async () => {
    const marked = await call<GuideReply>("nido:guide-mark", { key: "modulo.uno" });
    expect(marked.ok).toBe(true);
    expect(marked.guideVisited).toContain("modulo.uno");
    const read = await call<GuideReply>("nido:guide-visited");
    expect(read.ok).toBe(true);
    expect(read.guideVisited).toContain("modulo.uno");
  }, 60_000);

  it("cierre: getGuideVisited muere y los dos canales distinguen el fallo del vacío", async () => {
    const before = fx.visitedCalls;
    fx.failVisited = true;
    try {
      const read = await call<GuideReply>("nido:guide-visited");
      expect(read).toEqual({ ok: false, reason: "read-failed" });
      const marked = await call<GuideReply>("nido:guide-mark", { key: "modulo.dos" });
      expect(marked).toEqual({ ok: false, reason: "read-failed" });
    } finally {
      fx.failVisited = false;
    }
    expect(fx.visitedCalls).toBeGreaterThan(before);
  }, 60_000);
});
