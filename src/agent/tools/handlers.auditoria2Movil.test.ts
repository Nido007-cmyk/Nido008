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

describe("0.1.132 S-E1 · create_reminder por la vía del modelo conserva la repetición", () => {
  it("el esquema declara el parámetro repeat (si no, el modelo no puede ni pedirlo)", () => {
    const tool = LOCAL_TOOLS.find((t) => t.name === "create_reminder");
    expect(tool?.parameters.repeat).toBeDefined();
    expect(tool?.parameters.repeat?.required).toBeFalsy();
  });

  it("repeat week: se guarda como repetido y la confirmación lo dice", async () => {
    const out = await handlers()["create_reminder"]({
      text: "regar las plantas",
      at: future(),
      repeat: "week",
    });
    const all = await listReminders(10);
    expect(all).toHaveLength(1);
    expect(all[0].repeat).toBe("week");
    expect(out).toMatch(/cada semana|every week|toda semana/i);
  });

  it("repeat day: se guarda como diario", async () => {
    await handlers()["create_reminder"]({ text: "tomar la pastilla", at: future(), repeat: "day" });
    const all = await listReminders(10);
    expect(all[0].repeat).toBe("day");
  });

  it("un repeat imposible ya no pierde el recordatorio (0.1.133, hallazgo 3): se guarda sin repetición y la respuesta lo dice", async () => {
    // La auditoría de Claude a la 0.1.132 dirimió contra la
    // forma anterior de este test (error y no guardar nada):
    // con esa forma, los valores que los modelos pequeños
    // emiten de verdad («none», «daily», «every day»…)
    // perdían el recordatorio entero. La disciplina nueva:
    // el recordatorio se guarda siempre que se pueda; la
    // repetición que no se entiende cae y se dice.
    const out = await handlers()["create_reminder"]({
      text: "regar las plantas",
      at: future(),
      repeat: "hourly",
    });
    expect(out).not.toMatch(/^Error/);
    expect(out).toMatch(/sin repetición|without repetition|sem repetição/i);
    const all = await listReminders(10);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });

  it("control: sin repeat se guarda único, como siempre", async () => {
    await handlers()["create_reminder"]({ text: "llamar a mamá", at: future() });
    const all = await listReminders(10);
    expect(all).toHaveLength(1);
    expect(all[0].repeat ?? null).toBeNull();
  });
});
