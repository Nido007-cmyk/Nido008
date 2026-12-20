/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * learnedSkillStore.test.ts — H-P5 (PREP-HUECOS §6): la
 * batería del almacén de skills aprendidas de PC.
 *
 * La superficie servida de PC es la corta (save/get/list;
 * no hay recordSkillUse ni deleteLearnedSkill, así que la
 * batería no trae casos de contadores movidos ni de
 * borrado: los contadores viajan DENTRO del guardado). Los
 * casos son los de la gemela del móvil que esta superficie
 * sostiene: el roundtrip entero, la insensibilidad a
 * mayúsculas, el upsert que no pisa learned_at ni
 * learned_from, el orden de lista y los refinements
 * corruptos que vuelven [] sin lanzar.
 *
 * Arnés (B), el de memoryExport.test.ts: directorio
 * temporal, setAppStoreDir, DEK de prueba, resetModules
 * por encarnación y closeDatabase al cerrar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import type { LearnedSkill } from "./learned.js";

type Skills = typeof import("./learnedSkillStore.js");
type Dbm = typeof import("../../security/databaseManager.js");
type AppStore = typeof import("../../security/appStore.js");

let dir: string;
const KEY = randomBytes(32);
let skills: Skills;
let dbm: Dbm;
let appStore: AppStore;

async function encarnacion(): Promise<void> {
  vi.resetModules();
  appStore = await import("../../security/appStore.js");
  dbm = await import("../../security/databaseManager.js");
  appStore.setAppStoreDir(dir);
  appStore.setAppStoreDekProvider(() => Buffer.from(KEY));
  skills = await import("./learnedSkillStore.js");
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "nido-hp5-skills-"));
  await encarnacion();
});

afterEach(async () => {
  await dbm.closeDatabase();
  rmSync(dir, { recursive: true, force: true });
});

const base: LearnedSkill = {
  name: "resumir-correos",
  description: "Resume los correos del día",
  instructions: "Lee cada correo y quédate con lo accionable",
  learnedAt: 1_700_000_000_000,
  useCount: 3,
  totalUses: 5,
  learnedFrom: "chat",
  refinements: ["a", "b"],
};

describe("learnedSkillStore de PC (H-P5)", () => {
  it("caso 1 · roundtrip entero: los ocho campos vuelven tal cual, contadores incluidos", async () => {
    await skills.saveLearnedSkill(base);
    expect(await skills.getLearnedSkill(base.name)).toEqual(base);
  });

  it("caso 2 · insensible a mayúsculas, y null para la que no existe", async () => {
    await skills.saveLearnedSkill({ ...base, name: "Resumen" });
    expect((await skills.getLearnedSkill("resumen"))?.name).toBe("Resumen");
    expect((await skills.getLearnedSkill("RESUMEN"))?.name).toBe("Resumen");
    expect(await skills.getLearnedSkill("inexistente")).toBeNull();
  });

  it("caso 3 · el upsert no pisa learned_at ni learned_from, y sí trae lo nuevo", async () => {
    await skills.saveLearnedSkill({
      ...base, learnedAt: 111, learnedFrom: "chat", description: "v1", useCount: 1, totalUses: 2,
    });
    await skills.saveLearnedSkill({
      ...base, learnedAt: 222, learnedFrom: "otra", description: "v2", useCount: 7, totalUses: 9,
    });
    const got = await skills.getLearnedSkill(base.name);
    expect(got?.learnedAt).toBe(111);
    expect(got?.learnedFrom).toBe("chat");
    expect(got?.description).toBe("v2");
    expect(got?.useCount).toBe(7);
    expect(got?.totalUses).toBe(9);
  });

  it("caso 4 · orden de lista: use_count manda, y a igual uso manda la más reciente", async () => {
    await skills.saveLearnedSkill({ ...base, name: "a-vieja", useCount: 5, learnedAt: 100 });
    await skills.saveLearnedSkill({ ...base, name: "b-poco", useCount: 2, learnedAt: 300 });
    await skills.saveLearnedSkill({ ...base, name: "c-nueva", useCount: 5, learnedAt: 200 });
    const names = (await skills.listLearnedSkills()).map((s) => s.name);
    expect(names).toEqual(["c-nueva", "a-vieja", "b-poco"]);
  });

  it("caso 7 · refinements corrupto: get y list devuelven [] sin lanzar", async () => {
    await skills.saveLearnedSkill(base);
    const db = await dbm.getDatabase();
    await db.runAsync("UPDATE learned_skills SET refinements = ? WHERE name = ?", [
      "{no-es-json",
      base.name,
    ]);
    expect((await skills.getLearnedSkill(base.name))?.refinements).toEqual([]);
    const list = await skills.listLearnedSkills();
    expect(list.find((s) => s.name === base.name)?.refinements).toEqual([]);
  });
});
