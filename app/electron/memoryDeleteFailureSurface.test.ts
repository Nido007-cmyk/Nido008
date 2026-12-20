/**
 * memoryDeleteFailureSurface.test.ts — H-P1 (PREP-HUECOS
 * §11): el mundo de inyección del borrado en cascada.
 *
 * La regla que cierra el hueco: la persona señalada SÍ se
 * borra siempre; lo que no puede pasar es que el canal dé
 * la cascada por buena cuando una pierna falló. Si la
 * búsqueda de fichas muere, la respuesta nombra el residuo
 * (residue: "contact-unchecked"); si el borrado de la ficha
 * muere, también ("contact-delete-failed"). El silencio
 * deliberado se fija como contrato donde el canal lo
 * eligió: sin módulo de notificaciones, el borrado del
 * recordatorio sigue y la respuesta es el {ok: true} mondo.
 *
 * Inyección: vi.mock de los dos módulos que el canal
 * importa dinámicamente (contactStore.js en ipcMemory.ts:84
 * y notifications.js en :118), con importOriginal y una
 * función saboteada por mundo; vitest intercepta la
 * importación dinámica del módulo mockeado. El primer caso
 * de cada mundo afirma que el doble fue llamado, para que
 * un mock que no intercepta no dé un verde falso.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const fx = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  knobs: { failFind: false, failDelete: false, failCancel: false },
  calls: { find: 0, del: 0, cancel: 0 },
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

vi.mock("../../src/agent/memory/contactStore.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/agent/memory/contactStore.js");
  return {
    ...real,
    findContactsByName: async (name: string) => {
      fx.calls.find += 1;
      if (fx.knobs.failFind) throw new Error("sonda H-P1: findContactsByName muere");
      return real.findContactsByName(name);
    },
    deleteContact: async (id: string) => {
      fx.calls.del += 1;
      if (fx.knobs.failDelete) throw new Error("sonda H-P1: deleteContact muere");
      return real.deleteContact(id);
    },
  };
});

vi.mock("../../src/notify/notifications.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/notify/notifications.js");
  return {
    ...real,
    cancelReminderNotificationForDelete: async (
      id: string,
      text: string,
      baseLocal: string | null,
    ) => {
      fx.calls.cancel += 1;
      if (fx.knobs.failCancel) throw new Error("sonda H-P1: el módulo de notificaciones no carga");
      return real.cancelReminderNotificationForDelete(id, text, baseLocal);
    },
  };
});

import { installServices } from "./services.ts";
import {
  getPeople,
  listReminders,
  savePerson,
  saveReminder,
} from "../../src/agent/memory/memoryStore.js";
import { createContact, listContacts } from "../../src/agent/memory/contactStore.js";
import { scheduleReminderNotification } from "../../src/notify/notifications.js";

const PASSWORD = "sonda-hp1-fallos";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type DeleteReply = { ok: boolean; reason?: string; residue?: string };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = fx.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  fx.userData = mkdtempSync(path.join(fixtureBase, "nido-hp1-fallos-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(fx.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-P1 · el borrado en cascada con inyección de fallos", () => {
  it("caso 6 · findContactsByName rechaza: la persona se borra, la ficha queda y la respuesta nombra el residuo", async () => {
    const person = await savePerson({ name: "Nadia" });
    const contact = await createContact({ name: "Nadia", birthdayMonth: 4, birthdayDay: 18 });
    const findBefore = fx.calls.find;
    fx.knobs.failFind = true;
    try {
      const res = await call<DeleteReply>("nido:memory-delete", { kind: "person", id: person.id });
      expect(fx.calls.find).toBeGreaterThan(findBefore);
      expect(res).toEqual({ ok: true, residue: "contact-unchecked" });
    } finally {
      fx.knobs.failFind = false;
    }
    expect((await getPeople()).some((p) => p.id === person.id)).toBe(false);
    expect((await listContacts()).some((c) => c.id === contact.id)).toBe(true);
  }, 60_000);

  it("caso 7 · deleteContact rechaza: la persona se borra, la ficha queda y la respuesta nombra el residuo", async () => {
    const person = await savePerson({ name: "Rosa" });
    const contact = await createContact({ name: "Rosa", birthdayMonth: 1, birthdayDay: 25 });
    const delBefore = fx.calls.del;
    fx.knobs.failDelete = true;
    try {
      const res = await call<DeleteReply>("nido:memory-delete", { kind: "person", id: person.id });
      expect(fx.calls.del).toBeGreaterThan(delBefore);
      expect(res).toEqual({ ok: true, residue: "contact-delete-failed" });
    } finally {
      fx.knobs.failDelete = false;
    }
    expect((await getPeople()).some((p) => p.id === person.id)).toBe(false);
    expect((await listContacts()).some((c) => c.id === contact.id)).toBe(true);
  }, 60_000);

  it("caso 8 · el módulo de notificaciones no carga: el recordatorio se borra y la respuesta es el {ok: true} mondo (silencio deliberado, fijado)", async () => {
    const due = new Date(Date.now() + 3_600_000);
    const reminder = await saveReminder({ text: "Regar las plantas", dueAt: due.toISOString() });
    expect(await scheduleReminderNotification(reminder.id, reminder.text, due)).toBe(true);
    const cancelBefore = fx.calls.cancel;
    fx.knobs.failCancel = true;
    try {
      const res = await call<DeleteReply>("nido:memory-delete", { kind: "reminder", id: reminder.id });
      expect(fx.calls.cancel).toBeGreaterThan(cancelBefore);
      expect(res).toEqual({ ok: true });
    } finally {
      fx.knobs.failCancel = false;
    }
    expect((await listReminders()).some((r) => r.id === reminder.id)).toBe(false);
  }, 60_000);
});
