/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería del cableado del plan re-estimado (cura 1 de
 * la caza post-E12, ronda 8, con las cadenas de las curas
 * 6 y 7 que viven en la misma superficie): el panel del
 * plan enseña la cobertura y el coste del plan EDITADO, no
 * del que nació, y las cifras las calcula el núcleo por su
 * canal nuevo tras cada gesto discreto de edición.
 *
 * Las dos orillas de la casa:
 * - El principal, por el canal real con el doble de
 *   Electron: quitar re-estima (el término que solo la
 *   última cubría pasa a los huecos y la estimación baja
 *   en exactamente una pasada), añadir re-estima (la
 *   estimación crece en dos pasadas y la cobertura gana
 *   el término), y sin editar el canal devuelve la
 *   cobertura y la estimación del propio plan, cifra a
 *   cifra.
 * - La fuente, donde la cadena vive en el renderizador:
 *   el techo del panel contra plan.budget.planMax con su
 *   línea researchPlanMax y el onRun que envía la
 *   cobertura del estado (cura 1); la puerta que
 *   recalcula planGaps con planCoverage y la corrida que
 *   lo siembra primero (cura 6); y el recibo de la
 *   superficie que pinta el contraste con sus dos claves
 *   (cura 7).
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

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import {
  currentRateForEstimate,
  estimatePlanCost,
  planCoverage,
} from "../../src/services/researchPlan.js";
import { RESEARCH_BUDGETS, type ResearchBudget } from "../../src/services/researchBudgets.js";
import { readAppSource } from "../src/App/appSource.testkit.js";

const event = { sender: {}, senderFrame: { url: "nido://app/index.html" } };

type Reply = {
  ok: boolean;
  reason?: string;
  coverage?: { covered: string[]; gaps: string[] };
  estimatedTokens?: number;
  estimatedSeconds?: number;
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

const QUERY = "How did Roman aqueducts carry water across valleys?";
const BUDGET: ResearchBudget = RESEARCH_BUDGETS["16"];
// Seis subpreguntas que entre todas cubren los seis
// términos de la pregunta; la última es la única que
// cubre «valleys».
const SIX = [
  "How did Roman builders plan them?",
  "What did the aqueducts carry?",
  "How much water moved each day?",
  "How did channels get across?",
  "Why was the water kept so high?",
  "Which valleys did they span?",
];
const FIVE = SIX.slice(0, 5);
const SEVEN = [...FIVE, SIX[5], "How deep was the channel at its tallest?"];

const appSrc = () => readAppSource();
const pipelineSrc = () =>
  readFileSync(path.join(process.cwd(), "src", "turn", "turnPipeline.ts"), "utf8");
const orchestratorSrc = () =>
  readFileSync(path.join(process.cwd(), "src", "services", "orchestrator.ts"), "utf8");
const locale = (lang: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8")) as {
    pcSurface: Record<string, string>;
  };

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-research-plan-"));
  await installServices();
  const created = await call("nido:vault-create", { password: "sonda-plan-reestimado" });
  expect(created.ok).toBe(true);
}, 60_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("cura 1 · el canal de re-estimación, por la vía real", () => {
  it("quitar re-estima: el término que solo la última cubría pasa a los huecos y la estimación baja en exactamente una pasada", async () => {
    const before = await call("nido:research-plan-reestimate", {
      query: QUERY,
      subQuestions: SIX,
      budget: BUDGET,
    });
    expect(before.ok).toBe(true);
    const after = await call("nido:research-plan-reestimate", {
      query: QUERY,
      subQuestions: FIVE,
      budget: BUDGET,
    });
    expect(after.ok).toBe(true);
    expect(after.coverage?.gaps).toContain("valleys");
    expect(before.coverage?.gaps).not.toContain("valleys");
    expect((before.estimatedTokens ?? 0) - (after.estimatedTokens ?? 0)).toBe(BUDGET.subAnswerTokens);
  });

  it("añadir re-estima: la estimación crece en dos pasadas y la cobertura gana el término", async () => {
    const before = await call("nido:research-plan-reestimate", {
      query: QUERY,
      subQuestions: FIVE,
      budget: BUDGET,
    });
    const after = await call("nido:research-plan-reestimate", {
      query: QUERY,
      subQuestions: SEVEN,
      budget: BUDGET,
    });
    expect(after.ok).toBe(true);
    expect((after.estimatedTokens ?? 0) - (before.estimatedTokens ?? 0)).toBe(2 * BUDGET.subAnswerTokens);
    expect(after.coverage?.covered).toContain("valleys");
    expect(after.coverage?.gaps).toEqual([]);
  });

  it("guarda: sin editar, el canal devuelve la cobertura y la estimación del propio plan, cifra a cifra", async () => {
    const r = await call("nido:research-plan-reestimate", {
      query: QUERY,
      subQuestions: SIX,
      budget: BUDGET,
    });
    expect(r.ok).toBe(true);
    expect(r.coverage).toEqual(planCoverage(QUERY, SIX));
    const expected = estimatePlanCost(BUDGET, SIX.length, currentRateForEstimate(BUDGET, null));
    expect(r.estimatedTokens).toBe(expected.tokens);
    expect(r.estimatedSeconds).toBe(expected.seconds);
  });
});

describe("cura 1 · la cadena del techo y de la re-estimación, en la fuente", () => {
  it("el panel deshabilita el añadir contra plan.budget.planMax, enseña researchPlanMax al llegar y onRun envía la cobertura del estado", () => {
    const src = appSrc();
    const start = src.indexOf("interface ResearchPlanData");
    const typeBlock = src.slice(start, src.indexOf("type ResearchStyleId", start));
    expect(typeBlock).toContain("budget");
    expect(typeBlock).toContain("planMax");
    const panelStart = src.indexOf("function ResearchPlanPanel");
    const panel = src.slice(panelStart, src.indexOf("function LibraryView", panelStart));
    expect(panel).toContain("researchPlanReestimate");
    expect(panel).toContain("plan.budget.planMax");
    expect(panel).toContain("researchPlanMax");
    expect(panel).toContain("subQuestions: items");
    expect(panel).toContain("coverage");
  });
});

describe("cura 6 · la cadena de los huecos del plan, en la fuente", () => {
  it("guarda: la puerta recalcula planGaps con planCoverage sobre la lista del payload y la corrida lo siembra primero en su conjunto", () => {
    expect(pipelineSrc()).toContain("planCoverage(query, input.researchPlan.subQuestions)");
    expect(orchestratorSrc()).toContain("plan?.planGaps ?? []), ...fromStates, ...fromContrast");
  });
});

describe("cura 7 · la cadena del contraste en el recibo de la superficie, en la fuente", () => {
  it("el bloque del recibo pinta run.contrast con las dos claves nuevas, la de fallo cuando failed, y las claves existen ×3 con sus marcadores", () => {
    const src = appSrc();
    const start = src.indexOf("research-run-receipt");
    const block = src.slice(start, src.indexOf("research-export", start));
    expect(block).toContain("researchReceiptContrast");
    expect(block).toContain("researchReceiptContrastFailed");
    expect(block).toContain("run.contrast");
    for (const lang of ["en", "es", "pt"]) {
      const surface = locale(lang).pcSurface;
      expect(surface.researchReceiptContrast, lang).toContain("{{conflicts}}");
      expect(surface.researchReceiptContrast, lang).toContain("{{duplicates}}");
      expect(surface.researchReceiptContrast, lang).toContain("{{gaps}}");
      expect(surface.researchReceiptContrastFailed, lang).toBeTruthy();
    }
  });
});
