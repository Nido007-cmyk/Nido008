/**
 * ESC-P4 · La poda del historial de ejecuciones por tarea.
 *
 * recordTaskRun poda en su misma transacción de escritura:
 * se conservan las TASK_RUNS_MAX_PER_TASK (200) ejecuciones
 * más recientes de la tarea registrada, con el desempate
 * de la ventana que se lee (started_at DESC, id DESC), y
 * el historial de las demás tareas no se toca.
 *
 * La base es la fingida que ejecuta el SQL del almacén, en
 * la forma de la batería del registro de acciones
 * (actionLogStore.test.ts): la poda de verdad sobre
 * SQLCipher la cobra la escena de canales.
 */
import { describe, expect, it, vi } from "vitest";

interface RunRow {
  id: number;
  task_id: string;
  started_at: number;
  completed_at: number;
  success: number;
  summary: string;
  tools_used: string;
  policy_decisions: number;
  error: string | null;
}

const rows: RunRow[] = [];
let seq = 0;

vi.mock("../../security/databaseManager.js", () => {
  const db = {
    runAsync: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith("INSERT INTO scheduled_task_runs")) {
        rows.push({
          id: ++seq,
          task_id: params[0] as string,
          started_at: params[1] as number,
          completed_at: params[2] as number,
          success: params[3] as number,
          summary: params[4] as string,
          tools_used: params[5] as string,
          policy_decisions: params[6] as number,
          error: (params[7] as string | null) ?? null,
        });
        return { lastInsertRowId: seq, changes: 1 };
      }
      if (sql.startsWith("DELETE FROM scheduled_task_runs")) {
        const taskId = params[0] as string;
        const limit = params[2] as number;
        const keep = new Set(
          rows
            .filter((r) => r.task_id === taskId)
            .sort((a, b) => b.started_at - a.started_at || b.id - a.id)
            .slice(0, limit)
            .map((r) => r.id),
        );
        for (let i = rows.length - 1; i >= 0; i--) {
          if (rows[i].task_id === taskId && !keep.has(rows[i].id)) rows.splice(i, 1);
        }
        return { lastInsertRowId: 0, changes: 0 };
      }
      throw new Error(`SQL no modelado en la batería: ${sql.slice(0, 60)}`);
    },
    getAllAsync: async (sql: string, params: unknown[] = []) => {
      if (sql.includes("FROM scheduled_task_runs")) {
        const taskId = params[0] as string;
        const limit = (params[1] as number) ?? 20;
        return rows
          .filter((r) => r.task_id === taskId)
          .sort((a, b) => b.started_at - a.started_at || b.id - a.id)
          .slice(0, limit);
      }
      return [];
    },
  };
  return {
    getDatabase: async () => db,
    writeTransaction: async (work: (h: typeof db) => Promise<unknown>) => work(db),
    safeJsonParse: (raw: string, fallback: unknown) => {
      try {
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
  };
});

import { TASK_RUNS_MAX_PER_TASK, getTaskRuns, recordTaskRun } from "./taskStore.js";

function run(taskId: string, startedAt: number, summary: string) {
  return {
    taskId,
    startedAt,
    completedAt: startedAt + 10,
    success: true,
    summary,
    toolsUsed: [] as string[],
    policyDecisions: 0,
    error: undefined,
  };
}

describe("ESC-P4 · la poda de scheduled_task_runs", () => {
  it("el tope es 200, diez veces la ventana mayor leída", () => {
    expect(TASK_RUNS_MAX_PER_TASK).toBe(200);
  });

  it("tras 205 ejecuciones quedan las 200 más recientes de la tarea, y la otra tarea intacta", async () => {
    for (let i = 1; i <= 3; i++) await recordTaskRun(run("otra", i * 1000, `otra-${i}`));
    for (let i = 1; i <= 205; i++) await recordTaskRun(run("minutera", i * 1000, `run-${i}`));
    const mine = rows.filter((r) => r.task_id === "minutera");
    expect(mine).toHaveLength(200);
    // Sobreviven las más recientes: de la 6 a la 205.
    expect(Math.min(...mine.map((r) => r.started_at))).toBe(6_000);
    expect(Math.max(...mine.map((r) => r.started_at))).toBe(205_000);
    expect(rows.filter((r) => r.task_id === "otra")).toHaveLength(3);
    // Y la ventana que se lee sirve las más recientes primero.
    const served = await getTaskRuns("minutera");
    expect(served[0].summary).toBe("run-205");
  });

  it("con el mismo started_at, el desempate por id conserva las últimas escritas", async () => {
    rows.length = 0;
    seq = 0;
    for (let i = 1; i <= 205; i++) await recordTaskRun(run("empate", 5_000, `e-${i}`));
    const mine = rows.filter((r) => r.task_id === "empate");
    expect(mine).toHaveLength(200);
    expect(Math.min(...mine.map((r) => r.id))).toBe(6);
  });
});
