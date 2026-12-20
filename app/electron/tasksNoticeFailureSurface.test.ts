/**
 * tasksNoticeFailureSurface.test.ts — H-P2 (PREP-HUECOS
 * §12): el camino de fallo del aviso de la tarea, que era
 * el hueco (el camino feliz ya lo afirma tasksSurface).
 *
 * La regla que cierra el hueco: el guardado de la tarea no
 * se deshace cuando el aviso no se puede armar, y el
 * borrado no se deshace cuando el aviso no se puede
 * cancelar; lo que no puede pasar es que la respuesta sea
 * el éxito mondo de hoy. La señal viaja en la respuesta
 * (warning: "reminder-not-armed" / "reminder-not-cancelled"),
 * y la agenda distingue «sin pendientes» de «no se pudo
 * leer» (pendingKnown: false). El silencio deliberado se
 * fija como contrato donde el canal lo eligió: si el
 * historial de corridas no se puede leer, la lista degrada
 * a lastRun === null y no se cae entera.
 *
 * Inyección: vi.mock de los módulos que los canales
 * importan dinámicamente (runScheduled.js y
 * notifications.js desde ipcAgenda, noticeAgenda.js y
 * taskStore.js en la misma costura), con importOriginal y
 * una función saboteada por mundo. El primer caso de cada
 * mundo afirma que el doble fue llamado.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

const fx = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  knobs: { failArm: false, failCancel: false, failAgenda: false, failRuns: false },
  calls: { arm: 0, cancel: 0, agenda: 0, runs: 0 },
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

vi.mock("../../src/agent/scheduled/runScheduled.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/agent/scheduled/runScheduled.js");
  return {
    ...real,
    scheduleTaskReminder: async (
      task: Parameters<typeof real.scheduleTaskReminder>[0],
      nextRunAt: number | null,
      strings: Parameters<typeof real.scheduleTaskReminder>[2],
    ) => {
      fx.calls.arm += 1;
      if (fx.knobs.failArm) throw new Error("sonda H-P2: scheduleTaskReminder muere");
      return real.scheduleTaskReminder(task, nextRunAt, strings);
    },
  };
});

vi.mock("../../src/notify/notifications.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/notify/notifications.js");
  return {
    ...real,
    cancelTaskNotification: async (taskId: string) => {
      fx.calls.cancel += 1;
      if (fx.knobs.failCancel) throw new Error("sonda H-P2: cancelTaskNotification muere");
      return real.cancelTaskNotification(taskId);
    },
  };
});

vi.mock("../../src/agent/memory/noticeAgenda.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/agent/memory/noticeAgenda.js");
  return {
    ...real,
    readNoticeAgenda: async () => {
      fx.calls.agenda += 1;
      if (fx.knobs.failAgenda) throw new Error("sonda H-P2: readNoticeAgenda muere");
      return real.readNoticeAgenda();
    },
  };
});

vi.mock("../../src/agent/scheduled/taskStore.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/agent/scheduled/taskStore.js");
  return {
    ...real,
    getTaskRuns: async (taskId: string, limit?: number) => {
      fx.calls.runs += 1;
      if (fx.knobs.failRuns) throw new Error("sonda H-P2: getTaskRuns muere");
      return real.getTaskRuns(taskId, limit);
    },
  };
});

import { installServices } from "./services.ts";
import { listArmed } from "../../src/agent/memory/noticeStore.js";
import { recordTaskRun } from "../../src/agent/scheduled/taskStore.js";

const PASSWORD = "sonda-hp2-avisos";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type TaskRow = {
  id: string; name: string;
  lastRun: { success: boolean; summary: string } | null;
};
type SaveReply = { ok: boolean; reason?: string; warning?: string; task?: TaskRow };
type ListReply = { ok: boolean; tasks?: TaskRow[] };
type AgendaReply = { ok: boolean; pendingKnown?: boolean };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = fx.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  fx.userData = mkdtempSync(path.join(fixtureBase, "nido-hp2-avisos-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(fx.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-P2 · el aviso de la tarea con inyección de fallos", () => {
  it("caso 1 · scheduleTaskReminder rechaza al guardar: la tarea queda guardada y la respuesta nombra el aviso no armado", async () => {
    const armBefore = fx.calls.arm;
    fx.knobs.failArm = true;
    let saved: SaveReply;
    try {
      saved = await call<SaveReply>("nido:tasks-save", {
        name: "Sin aviso",
        schedule: "0 7 * * *",
        instruction: "Haz algo",
        enabled: true,
      });
    } finally {
      fx.knobs.failArm = false;
    }
    expect(fx.calls.arm).toBeGreaterThan(armBefore);
    expect(saved.ok).toBe(true);
    expect(saved.task).toBeDefined();
    expect(saved.warning).toBe("reminder-not-armed");
    const list = await call<ListReply>("nido:tasks-list");
    expect(list.tasks?.some((t) => t.id === saved.task!.id)).toBe(true);
    expect(
      (await listArmed()).some((n) => n.kind === "task" && n.refId === saved.task!.id),
    ).toBe(false);
  }, 60_000);

  it("caso 2 · cancelTaskNotification rechaza al borrar: la tarea se borra y la respuesta nombra el aviso no cancelado", async () => {
    const saved = await call<SaveReply>("nido:tasks-save", {
      name: "Con aviso fantasma",
      schedule: "30 8 * * *",
      instruction: "Haz algo",
      enabled: true,
    });
    expect(saved.ok).toBe(true);
    const id = saved.task!.id;
    const cancelBefore = fx.calls.cancel;
    fx.knobs.failCancel = true;
    let res: { ok: boolean; warning?: string };
    try {
      res = await call<{ ok: boolean; warning?: string }>("nido:tasks-delete", { id });
    } finally {
      fx.knobs.failCancel = false;
    }
    expect(fx.calls.cancel).toBeGreaterThan(cancelBefore);
    expect(res).toEqual({ ok: true, warning: "reminder-not-cancelled" });
    const list = await call<ListReply>("nido:tasks-list");
    expect(list.tasks?.some((t) => t.id === id)).toBe(false);
  }, 60_000);

  it("caso 3 · readNoticeAgenda rechaza: la agenda distingue «no se pudo leer» de «sin pendientes»", async () => {
    const agendaBefore = fx.calls.agenda;
    fx.knobs.failAgenda = true;
    let res: AgendaReply;
    try {
      res = await call<AgendaReply>("nido:agenda-data");
    } finally {
      fx.knobs.failAgenda = false;
    }
    expect(fx.calls.agenda).toBeGreaterThan(agendaBefore);
    expect(res.ok).toBe(true);
    expect(res.pendingKnown).toBe(false);
  }, 60_000);

  it("caso 4 · getTaskRuns rechaza: la lista degrada a lastRun === null y no se cae (silencio deliberado, fijado)", async () => {
    const saved = await call<SaveReply>("nido:tasks-save", {
      name: "Con historial ilegible",
      schedule: "0 9 * * *",
      instruction: "Algo",
      enabled: true,
    });
    const id = saved.task!.id;
    const now = Date.now();
    await recordTaskRun({
      taskId: id, startedAt: now - 1000, completedAt: now, success: true,
      summary: "Hecho", toolsUsed: [], policyDecisions: 0,
    });
    const sane = await call<ListReply>("nido:tasks-list");
    expect(sane.tasks?.find((t) => t.id === id)?.lastRun?.success).toBe(true);

    const runsBefore = fx.calls.runs;
    fx.knobs.failRuns = true;
    let list: ListReply;
    try {
      list = await call<ListReply>("nido:tasks-list");
    } finally {
      fx.knobs.failRuns = false;
    }
    expect(fx.calls.runs).toBeGreaterThan(runsBefore);
    expect(list.ok).toBe(true);
    const row = list.tasks?.find((t) => t.id === id);
    expect(row).toBeDefined();
    expect(row!.lastRun).toBeNull();
  }, 60_000);
});
