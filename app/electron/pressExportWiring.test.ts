/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Press · Pieza 2: la construcción en el principal
 * (`nido:export-pdf`, el campo `pressFace` de las
 * preferencias y el método del puente). El arnés de la
 * casa (doble de Electron con `ipcMain.handle` capturado,
 * bóveda real en temporal) extendido con las dos piezas
 * que esta superficie toca: el diálogo de guardar y la
 * ventana fuera de pantalla de la construcción, ambas
 * falsas y con registro (el orden construcción → diálogo
 * se cobra sobre ese registro). La escena es una sola y
 * en orden.
 *
 * Gobierno: estudios/PREP-SUPERFICIE-PRESS.md §8
 * (nacimiento firmado: 13R/2V).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const world = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  log: [] as string[],
  windows: [] as { loadedHtml: string; closed: boolean }[],
  pdfMode: "ok" as "ok" | "fail" | "hold",
  pdfEntered: false,
  pendingPdf: null as Deferred<Buffer> | null,
  dialogMode: "save" as "save" | "cancel" | "hold",
  dialogPath: "",
  dialogCalls: 0,
  pendingDialog: null as Deferred<{ canceled: boolean; filePath?: string }> | null,
}));

vi.mock("electron", () => {
  class FakeWindow {
    loadedHtml = "";
    closed = false;
    webContents: unknown;
    options: unknown;
    beforeRequest: ((d: { url: string }, cb: (r: { cancel: boolean }) => void) => void) | null = null;
    constructor(options?: unknown) {
      const self = this;
      this.options = options;
      this.webContents = {
        // Auditoría 2026-12-15 (PS8): la sesión propia de imprimir
        // con su filtro de peticiones.
        session: {
          webRequest: {
            onBeforeRequest: (fn: FakeWindow["beforeRequest"]) => {
              self.beforeRequest = fn;
            },
          },
        },
        setWindowOpenHandler: () => undefined,
        on: () => undefined,
        send: () => undefined,
        printToPDF: async () => {
          world.log.push("pdf");
          world.pdfEntered = true;
          if (world.pdfMode === "fail") throw new Error("construcción rota");
          if (world.pdfMode === "hold") {
            world.pendingPdf = deferred<Buffer>();
            return world.pendingPdf.promise;
          }
          return Buffer.from("%PDF-1.4\n% banco de Press\n");
        },
      };
      world.windows.push(self);
    }
    loadURL(url: string) {
      this.loadedHtml = decodeURIComponent(url.slice(url.indexOf(",") + 1));
      return Promise.resolve();
    }
    isDestroyed() {
      return false;
    }
    close() {
      this.closed = true;
    }
    static fromWebContents() {
      // La ventana del remitente que la guarda de origen
      // (senderOk) exige: válida y no destruida. El
      // diálogo falso ignora el padre que se le pasa.
      return { isDestroyed: () => false, webContents: { send: () => undefined } };
    }
    static getAllWindows() {
      return [];
    }
  }
  return {
    app: {
      getPath: (_name: string) => world.userData,
      getAppPath: () => world.userData,
      getVersion: () => "0.1.0",
      getLocale: () => "es",
      on: () => undefined,
    },
    BrowserWindow: FakeWindow,
    ipcMain: {
      handle: (channel: string, fn: unknown) => {
        world.handlers.set(channel, fn as never);
      },
      on: (channel: string, fn: unknown) => {
        world.listeners.set(channel, fn as never);
      },
    },
    dialog: {
      showSaveDialog: async () => {
        world.log.push("dialogo");
        world.dialogCalls++;
        if (world.dialogMode === "hold") {
          world.pendingDialog = deferred();
          return world.pendingDialog.promise;
        }
        if (world.dialogMode === "cancel") return { canceled: true };
        return { canceled: false, filePath: world.dialogPath };
      },
    },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
    clipboard: { writeText: () => undefined },
    shell: { openExternal: async () => undefined },
  };
});

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { WIPE_CENSUS } from "../../src/security/vaultWipe.ts";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = {
  ok: boolean;
  reason?: string;
  path?: string | null;
  prefs?: { pressFace?: string };
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = world.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

async function bootPressFace(): Promise<string | undefined> {
  const boot = (await call("nido:bootstrap")) as unknown as {
    prefs?: { pressFace?: string };
  };
  return boot.prefs?.pressFace;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > 30_000) throw new Error(`espera agotada: ${label}`);
    await sleep(60);
  }
}

const PASSWORD = "sonda-press";
const exportTmp = () => path.join(world.userData, "export-tmp");
const drafts = () =>
  existsSync(exportTmp())
    ? readdirSync(exportTmp()).filter((n) => /^draft-.*\.pdf$/.test(n))
    : [];

const VALID = {
  title: "Cómo se forma el clima",
  messages: [
    { role: "user", text: "¿Cómo se forma el clima de un valle?" },
    { role: "assistant", text: "El clima de un valle lo decide la conversación entre la altura y los vientos." },
  ],
  face: "serif",
  lang: "es",
};

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  world.userData = mkdtempSync(path.join(fixtureBase, "nido-press-"));
  // La semilla de la cara fuera del trío: el saneador de
  // la carga la deja caer al defecto serif (caso 2).
  writeFileSync(
    path.join(world.userData, "nido-prefs.json"),
    JSON.stringify({ theme: "daylight", lang: "es", pressFace: "gothic" }),
  );
  await installServices();
}, 120_000);

afterAll(() => {
  rmSync(world.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("Press · la construcción en el principal", () => {
  it("1 · sin sesión se niega con locked y no se construye nada (R)", async () => {
    const r = await call("nido:export-pdf", VALID);
    expect(r).toEqual({ ok: false, reason: "locked" });
    expect(world.windows).toHaveLength(0);
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
  }, 120_000);

  it("2 · una cara fuera del trío cae al defecto serif al cargar las preferencias (R)", async () => {
    expect(await bootPressFace()).toBe("serif");
  });

  it("3 · argumentos malos dan bad-args y no se construye nada (R)", async () => {
    const before = world.windows.length;
    expect(await call("nido:export-pdf", { ...VALID, title: "" })).toEqual({
      ok: false,
      reason: "bad-args",
    });
    expect(await call("nido:export-pdf", { ...VALID, messages: "no-es-lista" })).toEqual({
      ok: false,
      reason: "bad-args",
    });
    expect(await call("nido:export-pdf", { ...VALID, face: "gothic" })).toEqual({
      ok: false,
      reason: "bad-args",
    });
    expect(world.windows).toHaveLength(before);
  });

  it("4 · la segunda construcción en vuelo da busy y la siguiente entra al terminar (R)", async () => {
    world.pdfMode = "hold";
    world.pdfEntered = false;
    world.dialogMode = "save";
    world.dialogPath = path.join(world.userData, "busy.pdf");
    const p1 = call("nido:export-pdf", VALID);
    await waitFor(() => world.pdfEntered, "la primera construcción entra");
    expect(await call("nido:export-pdf", VALID)).toEqual({ ok: false, reason: "busy" });
    world.pendingPdf!.resolve(Buffer.from("%PDF-1.4\n% ocupado\n"));
    expect((await p1).ok).toBe(true);
    world.pdfMode = "ok";
    const r3 = await call("nido:export-pdf", VALID);
    expect(r3.ok).toBe(true);
  }, 120_000);

  it("5 · dos construcciones dejan dos borradores draft-*.pdf distintos (R)", async () => {
    world.dialogMode = "hold";
    const p1 = call("nido:export-pdf", VALID);
    await waitFor(() => drafts().length === 1, "el primer borrador existe");
    const name1 = drafts()[0];
    world.pendingDialog!.resolve({
      canceled: false,
      filePath: path.join(world.userData, "uno.pdf"),
    });
    expect((await p1).ok).toBe(true);
    expect(drafts()).toEqual([]);
    const p2 = call("nido:export-pdf", VALID);
    await waitFor(() => drafts().length === 1, "el segundo borrador existe");
    const name2 = drafts()[0];
    expect(name2).not.toBe(name1);
    expect(name1).toMatch(/^draft-.+\.pdf$/);
    expect(name2).toMatch(/^draft-.+\.pdf$/);
    world.pendingDialog!.resolve({ canceled: true });
    expect((await p2).ok).toBe(true);
    expect(drafts()).toEqual([]);
    world.dialogMode = "save";
  }, 120_000);

  it("6 · el diálogo se abre solo tras construir (R)", async () => {
    world.log.length = 0;
    world.dialogPath = path.join(world.userData, "orden.pdf");
    const r = await call("nido:export-pdf", VALID);
    expect(r.ok).toBe(true);
    const pdfAt = world.log.indexOf("pdf");
    const dialogAt = world.log.indexOf("dialogo");
    expect(pdfAt).toBeGreaterThanOrEqual(0);
    expect(dialogAt).toBeGreaterThan(pdfAt);
  }, 120_000);

  it("7 · el éxito deja en el destino los bytes construidos y ningún borrador (R)", async () => {
    const dest = path.join(world.userData, "destino.pdf");
    world.dialogPath = dest;
    const r = await call("nido:export-pdf", VALID);
    expect(r).toEqual({ ok: true, path: dest });
    const bytes = readFileSync(dest);
    expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
    expect(drafts()).toEqual([]);
  }, 120_000);

  it("8 · cancelar no escribe nada y no deja borrador (R)", async () => {
    world.dialogMode = "cancel";
    const r = await call("nido:export-pdf", VALID);
    expect(r).toEqual({ ok: true, path: null });
    expect(drafts()).toEqual([]);
    world.dialogMode = "save";
  }, 120_000);

  it("9 · el fallo de construcción devuelve build-failed, sin destino y sin borrador (R)", async () => {
    world.pdfMode = "fail";
    const dialogCallsBefore = world.dialogCalls;
    const r = await call("nido:export-pdf", VALID);
    expect(r).toEqual({ ok: false, reason: "build-failed" });
    expect(world.dialogCalls).toBe(dialogCallsBefore);
    expect(drafts()).toEqual([]);
    world.pdfMode = "ok";
  }, 120_000);

  it("10 · la cara de la carga es la cara del documento compuesto (R)", async () => {
    world.dialogMode = "cancel";
    const before = world.windows.length;
    const r = await call("nido:export-pdf", { ...VALID, face: "mono" });
    expect(r.ok).toBe(true);
    expect(world.windows.length).toBe(before + 1);
    expect(world.windows[before].loadedHtml).toContain("monospace");
    world.dialogMode = "save";
  }, 120_000);

  it("11 · la ventana de construcción se cierra en éxito y en fallo (R)", async () => {
    const before = world.windows.length;
    world.dialogPath = path.join(world.userData, "cierre.pdf");
    expect((await call("nido:export-pdf", VALID)).ok).toBe(true);
    world.pdfMode = "fail";
    expect((await call("nido:export-pdf", VALID)).ok).toBe(false);
    world.pdfMode = "ok";
    expect(world.windows[before].closed).toBe(true);
    expect(world.windows[before + 1].closed).toBe(true);
  }, 120_000);

  it("11b · auditoría 2026-12-15 (PS8): la ventana de imprimir no ejecuta JavaScript y no sale a la red (R)", async () => {
    world.dialogMode = "cancel";
    const before = world.windows.length;
    expect((await call("nido:export-pdf", VALID)).ok).toBe(true);
    world.dialogMode = "save";
    const win = world.windows[before] as unknown as {
      options: { webPreferences: Record<string, unknown> };
      beforeRequest: ((d: { url: string }, cb: (r: { cancel: boolean }) => void) => void) | null;
    };
    expect(win.options.webPreferences.javascript).toBe(false);
    expect(win.options.webPreferences.sandbox).toBe(true);
    expect(String(win.options.webPreferences.partition)).not.toMatch(/^persist:/);
    const verdict = (url: string) => {
      let cancel: boolean | null = null;
      win.beforeRequest?.({ url }, (r) => (cancel = r.cancel));
      return cancel;
    };
    expect(verdict("https://ajeno.example/imagen.png")).toBe(true);
    expect(verdict("http://192.168.1.2/x.css")).toBe(true);
    expect(verdict("file:///etc/passwd")).toBe(true);
    expect(verdict("data:text/html;charset=utf-8,hola")).toBe(false);
  }, 120_000);

  it("12 · la conversación de origen queda byte a byte igual tras construir (R)", async () => {
    const args = {
      title: "Con fuentes",
      messages: [
        { role: "user", text: "¿Y el dato [1]?" },
        {
          role: "assistant",
          text: "El dato es este [1].",
          sources: ["La fuente del dato"],
        },
      ],
      face: "serif",
      lang: "es",
    };
    const snapshot = JSON.stringify(args);
    world.dialogMode = "cancel";
    expect((await call("nido:export-pdf", args)).ok).toBe(true);
    world.dialogMode = "save";
    expect(JSON.stringify(args)).toBe(snapshot);
  }, 120_000);

  it("13 · prefsSet con una cara válida la guarda y el arranque la sirve (R)", async () => {
    const r = await call("nido:prefs-set", { patch: { pressFace: "mono" } });
    expect(r.ok).toBe(true);
    expect(await bootPressFace()).toBe("mono");
  });

  it("14 · un borrador huérfano en export-tmp lo recoge la barrida de bordes (V)", async () => {
    mkdirSync(exportTmp(), { recursive: true });
    const orphan = path.join(exportTmp(), "draft-huerfano.pdf");
    writeFileSync(orphan, "%PDF-huerfano");
    expect(existsSync(orphan)).toBe(true);
    expect((await call("nido:vault-lock")).ok).toBe(true);
    expect((await call("nido:vault-unlock", { password: PASSWORD })).ok).toBe(true);
    expect(existsSync(orphan)).toBe(false);
  }, 120_000);

  it("15 · export-tmp sigue en la lista del borrado de la bóveda (V)", () => {
    expect(WIPE_CENSUS).toContain("export-tmp");
  });
});
