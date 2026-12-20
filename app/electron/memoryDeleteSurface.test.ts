/**
 * memoryDeleteSurface.test.ts — H-P1 (PREP-HUECOS §11): el
 * borrado en cascada del canal nido:memory-delete contra los
 * canales reales y los almacenes reales.
 *
 * El suelo nombrado por el diseño: borrar a la persona borra
 * también su única ficha homónima y desarma su aviso de
 * cumpleaños; con DOS fichas homónimas no se adivina cuál
 * borrar y las dos quedan (la cura 8 de la ronda 5, escrita
 * en el propio canal); borrar el recordatorio desarma su
 * aviso en la misma operación, con la fila aún viva al
 * cobrarla; y las guardas del canal fallan cerradas.
 *
 * Arnés (C), el de tasksSurface.test.ts: installServices()
 * entero sobre userData temporal, bóveda creada por
 * nido:vault-create, y los almacenes REALES importados para
 * sembrar y afirmar. El mundo de inyección vive en el
 * fichero hermano memoryDeleteFailureSurface.test.ts.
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
import {
  getFacts,
  getPeople,
  listNotes,
  listReminders,
  saveFact,
  saveNote,
  savePerson,
  saveReminder,
} from "../../src/agent/memory/memoryStore.js";
import { createContact, listContacts } from "../../src/agent/memory/contactStore.js";
import { listArmed } from "../../src/agent/memory/noticeStore.js";
import { scheduleReminderNotification } from "../../src/notify/notifications.js";

const PASSWORD = "sonda-hp1-mem";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type DeleteReply = { ok: boolean; reason?: string; residue?: string };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-hp1-memoria-"));
  await installServices();
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-P1 · el borrado de memoria en cascada (mundo feliz)", () => {
  it("sin sesión el canal falla cerrado, y la bóveda se crea", async () => {
    expect(
      await call<DeleteReply>("nido:memory-delete", { kind: "person", id: "x" }),
    ).toMatchObject({ ok: false, reason: "locked" });
    const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
  }, 120_000);

  it("caso 1 · persona con una sola ficha homónima: se borran la persona, la ficha y su aviso de cumpleaños", async () => {
    const person = await savePerson({ name: "Laura" });
    const contact = await createContact({ name: "Laura", birthdayMonth: 6, birthdayDay: 8 });
    expect(
      (await listArmed()).some((n) => n.kind === "birthday" && n.refId === contact.id),
    ).toBe(true);

    const res = await call<DeleteReply>("nido:memory-delete", { kind: "person", id: person.id });
    expect(res).toEqual({ ok: true });
    expect((await getPeople()).some((p) => p.id === person.id)).toBe(false);
    expect((await listContacts()).some((c) => c.id === contact.id)).toBe(false);
    expect(
      (await listArmed()).some((n) => n.kind === "birthday" && n.refId === contact.id),
    ).toBe(false);
  }, 60_000);

  it("caso 2 · persona con dos fichas homónimas: la persona se borra y las dos fichas quedan", async () => {
    const person = await savePerson({ name: "Lucía" });
    const a = await createContact({ name: "Lucía", birthdayMonth: 3, birthdayDay: 21 });
    const b = await createContact({ name: "Lucía", birthdayMonth: 11, birthdayDay: 2 });

    const res = await call<DeleteReply>("nido:memory-delete", { kind: "person", id: person.id });
    expect(res).toEqual({ ok: true });
    expect((await getPeople()).some((p) => p.id === person.id)).toBe(false);
    const contacts = await listContacts();
    expect(contacts.some((c) => c.id === a.id)).toBe(true);
    expect(contacts.some((c) => c.id === b.id)).toBe(true);
  }, 60_000);

  it("caso 3 · persona sin ficha: borrado simple", async () => {
    const person = await savePerson({ name: "Hugo" });
    const res = await call<DeleteReply>("nido:memory-delete", { kind: "person", id: person.id });
    expect(res).toEqual({ ok: true });
    expect((await getPeople()).some((p) => p.id === person.id)).toBe(false);
  }, 60_000);

  it("caso 4 · recordatorio con aviso: se borra la fila y el aviso queda desarmado", async () => {
    const due = new Date(Date.now() + 3_600_000);
    const reminder = await saveReminder({ text: "Llamar al taller", dueAt: due.toISOString() });
    const armed = await scheduleReminderNotification(reminder.id, reminder.text, due);
    expect(armed).toBe(true);
    const isArmed = async () =>
      (await listArmed()).some(
        (n) =>
          n.kind === "reminder" &&
          (n.body as { reminderId?: string } | null)?.reminderId === reminder.id,
      );
    expect(await isArmed()).toBe(true);

    const res = await call<DeleteReply>("nido:memory-delete", { kind: "reminder", id: reminder.id });
    expect(res).toEqual({ ok: true });
    expect((await listReminders()).some((r) => r.id === reminder.id)).toBe(false);
    expect(await isArmed()).toBe(false);
  }, 60_000);

  it("caso 5 · guardas: sin id, kind desconocido, y los borrados de hecho y nota", async () => {
    expect(await call<DeleteReply>("nido:memory-delete", { kind: "person" })).toMatchObject({
      ok: false,
      reason: "bad-args",
    });
    expect(
      await call<DeleteReply>("nido:memory-delete", { kind: "cosa", id: "x" }),
    ).toMatchObject({ ok: false, reason: "unknown-kind" });

    const fact = await saveFact({ content: "El taller cierra los lunes", source: "user" });
    expect(
      await call<DeleteReply>("nido:memory-delete", { kind: "fact", id: fact.id }),
    ).toEqual({ ok: true });
    expect((await getFacts()).some((f) => f.id === fact.id)).toBe(false);

    const note = await saveNote({ title: "Lista de la compra", body: "Leche y pan" });
    expect(
      await call<DeleteReply>("nido:memory-delete", { kind: "note", id: note.id }),
    ).toEqual({ ok: true });
    expect((await listNotes()).some((n) => n.id === note.id)).toBe(false);
  }, 60_000);
});
