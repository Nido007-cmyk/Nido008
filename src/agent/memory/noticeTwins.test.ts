/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * noticeTwins.test.ts — la cura 6b de la ronda 4 de la
 * caza post-E12: al borrar un recordatorio gemelo, el
 * aviso compartido pasa al que queda.
 *
 * Dos recordatorios con el mismo texto, la misma hora
 * y la misma repetición comparten un solo aviso por
 * diseño (la guarda S-1 de noticeAgenda.test.ts lo
 * cobra al programar). El desarme por contenido de
 * las dos vías de borrado tiraba ese aviso y el
 * gemelo superviviente perdía su disparo en silencio.
 * La función de borrado vive en notifications.ts, la
 * capa que las dos vías comparten: si hay gemelo,
 * estampa el enlace en el superviviente y el aviso no
 * se desarma; si no lo hay, desarma como siempre.
 *
 * Los gemelos se siembran con una fila por
 * saveReminder y la segunda por la inserción directa
 * del almacén: saveReminder deduplica el gemelo
 * exacto al crear por el chat, y los gemelos reales
 * nacen de las vías que no deduplican (la compartición
 * del aviso es el diseño cobrado, no el accidente).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = false;
});
vi.mock("expo-calendar", () => ({}));
vi.mock("expo-contacts", () => ({}));
vi.mock("expo-document-picker", () => ({}));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("expo-sqlite", () => ({}));
vi.mock("react-native", () => ({ Linking: { openURL: vi.fn() }, Platform: { OS: "android" } }));

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "../../security/appStore.js";
import { closeDatabase } from "../../security/databaseManager.js";
import { getMemoryDb, saveReminder } from "./memoryStore.js";
import { listArmed, toBaseLocal } from "./noticeStore.js";
import {
  cancelReminderNotificationForDelete,
  scheduleReminderNotification,
} from "../../notify/notifications.js";

const KEY = randomBytes(32);
let dir: string;

beforeEach(async () => {
  await closeDatabase();
  dir = mkdtempSync(join(tmpdir(), "nido-r4-twins-"));
  setAppStoreDir(dir);
  setAppStoreDekProvider(() => Buffer.from(KEY));
});

afterEach(async () => {
  await closeDatabase();
  setAppStoreDekProvider(null);
  setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const TEXT = "Regar las plantas";
const DUE = new Date(Date.now() + 3600_000);
const DUE_ISO = DUE.toISOString();
const BASE_LOCAL = toBaseLocal(DUE);

/** Siembra dos filas gemelas (mismo texto, misma hora, sin repetición). */
async function seedTwins(): Promise<{ first: string; second: string }> {
  const first = await saveReminder({ text: TEXT, dueAt: DUE_ISO });
  const db = await getMemoryDb();
  await db.runAsync(
    "INSERT INTO agent_reminders (id, text, due_at, done, created_at) VALUES (?, ?, ?, 0, ?);",
    ["r4-twin-2", TEXT, DUE_ISO, new Date().toISOString()],
  );
  return { first: first.id, second: "r4-twin-2" };
}

/** Programa los dos gemelos: un solo aviso, con el enlace en el segundo. */
async function armTwins(first: string, second: string) {
  expect(await scheduleReminderNotification(first, TEXT, DUE, null)).toBe(true);
  expect(await scheduleReminderNotification(second, TEXT, DUE, null)).toBe(true);
  const armed = (await listArmed()).filter((n) => n.kind === "reminder");
  expect(armed).toHaveLength(1);
  expect((armed[0].body as { reminderId?: string }).reminderId).toBe(second);
  return armed[0];
}

const armedReminderLinks = async (): Promise<Array<string | undefined>> =>
  (await listArmed())
    .filter((n) => n.kind === "reminder")
    .map((n) => (n.body as { reminderId?: string }).reminderId);

describe("Cura 6b de la ronda 4 · el aviso compartido pasa al gemelo que queda", () => {
  it("se borra el primero y el aviso queda: sigue armado y su enlace queda en el superviviente", async () => {
    const { first, second } = await seedTwins();
    await armTwins(first, second);
    await cancelReminderNotificationForDelete(first, TEXT, BASE_LOCAL);
    expect(await armedReminderLinks()).toEqual([second]);
  });

  it("se borra el dueño del enlace y el aviso queda: el enlace pasa al primero", async () => {
    const { first, second } = await seedTwins();
    await armTwins(first, second);
    await cancelReminderNotificationForDelete(second, TEXT, BASE_LOCAL);
    expect(await armedReminderLinks()).toEqual([first]);
  });

  it("guarda · el solitario se desarma como hoy: sin gemelo, su aviso cae entero", async () => {
    const solo = await saveReminder({ text: TEXT, dueAt: DUE_ISO });
    expect(await scheduleReminderNotification(solo.id, TEXT, DUE, null)).toBe(true);
    expect(await armedReminderLinks()).toEqual([solo.id]);
    await cancelReminderNotificationForDelete(solo.id, TEXT, BASE_LOCAL);
    expect(await armedReminderLinks()).toEqual([]);
  });

  it("guarda · mismo texto a distinta hora no hay gemelo: borrar uno deja el otro intacto", async () => {
    const a = await saveReminder({ text: TEXT, dueAt: DUE_ISO });
    const later = new Date(DUE.getTime() + 3600_000);
    const b = await saveReminder({ text: TEXT, dueAt: later.toISOString() });
    expect(b.id).not.toBe(a.id);
    await scheduleReminderNotification(a.id, TEXT, DUE, null);
    await scheduleReminderNotification(b.id, TEXT, later, null);
    expect(await armedReminderLinks()).toHaveLength(2);
    await cancelReminderNotificationForDelete(a.id, TEXT, BASE_LOCAL);
    expect(await armedReminderLinks()).toEqual([b.id]);
  });
});
