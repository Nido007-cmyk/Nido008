/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 11 · cura H-4: los marcos de tema casan por
 * frontera de palabra.
 *
 * `SITUATION_TOPIC_FRAMES` vetaba la cara de situación
 * casando por prefijo de caracteres: «o que e» es prefijo
 * de «o que eu faço…» y «que es» lo es de «qué está
 * pasando…», así que un parte vivo en portugués («una
 * persona está engasgando», «no respira») y uno en
 * español abrían con la forma de un marco de tema y la
 * cara no declaraba. La cura casa el marco como palabra:
 * el texto es el marco entero o el marco seguido de
 * espacio (tras `foldText` la puntuación ya es espacio,
 * así que la frontera firmada — espacio, signo o fin —
 * se cobra con esas dos formas).
 *
 * Los temas de verdad (definición y prevención en las
 * tres lenguas, también tras la cortesía) siguen vetados:
 * son las guardas.
 *
 * Nacimiento: 3 rojos / 7 guardas verdes.
 */
import { describe, it, expect } from "vitest";
import { isEmergencySituation } from "./emergencyGate.js";

describe("ronda 11 · H-4: los marcos de tema casan por frontera de palabra", () => {
  const partes: Array<[string, string]> = [
    ["O que eu faço se uma pessoa está engasgando?", "pt"],
    ["O que eu faço se uma pessoa não respira?", "pt"],
    ["¿Qué está pasando? Hay una persona atragantándose", "es"],
  ];
  it.each(partes)("el parte vivo declara aunque abra como un marco: %s", (texto) => {
    expect(isEmergencySituation(texto)).toBe(true);
  });

  const temas: string[] = [
    "O que é engasgo?",
    "¿Qué es el atragantamiento?",
    "What is choking?",
    "O que significa engasgo?",
    "Como faço para evitar que uma criança se engasgue?",
    "How can I prevent choking?",
    "Por favor, o que é engasgo?",
  ];
  it.each(temas)("guarda: el tema sigue vetado: %s", (texto) => {
    expect(isEmergencySituation(texto)).toBe(false);
  });
});
