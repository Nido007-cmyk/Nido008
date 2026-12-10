/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect } from "vitest";
import { presentAnswer, splitInlineBullets } from "./answerFormat.js";

describe("splitInlineBullets (del móvil)", () => {
  it("pone en su línea las viñetas escritas en una sola", () => {
    expect(splitInlineBullets("Idea. - Uno. - Dos. - Tres.")).toBe("Idea.\n- Uno.\n- Dos.\n- Tres.");
  });
  it("deja en paz un guion suelto y las listas de verdad", () => {
    const t = "Llovió. - nadie lo esperaba - y paró.";
    expect(splitInlineBullets(t)).toBe(t);
    expect(splitInlineBullets("Idea.\n- Uno.\n- Dos.")).toBe("Idea.\n- Uno.\n- Dos.");
  });
  it("nunca parte líneas dentro de un bloque de código", () => {
    const code = "```\nx = 1. - 2. - 3.\n```";
    expect(splitInlineBullets(code)).toBe(code);
  });
});

describe("presentAnswer: lo que enseña el chat (auditoría del PC, 2026-12-09)", () => {
  it("quita lo inventado y conserva las citas reales y el código", () => {
    expect(presentAnswer("Hierve el agua [1] [1]. Usa `t[3]` [n].\nReferences:\n[1] x", 1)).toBe(
      "Hierve el agua [1]. Usa `t[3]`."
    );
  });
  it("sin fuentes recuperadas, ningún numerado queda colgando", () => {
    expect(presentAnswer("Según la fuente [2], sí.", 0)).toBe("Según la fuente, sí.");
  });
});
