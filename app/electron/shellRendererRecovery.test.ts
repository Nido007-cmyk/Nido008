/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la Pieza 1 de F-24 (la puerta de recarga
 * del renderizador), en la forma de la apertura de la
 * unidad (APERTURA-F24 §7.1, H-Δ11: +17 casos, +1
 * fichero, forma pura dirimida en §B-338).
 *
 * La puerta que esta batería cobra, asentada en §4 de la
 * apertura: una máquina de estados por ventana dentro de
 * `createWindow` (shell.ts). La bandera nace con la
 * ventana y no se rearma jamás; la primera muerte (por
 * `render-process-gone` con razón distinta de
 * `clean-exit`, o por `did-fail-load` de marco principal
 * con código distinto de -3) asienta razón y código en la
 * marca de registro de la carcasa y recarga UNA vez; la
 * segunda muerte compone el diálogo «NIDO PC» con la
 * frase gobernada de §6.1 por la escalera de
 * `app.getLocale()` más el detalle-razón cercado (la
 * razón cruda; de la boca de carga, el token
 * `errorDescription`; nunca el exitCode, nunca el código
 * numérico, nunca la URL validada) y sale con
 * `app.quit()`; servido el diálogo, la puerta queda
 * cerrada. Lo que no es muerte no es nada.
 *
 * Describe A (conducta, 10 casos): sobre el doble de
 * Electron de la familia extendido (mapa de eventos por
 * webContents, reload contador, isDestroyed gobernable,
 * dialog y salidas capturados), arrancando con
 * `bootShell({})`, SIN onPageSettled: la configuración de
 * producción. Describe B (cableado, 3 casos): contrato
 * sobre la fuente de shell.ts. Describe C (letra, 4
 * casos): el compositor puro exportado de la carcasa,
 * `rendererRecoveryMessage(locale)`, fija las tres
 * frases de §6.1 al carácter y el residuo del cuarto
 * idioma en inglés (la cobertura que dirimió la
 * horquilla del instrumento en §B-338).
 *
 * Nacimiento gobernado: rojos los casos que cobran la
 * puerta (1-5, 9-13 y los 4 de letra); los casos 6, 7 y
 * 8 nacen verdes por ausencia (hoy tampoco pasa nada,
 * pero por ausencia de puerta, no por dirimen: fijan que
 * la puerta nace estrecha) y el caso 12 nace verde en su
 * mitad pin (el gancho del banco conserva su forma) y
 * rojo en la mitad que cobra el registro gobernado
 * fuera de ese bloque.
 */
import { describe, it, expect, vi, afterAll } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

type Handler = (...args: never[]) => void;

interface FakeWebContents {
  handlers: Map<string, Handler[]>;
  reloads: number;
  destroyed: boolean;
  on: (event: string, fn: Handler) => void;
  setWindowOpenHandler: () => void;
  reload: () => void;
  isDestroyed: () => boolean;
  send: () => void;
}

interface FakeWindow {
  webContents: FakeWebContents;
  handlers: Map<string, Handler[]>;
  on: (event: string, fn: Handler) => void;
  loadURL: () => Promise<void>;
  maximize: () => void;
  hide: () => void;
  show: () => void;
  focus: () => void;
  restore: () => void;
  isMaximized: () => boolean;
  isDestroyed: () => boolean;
  getNormalBounds: () => { x: number; y: number; width: number; height: number };
}

const harness = vi.hoisted(() => {
  // shell.ts lee APP_ROOT y VITE_PUBLIC al importarse.
  process.env.APP_ROOT = `${process.cwd()}/app`;
  process.env.VITE_PUBLIC = `${process.cwd()}/app`;
  return {
    userData: "",
    locale: "es",
    windows: [] as FakeWindow[],
    dialogs: [] as { title: string; message: string }[],
    quits: 0,
    exits: [] as number[],
  };
});

vi.mock("electron", () => {
  class FakeBrowserWindow {
    webContents: FakeWebContents;
    handlers = new Map<string, Handler[]>();
    constructor(_opts: unknown) {
      const wc: FakeWebContents = {
        handlers: new Map<string, Handler[]>(),
        reloads: 0,
        destroyed: false,
        on(event: string, fn: Handler) {
          const list = wc.handlers.get(event) ?? [];
          list.push(fn);
          wc.handlers.set(event, list);
        },
        setWindowOpenHandler: () => undefined,
        reload() {
          wc.reloads += 1;
        },
        isDestroyed: () => wc.destroyed,
        send: () => undefined,
      };
      this.webContents = wc;
      harness.windows.push(this as unknown as FakeWindow);
    }
    on(event: string, fn: Handler) {
      const list = this.handlers.get(event) ?? [];
      list.push(fn);
      this.handlers.set(event, list);
      return this;
    }
    loadURL() {
      return Promise.resolve();
    }
    maximize() {}
    hide() {}
    show() {}
    focus() {}
    restore() {}
    isMaximized() {
      return false;
    }
    isDestroyed() {
      return false;
    }
    getNormalBounds() {
      return { x: 0, y: 0, width: 1200, height: 800 };
    }
    static fromWebContents(sender: unknown) {
      return harness.windows.find((w) => w.webContents === sender) ?? null;
    }
    static getAllWindows() {
      return harness.windows;
    }
  }
  return {
    app: {
      isPackaged: true,
      getPath: (_name: string) => harness.userData,
      getAppPath: () => harness.userData,
      getVersion: () => "0.1.0",
      getLocale: () => harness.locale,
      on: () => undefined,
      whenReady: () => Promise.resolve(),
      configureHostResolver: () => undefined,
      commandLine: {
        hasSwitch: () => false,
        appendSwitch: () => undefined,
      },
      setAsDefaultProtocolClient: () => undefined,
      requestSingleInstanceLock: () => true,
      exit: (code?: number) => {
        harness.exits.push(code ?? 0);
      },
      quit: () => {
        harness.quits += 1;
      },
    },
    BrowserWindow: FakeBrowserWindow,
    ipcMain: {
      handle: () => undefined,
      on: () => undefined,
    },
    clipboard: { writeText: () => undefined },
    dialog: {
      showErrorBox: (title: string, message: string) => {
        harness.dialogs.push({ title, message });
      },
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
      showSaveDialog: async () => ({ canceled: true }),
    },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
    shell: { openExternal: async () => undefined },
    Menu: { setApplicationMenu: () => undefined, buildFromTemplate: () => ({}) },
    Tray: class {
      setToolTip() {}
      setContextMenu() {}
      on() {}
    },
    Notification: class {
      show() {}
      on() {}
    },
    protocol: {
      registerSchemesAsPrivileged: () => undefined,
      handle: () => undefined,
    },
    screen: {
      getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }],
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
    },
    session: {
      defaultSession: {
        setPermissionRequestHandler: () => undefined,
        setPermissionCheckHandler: () => undefined,
        setSpellCheckerEnabled: () => undefined,
        setSpellCheckerLanguages: () => undefined,
        setSpellCheckerDictionaryDownloadURL: () => undefined,
        on: () => undefined,
      },
    },
    nativeTheme: { shouldUseDarkColors: false },
  };
});

vi.mock("electron-updater", () => ({
  autoUpdater: {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    checkForUpdates: () => Promise.resolve(null),
    on: () => undefined,
  },
}));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

harness.userData = mkdtempSync(path.join(tmpdir(), "nido-f24-"));
afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/**
 * Arranca la carcasa fresca (módulo nuevo, ventana nueva)
 * en la configuración de producción y devuelve la
 * ventana del doble con los contadores a cero.
 */
async function bootFresh(locale = "es"): Promise<FakeWindow> {
  vi.resetModules();
  harness.windows = [];
  harness.dialogs = [];
  harness.quits = 0;
  harness.exits = [];
  harness.locale = locale;
  const shell = await import("./shell.ts");
  shell.bootShell({});
  await sleep(60);
  const win = harness.windows[0];
  if (!win) throw new Error("la carcasa no creó ventana en el arranque");
  return win;
}

function fireWc(win: FakeWindow, event: string, ...args: unknown[]): void {
  for (const fn of win.webContents.handlers.get(event) ?? []) {
    (fn as (...a: unknown[]) => void)({}, ...args);
  }
}

function fireWin(win: FakeWindow, event: string, ...args: unknown[]): void {
  for (const fn of win.handlers.get(event) ?? []) {
    (fn as (...a: unknown[]) => void)({ preventDefault: () => undefined }, ...args);
  }
}

function gone(win: FakeWindow, reason: string, exitCode = 1): void {
  fireWc(win, "render-process-gone", { reason, exitCode });
}

function failLoad(
  win: FakeWindow,
  errorCode: number,
  errorDescription: string,
  validatedURL: string,
  isMainFrame: boolean,
): void {
  fireWc(win, "did-fail-load", errorCode, errorDescription, validatedURL, isMainFrame);
}

describe("A · Conducta de la puerta de recarga", () => {
  it("1 · crashed: la primera muerte recarga una vez y nada más", async () => {
    const win = await bootFresh();
    gone(win, "crashed");
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(0);
    expect(harness.quits).toBe(0);
    expect(harness.exits).toHaveLength(0);
  });

  it("2 · oom: la primera muerte recarga una vez y nada más", async () => {
    const win = await bootFresh();
    gone(win, "oom");
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(0);
    expect(harness.quits).toBe(0);
  });

  it("3 · la segunda muerte sirve el diálogo gobernado y sale con app.quit()", async () => {
    const win = await bootFresh("es");
    gone(win, "crashed");
    gone(win, "crashed");
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(1);
    expect(harness.dialogs[0].title).toBe("NIDO PC");
    expect(harness.dialogs[0].message).toBe(
      "NIDO tuvo un problema y se va a cerrar.\n\ncrashed",
    );
    expect(harness.quits).toBe(1);
    expect(harness.exits).toHaveLength(0);
  });

  it("4 · episodio mixto: el detalle es el token de carga, sin código ni URL", async () => {
    const win = await bootFresh("es");
    gone(win, "crashed");
    failLoad(win, -105, "ERR_NAME_NOT_RESOLVED", "nido://app/index.html", true);
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(1);
    expect(harness.dialogs[0].message).toBe(
      "NIDO tuvo un problema y se va a cerrar.\n\nERR_NAME_NOT_RESOLVED",
    );
    expect(harness.dialogs[0].message).not.toContain("-105");
    expect(harness.dialogs[0].message).not.toContain("nido://");
    expect(harness.quits).toBe(1);
  });

  it("5 · did-fail-load de marco principal como primer evento recarga una vez", async () => {
    const win = await bootFresh();
    failLoad(win, -105, "ERR_NAME_NOT_RESOLVED", "nido://app/index.html", true);
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(0);
    expect(harness.quits).toBe(0);
  });

  it("6 · el ruido no es muerte: el abortado y el subframe no hacen nada", async () => {
    const win = await bootFresh();
    failLoad(win, -3, "ERR_ABORTED", "nido://app/index.html", true);
    failLoad(win, -105, "ERR_NAME_NOT_RESOLVED", "nido://app/index.html", false);
    expect(win.webContents.reloads).toBe(0);
    expect(harness.dialogs).toHaveLength(0);
    expect(harness.quits).toBe(0);
  });

  it("7 · clean-exit no es muerte: no hace nada", async () => {
    const win = await bootFresh();
    gone(win, "clean-exit", 0);
    expect(win.webContents.reloads).toBe(0);
    expect(harness.dialogs).toHaveLength(0);
    expect(harness.quits).toBe(0);
  });

  it("8 · la muerte tras el cierre deliberado no es nada", async () => {
    const win = await bootFresh();
    fireWin(win, "closed");
    win.webContents.destroyed = true;
    gone(win, "crashed");
    expect(win.webContents.reloads).toBe(0);
    expect(harness.dialogs).toHaveLength(0);
    expect(harness.quits).toBe(0);
  });

  it("9 · triple muerte: una recarga, un diálogo y una salida, ni uno más", async () => {
    const win = await bootFresh();
    gone(win, "crashed");
    gone(win, "oom");
    gone(win, "crashed");
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(1);
    expect(harness.quits).toBe(1);
  });

  it("10 · sin rearme: la página recargada no repone el presupuesto", async () => {
    const win = await bootFresh();
    gone(win, "crashed");
    fireWc(win, "did-finish-load");
    gone(win, "crashed");
    expect(win.webContents.reloads).toBe(1);
    expect(harness.dialogs).toHaveLength(1);
    expect(harness.quits).toBe(1);
  });
});

// ---------------------------------------------------------------------
// B · Cableado: contrato sobre la fuente de la carcasa.
// ---------------------------------------------------------------------

const shellSource = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "shell.ts"),
  "utf8",
);

function createWindowRegion(source: string): string {
  const start = source.indexOf("function createWindow");
  const end = source.indexOf("export function bootShell");
  if (start < 0 || end < 0 || end <= start) {
    throw new Error("la región de createWindow no se encontró en shell.ts");
  }
  return source.slice(start, end);
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("B · Cableado de la puerta en shell.ts", () => {
  it("11 · exactamente un render-process-gone, en createWindow y sobre win.webContents", () => {
    expect(countOccurrences(shellSource, "render-process-gone")).toBe(1);
    const region = createWindowRegion(shellSource);
    expect(region).toContain("render-process-gone");
    expect(region).toContain("win.webContents.on(\"render-process-gone\"");
  });

  it("12 · el gancho del banco conserva su forma y el registro gobernado cae fuera de él", () => {
    const region = createWindowRegion(shellSource);
    const blockStart = region.indexOf("if (hooks.onPageSettled)");
    expect(blockStart).toBeGreaterThanOrEqual(0);
    // El bloque se acota por su propio cierre: la línea del
    // registro de asentamiento por fallo de carga y la llave
    // que la sigue. (La puerta gobernada vive entre el bloque
    // y la carga de la página; acotar por esa carga metería
    // la puerta dentro del bloque y el caso no cobraría su
    // mitad.)
    const settleIdx = region.indexOf(
      "win.webContents.on(\"did-fail-load\", settle)",
      blockStart,
    );
    expect(settleIdx).toBeGreaterThan(blockStart);
    const blockEnd = region.indexOf("}", settleIdx) + 1;
    const block = region.slice(blockStart, blockEnd);
    // La mitad pin: el gancho conserva sus dos registros.
    expect(block).toContain("did-finish-load");
    expect(block).toContain("did-fail-load");
    // La mitad que cobra la puerta: otro did-fail-load fuera del bloque.
    const outside = region.slice(0, blockStart) + region.slice(blockEnd);
    expect(outside).toContain("did-fail-load");
    expect(outside).toContain("win.webContents.on(\"did-fail-load\"");
  });

  it("13 · la región de createWindow: una recarga, un diálogo, una salida gobernada y ningún loadURL de reintento", () => {
    const region = createWindowRegion(shellSource);
    expect(countOccurrences(region, ".reload()")).toBe(1);
    expect(countOccurrences(region, "showErrorBox")).toBe(1);
    expect(countOccurrences(region, "app.quit()")).toBe(1);
    expect(countOccurrences(region, "loadURL")).toBe(2);
  });
});

// ---------------------------------------------------------------------
// C · Letra: el compositor puro de la carcasa (forma pura, §B-338).
// ---------------------------------------------------------------------

describe("C · La letra de la segunda muerte, en forma pura", () => {
  async function composer(): Promise<(locale: string) => string> {
    const shell = (await import("./shell.ts")) as Record<string, unknown>;
    const fn = shell["rendererRecoveryMessage"];
    expect(typeof fn).toBe("function");
    return fn as (locale: string) => string;
  }

  it("14 · es: la frase española al carácter", async () => {
    const message = await composer();
    expect(message("es-ES")).toBe("NIDO tuvo un problema y se va a cerrar.");
  });

  it("15 · pt: la frase portuguesa al carácter", async () => {
    const message = await composer();
    expect(message("pt-BR")).toBe("O NIDO teve um problema e vai fechar.");
  });

  it("16 · en: la frase inglesa al carácter", async () => {
    const message = await composer();
    expect(message("en-US")).toBe("NIDO ran into a problem and will close.");
  });

  it("17 · el residuo: un cuarto idioma cae a la frase inglesa", async () => {
    const message = await composer();
    expect(message("fr-FR")).toBe("NIDO ran into a problem and will close.");
  });
});
