/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * noticeTimezone.test.ts — la cura 2 de la ronda 4 de
 * la caza post-E12: tras un cambio de zona horaria, la
 * reconciliación re-deriva `next_fire_at` de su verdad.
 *
 * La batería muta `process.env.TZ` entre el armado y
 * la reconciliación (en Node sobre POSIX el cambio se
 * honra en caliente; la suite corre en Linux) y lo
 * restaura en `afterEach`. Es la primera batería de la
 * casa que muta la zona: si un corredor futuro lo
 * ignorara, los casos rojos fallarían en voz alta en
 * el nacimiento en vez de pasar en falso.
 *
 * Las verdades son dos y la batería las cobra por
 * separado: la del recordatorio y el cumpleaños es su
 * hora de pared (`base_local` leída en la zona
 * vigente); la del evento es su instante (las
 * ocurrencias caminan desde `startsAt` con la zona
 * vigente, que es lo que `expandEvents` enseña en la
 * Agenda), y su `base_local` se reescribe a la lectura
 * vigente de su instante de disparo.
 *
 * LA TRAMPA DE `wallEpoch` (PREP-CURA-CASO-NOTICETIMEZONE,
 * la cura de fondo del caso): `wallEpoch` ancla a «hoy
 * en la zona vigente al ejecutar la línea», así que
 * ninguna expectativa puede re-evaluarlo DESPUÉS de un
 * `setZone(...)`: en la ventana en que las dos zonas
 * caen en días de calendario distintos (00:00–03:00 de
 * Nueva York), el «hoy + 7» de la expectativa salta un
 * día entero sobre el día propio de la serie y el caso
 * acusa al motor de un día que es suyo (el fallo de la
 * foto del paso 5: esperado 1796392800000, recibido
 * 1796306400000, los 86.400.000 ms exactos). La pared
 * se captura en campos en la zona de origen, antes del
 * cambio, y se relee en la zona nueva (`wallFields` /
 * `wallFromFields`, el patrón T-3 de `reminderTimes`).
 * El caso de la ventana simulada congela el reloj en
 * el instante del fallo real y lo convierte en
 * regresión de cualquier hora.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-document-picker", () => ({}));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("expo-sqlite", () => ({}));
vi.mock("react-native", () => ({ Linking: { openURL: vi.fn() }, Platform: { OS: "android" } }));

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { setAppStoreDekProvider, setAppStoreDir } from "../../security/appStore.js";
import { closeDatabase } from "../../security/databaseManager.js";
import {
  advanceAfterFire,
  armNotice,
  getNotice,
  listScheduled,
  reconcileNoticeAgenda,
  snoozeNotice,
  toBaseLocal,
} from "./noticeStore.js";
import {
  configureNoticeAgenda,
  readNoticeAgenda,
  type NoticeAgendaCipher,
} from "./noticeAgenda.js";
import { createEvent, listEvents } from "./calendarStore.js";
import { expandEvents } from "./eventSeries.js";

const KEY = randomBytes(32);
const AGENDA_KEY = randomBytes(32);

const testCipher: NoticeAgendaCipher = {
  seal(plain) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", AGENDA_KEY, iv);
    const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
  },
  unseal(sealed) {
    try {
      const raw = Buffer.from(sealed, "base64");
      const d = createDecipheriv("aes-256-gcm", AGENDA_KEY, raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
    } catch {
      return null;
    }
  },
};

const NY = "America/New_York";
const MADRID = "Europe/Madrid";
const LA = "America/Los_Angeles";
const ORIGINAL_TZ = process.env.TZ;

function setZone(tz: string): void {
  process.env.TZ = tz;
}

/** Hoy + `days` días, a la hora de pared dada, en la zona vigente. */
function wallEpoch(daysFromToday: number, hour: number, minute = 0): number {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

/** Los campos de pared (año, mes, día) de un instante, leídos en la zona vigente. */
function wallFields(epoch: number): { y: number; m: number; d: number } {
  const dt = new Date(epoch);
  return { y: dt.getFullYear(), m: dt.getMonth(), d: dt.getDate() };
}

/** El día de pared capturado, a la hora dada, en la zona vigente. */
function wallFromFields(f: { y: number; m: number; d: number }, hour: number, minute = 0): number {
  return new Date(f.y, f.m, f.d, hour, minute, 0, 0).getTime();
}

describe("Cura 2 de la ronda 4 · la reconciliación re-deriva tras un cambio de zona", () => {
  let dir: string;

  beforeEach(async () => {
    await closeDatabase();
    dir = mkdtempSync(join(tmpdir(), "nido-r4-tz-"));
    setAppStoreDir(dir);
    setAppStoreDekProvider(() => Buffer.from(KEY));
    configureNoticeAgenda({ filePath: join(dir, "agenda.bin"), cipher: testCipher });
  });

  afterEach(async () => {
    vi.useRealTimers();
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
    configureNoticeAgenda(null);
    await closeDatabase();
    setAppStoreDekProvider(null);
    setAppStoreDir(null);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("el único se reubica: armado a las 9:00 de A, tras el cambio suena a las 9:00 de B y la agenda queda corregida con él", async () => {
    setZone(NY);
    const n = await armNotice({
      kind: "reminder",
      body: { text: "único de zona" },
      baseLocal: "2027-06-08T09:00:00",
    });
    expect(n.nextFireAt).toBe(new Date(2027, 5, 8, 9, 0, 0, 0).getTime());

    setZone(MADRID);
    const expected = new Date(2027, 5, 8, 9, 0, 0, 0).getTime();
    expect(expected).not.toBe(n.nextFireAt);
    const report = await reconcileNoticeAgenda();
    const after = await getNotice(n.id);
    expect(after?.nextFireAt).toBe(expected);
    expect(report.corrected).toContain(n.id);
    const agenda = await readNoticeAgenda();
    expect(agenda.entries.find((e) => e.id === n.id)?.nextFireAt).toBe(expected);
  });

  it("la serie se reubica sin resucitar: la ocurrencia de hoy ya disparó y la próxima es la de la semana que viene a su hora de pared en B", async () => {
    setZone(LA);
    const base = toBaseLocal(new Date(wallEpoch(-7, 9)));
    const n = await armNotice({
      kind: "reminder",
      body: { text: "serie de zona" },
      baseLocal: base,
      repeat: "week",
    });
    const firedAt = wallEpoch(0, 9);
    await advanceAfterFire(n.id, firedAt);
    const armed = await getNotice(n.id);
    expect(armed?.lastFiredAt).toBe(firedAt);
    expect(armed?.nextFireAt).toBe(wallEpoch(7, 9));
    // La pared se captura en campos AQUÍ, en la zona de
    // origen y antes del cambio: tras `setZone`, las
    // expectativas se construyen con esos campos en la
    // zona nueva, nunca re-evaluando `wallEpoch` (la
    // trampa de la cabecera).
    const nextFields = wallFields(wallEpoch(7, 9));
    const firedFields = wallFields(firedAt);

    setZone(NY);
    await reconcileNoticeAgenda();
    const after = await getNotice(n.id);
    expect(after?.nextFireAt).toBe(wallFromFields(nextFields, 9));
    expect(after?.nextFireAt).not.toBe(wallFromFields(firedFields, 9));
  });

  it("la ventana simulada: con el reloj congelado dentro de la ventana de días distintos, la serie conserva su día de pared (el escenario del caso anterior, en el instante exacto del fallo de la foto del paso 5)", async () => {
    // Solo se falsifica `Date`: los temporizadores reales
    // quedan vivos y la base sigue siendo la real. El
    // instante congelado es el del fallo real cobrado por
    // la foto del paso 5: 2026-11-27T05:32:44Z, las 00:32
    // de Nueva York contra las 21:32 del día anterior en
    // Los Ángeles: las dos zonas caen en días de
    // calendario distintos.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-27T05:32:44Z"));
    try {
      setZone(LA);
      const base = toBaseLocal(new Date(wallEpoch(-7, 9)));
      const n = await armNotice({
        kind: "reminder",
        body: { text: "serie de la ventana" },
        baseLocal: base,
        repeat: "week",
      });
      const firedAt = wallEpoch(0, 9);
      await advanceAfterFire(n.id, firedAt);
      const armed = await getNotice(n.id);
      expect(armed?.lastFiredAt).toBe(firedAt);
      expect(armed?.nextFireAt).toBe(wallEpoch(7, 9));
      const nextFields = wallFields(wallEpoch(7, 9));
      const firedFields = wallFields(firedAt);

      setZone(NY);
      await reconcileNoticeAgenda();
      const after = await getNotice(n.id);
      expect(after?.nextFireAt).toBe(wallFromFields(nextFields, 9));
      expect(after?.nextFireAt).not.toBe(wallFromFields(firedFields, 9));
      // El pin literal del número del motor del fallo
      // real, como regresión permanente del instante
      // cobrado: el jueves 3 de diciembre de 2026 a las
      // 09:00 de Nueva York, el día propio de la serie.
      // Las dos aserciones dan el mismo número; si un
      // día difieren, la que miente es la construcción,
      // no el pin.
      expect(after?.nextFireAt).toBe(1796306400000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("el evento en serie acuerda con la Agenda: su aviso sigue a la ocurrencia que expandEvents enseña en B, no a su hora de pared vieja", async () => {
    setZone(NY);
    // 8 de marzo de 2027, 10:00 de Nueva York; el paso
    // semanal cruza el cambio de hora de EE. UU. (14 de
    // marzo) antes que el de Europa (28 de marzo): la
    // caminata de la Agenda en Madrid y el avance desde
    // base_local en Nueva York difieren en una hora.
    const startsAt = new Date(2027, 2, 8, 10, 0, 0, 0).getTime();
    const ev = await createEvent({
      title: "Serie de zona",
      startsAt,
      endsAt: startsAt + 3_600_000,
      rrule: "FREQ=WEEKLY",
      alertOffsetMin: 30,
    });
    const notice = (await listScheduled()).find((x) => x.kind === "event" && x.refId === ev.id);
    expect(notice).toBeDefined();
    // La primera ocurrencia dispara bajo la zona A y el
    // avance deja guardada la lectura de A.
    await advanceAfterFire(notice!.id, startsAt - 30 * 60_000);
    const steppedInA = (await getNotice(notice!.id))?.nextFireAt;

    setZone(MADRID);
    const stored = (await listEvents(startsAt - 1, startsAt + 21 * 86_400_000)).find(
      (e) => e.id === ev.id,
    )!;
    const { events } = expandEvents([stored], startsAt - 60_000, startsAt + 21 * 86_400_000);
    const second = events.map((e) => e.startsAt).filter((t) => t > startsAt)[0];
    const expected = second - 30 * 60_000;
    expect(expected).not.toBe(steppedInA);

    await reconcileNoticeAgenda();
    const after = await getNotice(notice!.id);
    expect(after?.nextFireAt).toBe(expected);
    expect(after?.baseLocal).toBe(toBaseLocal(new Date(expected)));
  });

  it("el evento único sigue a su instante: el epoch no se mueve y su base_local queda reescrito a la lectura de B", async () => {
    setZone(NY);
    const startsAt = wallEpoch(10, 10);
    const ev = await createEvent({
      title: "Único de zona",
      startsAt,
      endsAt: startsAt + 3_600_000,
      alertOffsetMin: 30,
    });
    const notice = (await listScheduled()).find((x) => x.kind === "event" && x.refId === ev.id);
    expect(notice).toBeDefined();
    const epoch = notice!.nextFireAt;
    expect(epoch).toBe(startsAt - 30 * 60_000);

    setZone(MADRID);
    await reconcileNoticeAgenda();
    const after = await getNotice(notice!.id);
    expect(after?.nextFireAt).toBe(epoch);
    expect(after?.baseLocal).toBe(toBaseLocal(new Date(epoch)));
    expect(after?.baseLocal).not.toBe(notice!.baseLocal);
  });

  it("guarda · el temporizador no se mueve: su verdad es el instante absoluto fijado por duración", async () => {
    setZone(NY);
    const endsAt = wallEpoch(1, 12);
    const n = await armNotice({
      kind: "timer",
      body: { timerId: "tz-timer", label: "Té", endsAt },
      baseLocal: toBaseLocal(new Date(endsAt)),
      endsAt,
    });
    setZone(MADRID);
    await reconcileNoticeAgenda();
    const after = await getNotice(n.id);
    expect(after?.nextFireAt).toBe(endsAt);
  });

  it("guarda · el pospuesto no se mueve: ni su next_fire_at ni su snooze_until cambian con la zona", async () => {
    setZone(NY);
    const n = await armNotice({
      kind: "reminder",
      body: { text: "pospuesto de zona" },
      baseLocal: "2027-06-08T09:00:00",
    });
    const target = wallEpoch(2, 9);
    const snoozed = await snoozeNotice(n.id, target, Date.now());
    expect(snoozed?.state).toBe("snoozed");
    setZone(MADRID);
    await reconcileNoticeAgenda();
    const after = await getNotice(n.id);
    expect(after?.nextFireAt).toBe(target);
    expect(after?.snoozeUntil).toBe(target);
  });
});
