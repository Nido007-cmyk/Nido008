/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * writeGuard.ts — lo que otra app no puede hacer en silencio.
 *
 * En el chat de NIDO, guardar una nota, un recordatorio, un dato o
 * una persona no pregunta: lo ha pedido la propia persona, delante de
 * su pantalla. Por la API local la pregunta la escribe otra app, y la
 * persona puede no estar mirando. Por eso, en un turno de la API,
 * toda herramienta que no sea de solo lectura pasa por la misma
 * tarjeta de confirmación que las acciones sensibles del chat.
 *
 * La lista que se deja pasar sin preguntar es la de LECTURA, no la de
 * escritura: una herramienta nueva que nadie clasifique aquí queda
 * envuelta y pregunta (falla cerrado). Las que ya piden confirmación
 * por su cuenta (withConfirmation o la política de irreversibles) no se
 * envuelven otra vez, para no preguntar dos veces lo mismo.
 */

import type { ToolHandler } from "../agent/tools/dispatcher.js";
import { withConfirmation, type ConfirmRequest, type RequestConfirm } from "../agent/tools/confirm.js";

/** Herramientas que solo leen o calculan: no cambian nada. */
export const LOCAL_API_READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "analyze_table",
  "calculate",
  "convert_units",
  "device_time",
  "find_contact",
  "find_help_nearby",
  "list_calendar_events",
  "list_notes",
  "nido_my_code",
  // nido_read_inbox NO va aquí (auditoría en solo lectura, 2026-12-16):
  // leer la bandeja marca los mensajes como leídos y entrega mensajes
  // privados de otras personas. Por la API pregunta siempre.
  "nido_review_tasks",
  "read_note",
  "read_picked_file",
  "use_skill",
]);

/**
 * Herramientas que ya preguntan siempre: las sensibles (envueltas con
 * withConfirmation en buildToolHandlers) y las irreversibles (las
 * confirma la política del turno antes de llamarlas).
 */
export const LOCAL_API_ALREADY_CONFIRMED_TOOLS: ReadonlySet<string> = new Set([
  "create_calendar_event",
  "nido_send_message",
  "nido_pair",
  "nido_approve_task",
  "nido_reject_task",
  "delete_note",
  "delete_reminder",
  "delete_memory",
]);

/** Traductor de los textos de la tarjeta (sección pcLocalApi). */
export type LocalApiT = (key: string, vars?: Record<string, string>) => string;

const MAX_QUOTE = 160;

function quote(value: unknown): string {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > MAX_QUOTE ? `${s.slice(0, MAX_QUOTE - 1)}…` : s;
}

/** Lo que la tarjeta dice para cada escritura, desde sus argumentos. */
export function describeLocalApiWrite(tool: string, args: Record<string, unknown>, t: LocalApiT): ConfirmRequest {
  if (tool === "nido_read_inbox") {
    const action = t("readInbox");
    return { tool, title: t("readInboxTitle"), message: action, scope: t("writeScope", { action }) };
  }
  let action: string;
  switch (tool) {
    case "save_note":
      action = t("writeSaveNote", { title: quote(args.title) });
      break;
    case "create_reminder": {
      const when = quote(args.at);
      action = when
        ? t("writeReminderAt", { text: quote(args.text), when })
        : t("writeReminder", { text: quote(args.text) });
      break;
    }
    case "remember_fact":
      action = t("writeRememberFact", { content: quote(args.content) });
      break;
    case "save_person":
      action = t("writeSavePerson", { name: quote(args.name) });
      break;
    default:
      // Sin nombre: el de la herramienta es interno y la tarjeta lo
      // enseñaría en crudo (partida 101-1 de la revisión del PR 101).
      // El texto de reserva describe la acción en genérico; qué
      // herramienta es lo sigue diciendo el campo `tool` de la
      // petición, que es dato para la máquina, no texto para la persona.
      action = t("writeOther");
  }
  return {
    tool,
    title: t("writeTitle"),
    message: action,
    scope: t("writeScope", { action }),
  };
}

/**
 * Envuelve, para un turno de la API local, cada herramienta que pueda
 * cambiar algo y que no pregunte ya por su cuenta. Sin canal de
 * confirmación, withConfirmation bloquea: nada se escribe.
 */
export function guardLocalApiHandlers(
  handlers: Record<string, ToolHandler>,
  requestConfirm: RequestConfirm,
  t: LocalApiT,
): Record<string, ToolHandler> {
  const out: Record<string, ToolHandler> = {};
  for (const [name, handler] of Object.entries(handlers)) {
    if (LOCAL_API_READ_ONLY_TOOLS.has(name) || LOCAL_API_ALREADY_CONFIRMED_TOOLS.has(name)) {
      out[name] = handler;
    } else {
      out[name] = withConfirmation(name, handler, requestConfirm, (args) => describeLocalApiWrite(name, args, t));
    }
  }
  return out;
}
