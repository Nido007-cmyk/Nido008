/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Espejo de H-10 del móvil (PR #470 y #474) en la carcasa: los
 * ajustes dañados fallan cerrado, con su salida.
 *
 * La escena, sobre el arnés de servicios reales (la forma de
 * permissionsWiring): bóveda creada, una herramienta apagada
 * por la persona, bloqueo, el settings.json dañado en disco y
 * redesbloqueo. Lo que la cura cambia, cobrado por canal:
 *
 * 1. La degradación deja la lista «sin confirmar»: el lector
 *    del almacén falla con su error dedicado, la compuerta
 *    apaga TODAS las herramientas (no solo la que estaba
 *    apagada: no se sabe cuáles eran) y la foto del bootstrap
 *    sirve el estado «unreadable», no una lista vacía que se
 *    leería como «todo encendido». Antes de la cura esta
 *    escena encendía todo en silencio.
 * 2. La marca sobrevive a otro ajuste: guardar cualquier otra
 *    cosa por el canal no la borra (viaja dentro del propio
 *    fichero); el lector sigue fallando tras la escritura.
 * 3. La salida de la tarjeta: «empezar con todas apagadas» es
 *    el canal de ajustes con la lista completa del manifiesto.
 *    Guarda primero (la lista queda confirmada y la marca
 *    fuera del fichero) y el estado pasa a «loaded» con todo
 *    apagado; desde ahí la persona enciende lo que quiera por
 *    el mismo canal.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  DisabledToolsUnconfirmedError,
  getDisabledToolNames,
  setDisabledToolNames,
} from "../../src/models/settings.js";
import {
  getToolPermissionsState,
  isToolDisabled,
} from "../../src/agent/tools/toolPermissions.js";
import { LOCAL_TOOLS } from "../../src/agent/tools/manifest.js";

const VAULT_PW = "sonda-failclosed-h10";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };
type BootReply = { disabledTools?: string[]; disabledToolsState?: string };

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
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-cableado1-failclosed-"));
  await installServices();
  const created = await call("nido:vault-create", { password: VAULT_PW });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("permisos del agente: ajustes dañados, falla cerrado y su salida", () => {
  it(
    "la degradación al redesbloquear: lector que falla, compuerta cerrada y foto ilegible",
    async () => {
      // La siembra: la persona tenía una herramienta apagada.
      await setDisabledToolNames(["device_time"]);
      expect(await getDisabledToolNames()).toEqual(["device_time"]);

      // Bloqueo, daño en disco y redesbloqueo.
      expect((await call("nido:vault-lock")).ok).toBe(true);
      const settingsFile = path.join(harness.userData, "store", "settings.json");
      writeFileSync(settingsFile, "esto ya no es un fichero sellado");
      expect((await call("nido:vault-unlock", { password: VAULT_PW })).ok).toBe(true);

      // El lector falla con su error: la lista quedó sin confirmar.
      await expect(getDisabledToolNames()).rejects.toBeInstanceOf(
        DisabledToolsUnconfirmedError,
      );
      // La compuerta apaga todo, no solo lo que estaba apagado.
      expect(getToolPermissionsState()).toBe("unreadable");
      expect(isToolDisabled("device_time")).toBe(true);
      expect(isToolDisabled("calculate")).toBe(true);
      // Y la foto lo dice: estado ilegible, no lista vacía.
      const boot = await callBoot();
      expect(boot.disabledToolsState).toBe("unreadable");
      expect(boot.disabledTools).toEqual([]);
    },
    120_000,
  );

  it(
    "la marca sobrevive a guardar otro ajuste por el canal",
    async () => {
      const r = await call("nido:settings-set", { hidePromptIdeas: true });
      expect(r.ok).toBe(true);
      // La escritura asentó (el fichero volvió a ser válido),
      // pero la marca viajaba dentro: el lector sigue fallando
      // y la compuerta sigue cerrada.
      await expect(getDisabledToolNames()).rejects.toBeInstanceOf(
        DisabledToolsUnconfirmedError,
      );
      expect(getToolPermissionsState()).toBe("unreadable");
      expect(isToolDisabled("device_time")).toBe(true);
    },
    120_000,
  );

  it(
    "la salida: guardar la lista completa la confirma y deja todo apagado, listo para encender a mano",
    async () => {
      const all = LOCAL_TOOLS.map((t) => t.name);
      const r = await call("nido:settings-set", { disabledTools: all });
      expect(r.ok).toBe(true);

      // La lista quedó confirmada: el lector la sirve entera y
      // la marca ya no está.
      expect(await getDisabledToolNames()).toEqual([...new Set(all)].sort());
      expect(getToolPermissionsState()).toBe("loaded");
      expect(isToolDisabled("device_time")).toBe(true);
      const boot = await callBoot();
      expect(boot.disabledToolsState).toBe("loaded");

      // Y la persona enciende lo que quiera por el mismo canal.
      const r2 = await call("nido:settings-set", { disabledTools: [] });
      expect(r2.ok).toBe(true);
      expect(isToolDisabled("device_time")).toBe(false);
    },
    120_000,
  );
});
