/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte del lote 0.1.133 del móvil a PC (auditoría de
 * Claude a PC, hallazgo F-12; verificación de la casa):
 * por la vía del modelo, create_reminder en PC no
 * declaraba el parámetro `repeat` en el manifiesto ni
 * normalizaba su valor: la repetición pedida al modelo no
 * podía ni pedirse, y lo que el modelo emitiera fuera de
 * los cuatro valores exactos no tenía dirimen. La forma
 * del móvil: el esquema declara el parámetro y el handler
 * normaliza con normalizeReminderRepeat — lo que dice que
 * NO se repite guarda un aviso único, el sinónimo natural
 * guarda su ritmo, y lo ininteligible guarda SIN
 * repetición y la respuesta lo dice. El recordatorio no
 * se pierde por el repeat.
 *
 * Contra el almacén real de PC, con el arnés de base
 * cifrada de la batería de persistencia (directorio
 * temporal y DEK de prueba, módulos por encarnación).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { LOCAL_TOOLS } from "./manifest.js";

type Store = typeof import("../memory/memoryStore.js");
type Handlers = typeof import("./handlers.js");
type Dbm = typeof import("../../security/databaseManager.js");
type AppStore = typeof import("../../security/appStore.js");

let dir: string;
const KEY = randomBytes(32);
let store: Store;
let handlers: Handlers;
let dbm: Dbm;
let appStore: AppStore;

async function encarnacion(): Promise<void> {
  vi.resetModules();
  appStore = await import("../../security/appStore.js");
  dbm = await import("../../security/databaseManager.js");
  appStore.setAppStoreDir(dir);
  appStore.setAppStoreDekProvider(() => Buffer.from(KEY));
  store = await import("../memory/memoryStore.js");
  handlers = await import("./handlers.js");
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "nido-f12-"));
  await encarnacion();
  handlers.setHandlerLangForTest("es");
});

afterEach(async () => {
  handlers.setHandlerLangForTest(null);
  await dbm.closeDatabase();
  appStore.setAppStoreDekProvider(null);
  appStore.setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const future = () => new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
const crear = (args: Record<string, unknown>) =>
  handlers.buildToolHandlers({ requestConfirm: async () => true })["create_reminder"](args);

describe("F-12 · el manifiesto declara el parámetro repeat", () => {
  it("create_reminder lleva repeat en su esquema", () => {
    const tool = LOCAL_TOOLS.find((t) => t.name === "create_reminder");
    expect(tool).toBeDefined();
    expect(tool?.parameters.repeat).toBeDefined();
  });
});

describe("F-12 · normalizeReminderRepeat dirime lo que el modelo emite", () => {
  it("sinónimos, negaciones e ininteligible, en las tres lenguas", async () => {
    const rr = await import("../memory/reminderRepeat.js");
    const norm = (rr as Record<string, unknown>)["normalizeReminderRepeat"] as
      | ((raw: string) => unknown)
      | undefined;
    expect(typeof norm).toBe("function");
    if (!norm) return;
    expect(norm("day")).toEqual({ kind: "repeat", repeat: "day" });
    expect(norm("DAILY")).toEqual({ kind: "repeat", repeat: "day" });
    expect(norm("every day")).toEqual({ kind: "repeat", repeat: "day" });
    expect(norm("cada día")).toEqual({ kind: "repeat", repeat: "day" });
    expect(norm("cada semana")).toEqual({ kind: "repeat", repeat: "week" });
    expect(norm("semanalmente")).toEqual({ kind: "repeat", repeat: "week" });
    expect(norm("todo mês")).toEqual({ kind: "repeat", repeat: "month" });
    expect(norm("cada año")).toEqual({ kind: "repeat", repeat: "year" });
    expect(norm("none")).toEqual({ kind: "none" });
    expect(norm("once")).toEqual({ kind: "none" });
    expect(norm("nunca")).toEqual({ kind: "none" });
    expect(norm("nenhuma")).toEqual({ kind: "none" });
    expect(norm("")).toEqual({ kind: "none" });
    expect(norm("fortnightly")).toEqual({ kind: "invalid" });
  });
});

describe("F-12 · el handler guarda siempre y aplica el ritmo dirimido", () => {
  it.each([
    ["none", "el modelo dice que no se repite"],
    ["null", "el modelo dice que no se repite"],
    ["no", "el modelo dice que no se repite"],
    ["once", "el modelo dice que no se repite"],
  ])("repeat «%s» (%s): se guarda como aviso único", async (value) => {
    const out = await crear({ text: `aviso ${value}`, at: future(), repeat: value });
    expect(String(out)).toContain("guardado");
    const all = await store.listReminders(50);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });

  it.each([
    ["daily", "day"],
    ["weekly", "week"],
    ["every day", "day"],
    ["cada semana", "week"],
    ["semanalmente", "week"],
    ["todo mês", "month"],
  ])("repeat «%s»: se normaliza a «%s» y se guarda repitiendo", async (value, expected) => {
    const out = await crear({ text: `aviso ${value}`, at: future(), repeat: value });
    expect(String(out)).toContain("guardado");
    const all = await store.listReminders(50);
    expect(all).toHaveLength(1);
    expect(all[0].repeat).toBe(expected);
  });

  it("un repeat ininteligible se guarda sin repetición y la respuesta lo dice", async () => {
    const out = await crear({ text: "aviso raro", at: future(), repeat: "fortnightly" });
    expect(String(out)).toContain("fortnightly");
    const all = await store.listReminders(50);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });

  it("el ritmo sin fecha que programar se guarda sin repetición", async () => {
    const out = await crear({ text: "aviso sin fecha", repeat: "daily" });
    expect(String(out)).toContain("guardado");
    const all = await store.listReminders(50);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });

  it("los cuatro valores exactos guardan su ritmo", async () => {
    for (const value of ["day", "week", "month", "year"]) {
      await crear({ text: `aviso ${value}`, at: future(), repeat: value });
    }
    const all = await store.listReminders(50);
    expect(all.map((r) => r.repeat).sort()).toEqual(["day", "month", "week", "year"]);
  });
});


describe("cobertura AC · las tablas enteras de normalizeReminderRepeat", () => {
  const SINONIMOS: Array<[string, string]> = [
    ["daily", "day"], ["every day", "day"], ["everyday", "day"], ["each day", "day"],
    ["weekly", "week"], ["every week", "week"], ["each week", "week"],
    ["monthly", "month"], ["every month", "month"], ["each month", "month"],
    ["yearly", "year"], ["annually", "year"], ["every year", "year"], ["each year", "year"],
    ["diario", "day"], ["diaria", "day"], ["cada dia", "day"], ["todos los dias", "day"], ["todo dia", "day"], ["todos os dias", "day"],
    ["semanal", "week"], ["cada semana", "week"], ["todas las semanas", "week"], ["toda semana", "week"], ["todas as semanas", "week"],
    ["mensual", "month"], ["mensal", "month"], ["cada mes", "month"], ["todos los meses", "month"], ["todo mes", "month"], ["todos os meses", "month"],
    ["anual", "year"], ["cada ano", "year"], ["todos los anos", "year"], ["todo ano", "year"], ["todos os anos", "year"],
    ["diariamente", "day"], ["semanalmente", "week"], ["mensualmente", "month"], ["mensalmente", "month"], ["anualmente", "year"],
  ];
  const SIN_REPETICION = [
    "none", "null", "no", "once", "never", "one time", "one-time", "single", "no repeat", "not repeating",
    "ninguna", "ninguno", "nunca", "una vez", "sin repeticion", "no se repite",
    "nenhuma", "nenhum", "nao", "uma vez", "sem repeticao", "nao se repete",
  ];
  it.each(SINONIMOS)("sinónimo «%s» → %s", async (valor, ritmo) => {
    const rr = await import("../memory/reminderRepeat.js");
    expect(rr.normalizeReminderRepeat(valor)).toEqual({ kind: "repeat", repeat: ritmo });
  });
  it.each(SIN_REPETICION)("sin repetición «%s» → none", async (valor) => {
    const rr = await import("../memory/reminderRepeat.js");
    expect(rr.normalizeReminderRepeat(valor)).toEqual({ kind: "none" });
  });
  it("el recorte de espacios no rompe la normalización", async () => {
    const rr = await import("../memory/reminderRepeat.js");
    expect(rr.normalizeReminderRepeat(" daily ")).toEqual({ kind: "repeat", repeat: "day" });
    expect(rr.normalizeReminderRepeat("  cada semana  ")).toEqual({ kind: "repeat", repeat: "week" });
  });
});

describe("cobertura AC · la letra del ritmo y de la caída en las tres lenguas", () => {
  const FRASES: Record<string, Record<string, string>> = {
    es: { day: "Se repite cada día.", week: "Se repite cada semana.", month: "Se repite cada mes.", year: "Se repite cada año." },
    en: { day: "It repeats every day.", week: "It repeats every week.", month: "It repeats every month.", year: "It repeats every year." },
    pt: { day: "Repete-se todo dia.", week: "Repete-se toda semana.", month: "Repete-se todo mês.", year: "Repete-se todo ano." },
  };
  it("las doce frases del ritmo aplicado salen en la respuesta del handler", async () => {
    for (const lang of ["es", "en", "pt"] as const) {
      handlers.setHandlerLangForTest(lang);
      for (const ritmo of ["day", "week", "month", "year"] as const) {
        const out = await crear({ text: `aviso ${lang} ${ritmo}`, at: future(), repeat: ritmo });
        expect(String(out)).toContain(FRASES[lang][ritmo]);
      }
    }
  });
  it("el ritmo válido sin fecha se guarda sin repetición y el aviso nombra el valor caído", async () => {
    const out = await crear({ text: "aviso sin fecha con ritmo", repeat: "daily" });
    expect(String(out)).toContain("no pude aplicar la repetición «daily»");
    const all = await store.listReminders(50);
    expect(all.find((r) => r.text.includes("sin fecha con ritmo"))?.repeat ?? null).toBeNull();
  });
  it("la caída en inglés y portugués dice su frase entera", async () => {
    handlers.setHandlerLangForTest("en");
    const en = await crear({ text: "probe en caida", at: future(), repeat: "fortnightly" });
    expect(String(en)).toContain("I couldn't apply the repeat value \"fortnightly\" and saved it without repetition.");
    handlers.setHandlerLangForTest("pt");
    const pt = await crear({ text: "sonda pt caida", at: future(), repeat: "fortnightly" });
    expect(String(pt)).toContain("não consegui aplicar a repetição «fortnightly» e guardei sem repetição.");
  });
  it("un repeat que no es cadena (7) se guarda sin repetición y con aviso", async () => {
    const out = await crear({ text: "aviso numerico", at: future(), repeat: 7 });
    expect(String(out)).toContain("«7»");
    const all = await store.listReminders(50);
    expect(all.find((r) => r.text.includes("numerico"))?.repeat ?? null).toBeNull();
  });
});
