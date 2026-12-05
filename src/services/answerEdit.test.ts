/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * answerEdit.test.ts — la batería del núcleo puro de la
 * edición de respuestas (PREP-SUPERFICIE-EDITAR-RESPUESTA
 * §6, pieza 1: +11, 8R/3V).
 *
 * La guarda #119 entra entera como sus 4R: editar el
 * texto de una respuesta no toca su tarjeta (sources y
 * evidence byte a byte), escribe su procedencia
 * (editedAt, y solo eso acompaña al texto) y no existe
 * norma contraria que obligue a soltar el artefacto
 * para guardar (el anti-R-E3). Los rechazos nombran su
 * razón y no componen nada: turno de la persona,
 * turno fallido, turno bajo la frontera del resumen y
 * texto vacío; fuera de rango es not-found. La pieza
 * compone el array nuevo: el turno tocado es un objeto
 * nuevo y los demás son los mismos.
 */
import { describe, it, expect } from "vitest";
import { editAnswerText, type AnswerEditTurn } from "./answerEdit.js";

const AT = "2026-11-28T10:00:00.000Z";
const EDITED_AT = "2026-11-28T18:30:00.000Z";

/** El turno de la fixture: la forma mínima de la pieza
 * más los campos que el turno guardado lleva y la
 * edición no lee (la ruta, el veredicto, el sello). */
type FixtureTurn = AnswerEditTurn & {
  route?: string;
  judgeMode?: string;
  judgeStatus?: string;
  warnings?: string[];
  at?: string;
};

function assistantTurn(extra: Partial<FixtureTurn> = {}): FixtureTurn {
  return {
    role: "assistant",
    text: "El cielo se ve azul por la dispersión de Rayleigh, como recoge la guía «El cielo» (p. 12).",
    route: "model-judged",
    judgeMode: "full",
    judgeStatus: "verified",
    warnings: ["source-truncated"],
    sources: [
      { title: "El cielo y la luz", body: "La dispersión de Rayleigh…", truncated: true, rawScore: 0.87 },
      { title: "Óptica atmosférica", body: "El aire dispersa…", rawScore: 0.72 },
    ],
    evidence: { highlight: "dispersión de Rayleigh", label: "Comprobación completa", title: "El cielo y la luz" },
    at: AT,
    ...extra,
  };
}

function userTurn(text = "¿por qué el cielo es azul?"): FixtureTurn {
  return { role: "user", text, at: AT };
}

describe("editar respuestas · la guarda #119", () => {
  it("editar el texto deja sources byte a byte igual (R)", () => {
    const turn = assistantTurn();
    const before = JSON.stringify(turn.sources);
    const r = editAnswerText({ summarizedTurns: 0, turns: [userTurn(), turn] }, 1, "Texto corregido a mano.", EDITED_AT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(r.turns[1].sources)).toBe(before);
    expect(r.turns[1].sources).toEqual(turn.sources);
  });

  it("editar el texto deja evidence byte a byte igual (R)", () => {
    const turn = assistantTurn();
    const before = JSON.stringify(turn.evidence);
    const r = editAnswerText({ summarizedTurns: 0, turns: [turn] }, 0, "Otro texto, misma tarjeta.", EDITED_AT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(r.turns[0].evidence)).toBe(before);
    expect(r.turns[0].evidence).toEqual(turn.evidence);
  });

  it("la marca editedAt se escribe y solo ella acompaña al texto (R)", () => {
    const turn = assistantTurn();
    const r = editAnswerText({ summarizedTurns: 0, turns: [turn] }, 0, "Texto nuevo.", EDITED_AT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const edited = r.turns[0];
    expect(edited.editedAt).toBe(EDITED_AT);
    expect(edited.text).toBe("Texto nuevo.");
    // Nada más cambia: el turno editado, sin text ni
    // editedAt, es el de antes comparado entero.
    const { text: _t, editedAt: _e, ...restEdited } = edited;
    const { text: _t0, ...restOriginal } = turn;
    expect(restEdited).toEqual(restOriginal);
    // Y el de entrada no gana la marca ni pierde su texto.
    expect(turn.editedAt).toBeUndefined();
    expect(turn.text).toContain("Rayleigh");
  });

  it("la edición que retira toda cita del texto conserva la tarjeta entera (R, el anti-R-E3)", () => {
    const turn = assistantTurn();
    const r = editAnswerText(
      { summarizedTurns: 0, turns: [turn] },
      0,
      "El cielo es azul porque el aire dispersa la luz. Nada más.",
      EDITED_AT,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.turns[0].sources).toEqual(turn.sources);
    expect(r.turns[0].evidence).toEqual(turn.evidence);
    expect(r.turns[0].text).not.toContain("«");
  });
});

describe("editar respuestas · los rechazos nombran su razón", () => {
  it("rehúsa un turno de la persona, not-answer (R)", () => {
    const conv = { summarizedTurns: 0, turns: [userTurn(), assistantTurn()] };
    const r = editAnswerText(conv, 0, "reescrito", EDITED_AT);
    expect(r).toEqual({ ok: false, reason: "not-answer" });
    expect(conv.turns[0].text).toBe("¿por qué el cielo es azul?");
  });

  it("rehúsa un turno bajo la frontera del resumen, summarized (R)", () => {
    const conv = { summarizedTurns: 2, turns: [userTurn(), assistantTurn(), userTurn("¿y de noche?"), assistantTurn()] };
    const r = editAnswerText(conv, 1, "reescrito", EDITED_AT);
    expect(r).toEqual({ ok: false, reason: "summarized" });
    // El primero tras la frontera sí se edita: la
    // frontera es el índice, no la conversación.
    const ok = editAnswerText(conv, 3, "reescrito", EDITED_AT);
    expect(ok.ok).toBe(true);
  });

  it("rehúsa un turno failed, failed (R)", () => {
    const conv = { summarizedTurns: 0, turns: [userTurn(), assistantTurn({ failed: true, text: "" })] };
    const r = editAnswerText(conv, 1, "reescrito", EDITED_AT);
    expect(r).toEqual({ ok: false, reason: "failed" });
  });

  it("rehúsa el texto vacío o de solo espacios, empty, sin tocar el array (R)", () => {
    const turn = assistantTurn();
    const turns = [userTurn(), turn];
    const r = editAnswerText({ summarizedTurns: 0, turns }, 1, "   \n\t  ", EDITED_AT);
    expect(r).toEqual({ ok: false, reason: "empty" });
    expect(turns[1]).toBe(turn);
    expect(turn.text).toContain("Rayleigh");
    expect(turn.editedAt).toBeUndefined();
  });

  it("un índice fuera de rango rehúsa not-found y nada cambia (V)", () => {
    const turn = assistantTurn();
    const turns = [userTurn(), turn];
    for (const idx of [2, 99, -1]) {
      expect(editAnswerText({ summarizedTurns: 0, turns }, idx, "reescrito", EDITED_AT)).toEqual({
        ok: false,
        reason: "not-found",
      });
    }
    expect(turns[1]).toBe(turn);
    expect(turn.editedAt).toBeUndefined();
  });
});

describe("editar respuestas · el array nuevo", () => {
  it("los demás turnos y los demás campos del tocado quedan idénticos, comparados enteros (V)", () => {
    const first = userTurn();
    const touched = assistantTurn();
    const last = userTurn("¿y al atardecer?");
    const turns = [first, touched, last];
    const r = editAnswerText({ summarizedTurns: 0, turns }, 1, "Texto definitivo.", EDITED_AT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.turns).not.toBe(turns);
    expect(r.turns[0]).toBe(first);
    expect(r.turns[2]).toBe(last);
    expect(r.turns[1]).not.toBe(touched);
    expect(r.turns[1].at).toBe(touched.at);
    expect(r.turns[1].route).toBe(touched.route);
    expect(r.turns[1].judgeStatus).toBe(touched.judgeStatus);
    expect(r.turns[1].warnings).toEqual(touched.warnings);
    // El array de entrada queda como estaba.
    expect(turns[1]).toBe(touched);
    expect(touched.text).toContain("Rayleigh");
  });

  it("editar una respuesta de investigación deja research y researchReportId intactos (V)", () => {
    const research = { question: "¿cómo cruzaban los valles los acueductos?", steps: ["buscar", "contrastar"] };
    const turn = assistantTurn({ research, researchReportId: "rep-42" });
    const r = editAnswerText({ summarizedTurns: 0, turns: [turn] }, 0, "Respuesta corregida.", EDITED_AT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.turns[0].research).toEqual(research);
    expect(r.turns[0].researchReportId).toBe("rep-42");
    expect(r.turns[0].editedAt).toBe(EDITED_AT);
  });
});
