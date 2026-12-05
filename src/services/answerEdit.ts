/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * answerEdit.ts — el núcleo puro de la edición de
 * respuestas guardadas (PREP-SUPERFICIE-EDITAR-RESPUESTA
 * §2 y §6, pieza 1).
 *
 * La guarda #119, en su forma de PC: la tarjeta de una
 * respuesta vive en dos campos del mismo turno
 * (`sources` y `evidence`) y editar su texto no la
 * toca. Esta pieza compone el array nuevo de turnos
 * donde solo cambian el `text` del turno tocado y su
 * marca `editedAt`; todo lo demás — la tarjeta entera,
 * el sello `at`, la ruta, el veredicto, el informe de
 * investigación adjunto — queda como estaba, y los
 * demás turnos son los mismos objetos. No existe
 * norma contraria: una edición cuyo texto nuevo retira
 * toda traza de cita conserva la tarjeta entera, y
 * ningún validador de la superficie condiciona guardar
 * a soltar el artefacto (el anti-R-E3).
 *
 * Los rechazos nombran su razón y no componen nada,
 * fail-closed: índice fuera de rango (`not-found`),
 * turno de la persona (`not-answer`), turno que asienta
 * un fallo de la generación (`failed`), turno bajo la
 * frontera del resumen (`summarized`: su texto ya no
 * vive para el modelo, vive dentro del resumen, y
 * editarlo abriría una divergencia silenciosa entre la
 * pantalla y la memoria) y texto vacío o de solo
 * espacios (`empty`).
 *
 * La pieza define su tipo estructural mínimo de turno,
 * en la forma de `conversationSearch.ts`: no importa el
 * `StoredTurn` del principal, y el principal la llama
 * con el suyo porque la forma casa.
 */
export interface AnswerEditTurn {
  role: "user" | "assistant";
  text: string;
  failed?: boolean;
  sources?: unknown;
  evidence?: unknown;
  research?: unknown;
  researchReportId?: string;
  editedAt?: string;
}

export type AnswerEditRefusal =
  | "not-found"
  | "not-answer"
  | "failed"
  | "summarized"
  | "empty";

export type AnswerEditResult<T extends AnswerEditTurn> =
  | { ok: true; turns: T[] }
  | { ok: false; reason: AnswerEditRefusal };

export function editAnswerText<T extends AnswerEditTurn>(
  conversation: { summarizedTurns: number; turns: T[] },
  turnIndex: number,
  text: string,
  editedAt: string,
): AnswerEditResult<T> {
  const turns = conversation.turns;
  if (!Number.isInteger(turnIndex) || turnIndex < 0 || turnIndex >= turns.length) {
    return { ok: false, reason: "not-found" };
  }
  const turn = turns[turnIndex];
  if (turn.role !== "assistant") return { ok: false, reason: "not-answer" };
  if (turn.failed === true) return { ok: false, reason: "failed" };
  if (turnIndex < conversation.summarizedTurns) {
    return { ok: false, reason: "summarized" };
  }
  if (text.trim() === "") return { ok: false, reason: "empty" };
  const next = turns.slice();
  next[turnIndex] = { ...turn, text, editedAt };
  return { ok: true, turns: next };
}
