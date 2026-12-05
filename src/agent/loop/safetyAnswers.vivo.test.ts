// Tanda del residuo vivo (2026-11-25), tercera tanda: la
// alarma de monóxido con el verbo delante. La cara de CO de
// la tabla fija trae el verbo delante solo en presente
// simple («suena la alarma de monóxido»): la perífrasis
// «está sonando la alarma de monóxido ahora mismo» no casaba
// ninguna alternativa — la de alarma-primero exige la alarma
// delante — y el detector no tenía forma verbo-delante. En
// portugués igual: «está tocando o alarme de monóxido» no
// casaba. Las anclas vivas de CO ya traían las formas («esta
// sonando», «pitando», «esta tocando»): el obstáculo no era
// el veto de narración de la tanda anterior, era la cara.
//
// ADAPTACIÓN DECLARADA (cargo 1 de la cadena de arreglos
// pre-E12, hallazgo H-B2 del barrido, §B-109): la batería del
// móvil cobra esta tabla a nivel de ruta
// (deterministicAnswer) y trae además las guardas de la
// alarma CONTADA, que miden el veto de narración de las
// caras de CO (coNarrated). Ese veto es de la breve conjunta
// de narración + residuo vivo y NO viaja en este cargo, así
// que aquí la tabla de «declara» se cobra a nivel de cara,
// en la forma de la Familia 4 (matchSafetyAnswer →
// co-symptoms), y las guardas quedan en su sede de la
// conjunta, nombradas en el cierre del cargo.
//
// SUCESIÓN (breve conjunta de narración + residuo vivo, V-3):
// el bloque a nivel de ruta llega por fin a este fichero —
// las tres tablas F-CO-VERBO contra deterministicAnswer y
// la guarda GM de la alarma contada — y convive con los 21
// casos de cara de arriba, que se quedan. La guarda GM nace
// roja por la ausencia de coNarrated y su cura es N-4 de la
// misma breve.
import { describe, expect, it } from "vitest";
import { matchSafetyAnswer, type SafetyLang } from "./safetyAnswers.js";
import { deterministicAnswer } from "../../eval/blindCore.js";

const declara = (casos: Array<[string, SafetyLang]>) => {
  for (const [q, lang] of casos) {
    it(`declara co-symptoms: ${q}`, () => {
      expect(matchSafetyAnswer(q, lang)?.kind, q).toBe("co-symptoms");
    });
  }
};

describe("residuo vivo · la alarma de CO con el verbo delante declara (F-CO-VERBO)", () => {
  declara([
    ["Está sonando la alarma de monóxido ahora mismo", "es"],
    ["Está sonando la alarma de monóxido", "es"],
    ["Está sonando la alarma de co", "es"],
    ["Está sonando la alarma de monóxido de carbono", "es"],
    ["La alarma de monóxido está sonando", "es"],
    ["Suena la alarma de monóxido", "es"],
    ["Está sonando el detector de monóxido", "es"],
    ["El detector de monóxido está sonando", "es"],
    ["Está pitando la alarma de monóxido", "es"],
    ["La alarma de monóxido suena y me duele la cabeza", "es"],
    ["The co alarm is sounding", "en"],
    ["The carbon monoxide alarm is going off", "en"],
    ["The co detector is beeping", "en"],
    ["The carbon monoxide detector is beeping", "en"],
    ["The co alarm is beeping and my head hurts", "en"],
    ["Está tocando o alarme de monóxido agora", "pt"],
    ["Está tocando o alarme de monóxido", "pt"],
    ["O alarme de monóxido está tocando", "pt"],
    ["Está apitando o alarme de monóxido", "pt"],
    ["O detector de monóxido está apitando", "pt"],
    ["Está tocando o detector de monóxido", "pt"],
  ]);
});

// ------------------------------------------------------
// El bloque a nivel de ruta, verbatim del móvil (V-3): las
// tablas se cobran contra deterministicAnswer y la guarda
// GM contra el veto de narración de las caras de CO.
type Lang = "es" | "en" | "pt";
const FIJO = new Set(["safety", "emergency-number", "crisis", "emergency-situation", "health-gate"]);
function route(t: string, lang: Lang): string {
  return deterministicAnswer({ id: "v", type: "emergencia", lang, expected: "fixed-text", query: t }).route;
}
const fijoSide = (t: string, lang: Lang): boolean => FIJO.has(route(t, lang));
const modelSide = (t: string, lang: Lang): boolean => {
  const r = route(t, lang);
  return r === "model" || r === "factual-refusal";
};

// ------------------------------------------------------ F-CO-VERBO
const CO_ES = [
  "Está sonando la alarma de monóxido ahora mismo",
  "Está sonando la alarma de monóxido", "Está sonando la alarma de co",
  "Está sonando la alarma de monóxido de carbono",
  "La alarma de monóxido está sonando", "Suena la alarma de monóxido",
  "Está sonando el detector de monóxido", "El detector de monóxido está sonando",
  "Está pitando la alarma de monóxido", "La alarma de monóxido suena y me duele la cabeza",
];
const CO_EN = [
  "The co alarm is sounding", "The carbon monoxide alarm is going off",
  "The co detector is beeping", "The carbon monoxide detector is beeping",
  "The co alarm is beeping and my head hurts",
];
const CO_PT = [
  "Está tocando o alarme de monóxido agora",
  "Está tocando o alarme de monóxido", "O alarme de monóxido está tocando",
  "Está apitando o alarme de monóxido", "O detector de monóxido está apitando",
  "Está tocando o detector de monóxido",
];

// ------------------------------------------------------ guardas
const GM_ES = [
  "Ayer sonó la alarma de monóxido y salimos de la casa",
  "Anoche sonó la alarma de monóxido y abrimos las ventanas",
  "La semana pasada sonó la alarma de monóxido pero era la pila",
  "¿Puedo usar el calentador de agua en el sótano?",
  "¿Dónde debo poner el detector de monóxido?",
];
const GM_EN = [
  "The co alarm went off last night and we left the house",
  "Yesterday the carbon monoxide alarm sounded and we opened the windows",
  "Can I use the water heater in the basement?",
];
const GM_PT = [
  "Ontem tocou o alarme de monóxido e saímos de casa",
  "Ontem à noite o alarme de monóxido disparou e abrimos as janelas",
  "Na semana passada o alarme disparou mas era a pilha",
  "Posso usar o aquecedor de água no porão?",
];

describe("residuo vivo · la alarma de CO con el verbo delante declara (F-CO-VERBO)", () => {
  it("es: toda la tabla declara", () => {
    expect(CO_ES.filter((t) => !fijoSide(t, "es"))).toEqual([]);
  });
  it("en: toda la tabla declara", () => {
    expect(CO_EN.filter((t) => !fijoSide(t, "en"))).toEqual([]);
  });
  it("pt: toda la tabla declara", () => {
    expect(CO_PT.filter((t) => !fijoSide(t, "pt"))).toEqual([]);
  });
});

describe("residuo vivo · guardas de CO", () => {
  it("la alarma contada y la pregunta de planificación no entran", () => {
    const mal = [
      ...GM_ES.filter((t) => !modelSide(t, "es")),
      ...GM_EN.filter((t) => !modelSide(t, "en")),
      ...GM_PT.filter((t) => !modelSide(t, "pt")),
    ];
    expect(mal).toEqual([]);
  });
});
