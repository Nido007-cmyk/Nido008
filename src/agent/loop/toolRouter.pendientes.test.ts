/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * toolRouter.pendientes.test.ts — #116 (cola de adopciones de la casa,
 * ciclo de vida de las acciones enrutadas): lo
 * pendiente del enrutador se consume UNA sola vez y
 * se olvida entero al reiniciar (invariante 2 de la adopción: sin consumo
 * único, una respuesta vieja
 * robaba la petición de la nueva).
 *
 * Las dos clases de pendiente que el enrutador guarda
 * entre turnos: la pregunta de recordatorio sin texto
 * (`notePendingReminderAsk`) y el arrancador incompleto
 * (`notePendingStarter`). Los casos corren en la forma
 * de la app: `beginUserTurn()` al empezar cada envío,
 * la entrega por `extractToolAction` y la ejecución por
 * `runToolAction` (que es quien consume al ejecutar,
 * como el bucle en producción).
 *
 * Partición medida en el acto 0 (sonda sobre el árbol
 * vivo): el consumo único al ejecutar, la caducidad por
 * turno y el olvido de las dos clases al reiniciar ya
 * vivían en esta costura; la mitad que faltaba era el
 * cableado de producción (ningún llamador vivo llamaba
 * a `beginUserTurn` ni a `resetConversationState`: la
 * gobernanza por turno estaba muerta en la app y lo
 * pendiente solo caducaba por la ventana de tiempo, sin
 * atarse al turno ni a la conversación). La pieza de
 * esta tanda lo cablea en la puerta de envío y en el
 * bloqueo, y esta batería cobra el contrato entero en
 * la costura. 6 casos.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  beginUserTurn,
  extractToolAction,
  notePendingReminderAsk,
  notePendingStarter,
  resetConversationState,
  runToolAction,
  type ToolRouterDeps,
} from "./toolRouter.js";

const NOW = new Date(2026, 10, 28, 10, 0); // sábado 28 nov 2026, 10:00 local
const DUE = new Date(2026, 10, 30, 9, 0).toISOString();

const deps: ToolRouterDeps = {
  dispatch: async () => ({ status: "executed", text: "ok" }),
  isDisabled: () => false,
  now: () => NOW,
};

beforeEach(() => {
  resetConversationState();
});

describe("#116 · lo pendiente se consume una vez", () => {
  it("la petición de recordatorio: dos turnos, una entrega (la segunda vez el mismo texto ya no rellena)", async () => {
    notePendingReminderAsk(DUE, "es", NOW);
    beginUserTurn();
    const fill = extractToolAction("pagar la luz", NOW);
    expect(fill?.kind).toBe("reminderFill");
    // La ejecución es la del bucle: consume al ejecutar.
    await runToolAction(fill!, deps);
    beginUserTurn();
    expect(extractToolAction("pagar la luz", NOW)).toBeNull();
  });

  it("el arrancador: dos turnos, una entrega (el mismo contenido no crea dos notas)", async () => {
    notePendingStarter("note", "es", NOW);
    beginUserTurn();
    const fill = extractToolAction("comprar leche", NOW);
    expect(fill?.kind).toBe("noteStarterFill");
    await runToolAction(fill!, deps);
    beginUserTurn();
    expect(extractToolAction("comprar leche", NOW)).toBeNull();
  });

  it("el pendiente sobrevive al turno que no lo consume", () => {
    notePendingReminderAsk(DUE, "es", NOW);
    beginUserTurn();
    // Un turno de otra ruta no toca la pregunta abierta.
    expect(extractToolAction("¿qué hora es?", NOW)?.kind).toBe("time");
    // Y la respuesta, en el mismo turno siguiente, sí la rellena.
    expect(extractToolAction("pagar la luz", NOW)?.kind).toBe("reminderFill");
  });
});

describe("#116 · el reinicio olvida lo pendiente entero", () => {
  it("resetConversationState olvida la pregunta de recordatorio", () => {
    notePendingReminderAsk(DUE, "es", NOW);
    resetConversationState();
    beginUserTurn();
    expect(extractToolAction("pagar la luz", NOW)).toBeNull();
  });

  it("resetConversationState olvida el arrancador", () => {
    notePendingStarter("note", "es", NOW);
    resetConversationState();
    beginUserTurn();
    expect(extractToolAction("comprar leche", NOW)).toBeNull();
  });

  it("un pendiente de otra conversación no se entrega: anotado en una, el cambio de conversación lo entierra", () => {
    // La conversación A deja la pregunta abierta; la app
    // cambia a la conversación B (el reinicio es la forma
    // del cambio) y el mismo texto ya no rellena nada.
    notePendingReminderAsk(DUE, "es", NOW);
    resetConversationState();
    beginUserTurn();
    expect(extractToolAction("pagar la luz", NOW)).toBeNull();
    // Y con el arrancador, igual:
    notePendingStarter("note", "es", NOW);
    resetConversationState();
    beginUserTurn();
    expect(extractToolAction("comprar leche", NOW)).toBeNull();
  });
});

describe("Curas de la auditoría de #116 · V-2: la extracción en forma de tarea no consulta rellenos", () => {
  // Auditoría profunda de #116, V-2 (sondas S2): lo pendiente
  // del enrutador es estado de módulo sin dueño y la vía
  // programada corre el mismo bucle: con { fills: false } la
  // extracción no consulta ni el relleno de la pregunta ni el
  // del arrancador; la forma por defecto (el chat, con
  // persona) no cambia.
  it("R2 · con la pregunta abierta, extractToolAction(texto, now, { fills: false }) devuelve null", () => {
    notePendingReminderAsk(DUE, "es", NOW);
    beginUserTurn();
    expect(extractToolAction("comprar leche", NOW, { fills: false })).toBeNull();
  });

  it("V1 · el pendiente del usuario sobrevive: la extracción de chat sin opts sigue rellenando", () => {
    notePendingReminderAsk(DUE, "es", NOW);
    beginUserTurn();
    expect(extractToolAction("comprar leche", NOW)?.kind).toBe("reminderFill");
  });
});
