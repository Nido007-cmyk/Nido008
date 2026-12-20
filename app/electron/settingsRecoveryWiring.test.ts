// AJ-2 · El aviso de ajustes restablecidos, servido por la
// foto (PREP-AJBREVE §5, PREP-VERIFICACION-AJ §V-3 AJ-2).
//
// El módulo ya degrada y ya deja el marcador
// (settings.recovery.test.ts, la batería del módulo que
// esta tanda consume como guarda y no reescribe): lo que
// faltaba era el consumidor. La foto del bootstrap es el
// único sitio de la carcasa donde un aviso al montar puede
// vivir sin canal nuevo: la foto es el «al montar» de PC.
//
// Escena de servicios reales (la forma de
// permissionsWiring): bóveda creada, una herramienta
// apagada (un ajuste con peso de seguridad), el
// settings.json dañado en disco con la bóveda bloqueada,
// y redesbloqueo: la lectura degrada a defectos, el
// marcador nace, y la lista apagada queda «sin confirmar»
// (espejo de H-10 del móvil: getDisabledToolNames falla y
// la compuerta apaga todo, no vuelve a encenderlo como
// antes de la cura). La siguiente escritura del almacén
// sana el fichero (el módulo reescribe entero: así queda
// definida la «una sola vez») y la foto sirve la fecha
// una vez y solo una.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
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
  takeSettingsRecoveryNotice,
} from "../../src/models/settings.js";
import { isToolDisabled } from "../../src/agent/tools/toolPermissions.js";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const PASSWORD = "sonda-aj2-recuperacion";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };
type BootReply = { settingsRecoveredAt?: string | null };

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
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-aj2-"));
  await installServices();
  const created = await call("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("AJ-2 · el aviso de ajustes restablecidos servido por la foto", () => {
  it("la degradación servida: dañado el settings.json y redesbloqueada la bóveda, la foto sirve la fecha del marcador", async () => {
    // El ajuste con peso: una herramienta apagada por la
    // persona. Su vuelta al defecto es lo que el aviso
    // tiene que contar.
    await setDisabledToolNames(["device_time"]);
    expect(await getDisabledToolNames()).toEqual(["device_time"]);
    // Bloqueo, daño en disco y redesbloqueo.
    expect((await call("nido:vault-lock")).ok).toBe(true);
    const settingsFile = path.join(harness.userData, "store", "settings.json");
    writeFileSync(settingsFile, "esto ya no es un fichero sellado");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    // La lectura degradó y la lista quedó sin confirmar:
    // el lector falla con su error dedicado y la compuerta
    // apaga todo (espejo de H-10: falla cerrado). Antes de
    // la cura esta misma escena servía la lista vacía y la
    // herramienta apagada volvía encendida sin que nadie lo
    // pidiera: ese era el defecto.
    await expect(getDisabledToolNames()).rejects.toBeInstanceOf(
      DisabledToolsUnconfirmedError,
    );
    expect(isToolDisabled("device_time")).toBe(true);
    // La siguiente escritura del almacén sana el fichero
    // (el módulo reescribe entero al escribir): a partir
    // de aquí ningún lector vuelve a degradar, y la «una
    // sola vez» del aviso queda definida.
    await setDisabledToolNames([]);
    // La foto consume el marcador y sirve la fecha.
    const boot = await callBoot();
    expect(typeof boot.settingsRecoveredAt).toBe("string");
    expect(Number.isNaN(Date.parse(boot.settingsRecoveredAt as string))).toBe(
      false,
    );
  });

  it("una sola vez, encadenado sobre la degradación: la foto siguiente sirve null y el marcador ya no existe", async () => {
    const boot = await callBoot();
    expect(boot.settingsRecoveredAt).toBeNull();
    // El consumo fue del marcador mismo, no una copia de
    // la carcasa: el módulo ya no tiene nada que dar.
    expect(await takeSettingsRecoveryNotice()).toBeNull();
  });

  it("contrato de fuente: la vista pinta el aviso desde la foto con las claves de settings y su cierre, y el servicio consume el marcador solo bajo sesión", async () => {
    const servicesSource = await readServicesSource();
    const appSource = await readAppSource();
    // El servicio consume el marcador con la expresión
    // gobernada, bajo la guarda de sesión de la foto.
    // ARR-P2: el consumo se lanza en paralelo con los
    // demás getters (sin await en el literal) y el campo
    // se sirve desde la variable desestructurada; el
    // consumo sigue siendo uno por foto y solo con sesión.
    expect(servicesSource).toContain(
      "session ? takeSettingsRecoveryNotice().catch(() => null) : null",
    );
    // La raíz pinta la tarjeta del aviso desde la foto,
    // con el título y el cuerpo que ya existen en los
    // locales y un cierre con la clave común.
    expect(appSource).toContain("boot.settingsRecoveredAt");
    expect(appSource).toContain('role="alert"');
    expect(appSource).toContain('lookup(s, "settings", "recoveredTitle")');
    expect(appSource).toContain('lookup(s, "settings", "recoveredNotice")');
    expect(appSource).toContain('lookup(s, "common", "close")');
  });
});
