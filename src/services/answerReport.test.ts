/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * «Reportar esta respuesta» en PC (espejo del móvil, su
 * tanda 2 del cierre Play): el borrador lleva pregunta,
 * respuesta y versión, y nada sale sin que la persona lo
 * envíe (solo se construye un enlace mailto a la dirección
 * pública de la casa); y la marca se persiste y se restaura
 * al reabrir la conversación, como en el móvil.
 *
 * La batería del borrador es la del móvil. La de la marca
 * cobra la forma de PC: la marca vive dentro del turno, así
 * que se comprueba sobre el array de turnos compuesto por
 * la pieza — sin marca por defecto; la marca sobrevive a la
 * relectura del turno serializado (el blob sellado); marcar
 * dos veces es idempotente y conserva la primera fecha; la
 * marca convive con la de la edición sin pisarla; y borrar
 * el turno o la conversación se lleva la marca consigo,
 * porque no vive en ningún otro sitio (la cascada del
 * móvil, aquí estructural).
 */
import { describe, expect, it } from "vitest";
import {
  buildAnswerReportMailto,
  langOf,
  markAnswerReported,
  questionBefore,
  REPORT_ADDRESS,
  REPORT_FIELD_MAX,
  type AnswerReportTurn,
} from "./answerReport.js";

const parse = (url: string) => {
  const [head, query] = url.split("?");
  const p = new URLSearchParams(query.replace(/\+/g, "%2B"));
  return { to: head.replace("mailto:", ""), subject: p.get("subject") ?? "", body: p.get("body") ?? "" };
};

describe("answerReport: el borrador de correo (la letra del móvil)", () => {
  it("es/en/pt: pregunta, respuesta, versión y aviso de revisar", () => {
    for (const [lang, word] of [["es", "Revisa"], ["en", "Review"], ["pt", "Revise"]] as const) {
      const m = parse(buildAnswerReportMailto({ question: "¿qué hago si me quemo?", answer: "Enfría con agua 20 minutos.", lang, version: "0.1.3" }));
      expect(m.to).toBe(REPORT_ADDRESS);
      expect(m.subject).toContain("NIDO");
      expect(m.body.startsWith(word)).toBe(true);
      expect(m.body).toContain("¿qué hago si me quemo?");
      expect(m.body).toContain("Enfría con agua 20 minutos.");
      expect(m.body).toContain("0.1.3");
    }
  });

  it("respuestas largas se recortan; signos raros no rompen el enlace", () => {
    const long = "a&b=c?d#e+".repeat(500);
    const url = buildAnswerReportMailto({ question: undefined, answer: long, lang: "en", version: "x" });
    expect(url).not.toMatch(/[#\s]/);
    const m = parse(url);
    expect(m.body).toContain("—");
    expect(m.body).toContain(`${long.slice(0, REPORT_FIELD_MAX)}…`);
    expect(m.body).not.toContain(long);
  });

  it("lengua desconocida → inglés", () => {
    expect(langOf("fr-FR")).toBe("en");
    expect(langOf("pt-BR")).toBe("pt");
  });

  it("la pregunta del borrador es el último turno de la persona antes de la respuesta", () => {
    const turns: AnswerReportTurn[] = [
      { role: "user", text: "primera" },
      { role: "assistant", text: "respuesta uno" },
      { role: "user", text: "segunda" },
      { role: "assistant", text: "respuesta dos" },
    ];
    expect(questionBefore(turns, 3)).toBe("segunda");
    expect(questionBefore(turns, 1)).toBe("primera");
    expect(questionBefore(turns, 0)).toBeUndefined();
  });
});

describe("answerReport: la marca persistida dentro del turno", () => {
  const conv = (): { turns: AnswerReportTurn[] } => ({
    turns: [
      { role: "user", text: "¿qué hago si me quemo?" },
      { role: "assistant", text: "Enfría con agua 20 minutos." },
      { role: "assistant", text: "Y cubre con un paño limpio.", editedAt: "2026-12-01T00:00:00.000Z" } as AnswerReportTurn,
    ],
  });

  it("sin marca por defecto", () => {
    const c = conv();
    expect(c.turns[1].reportedAt).toBeUndefined();
  });

  it("la marca se guarda y se restaura al reabrir (el turno serializado la trae)", () => {
    const c = conv();
    const r = markAnswerReported(c, 1, "2026-12-07T20:00:00.000Z");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.alreadyReported).toBe(false);
    // El blob sellado: el array entero serializado y vuelto
    // a parsear, que es como el almacén lo guarda y lo lee.
    const reopened = JSON.parse(JSON.stringify(r.turns)) as AnswerReportTurn[];
    expect(reopened[1].reportedAt).toBe("2026-12-07T20:00:00.000Z");
    expect(reopened[0].reportedAt).toBeUndefined();
    // Los demás turnos son los mismos objetos: solo cambia
    // el turno tocado.
    expect(r.turns[0]).toBe(c.turns[0]);
    expect(r.turns[2]).toBe(c.turns[2]);
    expect(r.turns[1]).not.toBe(c.turns[1]);
  });

  it("marcar dos veces es idempotente y conserva la primera fecha", () => {
    const c = conv();
    const first = markAnswerReported(c, 1, "2026-12-07T20:00:00.000Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = markAnswerReported({ turns: first.turns }, 1, "2026-12-08T09:00:00.000Z");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.alreadyReported).toBe(true);
    expect(second.turns[1].reportedAt).toBe("2026-12-07T20:00:00.000Z");
    expect(second.turns[1]).toBe(first.turns[1]);
  });

  it("la marca convive con la de la edición sin pisarla", () => {
    const c = conv();
    const r = markAnswerReported(c, 2, "2026-12-07T20:00:00.000Z");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.turns[2].reportedAt).toBe("2026-12-07T20:00:00.000Z");
    expect((r.turns[2] as { editedAt?: string }).editedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(r.turns[2].text).toBe("Y cubre con un paño limpio.");
  });

  it("borrar el turno o la conversación se lleva la marca: no vive en ningún otro sitio", () => {
    const c = conv();
    const r = markAnswerReported(c, 1, "2026-12-07T20:00:00.000Z");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Sin el turno, no queda marca que encontrar: el array
    // sin él no la contiene en ningún campo.
    const sinTurno = r.turns.filter((_, i) => i !== 1);
    expect(JSON.stringify(sinTurno)).not.toContain("2026-12-07T20:00:00.000Z");
    expect(sinTurno.some((t) => t.reportedAt !== undefined)).toBe(false);
  });

  it("los rechazos nombran su razón y no componen nada", () => {
    const c = conv();
    expect(markAnswerReported(c, 9, "2026-12-07T20:00:00.000Z")).toEqual({ ok: false, reason: "not-found" });
    expect(markAnswerReported(c, -1, "2026-12-07T20:00:00.000Z")).toEqual({ ok: false, reason: "not-found" });
    expect(markAnswerReported(c, 0, "2026-12-07T20:00:00.000Z")).toEqual({ ok: false, reason: "not-answer" });
    const conFallo: { turns: AnswerReportTurn[] } = {
      turns: [
        { role: "user", text: "hola" },
        { role: "assistant", text: "", failed: true },
        { role: "assistant", text: "   " },
      ],
    };
    expect(markAnswerReported(conFallo, 1, "2026-12-07T20:00:00.000Z")).toEqual({ ok: false, reason: "failed" });
    expect(markAnswerReported(conFallo, 2, "2026-12-07T20:00:00.000Z")).toEqual({ ok: false, reason: "empty" });
    // El array de entrada queda intacto tras los rechazos.
    expect(c.turns[1].reportedAt).toBeUndefined();
  });
});
