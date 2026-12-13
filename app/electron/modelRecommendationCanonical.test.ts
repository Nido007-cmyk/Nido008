/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Tanda del rojo de modelos, paso 4 · CM-3: la
 * recomendación de cabecera sale de la foto canónica.
 *
 * El defecto: `recommendation()` compone la escalera
 * con `availableBudgetBytes(machineSnapshot())`, el
 * presupuesto vivo, y juzga el plan del recomendado
 * sobre esa misma foto viva. En un instante ocupado,
 * la línea «usable» de la cabecera pinta un número
 * del momento como propiedad de la máquina y el fit
 * de respaldo es el del cálculo vivo, contra la
 * lección escrita de la propia casa en
 * `src/core/machine.ts` («el recomendado es una
 * propiedad de la máquina, no del instante»). La
 * lista ya es canónica (el chip sale de
 * `canonicalBudgetBytes`); la excepción es solo esta
 * función.
 *
 * Tres casos:
 *
 * 1. La forma en la fuente (contrato estático): el
 *    corte de `recommendation()` compone el
 *    presupuesto con `canonicalBudgetBytes` y juzga
 *    el plan sobre `{ totalRamBytes }`. Es el rojo
 *    determinista del paso: la identidad del caso
 *    siguiente depende de la foto de la máquina que
 *    ejecute, y esta cadena no.
 * 2. La identidad por el canal: por
 *    `nido:models-list`, `recommendation.budgetBytes`
 *    es el presupuesto canónico de su propio
 *    `totalRamBytes`, recomputado desde el payload
 *    con la función del núcleo, y su fit y su
 *    contexto son los del plan canónico del
 *    recomendado, recomputados igual.
 * 3. La escalera no se toca (guarda firmada): el
 *    `modelId` de la recomendación es la tarjeta
 *    marcada `recommended` de la misma respuesta y
 *    es `defaultModelForBudget` del presupuesto
 *    canónico. Nota de ejecución, medida por sonda
 *    contra esta máquina antes de nacer: con el
 *    libre en ~3,0 GiB el presupuesto vivo es
 *    3,04 GiB (recomendado de hoy: el 1.7B) y el
 *    canónico 5,50 GiB (el de la lista: el 4B), así
 *    que en esta foto la guarda nace roja por la
 *    misma divergencia que el paso cura; su
 *    sustancia protectora (tras la cura, cabecera y
 *    lista nombran el mismo modelo, el de la
 *    escalera canónica) es la que se cobra en verde.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
import { DESKTOP_CATALOG, defaultModelForBudget } from "../../src/core/catalog.js";
import { canonicalBudgetBytes } from "../../src/core/machine.js";
import { planDesktopContext } from "../../src/core/ram.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Recommendation = {
  budgetBytes: number;
  modelId: string;
  fit: string;
  contextSize: number | null;
  totalRamBytes: number;
};
type ListReply = {
  ok: boolean;
  models?: { id: string; recommended: boolean }[];
  recommendation?: Recommendation;
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-rojo-recomendacion-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", {
    password: "sonda-rojo-recomendacion",
  });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("tanda del rojo · paso 4 · la recomendación canónica (CM-3)", () => {
  it("1 · la forma en la fuente: recommendation() compone con canonicalBudgetBytes y juzga el plan sobre la foto del total (contrato estático)", () => {
    const src = readServicesSource();
    const start = src.indexOf("function recommendation(");
    expect(start).toBeGreaterThan(-1);
    const end = src.indexOf("\n/**\n * El gestor de modelos", start);
    expect(end).toBeGreaterThan(start);
    const cut = src.slice(start, end);
    expect(cut).toContain("canonicalBudgetBytes(snapshot.totalRamBytes)");
    expect(cut).toContain("planDesktopContext(entry, { totalRamBytes: snapshot.totalRamBytes })");
    expect(cut).not.toContain("availableBudgetBytes(snapshot)");
  });

  it("2 · la identidad por el canal: el presupuesto, el fit y el contexto de la recomendación son los canónicos, recomputados desde el payload", async () => {
    const reply = await call<ListReply>("nido:models-list");
    expect(reply.ok).toBe(true);
    const rec = reply.recommendation!;
    expect(rec.budgetBytes).toBe(canonicalBudgetBytes(rec.totalRamBytes));
    const entry = DESKTOP_CATALOG.find((e) => e.id === rec.modelId)!;
    const plan = planDesktopContext(entry, { totalRamBytes: rec.totalRamBytes })!;
    expect(rec.fit).toBe(plan.fit);
    expect(rec.contextSize).toBe(plan.contextSize);
  }, 60_000);

  it("3 · la escalera no se toca: el recomendado de la cabecera es la tarjeta marcada de la misma respuesta y el defaultModelForBudget del presupuesto canónico", async () => {
    const reply = await call<ListReply>("nido:models-list");
    const rec = reply.recommendation!;
    const marked = reply.models!.find((m) => m.recommended);
    expect(marked).toBeTruthy();
    expect(rec.modelId).toBe(marked!.id);
    expect(rec.modelId).toBe(
      defaultModelForBudget(canonicalBudgetBytes(rec.totalRamBytes)).id,
    );
  }, 60_000);
});
