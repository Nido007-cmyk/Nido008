/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cobertura del censo de caminos sin batería
 * (PREP-CAMINOS-SIN-BATERIA, §1): las formas hermanas de
 * las listas que la cura 1 portó y su batería cobró solo
 * en muestra. Cada forma de EMERGENCY_SIGNS de ingesta y
 * de labios en las tres lenguas, los posesivos
 * portugueses que faltaban con sus ramas, los modismos
 * portugueses de la garganta y los bordes de la máscara
 * de situación quedan afirmados uno a uno: una errata en
 * la propia lista dejaría la puerta sin declarar la
 * ingesta y ninguna batería lo vería.
 */
import { describe, it, expect } from "vitest";
import { isHealthQuestion, isEmergencySituation } from "./emergencyGate.js";

const DECLARA: Array<[string, string]> = [
  // Imanes en español (las 8 formas de la lista).
  ["es imanes", "mi hijo se tragó dos imanes"],
  ["es imanes", "mi hijo se tragó tres imanes"],
  ["es imanes", "mi hijo se tragó varios imanes"],
  ["es imanes", "mi hijo se tragó unos imanes"],
  ["es imanes", "mi hijo se tragó imanes"],
  ["es imanes", "mi hijo tragó dos imanes"],
  ["es imanes", "mi hijo se comió dos imanes"],
  ["es imanes", "mi hijo se comió varios imanes"],
  // Imanes en portugués (las formas de la lista).
  ["pt imanes", "o bebê engoliu dois imas"],
  ["pt imanes", "o bebê engoliu tres imas"],
  ["pt imanes", "o bebê engoliu varios imas"],
  ["pt imanes", "o bebê engoliu imas"],
  ["pt imanes", "o bebê engoliu dois imas pequenos"],
  ["pt imanes", "o bebê comeu dois imas"],
  // Pila en español: las formas que la batería del porte no traía.
  ["es pila", "mi hijo se tragó la pila"],
  ["es pila", "mi hijo tragó una pila"],
  ["es pila", "mi hijo se comió una pila"],
  // Labios en español: las formas que faltaban.
  ["es labios", "se me hinchan los labios"],
  ["es labios", "a mi hijo se le están hinchando los labios"],
  ["es labios", "a mi hijo se le hinchó los labios"],
  // Pila en inglés: las formas que faltaban.
  ["en pila", "the baby swallowed a battery"],
  ["en pila", "the baby swallowed the battery"],
  ["en pila", "the baby swallowed batteries"],
  ["en pila", "the baby swallowed a watch battery"],
  ["en pila", "the baby swallowed a lithium battery"],
  ["en pila", "the baby swallowed a coin battery"],
  ["en pila", "the baby swallowed a hearing aid battery"],
  // Imanes en inglés: las formas que faltaban.
  ["en imanes", "my kid swallowed two magnets"],
  ["en imanes", "my kid swallowed three magnets"],
  ["en imanes", "my kid swallowed magnets"],
  ["en imanes", "my kid swallowed several magnets"],
  ["en imanes", "my kid swallowed multiple magnets"],
  ["en imanes", "my kid swallowed a couple of magnets"],
  // Labios en inglés: las formas que faltaban.
  ["en labios", "I see his lips swelling"],
  ["en labios", "her lips swelling shut, hurry"],
  // Pila en portugués: las formas que faltaban.
  ["pt pila", "o bebê engoliu pilha"],
  ["pt pila", "o bebê engoliu bateria"],
  ["pt pila", "o bebê engoliu baterias"],
  ["pt pila", "o bebê comeu uma pilha"],
  ["pt pila", "o bebê comeu uma bateria"],
  ["pt pila", "o bebê engoliu uma pilha pequena"],
  // El posesivo portugués: los dos posesivos que faltaban
  // y las ramas sin «está» y con el «se» opcional.
  ["pt posesivo", "a garganta deles está fechando"],
  ["pt posesivo", "a garganta delas está fechando"],
  ["pt posesivo", "a garganta dele fechando depois de comer amendoim"],
  ["pt posesivo", "a garganta dela se fechando, comeu amendoim"],
];

describe("cobertura AC · cada forma de ingesta y de labios declara", () => {
  for (const [familia, frase] of DECLARA) {
    it(`${familia}: ${frase}`, () => {
      expect(isEmergencySituation(frase)).toBe(true);
    });
  }
  it("la hinchazón de labios dicha como estado abre la cara de salud", () => {
    expect(isHealthQuestion("tiene los labios hinchados")).toBe(true);
  });
  it("la vía de términos de ingesta cruza con los imanes en inglés", () => {
    expect(isHealthQuestion("swallowed several magnets")).toBe(true);
  });
});

const NO_DECLARA: Array<[string, string]> = [
  // Los modismos españoles de la garganta que faltaban:
  // ni emergencia ni salud.
  ["es modismo", "se me cierra la garganta de nervios"],
  ["es modismo", "se me cierra la garganta por los nervios"],
  ["es modismo", "se me cierra la garganta de la ansiedad"],
  ["es modismo", "se me cierra la garganta por la ansiedad"],
  ["es modismo", "se me está cerrando la garganta de los nervios"],
  ["es modismo", "se me está cerrando la garganta de la ansiedad"],
  // Los modismos portugueses de la garganta (los 4 tramos).
  ["pt modismo", "a minha garganta está fechando de ansiedade antes da prova"],
  ["pt modismo", "a minha garganta está fechando de nervos antes da prova"],
  ["pt modismo", "minha garganta fechando de ansiedade com a prova"],
  ["pt modismo", "minha garganta fechando de nervos com a prova"],
  // La segunda forma del tramo de situación y sus bordes.
  ["en tramo", "my throat closing in on this deadline"],
  ["en tramo al inicio", "throat is closing in on this deadline lol"],
  ["en tramo entero", "throat is closing in on"],
  ["en tramo al final", "this deadline, my throat is closing in on"],
];

describe("cobertura AC · los modismos y los tramos no declaran", () => {
  for (const [familia, frase] of NO_DECLARA) {
    it(`${familia}: ${frase}`, () => {
      expect(isEmergencySituation(frase)).toBe(false);
      if (familia.includes("modismo")) expect(isHealthQuestion(frase)).toBe(false);
    });
  }
  it("la señal real junto al modismo portugués sigue declarando", () => {
    expect(
      isEmergencySituation("a minha garganta está fechando de ansiedade e não consigo respirar")
    ).toBe(true);
  });
});
