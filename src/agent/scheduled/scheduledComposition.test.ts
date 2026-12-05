/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * scheduledComposition.test.ts — 0.1.24 (auditoría de alcanzabilidad,
 * H-9/H-10): la composición REAL de las tareas programadas.
 *
 * Hasta hoy la familia solo tenía tests de pieza (runner con
 * runInstruction inyectada a mano, validación, cron): nadie corría
 * runScheduledTasksNow → runDueTasks → handlersForTask →
 * runAgentLoop(restrictFastPathsToHandlers) con las herramientas de
 * una tarea por defecto. La auditoría encontró así dos degradaciones
 * silenciosas: «busca en mis notas» respondía «no hay notas»
 * habiéndolas (runInstruction no pasaba los proveedores de notas al
 * loop) y el portugués colapsaba a español en el llamador.
 *
 * Aquí el store, los handlers y las notificaciones son dobles en
 * memoria; el runner, el programador y el loop son los reales.
 *
 * Porte de PC (E8, paso 8): los dobles se adaptan a las costuras
 * de PC — la memoria era la composición de getFacts/getPeople
 * de la costura; con la cura H-01 el doble trae el `snapshot`
 * del almacén persistente, como la fuente. notifyNow toma la
 * carga entera. Los casos llevan
 * 60 s de plazo: en esta VM compartida la transformación del
 * grafo del bucle tarda ~15 s por fichero (medido), contra el
 * CI rápido del móvil; el plazo no cambia ninguna aserción.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DEFAULT_TASK_TOOLS, type ScheduledTask } from "./scheduledTasks.js";

const NOTES = [
  { id: "n1", title: "cumpleaños de Ana", body: "ideas para el cumpleaños de Ana: flores y pastel" },
  { id: "n2", title: "compras", body: "leche, pan y huevos" },
];

const state = vi.hoisted(() => ({
  due: [] as ScheduledTask[],
  deleted: [] as string[],
  notified: [] as string[],
  payloads: [] as Array<{ title: string; body: string; kind: string }>,
  savedNotes: [] as Array<Record<string, unknown>>,
}));

vi.mock("../memory/memoryStore.js", () => ({
  getFacts: vi.fn(async () => []),
  getPeople: vi.fn(async () => []),
  snapshot: vi.fn(async () => ({ facts: [], preferences: [], people: [], recentLog: [] })),
  listNotes: vi.fn(async () => NOTES.map((n) => ({ ...n }))),
  listReminders: vi.fn(async () => []),
  saveFact: vi.fn(async (f: unknown) => f),
  savePerson: vi.fn(async (p: unknown) => p),
  saveReminder: vi.fn(async (r: { text: string }) => ({ id: "r1", ...r })),
}));

vi.mock("./taskStore.js", () => ({
  getDueTasks: vi.fn(async () => state.due),
  recordTaskRun: vi.fn(async () => {}),
  updateTaskAfterRun: vi.fn(async () => {}),
}));

vi.mock("../tools/handlers.js", () => ({
  buildToolHandlers: vi.fn(() => ({
    device_time: async () => "martes, 13 de octubre de 2026, 9:00",
    list_notes: async () => NOTES.map((n) => `• ${n.title}`).join("\n"),
    read_note: async (args: Record<string, unknown>) =>
      NOTES.find((n) => n.id === args.id)?.body ?? "Nota no encontrada",
    list_calendar_events: async () => "No hay eventos.",
    nido_read_inbox: async () => "Sin mensajes nuevos.",
    calculate: async () => "42",
    convert_units: async () => "ok",
    save_note: async (args: Record<string, unknown>) => {
      state.savedNotes.push(args);
      return "Nota guardada.";
    },
    delete_note: async (args: Record<string, unknown>) => {
      state.deleted.push(String(args.id));
      return "Nota borrada.";
    },
  })),
}));

vi.mock("../../notify/notifications.js", () => ({
  notifyNow: vi.fn(async (payload: { title: string; body: string; kind: string }) => {
    state.notified.push(payload.title);
    state.payloads.push(payload);
  }),
  scheduleTaskNotification: vi.fn(async () => {}),
  scheduleReminderNotification: vi.fn(async () => {}),
}));

import { runScheduledTasksNow } from "./runScheduled.js";
import type { AgentEngine } from "../loop/agentLoop.js";
import {
  extractToolAction,
  notePendingStarter,
  resetConversationState,
} from "../loop/toolRouter.js";

function fakeEngine(): AgentEngine & { calls: number } {
  const engine = {
    calls: 0,
    generate: vi.fn(async () => {
      engine.calls += 1;
      return "RESPUESTA DEL MODELO";
    }),
  };
  return engine as AgentEngine & { calls: number };
}

const strings = {
  doneTitle: (name: string) => `Hecho: ${name}`,
  failedTitle: (name: string) => `Falló: ${name}`,
  failedBody: "La tarea no se pudo completar.",
  dueTitle: (name: string) => `Tarea: ${name}`,
  dueBody: "Es hora de tu tarea programada.",
};

function dueTask(instruction: string, allowedTools: readonly string[] = DEFAULT_TASK_TOOLS): ScheduledTask {
  return {
    id: "t1",
    name: "Tarea de prueba",
    schedule: "0 9 * * *",
    instruction,
    enabled: true,
    createdAt: 0,
    lastRunAt: null,
    nextRunAt: 0,
    allowedTools: [...allowedTools],
    notifyOnComplete: true,
  };
}

beforeEach(() => {
  state.due = [];
  state.deleted = [];
  state.notified = [];
  state.payloads = [];
  state.savedNotes = [];
  resetConversationState();
  vi.clearAllMocks();
});

describe("composición de tareas programadas (runScheduledTasksNow real)", () => {
  it("«busca flores en mis notas» encuentra la nota (antes: «no hay notas» falso)", async () => {
    state.due = [dueTask("busca flores en mis notas")];
    const engine = fakeEngine();
    const results = await runScheduledTasksNow({ engine, lang: "es", strings });
    expect(results).toHaveLength(1);
    expect(results[0].success).toBe(true);
    expect(results[0].summary).toContain("cumpleaños de Ana");
    expect(results[0].summary).not.toContain("No hay notas");
    expect(results[0].toolsUsed).toContain("list_notes");
    expect(engine.calls).toBe(0);
  }, 60_000);

  it("«lee la nota del cumpleaños» devuelve el cuerpo de la nota", async () => {
    state.due = [dueTask("lee la nota del cumpleaños")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "es", strings });
    expect(results[0].success).toBe(true);
    expect(results[0].summary).toContain("flores y pastel");
    expect(results[0].toolsUsed).toContain("read_note");
  }, 60_000);

  it("PT: la tarea responde en portugués con lang «pt»", async () => {
    state.due = [dueTask("procura flores nas minhas notas")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "pt", strings });
    expect(results[0].success).toBe(true);
    expect(results[0].summary).toContain("cumpleaños de Ana");
    expect(results[0].summary).toContain("encontrei nas suas notas");
  }, 60_000);

  it("una herramienta fuera de la lista de la tarea no se ejecuta", async () => {
    // La tarea solo permite device_time: «busca en mis notas» no
    // puede usar el atajo de notas aunque los proveedores existan.
    // El turno cae a la ruta del modelo y, como este no emite ninguna
    // llamada válida, el guard anti-alucinación del loop responde el
    // fallback honesto — nunca la búsqueda prohibida.
    state.due = [dueTask("busca flores en mis notas", ["device_time"])];
    const engine = fakeEngine();
    const results = await runScheduledTasksNow({ engine, lang: "es", strings });
    expect(results[0].success).toBe(true);
    expect(results[0].summary).toContain("No supe qué acción");
    expect(results[0].summary).not.toContain("cumpleaños de Ana");
    expect(results[0].toolsUsed).not.toContain("list_notes");
  }, 60_000);

  it("el borrado sigue siendo imposible sin nadie delante, ni pidiéndolo la tarea", async () => {
    // Ni siquiera con delete_note en allowedTools (una tarea así no
    // pasaría validateTask, pero el runner filtra igualmente):
    // handlersForTask lo excluye por UNATTENDED_FORBIDDEN_TOOLS.
    state.due = [dueTask("borra la nota de flores", [...DEFAULT_TASK_TOOLS, "delete_note"])];
    const engine = fakeEngine();
    const results = await runScheduledTasksNow({ engine, lang: "es", strings });
    expect(state.deleted).toEqual([]);
    expect(results[0].toolsUsed).not.toContain("delete_note");
  }, 60_000);
});

describe("Cura 4 de la ronda 4 · el fin de tarea se compone con la regla del despachador", () => {
  const gateClosed = {
    osNoticeGate: async () => ({
      withText: false,
      familyTitle: "Tareas programadas",
      genericBody: "Una tarea terminó.",
    }),
  };
  const gateOpen = {
    osNoticeGate: async () => ({
      withText: true,
      familyTitle: "Tareas programadas",
      genericBody: "Una tarea terminó.",
    }),
  };

  it("éxito sin texto: la carga es solo el título de familia y el cuerpo genérico, sin nombre ni resumen", async () => {
    state.due = [dueTask("busca flores en mis notas")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "es", strings, ...gateClosed });
    expect(results[0].success).toBe(true);
    expect(state.payloads).toHaveLength(1);
    const p = state.payloads[0];
    expect(p.kind).toBe("task");
    expect(p.title).toBe("Tareas programadas");
    expect(p.body).toBe("Una tarea terminó.");
    expect(p.title).not.toContain("Tarea de prueba");
    expect(p.body).not.toContain("cumpleaños de Ana");
  }, 60_000);

  it("fallo sin texto: el nombre tampoco sale, ni en el título de fallo", async () => {
    // Sin la herramienta de notas, la instrucción cae a la
    // ruta del modelo; el motor que lanza hace fallar la
    // corrida de verdad (runInstruction lanza y el runner
    // la registra como fallo).
    state.due = [dueTask("busca flores en mis notas", ["device_time"])];
    const engine = fakeEngine();
    engine.generate = vi.fn(async () => {
      throw new Error("el modelo se cayó");
    });
    const results = await runScheduledTasksNow({ engine, lang: "es", strings, ...gateClosed });
    expect(results[0].success).toBe(false);
    expect(state.payloads).toHaveLength(1);
    const p = state.payloads[0];
    expect(p.title).toBe("Tareas programadas");
    expect(p.body).toBe("Una tarea terminó.");
    expect(p.title).not.toContain("Tarea de prueba");
  }, 60_000);

  it("guarda · con texto, la carga de hoy: título con el nombre y cuerpo igual al resumen", async () => {
    state.due = [dueTask("busca flores en mis notas")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "es", strings, ...gateOpen });
    expect(results[0].success).toBe(true);
    expect(state.payloads).toHaveLength(1);
    const p = state.payloads[0];
    expect(p.title).toBe("Hecho: Tarea de prueba");
    expect(p.body).toContain("cumpleaños de Ana");
  }, 60_000);
});

describe("Curas de la auditoría de #116 · V-2: la tarea no roba ni siembra pendientes", () => {
  // Auditoría profunda de #116, V-2 (sondas S2): lo pendiente
  // del enrutador es estado de módulo sin dueño, y la vía
  // programada corre el mismo bucle sin beginUserTurn: una
  // tarea podía EXTRAER el relleno del arrancador del usuario
  // y ejecutarlo (save_note es herramienta legal de tarea), y
  // podía ANOTAR un arrancador que la siguiente respuesta del
  // usuario rellenaba. Los casos corren por la forma real
  // (runScheduledTasksNow) y cobran el estado del enrutador
  // con la extracción de chat tras la tarea.
  it("R1 · el robo con ejecución no ocurre: la tarea no guarda la nota con su instrucción ni consume el arrancador del usuario", async () => {
    notePendingStarter("note", "es", new Date());
    state.due = [dueTask("prepara el informe semanal de gastos")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "es", strings });
    expect(results).toHaveLength(1);
    expect(state.savedNotes).toEqual([]);
    // El arrancador del usuario sigue abierto tras la tarea.
    expect(extractToolAction("comprar leche", new Date())?.kind).toBe("noteStarterFill");
  }, 60_000);

  it("R3 · la tarea no siembra: tras una tarea «save a note:» ningún arrancador queda abierto", async () => {
    state.due = [dueTask("save a note:")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "es", strings });
    expect(results).toHaveLength(1);
    expect(state.savedNotes).toEqual([]);
    expect(extractToolAction("comprar leche", new Date())).toBeNull();
  }, 60_000);

  it("V2 · la herramienta legal de tarea sigue ejecutando su forma completa (guarda contra la sobre-guarda)", async () => {
    state.due = [dueTask("guarda una nota: informe semanal listo")];
    const results = await runScheduledTasksNow({ engine: fakeEngine(), lang: "es", strings });
    expect(results).toHaveLength(1);
    expect(state.savedNotes).toHaveLength(1);
    expect(state.savedNotes[0]).toMatchObject({ body: "informe semanal listo" });
    // Y tras ella ningún pendiente queda anotado.
    expect(extractToolAction("comprar leche", new Date())).toBeNull();
  }, 60_000);
});
