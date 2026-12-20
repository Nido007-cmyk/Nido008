/**
 * documentsImportSurface.test.ts — H-P7 (PREP-HUECOS
 * §15.2): el fichero que no se puede medir al importar.
 *
 * El mundo feliz: importar una ruta real crea su colección
 * y la lista la enseña. El hueco: si stat muere sobre la
 * ruta, hoy el fichero entra en la tanda con size: null y
 * la importación puede morir después sin razón visible, o
 * entrar como un fichero sin tamaño. La cura del canal: el
 * fichero que no se puede medir no entra en la tanda; la
 * respuesta lo marca como ilegible (unreadable, con su
 * nombre) y, si ninguno se puede medir, la respuesta es
 * {ok: false, reason: "unreadable"}.
 *
 * Inyección: vi.mock de node:fs/promises con
 * importOriginal y stat saboteada solo para las rutas
 * nombradas por el mundo; el caso de fallo afirma que el
 * doble fue llamado. El fichero saboteado EXISTE y se
 * podría leer: lo que muere es solo su medición, que es
 * el fallo del papel.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const fx = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  statFail: new Set<string>(),
  statCalls: 0,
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

vi.mock("node:fs/promises", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("node:fs/promises");
  return {
    ...real,
    stat: async (p: Parameters<typeof real.stat>[0]) => {
      if (typeof p === "string" && fx.statFail.has(p)) {
        fx.statCalls += 1;
        throw new Error("sonda H-P7: stat muere sobre la ruta");
      }
      return real.stat(p);
    },
  };
});

import { installServices } from "./services.ts";

const PASSWORD = "sonda-hp7-documentos";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type ImportReply = { ok: boolean; reason?: string; name?: string; unreadable?: string[] };
type ListReply = { ok: boolean; rows?: { name: string }[] };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = fx.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

let docsDir = "";
let bueno = "";
let medible = "";
let ilegible = "";

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  fx.userData = mkdtempSync(path.join(fixtureBase, "nido-hp7-documentos-"));
  docsDir = mkdtempSync(path.join(fixtureBase, "nido-hp7-docs-"));
  bueno = path.join(docsDir, "bueno-hp7.txt");
  medible = path.join(docsDir, "medible-hp7.txt");
  ilegible = path.join(docsDir, "ilegible-hp7.txt");
  writeFileSync(bueno, "La sopa de la casa lleva tres litros de agua. ".repeat(6));
  writeFileSync(medible, "El horario del taller es de nueve a seis. ".repeat(6));
  writeFileSync(ilegible, "La receta del pan lleva harina, agua y sal. ".repeat(6));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(fx.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(docsDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-P7 · la importación de documentos con stat caído", () => {
  it("mundo feliz: la ruta real importa y la lista enseña su colección, sin ilegibles", async () => {
    const res = await call<ImportReply>("nido:documents-import", { paths: [bueno] });
    expect(res.ok).toBe(true);
    expect(res.unreadable ?? []).toEqual([]);
    const list = await call<ListReply>("nido:documents-list");
    expect((list.rows ?? []).map((c) => c.name)).toContain("bueno-hp7");
  }, 120_000);

  it("cierre: stat muere sobre la única ruta y la respuesta la marca ilegible, sin crear colección", async () => {
    fx.statFail.add(ilegible);
    const callsBefore = fx.statCalls;
    let res: ImportReply;
    try {
      res = await call<ImportReply>("nido:documents-import", { paths: [ilegible] });
    } finally {
      fx.statFail.delete(ilegible);
    }
    expect(fx.statCalls).toBeGreaterThan(callsBefore);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("unreadable");
    const list = await call<ListReply>("nido:documents-list");
    expect((list.rows ?? []).map((c) => c.name)).not.toContain("ilegible-hp7");
  }, 120_000);

  it("cierre en tanda: el medible entra y el ilegible viaja nombrado en la respuesta", async () => {
    fx.statFail.add(ilegible);
    let res: ImportReply;
    try {
      res = await call<ImportReply>("nido:documents-import", { paths: [medible, ilegible] });
    } finally {
      fx.statFail.delete(ilegible);
    }
    expect(res.ok).toBe(true);
    expect(res.unreadable).toEqual(["ilegible-hp7.txt"]);
    const list = await call<ListReply>("nido:documents-list");
    const names = (list.rows ?? []).map((c) => c.name);
    expect(names).toContain("medible-hp7");
    expect(names).not.toContain("ilegible-hp7");
  }, 120_000);
});
