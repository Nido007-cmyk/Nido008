/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de nacimiento de la cura 1 de la caza post-E12
 * (ronda 1): el bloqueo por inactividad nunca disparaba con
 * la Agenda abierta, porque `handle()` tocaba la sesión en
 * TODA invocación y los sondeos del renderizador (la Agenda
 * cada 30 s, la tarjeta de tareas, la lista ligera de
 * modelos durante una descarga) rearmaban el temporizador
 * de 10 minutos sin gesto de la persona. La cura clasifica
 * los canales: las lecturas y sondeos de la máquina van en
 * `QUIET_CHANNELS` y no rearman; el gesto y la mutación
 * siguen rearmando. El valor de 10 minutos no se toca: lo
 * que cambia es la definición de actividad.
 *
 * El contador es un espía sobre `VaultSession.prototype.touch`
 * puesto a cero tras asentar el desbloqueo (el desbloqueo
 * toca por su cuenta). El censo es cerrado: todo canal
 * registrado queda clasificado exactamente una vez, en el
 * conjunto de silencio o en la lista de rearme nombrada
 * aquí; un canal nuevo sin clasificar rompe la batería.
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

import * as servicesNs from "./services.ts";
import { installServices } from "./services.ts";
import { VaultSession } from "../../src/security/vaultSession.ts";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

/** Los 83 canales de gesto o mutación: rearman el bloqueo. */
const REARM_CHANNELS = [
  "nido:action-log-clear",
  "nido:action-log-undo",
  "nido:agenda-contact-delete",
  "nido:agenda-contact-save",
  "nido:agenda-event-delete",
  "nido:agenda-event-save",
  "nido:agenda-export",
  "nido:agenda-import-commit",
  "nido:agenda-import-preview",
  "nido:backup-export",
  // La tanda del canal D-1(a): la vuelta con el respaldo
  // desde la puerta bloqueada (vista previa y gesto) es
  // gesto de la persona, como su familia de restaurar.
  "nido:backup-recover",
  "nido:backup-recover-preview",
  "nido:backup-restore",
  "nido:backup-restore-preview",
  // UI B (UI-5): pedir el borrado pendiente y deshacerlo
  // son gesto y mutación, como el borrado de su familia.
  "nido:conversation-delete-pending",
  // Auditoría de accesibilidad: sostener el aviso de
  // deshacer (ratón o foco encima) es presencia de la
  // persona sobre ese gesto, y lo pausa.
  "nido:conversation-delete-hold",
  "nido:conversation-delete-undo",
  // Editar respuestas: guardar la edición es gesto y
  // mutación, como el borrado de su familia.
  "nido:conversation-edit-answer",
  // Cura PC n.º 4 (CM-1 y marca de reporte): reportar
  // una respuesta marca y guarda, gesto y mutación
  // como la edición de su familia.
  "nido:conversation-report-answer",
  "nido:conversation-search",
  "nido:copy",
  "nido:documents-delete",
  "nido:documents-export",
  "nido:documents-import",
  "nido:documents-set-active",
  "nido:export-drag-start",
  // Press: guardar la conversación como PDF es gesto de
  // la persona, como los demás gestos de su familia de
  // exportación.
  "nido:export-pdf",
  "nido:export-save-dialog",
  "nido:export-write",
  "nido:guide-mark",
  "nido:memory-delete",
  // CPC-3: la memoria portable (exportar, la previa y el
  // gesto de importar) es gesto de la persona, como su
  // familia del respaldo.
  "nido:memory-export",
  "nido:memory-import",
  // Herramientas MCP (pieza 7): añadir, quitar, encender o
  // apagar y reconectar un servidor son gesto de la persona;
  // leer el estado de la tarjeta, silencio.
  "nido:mcp-reconnect",
  "nido:mcp-remove",
  "nido:mcp-save",
  "nido:mcp-set-enabled",
  // Mensajes NIDO: aceptar las condiciones, abrir o cerrar el
  // enlace, emparejar, verificar, conectar y enviar son gesto
  // de la persona; la foto del panel y leer un chat, silencio.
  "nido:p2p-accept-terms",
  "nido:p2p-block",
  "nido:p2p-connect",
  "nido:p2p-delete",
  "nido:p2p-link-start",
  "nido:p2p-link-stop",
  "nido:p2p-pair",
  // PA20: denunciar a un contacto es gesto de la persona.
  "nido:p2p-report",
  // S3: recuperar la identidad tras perder la clave es gesto
  // de la persona (doble confirmación en la tarjeta).
  "nido:p2p-recover-identity",
  "nido:p2p-send",
  "nido:p2p-verify",
  // API local: encenderla, apagarla, cambiar el puerto o la clave
  // es gesto de la persona; la foto de su tarjeta, silencio.
  "nido:local-api-set",
  "nido:local-api-rotate-key",
  "nido:memory-import-preview",
  // UI A (UI-4): borrar un modelo instalado es gesto y
  // mutación, como su familia de modelos.
  "nido:model-delete",
  "nido:model-discard",
  "nido:model-download",
  "nido:model-download-pause",
  "nido:model-load",
  "nido:model-load-retry-less",
  "nido:notice-act",
  "nido:open-external",
  "nido:pack-import-path",
  "nido:pack-install",
  "nido:pack-remove",
  "nido:prefs-set",
  "nido:research-plan",
  "nido:research-plan-reestimate",
  "nido:research-report-export",
  "nido:research-session-delete",
  "nido:settings-set",
  "nido:speed-bench",
  "nido:speed-bench-stop",
  "nido:tasks-delete",
  "nido:tasks-save",
  "nido:turn-send",
  "nido:turn-stop",
  "nido:vault-create",
  "nido:vault-lock",
  "nido:vault-rotate-request",
  "nido:vault-unlock",
  "nido:vault-wipe",
  "nido:voice-asset-install",
  "nido:voice-dictation-start",
  "nido:voice-dictation-stop",
  "nido:voice-speak-release",
  "nido:voice-synth",
] as const;

const touchSpy = vi.spyOn(VaultSession.prototype, "touch");

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-idle-activity-"));
  await installServices();
  const created = await call("nido:vault-create", { password: "sonda-inactividad-agenda" });
  expect(created.ok).toBe(true);
  // El desbloqueo toca por su cuenta, y su pasada de retorno
  // a la vida de los avisos lee los ajustes una vez por la
  // DEK (cada acceso a la DEK cuenta como actividad, por
  // diseño de la sesión): la cuenta de esta batería arranca
  // cuando esa pasada de apertura se asienta, para medir
  // solo lo que los canales cobran por sí mismos.
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let last = -1;
  for (let i = 0; i < 40 && touchSpy.mock.calls.length !== last; i++) {
    last = touchSpy.mock.calls.length;
    await sleep(400);
  }
  touchSpy.mockClear();
}, 120_000);

afterAll(() => {
  touchSpy.mockRestore();
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("cura 1 · la actividad es el gesto y la mutación, no el sondeo", () => {
  it("censo: todo canal registrado está clasificado exactamente una vez", () => {
    const quiet = (servicesNs as { QUIET_CHANNELS?: ReadonlySet<string> }).QUIET_CHANNELS;
    expect(quiet).toBeDefined();
    const registered = [...harness.handlers.keys()];
    expect(registered.length).toBeGreaterThan(0);
    for (const channel of registered) {
      const inQuiet = quiet!.has(channel);
      const inRearm = (REARM_CHANNELS as readonly string[]).includes(channel);
      expect(
        inQuiet !== inRearm,
        `canal sin clasificar o clasificado dos veces: ${channel}`,
      ).toBe(true);
    }
    // Y la clasificación no nombra canales que no existen.
    for (const channel of quiet!) {
      expect(registered, `silencio no registrado: ${channel}`).toContain(channel);
    }
    for (const channel of REARM_CHANNELS) {
      expect(registered, `rearme no registrado: ${channel}`).toContain(channel);
    }
  });

  it("agenda-data ×3 no toca la sesión: el sondeo de la Agenda no rearma", async () => {
    touchSpy.mockClear();
    for (let i = 0; i < 3; i++) {
      const reply = await call("nido:agenda-data");
      expect(reply.ok).toBe(true);
    }
    expect(touchSpy).not.toHaveBeenCalled();
  });

  it("tasks-list ×3 no toca la sesión", async () => {
    touchSpy.mockClear();
    for (let i = 0; i < 3; i++) await call("nido:tasks-list");
    expect(touchSpy).not.toHaveBeenCalled();
  });

  it("models-list ×2 no toca la sesión: la lista ligera de la descarga no rearma", async () => {
    touchSpy.mockClear();
    await call("nido:models-list");
    await call("nido:models-list");
    expect(touchSpy).not.toHaveBeenCalled();
  });

  it("voice-engine-state no toca la sesión", async () => {
    touchSpy.mockClear();
    await call("nido:voice-engine-state");
    expect(touchSpy).not.toHaveBeenCalled();
  });

  it("voice-speak-state no toca la sesión", async () => {
    touchSpy.mockClear();
    await call("nido:voice-speak-state");
    expect(touchSpy).not.toHaveBeenCalled();
  });

  it("guarda: tasks-save sigue rearmando (el gesto y la mutación son actividad)", async () => {
    touchSpy.mockClear();
    const reply = await call("nido:tasks-save", {
      name: "Sonda de actividad",
      schedule: "0 9 * * *",
      instruction: "Revisar la agenda",
      enabled: false,
    });
    expect(reply.ok).toBe(true);
    expect(touchSpy).toHaveBeenCalled();
  });

  it("guarda: copy sigue rearmando", async () => {
    touchSpy.mockClear();
    const reply = await call("nido:copy", { text: "sonda" });
    expect(reply.ok).toBe(true);
    expect(touchSpy).toHaveBeenCalled();
  });
});
