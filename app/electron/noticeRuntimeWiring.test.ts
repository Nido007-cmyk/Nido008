/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * noticeRuntimeWiring.test.ts — las curas 1 y 5 de la ronda 4
 * de la caza post-E12 (el motor de avisos), contra el tiempo
 * de ejecución real con dobles de Electron:
 *
 * - Cura 1 (el reloj con la bóveda bloqueada): agenda real en
 *   directorio temporal y la cifra doble contando sellados
 *   (cada sellado es una escritura de la agenda). Con una
 *   entrada vencida y la bóveda bloqueada, la entrada queda
 *   anotada en `pending` y el fichero no se reescribe más:
 *   el bucle de armado a 0 contra lo ya anotado está muerto.
 * - Cura 5 (el refuerzo del temporizador): el permiso de
 *   contenido se re-deriva en el momento de enseñar. La
 *   pierna de la bóveda la curó la ronda 2 (H-19) y aquí se
 *   cobra como guarda; la pierna que quedaba abierta es la
 *   del ajuste de enseñar texto, que viajaba capturada al
 *   disparar: si la persona lo apaga en los 2 minutos, el
 *   refuerzo sale genérico.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const harness = vi.hoisted(() => ({ userData: "", seals: 0 }));

vi.mock("electron", () => ({
  app: { getPath: () => harness.userData, getLocale: () => "es", on: () => undefined },
  powerMonitor: { on: () => undefined },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString: (plain: string) => {
      harness.seals++;
      return Buffer.from(`sealed:${plain}`, "utf8");
    },
    decryptString: (buf: Buffer) => {
      const s = buf.toString("utf8");
      if (!s.startsWith("sealed:")) throw new Error("cannot decrypt");
      return s.slice("sealed:".length);
    },
  },
}));

describe("Cura 1 de la ronda 4 · el reloj deja de girar con la bóveda bloqueada", () => {
  let runtime: typeof import("./noticeRuntime.ts");
  let agendaMod: typeof import("../../src/agent/memory/noticeAgenda.js");
  let dir: string;

  beforeAll(async () => {
    vi.resetModules();
    dir = mkdtempSync(join(tmpdir(), "nido-r4-reloj-"));
    harness.userData = dir;
    runtime = await import("./noticeRuntime.ts");
    agendaMod = await import("../../src/agent/memory/noticeAgenda.js");
    agendaMod.configureNoticeAgenda({
      filePath: join(dir, "notice-agenda.bin"),
      cipher: runtime.safeStorageCipher,
    });
    await agendaMod.writeNoticeAgenda({
      entries: [{ id: "n-due", kind: "reminder", nextFireAt: Date.now() - 60_000 }],
      pending: [],
      preFiredFor: {},
    });
    harness.seals = 0;
    runtime.startNoticeRuntime({ isVaultOpen: () => false });
    // La anotación de la vencida aterriza (la pasada bloqueada
    // del arranque o el primer despertar del reloj).
    const deadline = Date.now() + 5000;
    for (;;) {
      const a = await agendaMod.readNoticeAgenda();
      if (a.pending.includes("n-due")) break;
      if (Date.now() > deadline) throw new Error("la anotación no aterrizó");
      await new Promise((r) => setTimeout(r, 25));
    }
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("el bucle está muerto: el contador de escrituras de la agenda no crece ni al avanzar el tiempo ni al invocar el retorno a la vida otra vez", async () => {
    const before = harness.seals;
    await new Promise((r) => setTimeout(r, 400));
    await runtime.noticeReturnToLife();
    await runtime.noticeReturnToLife();
    await new Promise((r) => setTimeout(r, 100));
    expect(harness.seals).toBe(before);
  });

  it("guarda · lo anotado no se pierde: pending conserva el id, una sola vez, tras varios retornos bloqueados", async () => {
    const a = await agendaMod.readNoticeAgenda();
    expect(a.pending).toEqual(["n-due"]);
  });
});

describe("Cura 5 de la ronda 4 · el refuerzo re-deriva su permiso en el momento de enseñar", () => {
  const payloads: Array<import("../../src/notify/notifications.js").OsNotificationPayload> = [];
  let vaultFlag = true;
  let showTextFlag = true;
  let runtime: typeof import("./noticeRuntime.ts");
  let store: typeof import("../../src/agent/memory/noticeStore.js");
  let notify: typeof import("../../src/notify/notifications.js");
  let dir: string;
  const T0 = Date.parse("2026-03-02T10:00:00.000Z");

  beforeAll(async () => {
    vi.resetModules();
    dir = mkdtempSync(join(tmpdir(), "nido-r4-refuerzo-"));
    harness.userData = dir;
    const appStore = await import("../../src/security/appStore.js");
    appStore.setAppStoreDir(dir);
    appStore.setAppStoreDekProvider(() => Buffer.from(randomBytes(32)));
    notify = await import("../../src/notify/notifications.js");
    notify.setOsNotificationSink(async (p) => {
      payloads.push(p);
    });
    store = await import("../../src/agent/memory/noticeStore.js");
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    runtime = await import("./noticeRuntime.ts");
    runtime.startNoticeRuntime({
      isVaultOpen: () => vaultFlag,
      texts: () =>
        runtime.dispatchTextsFromStrings({
          noticesDispatch: {
            timerTitle: "Temporizador",
            genericTimer: "GENÉRICO",
            summaryTitle: "Avisos",
            summaryBody: "{count} avisos",
          },
        }),
      showText: async () => showTextFlag,
    });
    // El retorno a la vida del arranque, ya asentado.
    await vi.advanceTimersByTimeAsync(0);
  });

  afterAll(async () => {
    vi.useRealTimers();
    const dbm = await import("../../src/security/databaseManager.js");
    await dbm.closeDatabase();
    const appStore = await import("../../src/security/appStore.js");
    appStore.setAppStoreDekProvider(null);
    appStore.setAppStoreDir(null);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  /** Programa un temporizador, lo hace vencer y devuelve la marca de cargas. */
  async function fireTimer(id: string, text: string): Promise<number> {
    const before = payloads.length;
    await notify.scheduleTimerNotification(id, text, new Date(Date.now() + 60_000));
    vi.setSystemTime(Date.now() + 61_000);
    await runtime.noticeVaultUnlocked();
    return before;
  }

  const timerBodies = (from: number): string[] =>
    payloads
      .slice(from)
      .filter((p) => p.kind === "timer")
      .map((p) => p.body);

  it("el ajuste se apaga en los 2 minutos: el refuerzo sale genérico, sin la etiqueta del temporizador", async () => {
    const from = await fireTimer("timer-r4-1", "Temporizador: etiqueta privada");
    showTextFlag = false;
    await vi.advanceTimersByTimeAsync(121_000);
    showTextFlag = true;
    const bodies = timerBodies(from);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toContain("etiqueta privada");
    expect(bodies[1]).toBe("GENÉRICO");
  });

  it("guarda · la bóveda se bloquea en los 2 minutos: el refuerzo sale genérico (la pierna que la ronda 2 ya curó)", async () => {
    const from = await fireTimer("timer-r4-2", "Temporizador: otra etiqueta");
    vaultFlag = false;
    await vi.advanceTimersByTimeAsync(121_000);
    vaultFlag = true;
    const bodies = timerBodies(from);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toContain("otra etiqueta");
    expect(bodies[1]).toBe("GENÉRICO");
  });

  it("guarda · sin bloqueo ni cambio de ajuste, el refuerzo repite con su texto, como hoy", async () => {
    const from = await fireTimer("timer-r4-3", "Temporizador: etiqueta visible");
    await vi.advanceTimersByTimeAsync(121_000);
    const bodies = timerBodies(from);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toContain("etiqueta visible");
  });

  it("guarda · la fila deja de estar fired antes de los 2 minutos: no hay refuerzo", async () => {
    const from = await fireTimer("timer-r4-4", "Temporizador: descartado");
    const rows = await store.listNoticeView();
    const row = rows.find(
      (n) => (n.body as { timerId?: string } | null)?.timerId === "timer-r4-4",
    );
    expect(row).toBeDefined();
    await store.markDone(row!.id);
    await vi.advanceTimersByTimeAsync(121_000);
    expect(timerBodies(from)).toHaveLength(1);
  });
});
