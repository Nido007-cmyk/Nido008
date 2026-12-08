/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * answerReport.ts — «Reportar esta respuesta» en PC, espejo
 * fiel de la pieza del móvil (`src/ui/reportAnswer.ts` de su
 * repo, tanda 2 de su cierre Play): la política de contenido
 * generado por IA pide poder señalar cualquier respuesta
 * desde la app, y la forma honesta es la de siempre — NIDO
 * no envía nada: compone el borrador en el correo de la
 * persona, que lo lee, lo edita y decide enviarlo.
 *
 * Dos piezas puras, sin Electron ni React, para poder
 * probarlas:
 *
 * - `buildAnswerReportMailto`: el enlace del borrador, con
 *   la misma letra trilingüe del móvil (asunto, aviso de
 *   revisar, hueco para «qué está mal», pregunta y respuesta
 *   recortadas, versión). La dirección es la pública de la
 *   casa, la misma del móvil.
 * - `markAnswerReported`: la marca persistida, en la forma
 *   de la pieza hermana `answerEdit.ts`. En el móvil la
 *   marca vive en su tabla `answer_reports`, espejo de la
 *   de pulgares, y su cascada se cobra a mano al borrar. En
 *   PC el almacén es el blob sellado de conversaciones y la
 *   marca vive DENTRO del turno (`reportedAt`), como la de
 *   la edición (`editedAt`): persiste al reabrir, y borrar
 *   el turno o la conversación la borra con ellos, sin
 *   cascada que olvidar. Idempotente y sin desmarcado,
 *   como en el móvil: un reporte ya hecho no se retira
 *   desde la interfaz (el correo, si la persona lo envió,
 *   tampoco se puede retirar), y la segunda marca conserva
 *   la fecha de la primera.
 *
 * Los rechazos nombran su razón y no componen nada,
 * fail-closed: índice fuera de rango (`not-found`), turno
 * de la persona (`not-answer`), turno que asienta un fallo
 * de la generación (`failed`) y turno sin texto que
 * reportar (`empty`). Sin rechazo `summarized`, a
 * diferencia de la edición: reportar no diverge la pantalla
 * de la memoria (la marca es metadato de la superficie y
 * el borrador lleva el texto que la persona está viendo),
 * y en el móvil se puede reportar cualquier respuesta
 * reabierta.
 */

export const REPORT_ADDRESS = "arsrs91@gmail.com";
/** Tope por campo: un enlace mailto demasiado largo no abre en algunos clientes. */
export const REPORT_FIELD_MAX = 1200;

type Lang = "es" | "en" | "pt";

const TEXT: Record<Lang, { subject: string; intro: string; q: string; a: string; why: string; foot: string }> = {
  es: {
    subject: "NIDO: reporte de una respuesta",
    intro: "Revisa este correo antes de enviarlo. Puedes borrar lo que no quieras compartir. NIDO no envía nada por sí solo.",
    q: "Pregunta",
    a: "Respuesta de NIDO",
    why: "Qué está mal (escríbelo aquí)",
    foot: "Versión",
  },
  en: {
    subject: "NIDO: answer report",
    intro: "Review this email before sending it. You can delete anything you don't want to share. NIDO sends nothing on its own.",
    q: "Question",
    a: "NIDO's answer",
    why: "What is wrong (write it here)",
    foot: "Version",
  },
  pt: {
    subject: "NIDO: denúncia de uma resposta",
    intro: "Revise este e-mail antes de enviá-lo. Você pode apagar o que não quiser compartilhar. O NIDO não envia nada sozinho.",
    q: "Pergunta",
    a: "Resposta do NIDO",
    why: "O que está errado (escreva aqui)",
    foot: "Versão",
  },
};

function clip(s: string): string {
  const t = s.trim();
  return t.length <= REPORT_FIELD_MAX ? t : `${t.slice(0, REPORT_FIELD_MAX)}…`;
}

export function langOf(code: string | undefined): Lang {
  const c = (code ?? "").slice(0, 2).toLowerCase();
  return c === "es" || c === "pt" ? c : "en";
}

export function buildAnswerReportMailto(args: {
  question: string | undefined;
  answer: string;
  lang: string | undefined;
  version: string;
}): string {
  const L = TEXT[langOf(args.lang)];
  const body = [
    L.intro,
    "",
    `${L.why}:`,
    "",
    "",
    `${L.q}:`,
    clip(args.question ?? "—"),
    "",
    `${L.a}:`,
    clip(args.answer),
    "",
    `${L.foot}: ${args.version}`,
  ].join("\n");
  return `mailto:${REPORT_ADDRESS}?subject=${encodeURIComponent(L.subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * La pregunta a la que una respuesta responde: el texto del
 * último turno de la persona antes de ella (la misma
 * búsqueda hacia atrás de la pantalla del móvil). Sin
 * turno de la persona delante, `undefined` y el borrador
 * lleva su guion.
 */
export function questionBefore(
  turns: readonly { role: "user" | "assistant"; text: string }[],
  turnIndex: number,
): string | undefined {
  for (let k = turnIndex - 1; k >= 0; k--) {
    if (turns[k].role === "user") return turns[k].text;
  }
  return undefined;
}

export interface AnswerReportTurn {
  role: "user" | "assistant";
  text: string;
  failed?: boolean;
  reportedAt?: string;
}

export type AnswerReportRefusal = "not-found" | "not-answer" | "failed" | "empty";

export type AnswerReportResult<T extends AnswerReportTurn> =
  | { ok: true; turns: T[]; alreadyReported: boolean }
  | { ok: false; reason: AnswerReportRefusal };

export function markAnswerReported<T extends AnswerReportTurn>(
  conversation: { turns: T[] },
  turnIndex: number,
  reportedAt: string,
): AnswerReportResult<T> {
  const turns = conversation.turns;
  if (!Number.isInteger(turnIndex) || turnIndex < 0 || turnIndex >= turns.length) {
    return { ok: false, reason: "not-found" };
  }
  const turn = turns[turnIndex];
  if (turn.role !== "assistant") return { ok: false, reason: "not-answer" };
  if (turn.failed === true) return { ok: false, reason: "failed" };
  if (turn.text.trim() === "") return { ok: false, reason: "empty" };
  if (typeof turn.reportedAt === "string" && turn.reportedAt.length > 0) {
    // Ya reportada: la marca primera manda y el array no se
    // toca (los demás turnos y este son los mismos objetos).
    return { ok: true, turns: turns.slice(), alreadyReported: true };
  }
  const next = turns.slice();
  next[turnIndex] = { ...turn, reportedAt };
  return { ok: true, turns: next, alreadyReported: false };
}
