/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 11 · cura H-1: la cara de sospecha de CO (`co-suspect`).
 *
 * El tema de monóxido de la sección Emergencia guarda la
 * consulta «Creo que hay monóxido de carbono en casa, ¿qué
 * hago?» y ninguna cara la reconocía: la de síntomas exige
 * síntoma y la de peligro exige aparato dentro, así que la
 * sospecha a secas — la forma natural de contarlo — caía a
 * la ruta del modelo sin suelo léxico, en las tres lenguas.
 * La cura es de la tabla, no de la frase del botón: la cara
 * nueva vive tras la de peligro y antes de la del número,
 * hereda el veto de narración de sus hermanas y sirve el
 * texto de síntomas (ante presencia posible de CO, la
 * acción sellada es salir y llamar; el texto de peligro
 * abre con un «No.» a una pregunta de planificación que la
 * persona no hizo). La partida gemela del móvil va en su
 * siguiente versión, con esta batería como plantilla.
 *
 * Nacimiento: 12 rojos (las tres consultas exactas del
 * botón, leídas de los locales, y tres variantes gobernadas
 * por lengua) y 11 guardas verdes (los síntomas y el
 * peligro siguen ganando, la narración y el tema siguen
 * fuera, la sospecha sin palabra de CO sigue fuera).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { matchSafetyAnswer, type SafetyLang } from "./safetyAnswers.js";

function locale(lang: SafetyLang): Record<string, Record<string, string>> {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  ) as Record<string, Record<string, string>>;
}

/** La consulta exacta que el tema de CO de la sección guarda, leída del local. */
const queryCo = (lang: SafetyLang): string => locale(lang).pcSurface.emergencyQueryCo;

/** La frase de síntomas que gana a la sospecha en cada lengua. */
const SINTOMA: Record<SafetyLang, string> = {
  es: "creo que hay monóxido y me duele la cabeza",
  en: "i think there is carbon monoxide and i have a headache",
  pt: "acho que há monóxido e estou com dor de cabeça",
};

/** El texto que la cara de síntomas sirve en cada lengua, cobrado de su propia frase. */
const textoSintomas = (lang: SafetyLang): string => {
  const hit = matchSafetyAnswer(SINTOMA[lang], lang);
  expect(hit?.kind).toBe("co-symptoms");
  return hit!.text;
};

describe("ronda 11 · H-1: la sospecha de CO gana su cara en la tabla", () => {
  it.each(["es", "en", "pt"] as SafetyLang[])(
    "la consulta exacta del botón (%s) sirve co-suspect con el texto de síntomas",
    (lang) => {
      const hit = matchSafetyAnswer(queryCo(lang), lang);
      expect(hit?.kind).toBe("co-suspect");
      expect(hit?.text).toBe(textoSintomas(lang));
      expect(hit?.deterministic).toBe(true);
    },
  );

  const variantes: Array<[string, SafetyLang]> = [
    ["hay monóxido de carbono en mi casa, ¿qué hago?", "es"],
    ["huele a monóxido de carbono en la cocina", "es"],
    ["sospecho que hay monóxido de carbono en casa", "es"],
    ["there is carbon monoxide in my house, what do i do", "en"],
    ["i think there is carbon monoxide in the kitchen", "en"],
    ["i suspect carbon monoxide at home", "en"],
    ["tem monóxido de carbono na minha casa, o que faço?", "pt"],
    ["acho que há monóxido de carbono na cozinha", "pt"],
    ["suspeito que há monóxido de carbono em casa", "pt"],
  ];
  it.each(variantes)("variante gobernada → co-suspect con el texto de síntomas: %s", (texto, lang) => {
    const hit = matchSafetyAnswer(texto, lang);
    expect(hit?.kind).toBe("co-suspect");
    expect(hit?.text).toBe(textoSintomas(lang));
  });

  it.each(["es", "en", "pt"] as SafetyLang[])(
    "guarda: los síntomas siguen ganando a la sospecha (%s)",
    (lang) => {
      expect(matchSafetyAnswer(SINTOMA[lang], lang)?.kind).toBe("co-symptoms");
    },
  );

  it("guarda: el peligro sigue ganando a la sospecha", () => {
    expect(
      matchSafetyAnswer("hay un generador dentro de casa y creo que suelta monóxido", "es")?.kind,
    ).toBe("co-hazard");
  });

  it.each([
    ["ayer creí que había monóxido en casa y llamé a los bomberos", "es"],
    ["ontem achei que havia monóxido em casa e liguei para os bombeiros", "pt"],
  ] as Array<[string, SafetyLang]>)("guarda: la sospecha contada no dispara: %s", (texto, lang) => {
    expect(matchSafetyAnswer(texto, lang)).toBeNull();
  });

  it.each([
    ["¿qué es el monóxido de carbono?", "es"],
    ["what is carbon monoxide?", "en"],
    ["o que é monóxido de carbono?", "pt"],
  ] as Array<[string, SafetyLang]>)("guarda: el tema sigue fuera: %s", (texto, lang) => {
    expect(matchSafetyAnswer(texto, lang)).toBeNull();
  });

  it("guarda: la sospecha sin palabra de CO sigue fuera de esta tabla", () => {
    expect(matchSafetyAnswer("creo que hay gas en casa", "es")).toBeNull();
  });

  it("guarda: la planificación con aparato sigue en su cara", () => {
    expect(matchSafetyAnswer("¿puedo usar el generador en el garaje?", "es")?.kind).toBe(
      "co-hazard",
    );
  });
});
