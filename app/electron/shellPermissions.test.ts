/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería del hallazgo F de la auditoría (la prep
 * PREP-HALLAZGO-F-CAMARA, §3): el manejador de peticiones
 * de permisos de la carcasa concedía «media» por nombre,
 * sin mirar el detalle, así que una petición de solo
 * vídeo se concedía igual que la del dictado — y la
 * consulta de la cámara se leía «granted» por arrastre
 * (el primer check de S-PERM, en rojo sobre el informe
 * fresco). La cura: la petición de «media» se dirime por
 * los `mediaTypes` pedidos, con la política pura de
 * permissionPolicy.ts (solo audio, fail-closed sin
 * detalle); el manejador de comprobación no cambia (no
 * recibe el detalle y no puede estrecharse; su letra la
 * gobierna el dirimen del endurecimiento).
 *
 * Los casos 1 a 5 ejercen el manejador que la carcasa
 * instala de verdad, capturado del doble de Electron de
 * la casa tras bootShell; el caso 6 cobra el cableado
 * (la política existe y la carcasa la consulta con el
 * detalle de la petición). Nacimiento firmado por la
 * prep: rojos los casos 2, 3, 4 y 6; los casos 1 y 5
 * son pines de regresión, verdes antes y después.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

type RequestHandler = (
  webContents: unknown,
  permission: string,
  callback: (granted: boolean) => void,
  details: { mediaTypes?: string[]; requestingUrl?: string } | undefined,
) => void;
type CheckHandler = (webContents: unknown, permission: string) => boolean;

const harness = vi.hoisted(() => ({
  userData: "",
  requestHandler: null as RequestHandler | null,
  checkHandler: null as CheckHandler | null,
}));

vi.mock("electron", () => ({
  app: {
    isPackaged: true,
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
    whenReady: () => Promise.resolve(),
    configureHostResolver: () => undefined,
    commandLine: {
      hasSwitch: () => false,
      appendSwitch: () => undefined,
    },
    setAsDefaultProtocolClient: () => undefined,
    requestSingleInstanceLock: () => true,
    exit: () => undefined,
    quit: () => undefined,
  },
  // UI común: el fondo de arranque pregunta el tema del sistema.
  nativeTheme: { shouldUseDarkColors: false },
  BrowserWindow: class {
    webContents = {
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
    };
    on = () => undefined;
    maximize = () => undefined;
    hide = () => undefined;
    loadURL = () => Promise.resolve();
    static fromWebContents = () => null;
    static getAllWindows = () => [];
  },
  ipcMain: {
    handle: () => undefined,
    on: () => undefined,
  },
  Menu: { setApplicationMenu: () => undefined },
  protocol: {
    registerSchemesAsPrivileged: () => undefined,
    handle: () => undefined,
  },
  screen: { getAllDisplays: () => [] },
  session: {
    defaultSession: {
      setPermissionRequestHandler: (handler: RequestHandler) => {
        harness.requestHandler = handler;
      },
      setPermissionCheckHandler: (handler: CheckHandler) => {
        harness.checkHandler = handler;
      },
      // Ronda 17 (cura H-4): la guarda de descargas se
      // registra sobre la sesión en el whenReady de la
      // carcasa; el doble gana el método, sin tocar una
      // aserción (adaptación de instrumento, Δ 0 casos).
      on: () => undefined,
      // Segunda auditoría (cura F-03): la carcasa apaga el
      // corrector de la sesión en el mismo whenReady; el
      // doble gana los tres métodos, sin tocar una
      // aserción (adaptación de instrumento, Δ 0 casos).
      setSpellCheckerEnabled: () => undefined,
      setSpellCheckerLanguages: () => undefined,
      setSpellCheckerDictionaryDownloadURL: () => undefined,
    },
  },
}));

vi.mock("electron-updater", () => ({
  autoUpdater: {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    checkForUpdates: () => Promise.resolve(null),
    on: () => undefined,
  },
}));

const HOME = "nido://app/index.html";

function request(
  permission: string,
  details?: { mediaTypes?: string[] },
  requestingUrl: string = HOME,
): Promise<boolean> {
  const handler = harness.requestHandler;
  if (!handler) throw new Error("la carcasa no instaló el manejador de peticiones");
  return new Promise((resolve) => handler(null, permission, resolve, { ...details, requestingUrl }));
}

function check(permission: string, pageUrl: string = HOME): boolean {
  const handler = harness.checkHandler;
  if (!handler) throw new Error("la carcasa no instaló el manejador de comprobación");
  return handler({ getURL: () => pageUrl }, permission);
}

function handlerCheckNull(): boolean {
  const handler = harness.checkHandler;
  if (!handler) throw new Error("la carcasa no instaló el manejador de comprobación");
  return handler(null, "media");
}

describe("F · la guarda de medios de la carcasa (petición por mediaTypes)", () => {
  beforeAll(async () => {
    harness.userData = mkdtempSync(path.join(tmpdir(), "nido-shell-permissions-"));
    const shell = await import("./shell");
    shell.bootShell({});
    // bootShell instala los manejadores dentro del whenReady:
    // se espera a que la promesa del doble se asiente.
    for (let i = 0; i < 50 && !harness.requestHandler; i++)
      await new Promise((resolve) => setImmediate(resolve));
    if (!harness.requestHandler)
      throw new Error("el manejador de peticiones no llegó a instalarse");
  });

  afterAll(() => {
    rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("1 · «media» con mediaTypes = [\"audio\"] se concede: el camino del dictado queda vivo", async () => {
    await expect(request("media", { mediaTypes: ["audio"] })).resolves.toBe(true);
  });

  it("2 · «media» con mediaTypes = [\"video\"] se deniega: la cámara no es una capacidad del app", async () => {
    await expect(request("media", { mediaTypes: ["video"] })).resolves.toBe(false);
  });

  it("3 · «media» con mediaTypes = [\"audio\", \"video\"] se deniega: basta un tipo de vídeo para cerrar", async () => {
    await expect(request("media", { mediaTypes: ["audio", "video"] })).resolves.toBe(false);
  });

  it("4 · «media» sin detalle (mediaTypes ausente o vacío) se deniega: fail-closed, porque el único llamante real siempre declara ['audio']", async () => {
    await expect(request("media", undefined)).resolves.toBe(false);
    await expect(request("media", {})).resolves.toBe(false);
    await expect(request("media", { mediaTypes: [] })).resolves.toBe(false);
  });

  it("5 · fuera de «media» nada cambia: geolocation, notifications y un permiso desconocido se deniegan en petición, y la comprobación por nombre responde como hoy", async () => {
    await expect(request("geolocation", undefined)).resolves.toBe(false);
    await expect(request("notifications", undefined)).resolves.toBe(false);
    await expect(request("permiso-que-no-existe", undefined)).resolves.toBe(false);
    expect(check("media")).toBe(true);
    expect(check("geolocation")).toBe(false);
  });

  it("7 · auditoría 2026-12-15 (PS9): el micrófono solo para la página de la casa", async () => {
    await expect(request("media", { mediaTypes: ["audio"] }, "https://ajeno.example/")).resolves.toBe(false);
    await expect(request("media", { mediaTypes: ["audio"] }, "nido://otra/index.html")).resolves.toBe(false);
    expect(check("media", "https://ajeno.example/")).toBe(false);
    expect(check("media", "data:text/html,hola")).toBe(false);
    expect(handlerCheckNull()).toBe(false);
  });

  it("6 · el cableado: la política pura existe y la carcasa la consulta con el mediaTypes de la petición", async () => {
    const policy = await import("./permissionPolicy");
    expect(policy.mediaRequestAllowed(["audio"])).toBe(true);
    expect(policy.mediaRequestAllowed(["video"])).toBe(false);
    const source = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), "shell.ts"),
      "utf8",
    );
    const install = source.slice(source.indexOf("function installPermissionHandlers"));
    const body = install.slice(0, install.indexOf("\n}\n"));
    expect(body).toContain("mediaRequestAllowed");
    expect(body).toContain("mediaTypes");
  });
});
