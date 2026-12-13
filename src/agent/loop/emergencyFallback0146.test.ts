/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Auditoría 0.1.146 del móvil (B-1), traída a PC: la tabla fija de
 * respaldo de la sección de Emergencia. El orden sellado no cambia y el
 * texto es el mismo que responde el chat.
 */
import { describe, expect, it } from "vitest";
import { EMERGENCY_NUMBERS, emergencyFallbackEntries, matchSafetyAnswer } from "./safetyAnswers.js";

describe("tabla fija de respaldo de Emergencia (PC)", () => {
  it("los 8 países en el orden sellado", () => {
    expect(emergencyFallbackEntries("es").map((e) => e.code)).toEqual(EMERGENCY_NUMBERS.map((e) => e.code));
    expect(EMERGENCY_NUMBERS.map((e) => e.code)).toEqual(["US", "PR", "MX", "DO", "CU", "ES", "PT", "BR"]);
  });

  it.each([
    ["es", "número de emergencias en España", "ES"],
    ["en", "emergency number in Spain", "ES"],
    ["pt", "número de emergência no Brasil", "BR"],
  ] as const)("%s: el texto es el que responde el chat", (lang, q, code) => {
    const chat = matchSafetyAnswer(q, lang);
    const entry = emergencyFallbackEntries(lang).find((e) => e.code === code)!;
    expect(chat?.text).toBe(entry.text);
  });

  it("los nombres se leen sin preposición ni artículo", () => {
    expect(emergencyFallbackEntries("pt").find((e) => e.code === "BR")!.name).toBe("Brasil");
    expect(emergencyFallbackEntries("en").find((e) => e.code === "US")!.name).toBe("United States");
  });
});
