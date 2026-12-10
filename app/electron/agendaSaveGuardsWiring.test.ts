/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de nacimiento de la cura 6 de la caza
 * post-E12 (ronda 1), mitad de las puertas: los canales
 * de guardar de la Agenda comprobaban tipos pero no
 * rangos — `NaN` pasaba el `typeof`, un evento podía
 * nacer con el fin antes que el inicio, un
 * `alertOffsetMin` negativo sonaría después del evento
 * en silencio, y un cumpleaños con mes 13 o día 40 se
 * sellaba en la base cifrada. La validación va en las
 * puertas y no en los almacenes, porque los otros dos
 * escritores ya validan en su forma (el chat valida sus
 * fechas antes de crear; la importación sanea sus
 * borrados) y meter el rechazo en el almacén rompería
 * la importación con un ICS malformado en vez de
 * sanearlo. Febrero cuenta 29: el 29 de febrero es un
 * cumpleaños real que la casa honra (su pieza vive en
 * noticeBirthdays.test.ts). `alertOffsetMin` se acota
 * por abajo y NO por arriba: no existe tope gobernado
 * en la casa, y poner uno sería inventar un umbral.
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
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type SaveReply = {
  ok: boolean;
  reason?: string;
  event?: { id: string; startsAt: number; endsAt: number };
  contact?: { id: string };
};

type AgendaReply = {
  ok: boolean;
  events: Array<{ id: string; title: string; startsAt: number; endsAt: number }>;
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

const DIA = 86_400_000;
const BASE = Date.now() + DIA;

async function eventosEnAgenda(titulo: string): Promise<AgendaReply["events"]> {
  const data = await call<AgendaReply>("nido:agenda-data");
  expect(data.ok).toBe(true);
  return data.events.filter((e) => e.title === titulo);
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-agenda-guards-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", {
    password: "sonda-guardas-agenda",
  });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("cura 6 · rangos en las puertas de guardar de la Agenda", () => {
  it("evento con fin anterior al inicio: bad-args y nada queda guardado", async () => {
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      title: "Invertido",
      startsAt: BASE + 3_600_000,
      endsAt: BASE,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
    expect(await eventosEnAgenda("Invertido")).toHaveLength(0);
  });

  it("guarda: evento con fin igual al inicio sigue legal", async () => {
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      title: "Instantáneo",
      startsAt: BASE,
      endsAt: BASE,
    });
    expect(reply.ok).toBe(true);
  });

  it("alertOffsetMin negativo: bad-args (sonaría después del evento)", async () => {
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      title: "Aviso tardío",
      startsAt: BASE,
      endsAt: BASE + 3_600_000,
      alertOffsetMin: -15,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("alertOffsetMin no entero: bad-args", async () => {
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      title: "Aviso fraccionado",
      startsAt: BASE,
      endsAt: BASE + 3_600_000,
      alertOffsetMin: 12.5,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("guarda: alertOffsetMin grande sigue legal (no hay tope inventado)", async () => {
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      title: "Aviso lejano",
      startsAt: BASE,
      endsAt: BASE + 3_600_000,
      alertOffsetMin: 2880,
    });
    expect(reply.ok).toBe(true);
  });

  it("startsAt NaN: bad-args (el typeof lo dejaba pasar)", async () => {
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      title: "Sin fecha",
      startsAt: Number.NaN,
      endsAt: BASE,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("birthdayMonth 13: bad-args", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Mes imposible",
      birthdayMonth: 13,
      birthdayDay: 10,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("el 30 de febrero: bad-args", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Día imposible",
      birthdayMonth: 2,
      birthdayDay: 30,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("guarda: el 29 de febrero es fecha real y se guarda", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Bisiesta",
      birthdayMonth: 2,
      birthdayDay: 29,
    });
    expect(reply.ok).toBe(true);
  });

  it("el 31 de abril: bad-args (abril tiene 30)", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Abril imposible",
      birthdayMonth: 4,
      birthdayDay: 31,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("mes sin día: bad-args (la pareja va junta o no va)", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Medio cumpleaños",
      birthdayMonth: 5,
      birthdayDay: null,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("día sin mes: bad-args", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Otro medio",
      birthdayMonth: null,
      birthdayDay: 12,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
  });

  it("guarda: la ficha sin cumpleaños (los dos nulos) es legal", async () => {
    const reply = await call<SaveReply>("nido:agenda-contact-save", {
      name: "Sin cumpleaños",
      birthdayMonth: null,
      birthdayDay: null,
    });
    expect(reply.ok).toBe(true);
  });

  it("la edición cobra igual: actualizar con fin anterior no toca lo guardado", async () => {
    const created = await call<SaveReply>("nido:agenda-event-save", {
      title: "Editable",
      startsAt: BASE,
      endsAt: BASE + 3_600_000,
    });
    expect(created.ok).toBe(true);
    const id = created.event!.id;
    const reply = await call<SaveReply>("nido:agenda-event-save", {
      id,
      title: "Editable",
      startsAt: BASE,
      endsAt: BASE - 1_000,
    });
    expect(reply).toEqual({ ok: false, reason: "bad-args" });
    const filas = await eventosEnAgenda("Editable");
    expect(filas).toHaveLength(1);
    expect(filas[0].endsAt).toBe(BASE + 3_600_000);
  });
});
