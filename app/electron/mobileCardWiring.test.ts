// TARJETA CRUZADA · La foto sirve el enlace de la tarjeta
// del móvil y el gesto sale por la lista blanca (PREP-CURA-
// TARJETA-CRUZADA §4, casos 1 a 4).
//
// La tarjeta del Acerca de nació sin enlace (E13 cerró sin
// fijar el dato) y el asiento 9.47 de la auditoría final solo
// puede cobrar su forma dormida. Esta batería cobra el cable
// entero: la constante de fuente única de
// src/content/support.ts llega a la foto del arranque y el
// gesto de abrirla pasa por el manejador nido:open-external
// con su lista blanca, sin escribir la URL por segunda vez.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  opened: [] as string[],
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
  shell: {
    openExternal: async (url: string) => {
      harness.opened.push(url);
    },
  },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import * as supportModule from "../../src/content/support.ts";

// La constante se lee por el espacio de nombres: la batería
// cobra el cable contra lo que el módulo sirva, y su
// ausencia es un rojo de caso, no un fallo de carga.
const MOBILE_CARD_URL = (
  supportModule as unknown as Record<string, unknown>
).MOBILE_CARD_URL;

const PASSWORD = "sonda-tarjeta-cruzada";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };
type BootReply = { about?: { mobileCardUrl?: string | null } };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

function callBoot(): Promise<BootReply> {
  const fn = harness.handlers.get("nido:bootstrap");
  if (!fn) throw new Error("sin manejador registrado: nido:bootstrap");
  return fn(event, undefined) as Promise<BootReply>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-tarjeta-"));
  await installServices();
  const created = await call("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("tarjeta cruzada · el dato fijado llega a la foto y sale por la lista blanca", () => {
  it("la foto sirve el dato: about.mobileCardUrl es exactamente la constante de la fuente única", async () => {
    const boot = await callBoot();
    expect(typeof boot.about?.mobileCardUrl).toBe("string");
    expect(boot.about?.mobileCardUrl).toBe(MOBILE_CARD_URL);
  });

  it("el gesto sale por la lista blanca: open-external acepta la URL de la foto y el sistema recibe esa misma URL", async () => {
    const boot = await callBoot();
    const url = boot.about?.mobileCardUrl;
    expect(typeof url).toBe("string");
    const before = harness.opened.length;
    const reply = await call("nido:open-external", { url });
    expect(reply.ok).toBe(true);
    expect(harness.opened.slice(before)).toEqual([url]);
  });

  it("guarda de forma: el prefijo admitido vive en la lista blanca y el dato fijado, si lo hay, es la URL de la release nombrada", async () => {
    const servicesSource = await readFile(
      path.join(process.cwd(), "app", "electron", "services.ts"),
      "utf8",
    );
    expect(servicesSource).toContain(
      '"https://github.com/Nido007-cmyk/Nido/releases"',
    );
    // Guarda sobre el valor: con el dato aún sin fijar no
    // hay forma que cobrar; con el dato, su forma es la de
    // la release nombrada, nunca el índice ni otro repo.
    if (typeof MOBILE_CARD_URL === "string") {
      expect(
        MOBILE_CARD_URL.startsWith(
          "https://github.com/Nido007-cmyk/Nido/releases/tag/",
        ),
      ).toBe(true);
      expect(MOBILE_CARD_URL).toMatch(/\/tag\/v\d+\.\d+\.\d+(-alpha)?$/);
    }
  });

  it("guarda de la forma dormida: sin dato no hay botón, y título y cuerpo se pintan sin condición", async () => {
    const appSource = await readFile(
      path.join(process.cwd(), "app", "src", "App", "App.tsx"),
      "utf8",
    );
    expect(appSource).toContain('<h3>{A("mobileTitle")}</h3>');
    expect(appSource).toContain('<p>{A("mobileBody")}</p>');
    // El botón vive tras el condicional del dato, con su
    // etiqueta y su gesto por openExternal: es el cobro
    // permanente del asiento 9.47.
    const gate = appSource.indexOf("{about.mobileCardUrl && (");
    expect(gate).toBeGreaterThanOrEqual(0);
    const block = appSource.slice(gate, gate + 400);
    expect(block).toContain('A("mobileOpen")');
    expect(block).toContain("window.nido.openExternal(about.mobileCardUrl");
  });
});
