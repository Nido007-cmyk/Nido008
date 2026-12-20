/**
 * ARR-P1 · El mantenimiento del índice de búsqueda en
 * rodajas: el plan y la rodaja, contra una base segura
 * real en un directorio temporal.
 *
 *  - El plan: la deuda corta (≤200) y la fría (>200) se
 *    distinguen por el total; la conversación que encogió
 *    entra como rebuild y la desaparecida como baja.
 *  - La rodaja: nunca escribe más que su presupuesto, el
 *    conteo avanza con ella y lo escrito se busca ya; la
 *    rodaja siguiente sigue donde la anterior paró, sin
 *    duplicar filas.
 *  - El rebuild: la pieza vieja se suelta entera (lo que
 *    ya no está deja de buscarse) y se rehace en rodajas.
 *
 * La construcción a fondo (setImmediate, guarda de sesión,
 * vuelo único) vive en services.ts sobre este plan y esta
 * rodaja; su cableado lo cobran los contratos de la
 * partición y el canal sirve indexBuilding.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => "/tmp",
    getAppPath: () => "/tmp",
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: { getAllWindows: () => [], fromWebContents: () => null },
  ipcMain: { handle: () => undefined, on: () => undefined },
  dialog: { showSaveDialog: async () => ({ canceled: true, filePath: undefined }) },
  shell: { openExternal: async () => undefined },
  nativeImage: { createFromPath: () => ({}) },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { openSecureDatabase, type SecureDb } from "../../src/security/secureDatabase.js";
import {
  conversationIndexCounts,
  searchConversationIndex,
} from "../../src/services/conversationSearch.js";
import {
  SEARCH_INDEX_SYNC_BUDGET,
  planSearchIndexWork,
  runSearchIndexSlice,
  type SearchIndexTask,
} from "./services.ts";

let dir = "";
let db: SecureDb;

function turns(n: number, tag: string): { role: "user" | "assistant"; text: string }[] {
  return Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
    text: `${tag} mensaje numero ${i}`,
  }));
}

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "nido-arrp1-"));
  db = openSecureDatabase(path.join(dir, "nido_search.db"), randomBytes(32));
});
afterEach(() => {
  try {
    db.close();
  } catch {
    /* ya cerrada */
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("ARR-P1 · el plan del índice", () => {
  it("distingue la deuda corta de la fría por el umbral de 200", () => {
    const counts = new Map<string, number>();
    const short = planSearchIndexWork(counts, [{ id: "a", turns: turns(150, "corta") }]);
    expect(short.totalWrites).toBe(150);
    expect(short.totalWrites).toBeLessThanOrEqual(SEARCH_INDEX_SYNC_BUDGET);
    const cold = planSearchIndexWork(counts, [
      { id: "a", turns: turns(150, "fria") },
      { id: "b", turns: turns(150, "fria") },
    ]);
    expect(cold.totalWrites).toBe(300);
    expect(cold.totalWrites).toBeGreaterThan(SEARCH_INDEX_SYNC_BUDGET);
    expect(cold.tasks).toHaveLength(2);
  });

  it("la desaparecida sale como baja y la encogida como rebuild", () => {
    const counts = new Map<string, number>([
      ["vieja", 40],
      ["encogida", 90],
      ["al-dia", 10],
    ]);
    const plan = planSearchIndexWork(counts, [
      { id: "encogida", turns: turns(30, "nueva") },
      { id: "al-dia", turns: turns(10, "misma") },
    ]);
    expect(plan.drops).toEqual(["vieja"]);
    expect(plan.tasks).toHaveLength(1);
    expect(plan.tasks[0]).toMatchObject({ id: "encogida", from: 90, rebuild: true });
    expect(plan.totalWrites).toBe(30);
  });
});

describe("ARR-P1 · la rodaja", () => {
  it("escribe como mucho su presupuesto, el conteo avanza y lo escrito ya se busca", () => {
    const counts = new Map<string, number>();
    const task: SearchIndexTask = { id: "c1", turns: turns(450, "rodaja"), from: 0, rebuild: false };
    const w1 = runSearchIndexSlice(db, counts, task, SEARCH_INDEX_SYNC_BUDGET);
    expect(w1).toBe(200);
    expect(task.from).toBe(200);
    expect(counts.get("c1")).toBe(200);
    expect(conversationIndexCounts(db).get("c1")).toBe(200);
    // Lo de la primera rodaja ya se busca; lo de la última, aún no.
    expect(searchConversationIndex(db, "rodaja mensaje numero 12").length).toBeGreaterThan(0);
    expect(searchConversationIndex(db, "rodaja mensaje numero 449")).toHaveLength(0);
    const w2 = runSearchIndexSlice(db, counts, task, SEARCH_INDEX_SYNC_BUDGET);
    const w3 = runSearchIndexSlice(db, counts, task, SEARCH_INDEX_SYNC_BUDGET);
    expect([w2, w3]).toEqual([200, 50]);
    expect(counts.get("c1")).toBe(450);
    expect(conversationIndexCounts(db).get("c1")).toBe(450);
    expect(searchConversationIndex(db, "rodaja mensaje numero 449").length).toBeGreaterThan(0);
    // Sin duplicados: cada mensaje aparece una sola vez.
    const rows = db
      .prepare("SELECT COUNT(*) AS n FROM conversation_messages_fts WHERE conversation_id = ?")
      .get("c1") as { n: number };
    expect(rows.n).toBe(450);
  });

  it("el rebuild suelta la pieza vieja entera y la rehace en rodajas", () => {
    const counts = new Map<string, number>();
    const old: SearchIndexTask = { id: "c2", turns: turns(90, "antiguo"), from: 0, rebuild: false };
    runSearchIndexSlice(db, counts, old, Number.POSITIVE_INFINITY);
    expect(searchConversationIndex(db, "antiguo mensaje numero 80").length).toBeGreaterThan(0);
    counts.set("c2", 90);
    const plan = planSearchIndexWork(counts, [{ id: "c2", turns: turns(30, "reciente") }]);
    const task = plan.tasks[0];
    const w = runSearchIndexSlice(db, counts, task, SEARCH_INDEX_SYNC_BUDGET);
    expect(w).toBe(30);
    expect(counts.get("c2")).toBe(30);
    expect(searchConversationIndex(db, "antiguo mensaje numero 80")).toHaveLength(0);
    expect(searchConversationIndex(db, "reciente mensaje numero 29").length).toBeGreaterThan(0);
  });
});
