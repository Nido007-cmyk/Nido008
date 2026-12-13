/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la cura de A-U5 (auditoría de usuario, las
 * escenas de s6 y sdiag15): dentro de una misma sesión, la
 * tarjeta de Memoria siembra sus cuatro controles de la foto
 * del arranque y nunca re-lee el almacén, así que lo que la
 * persona escribe en la sesión (resumen apagado, umbral 4,
 * sesiones 25) se reenseña con los valores del arranque al
 * salir y volver, aunque el dato vive sano en su sede. La
 * causa, cobrada en el código (PREP-AU5): la foto se compone
 * una vez por arranque en el bootstrap y no existe canal de
 * lectura que la vista pueda pedir al remontar. El móvil no
 * tiene el defecto: lee la sede al montar porque comparte
 * proceso con su almacén; PC la adopta por su costura, un
 * canal espejo del de escritura.
 *
 * La batería cobra las dos orillas:
 *
 * - Del principal (servicios reales con el doble de
 *   Electron de la casa): el canal de lectura devuelve la
 *   verdad viva del almacén, sin sesión contesta locked y
 *   sin campos, y la ida y vuelta entre el canal de
 *   escritura y el de lectura devuelve el valor nuevo
 *   leído del almacén, con los campos hermanos intactos
 *   (el hueco nº 1 del estudio de rivales: guardar un
 *   campo no limpia los demás, AnythingLLM v1.16.2;
 *   cobrado aquí por la vía real de los dos canales).
 * - Del renderer (contratos estáticos sobre el cuerpo de
 *   MemoryView, cortado por sus marcas, como las hermanas
 *   de esta familia: PC no tiene arnés de componentes;
 *   cobran la cadena, no el gesto en vivo, y el gesto lo
 *   re-conduce RC-AU5 sobre la punta curada): el efecto
 *   de montaje lee el canal y adopta los cuatro campos si
 *   contesta ok, con la siembra de la foto intacta, y los
 *   cuatro gestos de escritura conservan sus argumentos y
 *   su adopción condicionada a r.ok (la guarda: nace
 *   verde, sella los gestos que la cura no toca).
 * - La escena de sdiag15 en doble: una foto de arranque
 *   con los valores viejos y el canal de lectura con los
 *   vivos que la sesión escribió dejan pintados los
 *   valores vivos en los cuatro controles: el remontaje
 *   no puede volver a la foto.
 *
 * Nacimiento esperado: 5 rojos / 1 verde (el caso 5).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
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
    fromWebContents: () => ({ isDestroyed: () => false }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: () => undefined,
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

// La bendición de origen entra por su sede real (appUrl.ts, la
// misma que shell.ts re-exporta), como en modelLoadGuard.test.ts.
vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { setMemorySettings } from "../../src/models/settings.js";
import { readAppSource } from "../src/App/appSource.testkit.js";

const event = { sender: {}, senderFrame: { url: "nido://app/index.html" } };

type MemorySettings = {
  autoSummarize: boolean;
  historyTurnThreshold: number;
  maxSavedSessions: number;
  autoGenerateTitles: boolean;
};

type Reply = {
  ok: boolean;
  reason?: string;
  memorySettings?: MemorySettings | null;
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

const PASSWORD = "sonda-memoria-lectura";

// Los valores de la sesión que la escena escribe (fuera de
// defecto en los cuatro campos): resumen apagado, umbral 4,
// sesiones 25, títulos apagados.
const LIVE: MemorySettings = {
  autoSummarize: false,
  historyTurnThreshold: 4,
  maxSavedSessions: 25,
  autoGenerateTitles: false,
};

// La adopción de E-4, tal como la tarjeta la ejecuta: si la
// lectura contesta ok con estado, los cuatro campos pintados
// pasan a ser los de la lectura, sin condiciones por campo.
const adopt = (painted: MemorySettings, r: Reply): MemorySettings => {
  if (r.ok && r.memorySettings) {
    return {
      autoSummarize: r.memorySettings.autoSummarize,
      historyTurnThreshold: r.memorySettings.historyTurnThreshold,
      maxSavedSessions: r.memorySettings.maxSavedSessions,
      autoGenerateTitles: r.memorySettings.autoGenerateTitles,
    };
  }
  return painted;
};

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-memory-settings-"));
  await installServices();
}, 60_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("A-U5 · el principal: el canal de lectura dice la verdad del almacén", () => {
  it("el canal de lectura devuelve la verdad viva: con sesión y los cuatro campos fuera de defecto, devuelve los cuatro", async () => {
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    // La siembra va por la sede misma, como la escritura de
    // la carcasa la haría campo a campo.
    await setMemorySettings({ ...LIVE });
    // La lectura llega por el canal nuevo: no es el eco de
    // la siembra, es la verdad leída del almacén.
    const read = await call("nido:memory-settings");
    expect(read.ok).toBe(true);
    expect(read.memorySettings).toEqual(LIVE);
  }, 60_000);

  it("sin sesión, locked y sin campos: el espejo del desenlace de la escritura", async () => {
    const locked = await call("nido:vault-lock");
    expect(locked.ok).toBe(true);
    const read = await call("nido:memory-settings");
    expect(read.ok).toBe(false);
    expect(read.reason).toBe("locked");
    expect(read.memorySettings).toBeUndefined();
  }, 60_000);

  it("la ida y vuelta que la escena cobra: escribir por el canal de escritura y leer por el de lectura devuelve el valor nuevo, con los hermanos intactos", async () => {
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    // Los dos gestos de sdiag15 por el canal real de
    // escritura: el interruptor y el umbral.
    const w1 = await call("nido:settings-set", { memoryAutoSummarize: true });
    expect(w1.ok).toBe(true);
    const w2 = await call("nido:settings-set", { memoryHistoryTurnThreshold: 8 });
    expect(w2.ok).toBe(true);
    const read = await call("nido:memory-settings");
    expect(read.ok).toBe(true);
    // El valor nuevo, leído del almacén y no del argumento.
    expect(read.memorySettings?.autoSummarize).toBe(true);
    expect(read.memorySettings?.historyTurnThreshold).toBe(8);
    // El hueco nº 1 de rivales, cobrado por la vía real:
    // guardar dos campos no limpió los otros dos, que
    // conservan lo que la sesión sembró en el caso 1.
    expect(read.memorySettings?.maxSavedSessions).toBe(25);
    expect(read.memorySettings?.autoGenerateTitles).toBe(false);
  }, 60_000);
});

describe("A-U5 · el renderer: la tarjeta lee al montar y adopta la lectura", () => {
  const appSrc = readAppSource();
  const viewStart = appSrc.indexOf("function MemoryView(");
  const viewEnd = appSrc.indexOf("const SETTINGS_TABS", viewStart);
  const viewSrc = appSrc.slice(viewStart, viewEnd > viewStart ? viewEnd : undefined);

  it("contrato de montaje: el efecto lee el canal y adopta los cuatro campos si contesta ok, con la siembra presente", () => {
    expect(viewStart).toBeGreaterThan(-1);
    expect(viewEnd).toBeGreaterThan(viewStart);
    // La siembra desde la foto sigue presente como pintura
    // inmediata: quitarla pintaría la tarjeta vacía en cada
    // remontaje hasta que el canal conteste.
    expect(viewSrc).toContain("useState(initial?.autoSummarize ?? true)");
    expect(viewSrc).toContain("useState(initial?.historyTurnThreshold ?? 6)");
    expect(viewSrc).toContain("useState(initial?.maxSavedSessions ?? 10)");
    expect(viewSrc).toContain("useState(initial?.autoGenerateTitles ?? true)");
    // El efecto de montaje lee la verdad por el canal nuevo.
    const mountAt = viewSrc.indexOf(".memorySettings()");
    expect(mountAt).toBeGreaterThan(-1);
    // La adopción va condicionada a ok con estado y es
    // incondicional sobre los cuatro campos.
    const mountSrc = viewSrc.slice(mountAt, mountAt + 600);
    expect(mountSrc).toContain("r.ok && r.memorySettings");
    expect(mountSrc).toContain("setAutoSummarize(r.memorySettings.autoSummarize)");
    expect(mountSrc).toContain("setThreshold(r.memorySettings.historyTurnThreshold)");
    expect(mountSrc).toContain("setMaxSessions(r.memorySettings.maxSavedSessions)");
    expect(mountSrc).toContain("setAutoTitles(r.memorySettings.autoGenerateTitles)");
  });

  it("contrato de escritura intacta: los cuatro gestos conservan sus argumentos y su adopción a r.ok (guarda)", () => {
    expect(viewSrc).toContain("settingsSet({ memoryAutoSummarize: next })");
    expect(viewSrc).toContain("if (r.ok) setAutoSummarize(next)");
    expect(viewSrc).toContain("settingsSet({ memoryHistoryTurnThreshold: opt })");
    expect(viewSrc).toContain("if (r.ok) setThreshold(opt)");
    expect(viewSrc).toContain("settingsSet({ memoryMaxSavedSessions: opt })");
    expect(viewSrc).toContain("if (r.ok) setMaxSessions(opt)");
    expect(viewSrc).toContain("settingsSet({ memoryAutoGenerateTitles: next })");
    expect(viewSrc).toContain("if (r.ok) setAutoTitles(next)");
  });

  it("la escena de sdiag15 en doble: la foto vieja del arranque y los valores vivos del canal dejan pintados los vivos en los cuatro controles", async () => {
    // Los gestos de la escena, por el canal real de
    // escritura: resumen apagado y sesiones a 25 (el
    // umbral ya quedó en su valor de escena por el caso 3
    // y la siembra; aquí se fijan los dos que faltan).
    const w1 = await call("nido:settings-set", { memoryAutoSummarize: false });
    expect(w1.ok).toBe(true);
    const w2 = await call("nido:settings-set", { memoryMaxSavedSessions: 25 });
    expect(w2.ok).toBe(true);
    // El doble del puente: su foto de arranque trae los
    // valores viejos (los defectos) y su canal de lectura
    // trae los vivos del principal real.
    const bridgeDouble = {
      boot: {
        memorySettings: {
          autoSummarize: true,
          historyTurnThreshold: 6,
          maxSavedSessions: 10,
          autoGenerateTitles: true,
        } as MemorySettings,
      },
      memorySettings: () => call("nido:memory-settings"),
    };
    // La costura, en su forma: siembra desde la foto y
    // adopción de la lectura si contesta ok con estado.
    let painted: MemorySettings = { ...bridgeDouble.boot.memorySettings };
    const r = await bridgeDouble.memorySettings();
    painted = adopt(painted, r);
    // El remontaje no vuelve a la foto: pintan los valores
    // que la sesión escribió, en los cuatro controles.
    expect(painted.autoSummarize).toBe(false);
    expect(painted.historyTurnThreshold).toBe(8);
    expect(painted.maxSavedSessions).toBe(25);
    expect(painted.autoGenerateTitles).toBe(false);
  }, 60_000);
});
