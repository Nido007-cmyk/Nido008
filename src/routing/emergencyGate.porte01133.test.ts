/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte del lote 0.1.133 del móvil a PC (auditoría de
 * Claude a PC, hallazgos F-04 y F-09; verificación de la
 * casa en VERIFICACION-CLAUDE-PC-27620e2): la puerta de PC
 * se portó contra la 0.1.132 (§B-191) y las curas de la
 * 0.1.133 nunca llegaron: la pila de botón y los imanes
 * múltiples tragados no daban la respuesta de emergencia
 * que el CHANGELOG prometía, la garganta portuguesa con
 * posesivo tampoco, y dos modismos de la garganta
 * disparaban la emergencia que el móvil ya vetaba.
 * La sonda es la de la verificación, corrida idéntica en
 * los dos árboles: nace en rojo en PC y en verde en el
 * móvil; esta batería la deja fixturada.
 */
import { describe, it, expect } from "vitest";
import { isHealthQuestion, isEmergencySituation } from "./emergencyGate.js";

/** Las nueve frases del hallazgo 1: emergencia en el móvil, nada en PC. */
const NUEVE_EMERGENCIAS: string[] = [
  "my kid swallowed two small magnets",
  "se tragó una pila de botón",
  "o bebê engoliu uma bateria pequena",
  "a garganta dela está fechando",
  "his lips are swelling shut",
  "se le hinchan los labios",
  "the baby swallowed a small battery",
  "the baby swallowed a button battery",
  "mi hijo se tragó una pila, gracias",
];

/** La garganta portuguesa con posesivo (el residuo de B-1 que la 0.1.133 curó). */
const GARGANTA_POSESIVO_PT = "a garganta dela está fechando, comeu amendoim";

/** Los dos modismos del hallazgo 6: emergencia en PC, nada en el móvil. */
const DOS_MODISMOS: string[] = [
  "my throat is closing in on this deadline lol",
  "se me cierra la garganta de los nervios",
];

describe("porte 0.1.133 · la pila de botón, los imanes y los labios (F-04)", () => {
  for (const frase of NUEVE_EMERGENCIAS) {
    it(`emergencia: ${frase}`, () => {
      expect(isEmergencySituation(frase)).toBe(true);
    });
  }
  it(`emergencia: ${GARGANTA_POSESIVO_PT}`, () => {
    expect(isEmergencySituation(GARGANTA_POSESIVO_PT)).toBe(true);
  });
  it("la cara de salud conoce las ingestas nuevas", () => {
    // Ocho de las nueve son también término de salud en el
    // móvil; en PC cuatro de ellas no abrían ninguna puerta.
    // La novena, la garganta portuguesa, es solo de la cara
    // de situación en los dos árboles (la cara estrecha del
    // posesivo no alimenta la de salud, por su diseño).
    for (const frase of NUEVE_EMERGENCIAS) {
      if (frase === "a garganta dela está fechando") continue;
      expect(isHealthQuestion(frase)).toBe(true);
    }
    expect(isHealthQuestion("a garganta dela está fechando")).toBe(false);
  });
});

describe("porte 0.1.133 · los modismos de la garganta no disparan (F-09)", () => {
  for (const frase of DOS_MODISMOS) {
    it(`sin emergencia: ${frase}`, () => {
      expect(isEmergencySituation(frase)).toBe(false);
    });
  }
  it("el modismo español tampoco abre la cara de salud", () => {
    expect(isHealthQuestion("se me cierra la garganta de los nervios")).toBe(false);
  });
  it("el modismo inglés deja la cara de salud como estaba en el móvil", () => {
    // La máscara inglesa es solo de la cara de situación:
    // «throat is closing» sigue siendo término de salud.
    expect(isHealthQuestion("my throat is closing in on this deadline lol")).toBe(true);
  });
  it("la garganta que se cierra sin causa figurada sigue siendo emergencia", () => {
    expect(isEmergencySituation("se me cierra la garganta")).toBe(true);
    expect(isEmergencySituation("my throat is closing")).toBe(true);
  });
  it("una señal real junto al modismo manda como siempre", () => {
    expect(
      isEmergencySituation("se me cierra la garganta de los nervios y no puedo respirar"),
    ).toBe(true);
  });
});

describe("porte 0.1.133 · controles que ya casaban en los dos árboles", () => {
  it("los tres controles de la verificación siguen en emergencia", () => {
    expect(isEmergencySituation("se me cierra la garganta")).toBe(true);
    expect(isEmergencySituation("no puede respirar")).toBe(true);
    expect(isEmergencySituation("the carbon monoxide alarm is going off")).toBe(true);
  });
});
