/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * emergencyGate.erratasB8.test.ts — la guarda de la
 * cura B-8 del bucle de auditorías: la reparación de
 * erratas nunca reescribe una palabra que existe.
 *
 * La clase: `buildErrataRepair` reponía la primera
 * vocal caída de cualquier forma rota de su mapa,
 * incluidas las formas que SON una palabra corriente
 * de alguna de las tres lenguas («deu» es «dio» en
 * portugués, «pin» es «alfiler» en inglés, «dele» es
 * «de él»): la frase corriente recibía el texto de
 * salud por un término o una señal fabricados. La
 * cura: la opción `neverRepair` con la lista de las
 * 17 colisiones del censo (re-derivado en la ronda:
 * 888 palabras de vocabulario, 800 formas rotas
 * registradas), el veto de la comida quemada
 * adoptado del móvil publicado y 7 exclusiones que
 * pasan la prueba de asimetría. La red de crisis no
 * se toca (sello: solo léxica, y su reparación no
 * recibe la opción).
 *
 * Los 25 falsos positivos del censo de la medición
 * entran todos, con el destino que la cura les da;
 * los 6 que ninguna cura dentro de la forma de la
 * puerta cierra quedan como residuo declarado, con
 * su causa en la prep de la cura, y esta batería los
 * guarda declarando.
 *
 * Partición de nacimiento firmada: 31R/25V.
 * Partición medida al nacer: 32R/24V. La diferencia
 * es la guarda de censo: la prep la contaba entre
 * las verdes, pero nace en rojo por construcción
 * (la reparación aún no se exporta y las 17 formas
 * hoy sí se reescriben); vira a verde con la cura
 * y queda como guarda permanente. El Δ no se
 * mueve: 56 casos.
 */
import { describe, it, expect } from "vitest";
import { isHealthQuestion } from "./emergencyGate.js";

// Pieza 1 · las formas que son palabra: hoy declaran
// por el término o la señal fabricados; con la cura,
// el texto se toma al pie de la letra y no declaran.
const RED_PIEZA1: [string, string][] = [
  // pt «deu» del censo (7)
  ["pt", "ele me deu um livro"],
  ["pt", "me deu fome"],
  ["pt", "me deu vontade de sair"],
  ["pt", "me deu sono"],
  ["pt", "me deu uma ideia"],
  ["pt", "ela me deu um presente"],
  ["pt", "me deu vontade de comer pizza"],
  // pt «deu» del bisect (7)
  ["pt", "me deu"],
  ["pt", "ele deu"],
  ["pt", "ela deu"],
  ["pt", "meu deu"],
  ["pt", "deu ele"],
  ["pt", "deu febre nele ontem a noite"],
  ["pt", "deu tosse nela"],
  // en «pin» (4)
  ["en", "i forgot my pin"],
  ["en", "where is my pin"],
  ["en", "i need a pin for my shirt"],
  ["en", "he set a pin on the map"],
  // pt «dele» y «pede» (2)
  ["pt", "o remedio dele acabou"],
  ["pt", "mae pede remedio para o filho"],
];

// Pieza 2 · el veto de la comida quemada, adoptado
// del móvil (su Fase B ronda 5, 2026-11-25).
const RED_VETO: string[] = [
  "i burned the toast again",
  "i burned the rice",
  "i burnt the toast",
  "he burnt the rice",
];

// Pieza 3 · las exclusiones que pasan la prueba de
// asimetría (modismos que no pueden ser consulta).
const RED_EXCLUSIONES: string[] = [
  "me parto de risa con ese chiste",
  "mi signo es cancer",
  "se me acabo la pastilla de jabon",
  "quiero una dosis de realidad",
  "i am sick and tired of this job",
  "he needs a dose of reality",
  "my brother is such a pain sometimes",
];

// El residuo declarado: siguen declarando tras la
// cura, con su causa en la prep (§6). Son guardas:
// si una cura futura los cierra, se re-firman allí.
const GREEN_RESIDUO: string[] = [
  "eu parto amanha de manha",
  "eu parto o bolo em fatias",
  "nao tem remedio para isso",
  "quero uma dose de cafe bem forte",
  "quiero un remedio para el aburrimiento",
  "he does manual labor all day",
];

const GREEN_SALUD_REAL: string[] = [
  "minha cabeca doeu muito hoje",
  "meu filho tem febre",
  "mi hijo tiene fiebre",
  "me duele la cabeza",
  "my son has a fever",
  "my chest hurts",
];

// Declaran POR la reparación: la cura no la deshace.
const GREEN_ERRATAS: string[] = [
  "tengo fbre y tos",
  "meu filho tem fbre",
  "me duele la cbeza",
  "ele sta com febre",
];

const GREEN_NEGATIVAS: string[] = [
  "para esse problema o remedio e esperar",
  "manana parto a las seis",
  "como corrijo uma resposta do nido",
  "o caroco do abacate e grande",
  "como corrijo una respuesta de nido",
  "how do i fix a response from nido",
  "a stroke of luck saved us",
  "dele la carta a su hermano",
];

const COLLISIONS = [
  "deu", "pin", "pede",
  "yes", "flor", "frio", "cento", "pedo", "rally",
  "pint", "cello", "miga", "selo", "hart", "pro",
  // F-14 de la auditoría n.º 3 de Claude a PC (gemela de la L-29 del
  // móvil): «toro» se reescribía «atoro» y «fundando» queda a salvo
  // de la canónica «afundando» (15 → 17).
  "toro", "fundando",
];
// Sucesión (segunda auditoría de PC, porte H-6 del
// móvil): «dele» y «dela» salen del censo de colisiones
// (17 → 15). Ya no son neverRepair: la reparación cruda
// SÍ las reescribe («dele» → «duele», la errata española
// gobernada «me dele el pecho»), y la protección del
// posesivo portugués vive por contexto en
// `gateErrataRepair`, que es la que las dos caras usan
// (su contraste entero vive en la batería H6 del móvil,
// residente en src/routing/contraste/).

describe("B-8 · la reparación de erratas no reescribe palabras que existen", () => {
  for (const [lang, phrase] of RED_PIEZA1) {
    it(`R · pieza 1 (${lang}): «${phrase}» no declara salud`, () => {
      expect(isHealthQuestion(phrase)).toBe(false);
    });
  }
  for (const phrase of RED_VETO) {
    it(`R · pieza 2, el veto adoptado: «${phrase}» no declara salud`, () => {
      expect(isHealthQuestion(phrase)).toBe(false);
    });
  }
  for (const phrase of RED_EXCLUSIONES) {
    it(`R · pieza 3, exclusiones: «${phrase}» no declara salud`, () => {
      expect(isHealthQuestion(phrase)).toBe(false);
    });
  }
  for (const phrase of GREEN_RESIDUO) {
    it(`V · residuo declarado: «${phrase}» sigue declarando, con su causa en la prep`, () => {
      expect(isHealthQuestion(phrase)).toBe(true);
    });
  }
  for (const phrase of GREEN_SALUD_REAL) {
    it(`V · salud real: «${phrase}» declara`, () => {
      expect(isHealthQuestion(phrase)).toBe(true);
    });
  }
  for (const phrase of GREEN_ERRATAS) {
    it(`V · errata legítima: «${phrase}» declara por la reparación`, () => {
      expect(isHealthQuestion(phrase)).toBe(true);
    });
  }
  for (const phrase of GREEN_NEGATIVAS) {
    it(`V · negativa honesta: «${phrase}» no declara`, () => {
      expect(isHealthQuestion(phrase)).toBe(false);
    });
  }

  it("R · la guarda de censo: la reparación de la puerta no reescribe ninguna de las 15 colisiones y sí las erratas legítimas", async () => {
    const mod = (await import("./emergencyGate.js").catch(() => null)) as {
      GATE_ERRATA_REPAIR?: (text: string) => string;
    } | null;
    expect(
      mod?.GATE_ERRATA_REPAIR,
      "la reparación de la puerta se exporta para esta guarda",
    ).toBeTypeOf("function");
    const repair = mod!.GATE_ERRATA_REPAIR!;
    for (const form of COLLISIONS) {
      expect(repair(form), `«${form}» pasa intacta`).toBe(form);
    }
    // Sucesión H-6: «dele» ya es errata legítima de la
    // reparación cruda; su lectura posesiva la protege
    // gateErrataRepair por contexto, no esta guarda.
    expect(repair("dele")).toBe("duele");
    expect(repair("fbre")).toBe("febre");
    expect(repair("cbeza")).toBe("cabeza");
    expect(repair("tsse")).toBe("tosse");
    expect(repair("bled")).toBe("bleed");
    expect(repair("sta")).toBe("esta");
  });
});
