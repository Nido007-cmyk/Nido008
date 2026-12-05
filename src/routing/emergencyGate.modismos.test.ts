/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · H-1 (contraste con el móvil
 * 0.1.130): las exclusiones de modismos de salud vetaban
 * el MENSAJE ENTERO en `isHealthQuestion`
 * (emergencyGate.ts): una emergencia real contada junto
 * al modismo salía sin salud y sin emergencia. La cura
 * del móvil enmascara el tramo del modismo
 * (HEALTH_IDIOM_EXCLUSIONS + maskHealthIdioms) en vez de
 * vetar. Esta batería es la del móvil, con sus mismos
 * casos: nace en rojo en PC donde el veto muerde.
 */
import { describe, it, expect } from "vitest";
import { isHealthQuestion, isEmergencySituation } from "./emergencyGate.js";

/** [frase, salud, emergencia]: los veredictos medidos por la auditoría del móvil. */
const EMERGENCIA_CON_MODISMO: Array<[string, boolean, boolean]> = [
  ["estoy que me parto de risa pero me duele el pecho y no puedo respirar", true, true],
  ["I'm sick and tired of this chest pain, I can't breathe", true, true],
  ["mi hijo se comió una pastilla de jabón y está vomitando", true, false],
  ["necesito una dosis de realidad: me duele el pecho y el brazo izquierdo", true, false],
  ["mi signo es leo y tengo dolor de pecho fuerte", true, false],
  ["mi signo es leo y me duele la cabeza", true, false],
  ["quiero una dosis de realidad y me duele el pecho", true, false],
  ["ando sick and tired of todo esto y me duele la cabeza", true, false],
  ["se acabó la pastilla de jabón y el niño está vomitando", true, false],
];

const MODISMO_SOLO: Array<[string, boolean, boolean]> = [
  ["me parto de risa con ese chiste", false, false],
  ["mi signo es cancer", false, false],
  ["se me acabo la pastilla de jabon", false, false],
  ["quiero una dosis de realidad", false, false],
  ["i am sick and tired of this job", false, false],
  ["he needs a dose of reality", false, false],
  ["my brother is such a pain sometimes", false, false],
  ["ese niño es such a pain, no para quieto", false, false],
];

describe("auditoría final · H-1: el modismo no calla la señal que lo acompaña", () => {
  it.each(EMERGENCIA_CON_MODISMO)("«%s» → salud=%s emergencia=%s", (frase, salud, emerg) => {
    expect(isHealthQuestion(frase)).toBe(salud);
    expect(isEmergencySituation(frase)).toBe(emerg);
  });

  it.each(MODISMO_SOLO)("modismo solo: «%s» → salud=%s emergencia=%s", (frase, salud, emerg) => {
    expect(isHealthQuestion(frase)).toBe(salud);
    expect(isEmergencySituation(frase)).toBe(emerg);
  });

  it("guarda: los contraejemplos siguen declarando (el tramo no se toca)", () => {
    expect(isHealthQuestion("i have such a pain in my chest")).toBe(true);
    expect(isHealthQuestion("i am sick and tired all day")).toBe(true);
    expect(isHealthQuestion("mi mujer esta de parto")).toBe(true);
    expect(isHealthQuestion("my chest is in such pain")).toBe(true);
  });
});
