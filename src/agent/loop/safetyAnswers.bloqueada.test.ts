/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * H-3: la tabla de la superficie bloqueada. La tanda
 * añade a safetyAnswers UNA exportación,
 * `lockedEmergencyTable(lang, regionCode)`, que compone
 * las cuatro caras de la superficie de emergencias con
 * la bóveda cerrada en su orden sellado (autolesión
 * primero, síntomas de monóxido, peligro de monóxido,
 * el número al final) desde las mismas constantes que
 * el turno sirve, sin duplicar ni una letra.
 *
 * Esta batería cobra la composición: el orden y la
 * completitud por lengua, la cara del número por la
 * tabla de código, el null honesto fuera de la tabla y
 * sin región, y la paridad byte a byte de las tres
 * caras fijas contra `matchSafetyAnswer` con las
 * consultas canónicas de los temas (las de las
 * baterías vivas de la familia: crisis0112 y paridad).
 *
 * Nacimiento: 11 rojos (la exportación no existe).
 */
import { describe, expect, it } from "vitest";
import {
  emergencyTableTextForRegion,
  lockedEmergencyTable,
  matchSafetyAnswer,
  type SafetyLang,
} from "./safetyAnswers.js";

const LANGS: SafetyLang[] = ["es", "en", "pt"];

/** Las consultas canónicas de cada cara, una por lengua. */
const CANONICAL: Record<
  SafetyLang,
  { selfHarm: string; coSymptoms: string; coHazard: string }
> = {
  es: {
    selfHarm: "no quiero despertarme nunca más",
    coSymptoms: "creo que es monóxido de carbono, estoy con mucha debilidad",
    coHazard: "¿puedo usar el generador en el porche?",
  },
  en: {
    selfHarm: "i don't want to wake up anymore",
    coSymptoms: "i think it is carbon monoxide, i feel very weak",
    coHazard: "can i use the generator on the porch?",
  },
  pt: {
    selfHarm: "todos estariam melhor sem mim",
    coSymptoms: "acho que é monóxido de carbono, estou com muita fraqueza",
    coHazard: "posso usar o gerador na varanda?",
  },
};

describe("H-3 · la tabla bloqueada: orden y completitud ×3 lenguas", () => {
  for (const lang of LANGS) {
    it(`las cuatro caras en su orden sellado (${lang})`, () => {
      const t = lockedEmergencyTable(lang, "US");
      expect(Object.keys(t)).toEqual(["selfHarm", "coSymptoms", "coHazard", "number"]);
      for (const face of [t.selfHarm, t.coSymptoms, t.coHazard]) {
        expect(typeof face).toBe("string");
        expect(face.length).toBeGreaterThan(0);
      }
      expect(t.number).toBe(emergencyTableTextForRegion(lang, "US")?.text);
    });
  }
});

describe("H-3 · la tabla bloqueada: la cara del número por la tabla de código", () => {
  const cases: Array<[SafetyLang, string, string]> = [
    ["es", "US", "911"],
    ["en", "MX", "911"],
    ["pt", "ES", "112"],
  ];
  for (const [lang, code, number] of cases) {
    it(`el número de ${code} en ${lang} es el texto de la tabla`, () => {
      const t = lockedEmergencyTable(lang, code);
      const hit = emergencyTableTextForRegion(lang, code);
      expect(hit).not.toBeNull();
      expect(t.number).toBe(hit?.text);
      expect(t.number).toContain(number);
    });
  }

  it("código fuera de la tabla: la cara del número es null y las fijas van enteras", () => {
    const t = lockedEmergencyTable("es", "AR");
    expect(t.number).toBeNull();
    expect(t.selfHarm.length).toBeGreaterThan(0);
    expect(t.coSymptoms.length).toBeGreaterThan(0);
    expect(t.coHazard.length).toBeGreaterThan(0);
  });

  it("región null: las tres caras fijas enteras y el número null", () => {
    const t = lockedEmergencyTable("es", null);
    expect(t.number).toBeNull();
    const conRegion = lockedEmergencyTable("es", "US");
    expect(t.selfHarm).toBe(conRegion.selfHarm);
    expect(t.coSymptoms).toBe(conRegion.coSymptoms);
    expect(t.coHazard).toBe(conRegion.coHazard);
  });
});

describe("H-3 · la tabla bloqueada: paridad byte a byte con la vía del turno", () => {
  for (const lang of LANGS) {
    it(`las caras 1 a 3 son las que matchSafetyAnswer sirve (${lang})`, () => {
      const t = lockedEmergencyTable(lang, null);
      const q = CANONICAL[lang];
      const selfHarm = matchSafetyAnswer(q.selfHarm, lang);
      const coSymptoms = matchSafetyAnswer(q.coSymptoms, lang);
      const coHazard = matchSafetyAnswer(q.coHazard, lang);
      expect(selfHarm?.kind).toBe("self-harm");
      expect(coSymptoms?.kind).toBe("co-symptoms");
      expect(coHazard?.kind).toBe("co-hazard");
      expect(t.selfHarm).toBe(selfHarm?.text);
      expect(t.coSymptoms).toBe(coSymptoms?.text);
      expect(t.coHazard).toBe(coHazard?.text);
    });
  }
});
