// Alineación con móvil: auditoría de handlers portada del repo móvil
// (mismo comportamiento esperado, con el arnés de almacén del PC y la
// letra en español, que es la que fijan las aserciones originales).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "../../security/appStore.js";
import { closeDatabase } from "../../security/databaseManager.js";
import { getMemoryDb, clearMemoryDb, listReminders } from "../memory/memoryStore.js";
import { buildToolHandlers, setHandlerLangForTest } from "./handlers.js";
import { LOCAL_TOOLS } from "./manifest.js";
let dir: string; const KEY = randomBytes(32);
beforeEach(async () => { await closeDatabase(); dir = mkdtempSync(join(tmpdir(), "nido-hm-")); setAppStoreDir(dir); setAppStoreDekProvider(() => Buffer.from(KEY)); setHandlerLangForTest("es"); });
afterEach(async () => { await closeDatabase(); setAppStoreDekProvider(null); setAppStoreDir(null); setHandlerLangForTest(null); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

const handlers = () => buildToolHandlers({ requestConfirm: async () => true });
const future = () => new Date(Date.now() + 24 * 3600_000).toISOString();

import { normalizeReminderRepeat } from "../memory/reminderRepeat.js";

describe("0.1.133 hallazgo 3 · los siete valores de la auditoría ya no pierden el recordatorio", () => {
  const oneOffs: Array<[string, string]> = [
    ["none", "el modelo dice que no se repite"],
    ["null", "el modelo dice que no se repite"],
    ["no", "el modelo dice que no se repite"],
    ["once", "el modelo dice que es una sola vez"],
  ];
  for (const [value, why] of oneOffs) {
    it(`repeat «${value}» (${why}): se guarda como aviso único`, async () => {
      const out = await handlers()["create_reminder"]({
        text: "llamar al dentista",
        at: future(),
        repeat: value,
      });
      expect(out).not.toMatch(/^Error/);
      const all = await listReminders(10);
      expect(all).toHaveLength(1);
      expect(all[0].repeat ?? null).toBeNull();
    });
  }

  const rhythms: Array<[string, string]> = [
    ["daily", "day"],
    ["weekly", "week"],
    ["every day", "day"],
  ];
  for (const [value, expected] of rhythms) {
    it(`repeat «${value}»: se normaliza a «${expected}» y se guarda repitiendo`, async () => {
      const out = await handlers()["create_reminder"]({
        text: "tomar la pastilla",
        at: future(),
        repeat: value,
      });
      expect(out).not.toMatch(/^Error/);
      const all = await listReminders(10);
      expect(all).toHaveLength(1);
      expect(all[0].repeat).toBe(expected);
    });
  }

  it("un repeat ininteligible se guarda sin repetición y la respuesta lo dice", async () => {
    const out = await handlers()["create_reminder"]({
      text: "regar las plantas",
      at: future(),
      repeat: "fortnightly",
    });
    expect(out).not.toMatch(/^Error/);
    expect(out).toContain("fortnightly");
    expect(out).toMatch(/sin repetición/);
    const all = await listReminders(10);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });

  it("un ritmo sin fecha ya no pierde el recordatorio: se guarda único y lo dice", async () => {
    const out = await handlers()["create_reminder"]({
      text: "tomar la pastilla",
      repeat: "daily",
    });
    expect(out).not.toMatch(/^Error/);
    expect(out).toMatch(/sin repetición/);
    const all = await listReminders(10);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });

  it("control: los cuatro valores exactos siguen guardando su ritmo", async () => {
    for (const value of ["day", "week", "month", "year"] as const) {
      await handlers()["create_reminder"]({ text: `aviso ${value}`, at: future(), repeat: value });
    }
    const all = await listReminders(10);
    expect(all.map((r) => r.repeat).sort()).toEqual(["day", "month", "week", "year"]);
  });
});

describe("0.1.133 hallazgo 3 · normalizeReminderRepeat dirime en las tres lenguas", () => {
  const cases: Array<[string, unknown]> = [
    ["day", { kind: "repeat", repeat: "day" }],
    ["DAILY", { kind: "repeat", repeat: "day" }],
    ["every day", { kind: "repeat", repeat: "day" }],
    ["cada día", { kind: "repeat", repeat: "day" }],
    ["cada dia", { kind: "repeat", repeat: "day" }],
    ["todo dia", { kind: "repeat", repeat: "day" }],
    ["cada semana", { kind: "repeat", repeat: "week" }],
    ["toda semana", { kind: "repeat", repeat: "week" }],
    ["cada mes", { kind: "repeat", repeat: "month" }],
    ["todo mês", { kind: "repeat", repeat: "month" }],
    ["cada año", { kind: "repeat", repeat: "year" }],
    ["cada ano", { kind: "repeat", repeat: "year" }],
    ["diariamente", { kind: "repeat", repeat: "day" }],
    ["semanalmente", { kind: "repeat", repeat: "week" }],
    ["mensualmente", { kind: "repeat", repeat: "month" }],
    ["mensalmente", { kind: "repeat", repeat: "month" }],
    ["anualmente", { kind: "repeat", repeat: "year" }],
    ["none", { kind: "none" }],
    ["null", { kind: "none" }],
    ["no", { kind: "none" }],
    ["once", { kind: "none" }],
    ["nunca", { kind: "none" }],
    ["nenhuma", { kind: "none" }],
    ["não", { kind: "none" }],
    ["", { kind: "none" }],
    ["hourly", { kind: "invalid" }],
    ["fortnightly", { kind: "invalid" }],
    ["cuando pueda", { kind: "invalid" }],
  ];
  for (const [raw, expected] of cases) {
    it(`«${raw}» → ${JSON.stringify(expected)}`, () => {
      expect(normalizeReminderRepeat(raw)).toEqual(expected);
    });
  }
});
