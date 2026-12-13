/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería B de la tanda D-8: el cableado del registro de
 * red. +21 casos (16R/5V) según la fórmula de la prep y su
 * enmienda (B16–B21, el cuarto productor). Los productores
 * se ejercen por sus vías reales: el gestor de modelos con
 * su transferencia inyectada (la costura de
 * modelManager.test.ts), los paquetes contra un servidor
 * local (la forma de packDownloader.test.ts), la voz por
 * su canal real de services con la red sustituida, y la
 * comprobación de actualizaciones por el canal real de la
 * carcasa (bootShell entero con el doble generoso de
 * Electron de este fichero), con la fuente sembrada o
 * ausente en un resourcesPath temporal.
 *
 * B7 cobra las dos parejas de la voz por su canal real:
 * la failed ante un 404 de la red sustituida, y la
 * complete sirviendo los bytes genuinos del activo (el
 * silero_vad.onnx real de e9-prep/activos-reales, cuyo
 * sha256 es el pin del catálogo: downloadAsset lo
 * verifica e instala de verdad).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { sceneSkipped } from "../../src/test/sceneGate.js";

// F-14 (auditoría de Claude a PC): el activo genuino de
// voz vive fuera del repo, en la escena de la casa; B7 lo
// lee por esta ruta y pasa por la puerta de escena.
const GENUINE_VAD_PATH = path.join(
  process.cwd(),
  "..",
  "e9-prep",
  "activos-reales",
  "silero_vad.onnx",
);

const harness = vi.hoisted(() => {
  // shell.ts lee APP_ROOT y VITE_PUBLIC al importarse.
  process.env.APP_ROOT = `${process.cwd()}/app`;
  process.env.VITE_PUBLIC = `${process.cwd()}/app`;
  return {
    userData: "",
    resourcesDir: "",
    packaged: false,
    handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
    windows: [] as { webContents: unknown }[],
    updaterImpl: (): Promise<unknown> =>
      Promise.resolve({ updateInfo: { version: "0.2.0" } }),
  };
});

vi.mock("electron", () => {
  class FakeBrowserWindow {
    webContents: Record<string, unknown>;
    constructor(_opts: unknown) {
      const wc: Record<string, unknown> = {
        mainFrame: { url: "nido://app/index.html" },
        setWindowOpenHandler: () => undefined,
        on: () => undefined,
        send: () => undefined,
        isDestroyed: () => false,
      };
      this.webContents = wc;
      harness.windows.push(this as never);
    }
    on() {
      return this;
    }
    loadURL() {
      return Promise.resolve();
    }
    isDestroyed() {
      return false;
    }
    isMinimized() {
      return false;
    }
    restore() {}
    show() {}
    focus() {}
    hide() {}
    maximize() {}
    isMaximized() {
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
      getPath: () => harness.userData,
      getAppPath: () => harness.userData,
      getVersion: () => "0.1.0",
      getLocale: () => "es",
      on: () => undefined,
      whenReady: () => Promise.resolve(),
      commandLine: { hasSwitch: () => false, appendSwitch: () => undefined },
      exit: () => undefined,
      quit: () => undefined,
      setAsDefaultProtocolClient: () => undefined,
      configureHostResolver: () => undefined,
      get isPackaged() {
        return harness.packaged;
      },
    },
    BrowserWindow: FakeBrowserWindow,
    ipcMain: {
      handle: (channel: string, fn: unknown) => {
        harness.handlers.set(channel, fn as never);
      },
      on: () => undefined,
    },
    clipboard: { writeText: () => undefined },
    dialog: {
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
    protocol: { handle: () => undefined, registerSchemesAsPrivileged: () => undefined },
    screen: {
      getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }],
      getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
    },
    session: {
      defaultSession: {
        setPermissionRequestHandler: () => undefined,
        setPermissionCheckHandler: () => undefined,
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
    nativeTheme: { shouldUseDarkColors: false },
  };
});

vi.mock("electron-updater", () => ({
  autoUpdater: {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    checkForUpdates: () => harness.updaterImpl(),
  },
}));

import { installServices } from "./services.ts";
import { bootShell, updaterState } from "./shell.ts";
import { ModelManager, type ModelManagerDeps } from "./modelManager.ts";
import { DownloadPaused, type DownloadResult } from "./core/download.ts";
import { DESKTOP_CATALOG } from "./core/catalog.ts";
import { ASSET_CATALOG } from "./core/assetCatalog.ts";
import { downloadPack, resumeAllPackDownloads } from "../../src/services/packDownloader.ts";
import { setPacksDataDir } from "../../src/models/dataDir.ts";
import { PACK_CATALOG, type PackCatalogEntry } from "../../src/models/packCatalog.ts";
import {
  databaseNetworkAuditStore,
  networkAudit,
  parseStoredEntry,
  sanitizeEndpoint,
  type NetworkAuditEntry,
  type NetworkAuditStore,
} from "../../src/privacy/networkAudit.ts";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * El evento de los canales de services: la guarda de emisor
 * de la casa pide la ventana viva tras el webContents
 * (fromWebContents) y la URL de la app en el marco. Es el
 * webContents de la ventana que bootShell creó.
 */
const serviceEvent = () => ({
  sender: harness.windows[0].webContents,
  senderFrame: { url: "nido://app/index.html" },
});

type Reply = { ok: boolean; reason?: string; [k: string]: unknown };

function call(channel: string, args?: unknown, event: unknown = serviceEvent()): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

/** Almacén en memoria de filas crudas, el espejo del de la base. */
function fakeStore(): NetworkAuditStore & { rows: string[] } {
  const rows: string[] = [];
  return {
    rows,
    async append(entry) {
      rows.push(JSON.stringify(entry));
    },
    async loadBefore(beforeIso, limit) {
      return rows
        .map((r) => parseStoredEntry(r))
        .filter((e): e is NetworkAuditEntry => e !== null)
        .filter((e) => e.ts < beforeIso)
        .slice(-limit);
    },
    async clear() {
      rows.length = 0;
    },
  };
}

const useFakeStore = () => {
  const store = fakeStore();
  networkAudit._resetForTests(store);
  return store;
};
const useRealStore = () => networkAudit._resetForTests(databaseNetworkAuditStore);
/** Las entradas del registro, de la más vieja a la más nueva. */
const entries = () => [...networkAudit.list()].reverse();

// ---------------------------------------------------------------------
// La escena: carcasa real + servicios reales sobre el doble.
// ---------------------------------------------------------------------
let server: Server;
let baseUrl = "";
let packHandler: (res: import("node:http").ServerResponse) => void = () => {};
let packsRoot = "";
const realFetch = globalThis.fetch;

const PACK_BYTES = Buffer.from("paquete-de-fixtures-para-el-registro-de-red, bytes verificables");
const sha256Hex = (b: Buffer) => createHash("sha256").update(b).digest("hex");

function packEntry(id: string, over: Partial<PackCatalogEntry> = {}): PackCatalogEntry {
  return {
    id,
    kind: "corpus",
    format: "sqlite-pack",
    label: "Fixture",
    filename: `corpus/${id}.sqlite`,
    sizeBytes: PACK_BYTES.length,
    sha256: sha256Hex(PACK_BYTES),
    sourceUrl: `${baseUrl}/${id}.sqlite`,
    license: "",
    description: "",
    required: false,
    ...over,
  };
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-netlog-"));
  harness.resourcesDir = mkdtempSync(path.join(fixtureBase, "nido-netlog-res-"));
  (process as unknown as { resourcesPath: string }).resourcesPath = harness.resourcesDir;
  mkdirSync(path.join(harness.userData, "assets"), { recursive: true });

  server = createServer((_req, res) => packHandler(res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  packsRoot = mkdtempSync(path.join(fixtureBase, "nido-netlog-packs-"));
  mkdirSync(path.join(packsRoot, "corpus"), { recursive: true });

  bootShell();
  await installServices();
  await sleep(50);
  expect(harness.windows.length).toBeGreaterThan(0);

  const created = await call("nido:vault-create", { password: "sonda-registro-de-red" });
  expect(created.ok).toBe(true);
  setPacksDataDir(packsRoot);
}, 120_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(harness.resourcesDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(packsRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

// ---------------------------------------------------------------------
// B1–B4 · el productor de modelos (gestor con transferencia inyectada)
// ---------------------------------------------------------------------
const MODEL_ID = "qwen3-0.6b-q4km";
const modelEntry = DESKTOP_CATALOG.find((e) => e.id === MODEL_ID)!;

function managerWith(
  impl: (onProgress: (n: number) => void) => Promise<DownloadResult>,
): Promise<ModelManager> {
  const deps: Partial<ModelManagerDeps> = {
    inactivityTimeoutMs: 60_000,
    download: async (_entry, opts) => impl(opts.onProgress),
    discard: async () => {},
    census: async () =>
      new Map([[MODEL_ID, { kind: "installed", bytes: modelEntry.fileBytes, verified: true, source: "scan" } as never]]),
    snapshot: () => ({ totalRamBytes: 16 * 1024 * 1024 * 1024 }),
    rssBytes: () => 500 * 1024 * 1024,
    loadEngine: async () => ({ unload: async () => {}, countTokens: () => 0 }),
  };
  return ModelManager.open(path.join(harness.userData, "models-b"), deps);
}

const okResult = (resumedFrom = 0): DownloadResult => ({
  file: `/models/${MODEL_ID}.gguf`,
  bytes: modelEntry.fileBytes,
  resumedFrom,
  repairedCorruptFinal: false,
});

describe("B · productores del registro de red", () => {
  it("B1 (R) · modelos: una descarga que progresa y acierta asienta start y complete con el destino saneado y los bytes del catálogo y del resultado", async () => {
    useFakeStore();
    const manager = await managerWith(async (onProgress) => {
      onProgress(400);
      return okResult();
    });
    await manager.download(MODEL_ID);
    const list = entries();
    expect(list.map((e) => e.kind)).toEqual(["download_start", "download_complete"]);
    expect(list[0]).toMatchObject({
      endpoint: sanitizeEndpoint(modelEntry.sourceUrl),
      assetId: MODEL_ID,
      bytesExpected: modelEntry.fileBytes,
      bytesReceived: 0,
    });
    expect(list[1]).toMatchObject({ bytesReceived: modelEntry.fileBytes });
  });

  it("B2 (R) · modelos: una descarga que progresa y muere con TypeError asienta start y failed, con el error clasificado y los bytes hasta el corte", async () => {
    useFakeStore();
    const manager = await managerWith(async (onProgress) => {
      onProgress(300);
      throw new TypeError("fetch failed");
    });
    await expect(manager.download(MODEL_ID)).rejects.toBeInstanceOf(TypeError);
    const list = entries();
    expect(list.map((e) => e.kind)).toEqual(["download_start", "download_failed"]);
    expect(list[1].bytesReceived).toBe(300);
    expect(typeof list[1].error).toBe("string");
    expect((list[1].error ?? "").length).toBeGreaterThan(0);
  });

  it("B3 (R) · modelos: la pausada no asienta ni complete ni failed, y al reanudar hay un solo complete", async () => {
    useFakeStore();
    let phase = 0;
    const manager = await managerWith(async (onProgress) => {
      phase += 1;
      if (phase === 1) {
        onProgress(300);
        throw new DownloadPaused(MODEL_ID);
      }
      onProgress(modelEntry.fileBytes);
      return okResult(300);
    });
    await expect(manager.download(MODEL_ID)).rejects.toBeInstanceOf(DownloadPaused);
    expect(entries().map((e) => e.kind)).toEqual(["download_start"]);
    await manager.download(MODEL_ID);
    const kinds = entries().map((e) => e.kind);
    expect(kinds).toEqual(["download_start", "download_start", "download_complete"]);
    expect(kinds.filter((k) => k === "download_complete").length).toBe(1);
  });

  it("B4 (R) · modelos: el complete de una reanudación cobra los bytes totales, no los del tramo", async () => {
    useFakeStore();
    let phase = 0;
    const manager = await managerWith(async (onProgress) => {
      phase += 1;
      if (phase === 1) {
        onProgress(700);
        throw new DownloadPaused(MODEL_ID);
      }
      return okResult(700);
    });
    await expect(manager.download(MODEL_ID)).rejects.toBeInstanceOf(DownloadPaused);
    await manager.download(MODEL_ID);
    const complete = entries().find((e) => e.kind === "download_complete");
    expect(complete?.bytesReceived).toBe(modelEntry.fileBytes);
  });

  it("B5 (R) · paquetes: una descarga contra el servidor local asienta start y complete con su destino y sus bytes", async () => {
    useFakeStore();
    packHandler = (res) => {
      res.writeHead(200, { "Content-Length": PACK_BYTES.length });
      res.end(PACK_BYTES);
    };
    const result = await downloadPack(packEntry("fixture-b5"));
    expect(result.bytes).toBe(PACK_BYTES.length);
    const list = entries();
    expect(list.map((e) => e.kind)).toEqual(["download_start", "download_complete"]);
    const port = baseUrl.split(":").pop();
    expect(list[0].endpoint).toBe(`127.0.0.1:${port}/fixture-b5.sqlite`);
    expect(list[1]).toMatchObject({
      assetId: "fixture-b5",
      bytesExpected: PACK_BYTES.length,
      bytesReceived: PACK_BYTES.length,
    });
  });

  it("B6 (R) · paquetes: un pin que no casa asienta failed con su error y el .part corrupto se borra", async () => {
    useFakeStore();
    packHandler = (res) => {
      res.writeHead(200, { "Content-Length": PACK_BYTES.length });
      res.end(PACK_BYTES);
    };
    const entry = packEntry("fixture-b6", { sha256: sha256Hex(Buffer.from("otros-bytes")) });
    await expect(downloadPack(entry)).rejects.toBeTruthy();
    const list = entries();
    expect(list.map((e) => e.kind)).toEqual(["download_start", "download_failed"]);
    expect((list[1].error ?? "").length).toBeGreaterThan(0);
    expect(existsSync(path.join(packsRoot, "corpus", "fixture-b6.sqlite"))).toBe(false);
    expect(existsSync(path.join(packsRoot, "corpus", "fixture-b6.sqlite.part"))).toBe(false);
  });

  it("B7 (R) · voz por su canal real: el 404 asienta start y failed con la razón del manejador, y los bytes genuinos asientan start y complete con el pin verificado", async () => {
    try {
      useRealStore();
      await networkAudit.clear();
      const entry = ASSET_CATALOG.find((e) => e.id === "silero_vad")!;
      // Pierna del fallo: la red sustituida contesta 404.
      globalThis.fetch = (async () =>
        new Response("no está", { status: 404 })) as typeof fetch;
      const failed = await call("nido:voice-asset-install", { id: "silero_vad" });
      expect(failed.ok).toBe(false);
      expect(failed.reason).toBe("install-failed");
      await networkAudit.flush();
      let list = entries().filter((e) => e.assetId === "silero_vad");
      expect(list.map((e) => e.kind)).toEqual(["download_start", "download_failed"]);
      expect(list[0]).toMatchObject({
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        bytesExpected: entry.archiveBytes,
        bytesReceived: 0,
      });
      expect(list[1].error).toBe("install-failed");
      // Pierna del acierto: la red sustituida sirve los
      // bytes genuinos del activo; el pin casa y la
      // instalación es real.
      // F-14 (auditoría de Claude a PC): el activo genuino
      // vive fuera del repo, en la escena de la casa; la
      // pierna pasa por la puerta de escena declarada.
      if (sceneSkipped("networkLogWiring · B7", [GENUINE_VAD_PATH])) return;
      const genuine = readFileSync(GENUINE_VAD_PATH);
      expect(genuine.length).toBe(entry.archiveBytes);
      globalThis.fetch = (async () =>
        new Response(new Uint8Array(genuine), {
          status: 200,
          headers: { "content-length": String(genuine.length) },
        })) as typeof fetch;
      const done = await call("nido:voice-asset-install", { id: "silero_vad" });
      expect(done.ok).toBe(true);
      await networkAudit.flush();
      list = entries().filter((e) => e.assetId === "silero_vad");
      expect(list.map((e) => e.kind)).toEqual([
        "download_start",
        "download_failed",
        "download_start",
        "download_complete",
      ]);
      expect(list[3]).toMatchObject({
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        bytesExpected: entry.archiveBytes,
        bytesReceived: entry.archiveBytes,
      });
    } finally {
      // El fetch sustituido se restaura siempre: sin el
      // finally, un fallo de esta pierna dejaba la red
      // falsa puesta y las pruebas siguientes heredaban
      // el veneno (la cascada medida por la auditoría).
      globalThis.fetch = realFetch;
    }
  }, 60_000);

  it("B8 (R) · la entrada de la familia de lugares produce su pareja por la misma puerta, con su endpoint", async () => {
    useFakeStore();
    packHandler = (res) => {
      res.writeHead(200, { "Content-Length": PACK_BYTES.length });
      res.end(PACK_BYTES);
    };
    const places = PACK_CATALOG.find((e) => e.id === "places-arizona")!;
    const entry: PackCatalogEntry = {
      ...places,
      sizeBytes: PACK_BYTES.length,
      sha256: sha256Hex(PACK_BYTES),
      sourceUrl: `${baseUrl}/places-arizona.sqlite`,
    };
    await downloadPack(entry);
    const list = entries();
    expect(list.map((e) => e.kind)).toEqual(["download_start", "download_complete"]);
    expect(list[0].assetId).toBe("places-arizona");
    const port = baseUrl.split(":").pop();
    expect(list[0].endpoint).toBe(`127.0.0.1:${port}/places-arizona.sqlite`);
  });

  it("B9 (R) · con el almacén caído (el append rechaza siempre), la descarga de un paquete completa igual", async () => {
    networkAudit._resetForTests({
      append: async () => {
        throw new Error("almacén caído");
      },
      loadBefore: async () => [],
      clear: async () => {},
    });
    packHandler = (res) => {
      res.writeHead(200, { "Content-Length": PACK_BYTES.length });
      res.end(PACK_BYTES);
    };
    const result = await downloadPack(packEntry("fixture-b9"));
    expect(result.bytes).toBe(PACK_BYTES.length);
    await expect(networkAudit.flush()).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------
// B10–B15 · la sesión y el canal del registro
// ---------------------------------------------------------------------
describe("B · la sesión y el canal nido:network-log", () => {
  it("B10 (R) · con la bóveda bloqueada no nace ninguna entrada fantasma: los tres productores contestan su rechazo y el registro queda vacío", async () => {
    useRealStore();
    await networkAudit.clear();
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const model = await call("nido:model-download", { id: MODEL_ID });
    expect(model.ok).toBe(false);
    const pack = await call("nido:pack-install", { id: "places-arizona" });
    expect(pack.ok).toBe(false);
    const voice = await call("nido:voice-asset-install", { id: "silero_vad" });
    expect(voice.ok).toBe(false);
    expect(voice.reason).toBe("locked");
    await networkAudit.flush();
    expect(networkAudit.list()).toEqual([]);
  });

  it("B11 (R) · el canal con la bóveda bloqueada contesta { ok: false, reason: «locked» } y no sirve ninguna fila", async () => {
    // La escena llega bloqueada desde B10.
    const r = await call("nido:network-log");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("locked");
    expect(r.entries).toBeUndefined();
    const un = await call("nido:vault-unlock", { password: "sonda-registro-de-red" });
    expect(un.ok).toBe(true);
    setPacksDataDir(packsRoot);
  });

  it("B12 (R) · el canal con sesión sirve la foto serializada de lo persistido: total entero y filas con su forma", async () => {
    useRealStore();
    await networkAudit.clear();
    // La compuerta de paquetes que el bloqueo de B10 armó
    // la desarma la entrada del canal de instalación con
    // la sesión viva; esta escena siembra por la función,
    // así que la desarma por la misma función que el canal
    // invoca (su cargo propio vive en la batería del
    // bloqueo). La sesión está viva desde B11.
    resumeAllPackDownloads();
    packHandler = (res) => {
      res.writeHead(200, { "Content-Length": PACK_BYTES.length });
      res.end(PACK_BYTES);
    };
    await downloadPack(packEntry("fixture-b12"));
    await networkAudit.flush();
    const r = (await call("nido:network-log")) as {
      ok: boolean;
      total?: number;
      entries?: NetworkAuditEntry[];
    };
    expect(r.ok).toBe(true);
    expect(r.total).toBe(2);
    expect(r.entries?.length).toBe(2);
    expect(r.entries?.[0].kind).toBe("download_complete");
    expect(r.entries?.[1].kind).toBe("download_start");
    expect(typeof r.entries?.[0].ts).toBe("string");
    expect(typeof r.entries?.[0].endpoint).toBe("string");
  });

  it("B13 (R) · la biyección gana exactamente este canal: registrado en el principal, declarado en el preload y tipado en el puente de la vista", () => {
    expect(harness.handlers.has("nido:network-log")).toBe(true);
    const preload = readFileSync(path.join(process.cwd(), "app", "electron", "preload.ts"), "utf8");
    expect(preload).toContain("networkLog: () =>");
    expect(preload).toContain('"nido:network-log"');
    const app = readAppSource();
    expect(app).toContain("networkLog(): Promise<{");
  });

  it("B14 (R) · la foto del canal trae como máximo 30 filas y el total entero", async () => {
    useRealStore();
    await networkAudit.clear();
    for (let i = 0; i < 35; i++) {
      networkAudit.log({
        kind: "download_start",
        endpoint: "huggingface.co/x",
        assetId: `seed-${i}`,
        bytesExpected: 1,
        bytesReceived: 0,
      });
    }
    await networkAudit.flush();
    const r = (await call("nido:network-log")) as {
      ok: boolean;
      total?: number;
      entries?: NetworkAuditEntry[];
    };
    expect(r.ok).toBe(true);
    expect(r.total).toBe(35);
    expect(r.entries?.length).toBe(30);
    expect(r.entries?.[0].assetId).toBe("seed-34");
  });

  it("B15 (R) · el canal nuevo está en QUIET_CHANNELS: su tráfico no se asienta a sí mismo en el registro de actividad", () => {
    const services = readServicesSource();
    const start = services.indexOf("const QUIET_CHANNELS");
    expect(start).toBeGreaterThanOrEqual(0);
    const block = services.slice(start, services.indexOf("];", start));
    expect(block).toContain('"nido:network-log"');
  });
});

// ---------------------------------------------------------------------
// B16–B21 · el cuarto productor: la comprobación de actualizaciones
// ---------------------------------------------------------------------
const updateEvent = () => ({
  sender: harness.windows[0].webContents,
  senderFrame: { url: "nido://app/index.html" },
});

const ymlPath = () => path.join(harness.resourcesDir, "app-update.yml");
const plantSource = () =>
  writeFileSync(ymlPath(), "provider: generic\nurl: https://example.com/nido-updates/\n", "utf8");
const dropSource = () => rmSync(ymlPath(), { force: true });

type UpdateReply = { state: string; version?: string | null; error?: string };

function callUpdate(event: unknown = updateEvent()): Promise<UpdateReply> {
  const fn = harness.handlers.get("nido:check-for-updates");
  if (!fn) throw new Error("sin manejador registrado: nido:check-for-updates");
  return fn(event, undefined) as Promise<UpdateReply>;
}

const updateEntries = () => entries().filter((e) => e.kind === "update_check");

describe("B · el productor de la comprobación de actualizaciones", () => {
  it("B16 (R) · con fuente sembrada, una petición asienta una entrada update_check con el destino saneado y sin error; los contadores cobran 1/1", async () => {
    useRealStore();
    await networkAudit.clear();
    harness.packaged = true;
    plantSource();
    // Dirimen del reempaque (efecto lateral de H-2, 2026-11-28): la
    // escena es una comprobación SIN versión más nueva; el doble lo
    // declara (isUpdateAvailable: false) y la versión servida en la
    // rama «checked» es la de la app, no la del updateInfo.
    harness.updaterImpl = () =>
      Promise.resolve({ isUpdateAvailable: false, updateInfo: { version: "0.2.0" } });
    const before = updaterState();
    const reply = await callUpdate();
    expect(reply.state).toBe("checked");
    expect(reply.version).toBe("0.1.0");
    const after = updaterState();
    expect(after.updateChecksRequested).toBe(before.updateChecksRequested + 1);
    expect(after.updateChecksLaunched).toBe(before.updateChecksLaunched + 1);
    await networkAudit.flush();
    const list = updateEntries();
    expect(list.length).toBe(1);
    expect(list[0].endpoint).toBe("example.com/nido-updates/");
    expect(list[0].error).toBeUndefined();
  });

  it("B17 (R) · sin fuente, el canal contesta no-update-source, launched no se mueve y la entrada nace con destino vacío y sin error", async () => {
    dropSource();
    const before = updaterState();
    const beforeEntries = updateEntries().length;
    const reply = await callUpdate();
    expect(reply.state).toBe("no-update-source");
    const after = updaterState();
    expect(after.updateChecksRequested).toBe(before.updateChecksRequested + 1);
    expect(after.updateChecksLaunched).toBe(before.updateChecksLaunched);
    await networkAudit.flush();
    const list = updateEntries();
    expect(list.length).toBe(beforeEntries + 1);
    expect(list[list.length - 1].endpoint).toBe("");
    expect(list[list.length - 1].error).toBeUndefined();
  });

  it("B18 (R) · con fuente y error, el canal contesta check-failed y la entrada cobra el error del propio canal", async () => {
    plantSource();
    harness.updaterImpl = () => Promise.reject(new Error("net down"));
    const reply = await callUpdate();
    expect(reply.state).toBe("check-failed");
    expect(reply.error).toContain("net down");
    await networkAudit.flush();
    const list = updateEntries();
    expect(list[list.length - 1].endpoint).toBe("example.com/nido-updates/");
    expect(list[list.length - 1].error).toBe(reply.error);
  });

  it("B19 (R) · dos peticiones concurrentes comparten la comprobación en vuelo: launched suma uno y nace una sola entrada", async () => {
    plantSource();
    let release: (v: unknown) => void = () => {};
    harness.updaterImpl = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const before = updaterState();
    const beforeEntries = updateEntries().length;
    const p1 = callUpdate();
    const p2 = callUpdate();
    await sleep(20);
    release({ updateInfo: { version: "0.2.0" } });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.state).toBe("checked");
    expect(r2.state).toBe("checked");
    const after = updaterState();
    expect(after.updateChecksRequested).toBe(before.updateChecksRequested + 2);
    expect(after.updateChecksLaunched).toBe(before.updateChecksLaunched + 1);
    await networkAudit.flush();
    expect(updateEntries().length).toBe(beforeEntries + 1);
  });

  it("B20 (V) · guarda: una invocación de un emisor que no es la ventana de la casa se rechaza sin asentar entrada ni mover requested", async () => {
    const before = updaterState();
    const beforeEntries = updateEntries().length;
    const reply = await callUpdate({
      sender: { isDestroyed: () => false },
      senderFrame: { url: "nido://app/index.html" },
    });
    expect(reply.state).toBe("rejected-sender");
    const after = updaterState();
    expect(after.updateChecksRequested).toBe(before.updateChecksRequested);
    expect(after.updateChecksLaunched).toBe(before.updateChecksLaunched);
    await networkAudit.flush();
    expect(updateEntries().length).toBe(beforeEntries);
  });

  it("B21 (V) · guarda: con el almacén caído, el canal de actualizaciones responde sus tres estados igual", async () => {
    networkAudit._resetForTests({
      append: async () => {
        throw new Error("almacén caído");
      },
      loadBefore: async () => [],
      clear: async () => {},
    });
    plantSource();
    harness.updaterImpl = () => Promise.resolve({ updateInfo: { version: "0.2.0" } });
    expect((await callUpdate()).state).toBe("checked");
    dropSource();
    expect((await callUpdate()).state).toBe("no-update-source");
    plantSource();
    harness.updaterImpl = () => Promise.reject(new Error("net down"));
    expect((await callUpdate()).state).toBe("check-failed");
    dropSource();
    useRealStore();
  });
});
