/**
 * researchExportSurface.test.ts — H-P7 (PREP-HUECOS
 * §15.3): el fallo de lectura de la exportación de
 * informes.
 *
 * El mundo feliz: con un informe sembrado, la exportación
 * escribe el .md en Descargas y responde {ok: true,
 * delivered}; con un id inexistente y el almacén sano,
 * {ok: false, reason: "not-found"}. El cierre: si
 * getResearchReport muere, hoy el .catch lo convierte en
 * null y la respuesta es el MISMO "not-found": un informe
 * que existe se lee como si no existiera. La razón del
 * fallo de lectura tiene que ser otra: "read-failed".
 *
 * Inyección: vi.mock de src/services/researchReports.js
 * con importOriginal y getResearchReport saboteada por
 * mundo; el caso de fallo afirma que el doble fue llamado.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const fx = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  failGet: false,
  getCalls: 0,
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

vi.mock("../../src/services/researchReports.js", async (importOriginal) => {
  const real = (await importOriginal()) as typeof import("../../src/services/researchReports.js");
  return {
    ...real,
    getResearchReport: async (id: string) => {
      fx.getCalls += 1;
      if (fx.failGet) throw new Error("sonda H-P7: getResearchReport muere");
      return real.getResearchReport(id);
    },
  };
});

import { installServices } from "./services.ts";
import { saveResearchReport } from "../../src/services/researchReports.js";
import type { ResearchReceipt } from "../../src/services/researchReport.js";

const PASSWORD = "sonda-hp7-informes";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

const RECEIPT: ResearchReceipt = {
  claims: [
    {
      claim: "The arcade kept the slope.",
      citations: [{ n: 1, chunkId: "aq", docId: "doc-aq", title: "Aqueducts" }],
    },
  ],
  run: {
    model: "qwen3-4b-instruct-2507-q4km",
    priorModels: [],
    style: "completo",
    stages: [{ stage: "decompose", ms: 10, tokens: 5 }],
    totalMs: 100,
    totalTokens: 42,
    rateTokPerSec: 1.8,
    passes: [],
    finalJudge: { kept: 1, removed: 0 },
    judgeMs: 3,
    fragmentsConsulted: 1,
    contrast: null,
    gapRoundUsed: false,
    gapsDeclared: [],
  },
};

type ExportReply = { ok: boolean; reason?: string; delivered?: string };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = fx.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

let reportId = "";

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  fx.userData = mkdtempSync(path.join(fixtureBase, "nido-hp7-informes-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
  const saved = await saveResearchReport({
    query: "¿Cómo cruzaban los valles los acueductos?",
    style: "completo",
    completoText: "The arcade kept the slope [1].",
    receipt: RECEIPT,
    lang: "es",
  });
  reportId = saved.id;
}, 120_000);

afterAll(() => {
  rmSync(fx.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-P7 · la exportación de informes con fallo de lectura", () => {
  it("mundo feliz: el informe sembrado se exporta a Descargas y el id inexistente es not-found", async () => {
    const res = await call<ExportReply>("nido:research-report-export", { id: reportId });
    expect(res.ok).toBe(true);
    expect(res.delivered).toBeDefined();
    const file = path.join(fx.userData, res.delivered!);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("The arcade kept the slope");
    expect(await call<ExportReply>("nido:research-report-export", { id: "no-existe" })).toEqual({
      ok: false,
      reason: "not-found",
    });
  }, 60_000);

  it("cierre: getResearchReport muere y la razón es read-failed, no not-found", async () => {
    const before = fx.getCalls;
    fx.failGet = true;
    let res: ExportReply;
    try {
      res = await call<ExportReply>("nido:research-report-export", { id: reportId });
    } finally {
      fx.failGet = false;
    }
    expect(fx.getCalls).toBeGreaterThan(before);
    expect(res).toEqual({ ok: false, reason: "read-failed" });
  }, 60_000);
});
