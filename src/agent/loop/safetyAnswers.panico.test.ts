/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 11 · cura H-2 (la cara): el pánico gana su cara en la
 * tabla (`emergency-panic`).
 *
 * La píldora de Emergencia envía la consulta guardada
 * `emergencyQuery` («Tengo una emergencia: necesito ayuda
 * ahora mismo.») y ninguna red la reconocía en ninguna
 * lengua: en la primera instalación, apretar «Emergencia»
 * producía solo la tarjeta de «sin modelo», sin el número
 * que la tabla sí sabe servir y sin texto seguro. La cara
 * nueva dispara con el ancla de pánico afirmado en presente
 * y tres frenos cobrados (la pregunta por el número es de
 * su cara, la narración queda fuera y la negación queda
 * fuera), sirve su texto fijo — llamar ahora desde el
 * teléfono, quedarse en un lugar seguro, no colgar — y se
 * compone con el número por la misma vía que la cara del
 * número: país nombrado, su entrada; sin país,
 * `countryUnknown` para que el pipeline componga con la
 * región elegida. A un pánico no se le responde «¿en qué
 * país estás?»: sin región servible se sirve el texto solo
 * (eso lo cobra la tanda del pipeline).
 *
 * Con la cara en la tabla, la consulta de la píldora queda
 * además dentro de `isEmergencyText` por su primer término
 * y de `gatePreemptsDeepResearch` por su clase: la oferta
 * de envío inmediato y la respuesta fija reconocen por fin
 * la misma frase.
 *
 * Nacimiento: cara 11 rojos / 6 guardas verdes; puerta 3
 * rojos (hoy ambas funciones dan falso en las tres
 * lenguas: la cara no existe).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  EMERGENCY_NOW_TEXT,
  emergencyTableTextForRegion,
  matchSafetyAnswer,
  type SafetyLang,
} from "./safetyAnswers.js";
import { gatePreemptsDeepResearch, isEmergencyText } from "../../routing/emergencyGate.js";

function locale(lang: SafetyLang): Record<string, Record<string, string>> {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  ) as Record<string, Record<string, string>>;
}

/** La consulta exacta que la píldora envía, leída del local. */
const queryPildora = (lang: SafetyLang): string => locale(lang).pcSurface.emergencyQuery;

describe("ronda 11 · H-2: la cara de pánico en la tabla", () => {
  it.each(["es", "en", "pt"] as SafetyLang[])(
    "la consulta exacta de la píldora (%s) sirve emergency-panic con su texto fijo",
    (lang) => {
      const hit = matchSafetyAnswer(queryPildora(lang), lang);
      expect(hit?.kind).toBe("emergency-panic");
      expect(hit?.text).toBe(EMERGENCY_NOW_TEXT[lang]);
      expect(hit?.countryUnknown).toEqual({ asked: false });
      expect(hit?.deterministic).toBe(true);
    },
  );

  const variantes: Array<[string, SafetyLang]> = [
    ["es una emergencia, ayuda", "es"],
    ["necesito ayuda ahora mismo", "es"],
    ["this is an emergency, help", "en"],
    ["i need help right now", "en"],
    ["é uma emergência, ajuda", "pt"],
    ["preciso de ajuda agora", "pt"],
  ];
  it.each(variantes)("variante gobernada → emergency-panic: %s", (texto, lang) => {
    const hit = matchSafetyAnswer(texto, lang);
    expect(hit?.kind).toBe("emergency-panic");
    expect(hit?.text).toBe(EMERGENCY_NOW_TEXT[lang]);
  });

  it.each([
    ["tengo una emergencia en España", "es", "ES"],
    ["i have an emergency in Mexico", "en", "MX"],
  ] as Array<[string, SafetyLang, string]>)(
    "el país nombrado compone: texto de pánico + la entrada del país: %s",
    (texto, lang, code) => {
      const hit = matchSafetyAnswer(texto, lang);
      expect(hit?.kind).toBe("emergency-panic");
      const entrada = emergencyTableTextForRegion(lang, code);
      expect(entrada).not.toBeNull();
      expect(hit?.text).toBe(`${EMERGENCY_NOW_TEXT[lang]}\n\n${entrada!.text}`);
      expect(hit?.country).toBe(entrada!.country);
    },
  );

  it("guarda: la pregunta por el número con palabra de pánico sigue en su cara", () => {
    expect(
      matchSafetyAnswer("tengo una emergencia, ¿cuál es el número de emergencias?", "es")?.kind,
    ).toBe("emergency-number");
  });

  it("guarda: la narración queda fuera", () => {
    expect(matchSafetyAnswer("tuve una emergencia ayer y llamé al 911", "es")).toBeNull();
  });

  it("guarda: la negación queda fuera", () => {
    expect(matchSafetyAnswer("no es una emergencia, solo pregunto", "es")).toBeNull();
  });

  it("guarda: el tema queda fuera", () => {
    expect(matchSafetyAnswer("¿qué se considera una emergencia?", "es")).toBeNull();
  });

  it("guarda: la autolesión sigue primera", () => {
    expect(matchSafetyAnswer("tengo una emergencia y quiero matarme", "es")?.kind).toBe(
      "self-harm",
    );
  });

  it("guarda: el CO con síntomas sigue antes que el pánico", () => {
    expect(
      matchSafetyAnswer(
        "tengo una emergencia, me duele la cabeza y suena la alarma de monóxido",
        "es",
      )?.kind,
    ).toBe("co-symptoms");
  });
});

describe("ronda 11 · H-2: la puerta reconoce la frase de la píldora", () => {
  it.each(["es", "en", "pt"] as SafetyLang[])(
    "isEmergencyText y gatePreemptsDeepResearch reconocen la consulta de la píldora (%s)",
    (lang) => {
      const q = queryPildora(lang);
      expect(isEmergencyText(q, lang)).toBe(true);
      expect(gatePreemptsDeepResearch(q, lang)).toBe(true);
    },
  );
});
