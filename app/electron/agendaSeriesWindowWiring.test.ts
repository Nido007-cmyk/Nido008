/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de nacimiento de la cura 2 de la caza post-E12
 * (ronda 1): las series recurrentes con ancla de más de
 * 31 días desaparecían de la Agenda, porque `nido:agenda-data`
 * pedía `listEvents(now − 31 d, …)` y el SQL filtra por
 * `starts_at`, que en una serie es su ANCLA; la serie vieja
 * nunca llegaba a `expandEvents` y sus ocurrencias dentro
 * de la ventana no salían, aunque su aviso seguía sonando.
 * La cura trae las filas desde el origen, en la forma que
 * el chat y la exportación ya usan, y la expansión decide
 * dentro de la ventana enseñada, que no cambia.
 *
 * Las series nacen por `createEvent` directo (admite la
 * RRULE cruda), sin pasar por la importación.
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
import { createEvent } from "../../src/agent/memory/calendarStore.ts";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type AgendaReply = {
  ok: boolean;
  events: Array<{ uid: string; startsAt: number; repeatKey?: string | null }>;
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

const DIA = 86_400_000;
const now0 = Date.now();
const hace = (dias: number) => now0 - dias * DIA;

async function filasDeAgenda(uid: string): Promise<AgendaReply["events"]> {
  const data = await call<AgendaReply>("nido:agenda-data");
  expect(data.ok).toBe(true);
  return data.events.filter((e) => e.uid === uid);
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-agenda-series-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", {
    password: "sonda-series-agenda",
  });
  expect(created.ok).toBe(true);

  await createEvent({
    title: "Semanal vieja",
    startsAt: hace(60),
    endsAt: hace(60) + 3_600_000,
    rrule: "FREQ=WEEKLY;COUNT=20",
    uid: "cura2-semanal@sonda",
    origin: "ui",
  });
  await createEvent({
    title: "Mensual vieja",
    startsAt: hace(200),
    endsAt: hace(200) + 3_600_000,
    rrule: "FREQ=MONTHLY",
    uid: "cura2-mensual@sonda",
    origin: "ui",
  });
  await createEvent({
    title: "Anual vieja",
    startsAt: hace(400),
    endsAt: hace(400) + 3_600_000,
    rrule: "FREQ=YEARLY",
    uid: "cura2-anual@sonda",
    origin: "ui",
  });
  await createEvent({
    title: "Único viejo",
    startsAt: hace(60),
    endsAt: hace(60) + 3_600_000,
    uid: "cura2-unico@sonda",
    origin: "ui",
  });
  await createEvent({
    title: "Semanal agotada",
    startsAt: hace(60),
    endsAt: hace(60) + 3_600_000,
    rrule: "FREQ=WEEKLY;COUNT=4",
    uid: "cura2-agotada@sonda",
    origin: "ui",
  });
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("cura 2 · las series con ancla vieja vuelven a la Agenda", () => {
  it("semanal anclada hace 60 días con COUNT=20: sus ocurrencias salen en la ventana", async () => {
    const filas = await filasDeAgenda("cura2-semanal@sonda");
    expect(filas.length).toBeGreaterThanOrEqual(5);
    expect(filas[0].repeatKey).toBe("repeatWeek");
  });

  it("mensual anclada hace 200 días, sin fin: ocurrencias en la ventana", async () => {
    const filas = await filasDeAgenda("cura2-mensual@sonda");
    expect(filas.length).toBeGreaterThanOrEqual(2);
  });

  it("anual anclada hace 400 días: su próxima ocurrencia cae en la ventana y sale", async () => {
    const filas = await filasDeAgenda("cura2-anual@sonda");
    expect(filas).toHaveLength(1);
  });

  it("guarda: el evento único de hace 60 días sigue sin salir (la ventana no se mueve)", async () => {
    const filas = await filasDeAgenda("cura2-unico@sonda");
    expect(filas).toHaveLength(0);
  });

  it("guarda: la serie agotada antes de la ventana no resucita", async () => {
    const filas = await filasDeAgenda("cura2-agotada@sonda");
    expect(filas).toHaveLength(0);
  });
});
