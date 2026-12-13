/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * answerEditSurface.contract.test.ts — la superficie de
 * la edición de respuestas en el renderer, como
 * contrato sobre la fuente de `App.tsx`
 * (PREP-SUPERFICIE-EDITAR-RESPUESTA §6, pieza 3:
 * +7, 5R/2V).
 *
 * La acción «Editar respuesta» se pinta solo donde la
 * §2 manda: fila de asistente con burbuja, no fallida,
 * no resumida (la frontera la calcula ChatView con
 * `summarizedTurns` y el envío en curso) y sin editor
 * ya abierto. El editor abre con el texto crudo
 * guardado, nunca con la sustitución de estilo que la
 * fila enseñaba; Cancelar no invoca el canal (su
 * nombre aparece una sola vez en la superficie, en el
 * camino de guardar); Guardar invoca
 * `conversationEditAnswer` con la carga firmada y
 * refresca al ok; la marca «Editada» se pinta en la
 * fila de metadatos cuando `editedAt` existe.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const appSrc = readAppSource();

const rowStart = appSrc.indexOf("const TurnRow");
const rowEnd = appSrc.indexOf("function ChatView(", rowStart);
const row = appSrc.slice(rowStart, rowEnd);
const chatEnd = indexOfTopLevel(appSrc, "\nfunction ", rowEnd + 10);
const chat = appSrc.slice(rowEnd, chatEnd);

function locale(lang: string): Record<string, Record<string, string>> {
  return JSON.parse(readFileSync(join(HERE, "..", "..", "src", "i18n", "locales", `${lang}.json`), "utf8"));
}

describe("Editar respuestas · la superficie del renderer", () => {
  it("la acción se pinta solo donde la §2 manda, con su letra ×3 (R)", () => {
    // La letra existe en los tres idiomas.
    for (const lang of ["es", "en", "pt"]) {
      expect(locale(lang).pcSurface.editAnswer, lang).toBeTruthy();
    }
    // La fila la pinta con su clave, tras la puerta de
    // la burbuja y fuera de los turnos fallidos.
    expect(row).toContain('P("editAnswer")');
    const actionAt = row.indexOf('P("editAnswer")');
    const gateAt = row.lastIndexOf("canEdit", actionAt);
    expect(gateAt).toBeGreaterThan(-1);
    expect(row.slice(gateAt, actionAt)).toContain("t.failed");
    expect(row.slice(gateAt, actionAt)).toContain('t.text.trim() === ""');
    // La frontera y el vuelo los calcula quien pasa la
    // prop: ChatView nombra summarizedTurns y sending.
    const canEditAt = chat.indexOf("canEdit");
    expect(canEditAt).toBeGreaterThan(-1);
    expect(chat.slice(Math.max(0, canEditAt - 200), canEditAt + 200)).toContain("summarizedTurns");
    expect(chat.slice(Math.max(0, canEditAt - 200), canEditAt + 200)).toContain("sending");
  });

  it("al abrir, el editor trae el texto crudo guardado y no la sustitución de estilo (R)", () => {
    // El editor es su propio componente y su borrador
    // nace del texto guardado del turno.
    const editorAt = appSrc.indexOf("function AnswerEditor");
    expect(editorAt).toBeGreaterThan(-1);
    const editor = appSrc.slice(editorAt, indexOfTopLevel(appSrc, "\nfunction ", editorAt + 10));
    expect(editor).toContain("useState(initial)");
    expect(editor).not.toContain("styleText");
    // Y la fila lo monta con el texto del turno, no con
    // el de estilo que puede estar enseñando.
    const mountAt = row.indexOf("<AnswerEditor");
    expect(mountAt).toBeGreaterThan(-1);
    expect(row.slice(mountAt, mountAt + 300)).toContain("initial={t.text}");
    expect(row.slice(mountAt, mountAt + 300)).not.toContain("styleText");
  });

  it("cancelar no invoca el canal: su nombre aparece una sola vez, en el camino de guardar (R)", () => {
    const hits = appSrc.split("conversationEditAnswer").length - 1;
    expect(hits).toBe(2); // el tipo del puente y la llamada de guardar
    // Esc cancela: el editor cobra la tecla y llama a
    // su cancelar, que es estado local de ChatView.
    const editorAt = appSrc.indexOf("function AnswerEditor");
    const editor = appSrc.slice(editorAt, indexOfTopLevel(appSrc, "\nfunction ", editorAt + 10));
    expect(editor).toContain('"Escape"');
    expect(editor).toContain("onCancel");
    expect(editor).not.toContain("conversationEditAnswer");
    expect(row).toContain('P("editAnswerCancel")');
  });

  it("guardar invoca el canal con la carga firmada y refresca al ok (R)", () => {
    const callAt = chat.indexOf("conversationEditAnswer(");
    expect(callAt).toBeGreaterThan(-1);
    const callRegion = chat.slice(callAt, callAt + 400);
    expect(callRegion).toContain("conversationId");
    expect(callRegion).toContain("turnIndex");
    expect(callRegion).toContain("text");
    expect(chat.slice(callAt, callAt + 800)).toContain("refresh()");
    // El fallo deja su línea: vacío con su clave y el
    // resto con la suya, en los tres idiomas.
    expect(chat).toContain('P("editAnswerFailed")');
    for (const lang of ["es", "en", "pt"]) {
      expect(locale(lang).pcSurface.editAnswerEmpty, lang).toBeTruthy();
      expect(locale(lang).pcSurface.editAnswerFailed, lang).toBeTruthy();
    }
  });

  it("la marca «Editada» se pinta en la fila de metadatos cuando editedAt existe, con su clave ×3 (R)", () => {
    for (const lang of ["es", "en", "pt"]) {
      expect(locale(lang).pcSurface.answerEdited, lang).toBeTruthy();
    }
    const metaAt = row.indexOf('className="meta-row"');
    expect(metaAt).toBeGreaterThan(-1);
    const meta = row.slice(metaAt, metaAt + 1600);
    expect(meta).toContain("t.editedAt");
    expect(meta).toContain('P("answerEdited")');
  });

  it("los turnos de la persona nunca ofrecen la acción (V)", () => {
    // La rama de la persona vuelve antes: la acción
    // vive entera en la rama de asistente.
    const userReturnAt = row.indexOf('t.role === "user"');
    expect(userReturnAt).toBeGreaterThan(-1);
    expect(row.indexOf('P("editAnswer")')).toBeGreaterThan(userReturnAt);
    expect(row.slice(0, row.indexOf("const readId"))).not.toContain('P("editAnswer")');
  });

  it("con un envío en curso ninguna fila ofrece la acción (V)", () => {
    // La puerta de ChatView lleva el envío en su
    // expresión, y el editor abierto muere al enviar:
    // su estado se limpia cuando sending cambia.
    const canEditAt = chat.indexOf("canEdit={");
    expect(canEditAt).toBeGreaterThan(-1);
    expect(chat.slice(canEditAt, canEditAt + 160)).toContain("!sending");
  });
});
