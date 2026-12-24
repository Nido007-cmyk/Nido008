/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { followAnswerTop } from "./answerFollow.ts";

describe("cada respuesta se lee desde su principio", () => {
  it("una respuesta que cabe: la lista va al final, como siempre", () => {
    // Lista de 2000 px, ventana de 600: el final es 1400; la respuesta empieza en 1700.
    expect(followAnswerTop(2000, 600, 1700)).toBe(1400);
  });

  it("una guía larga que llega entera: su principio arriba, no su última línea", () => {
    // La guía empieza en 900 y la lista mide 4000: antes se iba a 3400.
    expect(followAnswerTop(4000, 600, 900)).toBe(888);
  });

  it("sin la respuesta a la vista, o con una lista corta, nada raro", () => {
    expect(followAnswerTop(4000, 600, null)).toBe(3400);
    expect(followAnswerTop(500, 600, 100)).toBe(0);
    expect(followAnswerTop(4000, 600, 5)).toBe(0);
  });
});
