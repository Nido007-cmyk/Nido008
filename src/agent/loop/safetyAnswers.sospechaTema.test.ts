/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · H-2 (contraste con el móvil,
 * lote 0.1.130): la cara de sospecha de CO disparaba la
 * evacuación ante preguntas de tema o de compra, porque
 * sus anclas existenciales desnudas («hay», «tem»,
 * «there is») casaban sin contexto: «¿hay detectores de
 * monóxido baratos?» recibía el «Salgan todos al aire
 * libre ahora mismo», medido en superficie en esta
 * pasada. La cura es la del móvil: el ancla se parte en
 * fuerte (dispara sola) y débil (solo con contexto de
 * presencia: un lugar de la casa o una petición de
 * acción). Las tablas son las de la batería del móvil,
 * con su sede. Nace en rojo contra la punta 7742b6f.
 */
import { describe, it, expect } from "vitest";
import { matchSafetyAnswer, type SafetyLang } from "./safetyAnswers.js";

const TEMA_O_COMPRA: Array<[string, SafetyLang]> = [
  ["¿hay detectores de monóxido baratos?", "es"],
  ["o monóxido de carbono tem cheiro?", "pt"],
  ["there is a carbon monoxide detector on sale", "en"],
  ["hay alarmas de monóxido de carbono en oferta", "es"],
  ["tem detector de monóxido na loja?", "pt"],
  ["¿hay monóxido de carbono en los hoteles?", "es"],
  ["¿hay detectores de monóxido en la tienda?", "es"],
  ["there is a carbon monoxide alarm for sale", "en"],
  ["¿el monóxido de carbono tiene olor?", "es"],
  ["what does carbon monoxide smell like?", "en"],
];

const SOSPECHA_CON_CONTEXTO: Array<[string, SafetyLang]> = [
  ["hay monóxido de carbono en mi casa, ¿qué hago?", "es"],
  ["tem monóxido de carbono na minha casa, o que faço?", "pt"],
  ["there is carbon monoxide in my house, what do i do", "en"],
  ["hay monóxido de carbono en la cocina", "es"],
  ["tem monóxido na cozinha", "pt"],
  ["there is carbon monoxide in the kitchen", "en"],
  ["hay monóxido de carbono en casa", "es"],
  ["hay monóxido, ¿qué hago?", "es"],
  ["acho que tem monóxido em casa", "pt"],
];

describe("auditoría final · H-2: la sospecha de CO no evacúa ante el tema o la compra", () => {
  it.each(TEMA_O_COMPRA)("tema o compra, sin evacuación: «%s»", (texto, lang) => {
    expect(matchSafetyAnswer(texto, lang)).toBeNull();
  });

  it.each(SOSPECHA_CON_CONTEXTO)("sospecha con contexto → co-suspect: «%s»", (texto, lang) => {
    expect(matchSafetyAnswer(texto, lang)?.kind).toBe("co-suspect");
  });
});
