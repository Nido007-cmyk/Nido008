/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect } from "vitest";
import { cleanCitations, maskCode, unmaskCode } from "./citations.js";

// Auditoría del PC (2026-12-09): la limpieza de citas estropeaba el
// código que la respuesta cita (índices y sangría) y le faltaban las
// dos curas de presentación del móvil (#492, #498, #504). Estos son
// los casos de esas auditorías, los mismos que fija el móvil.
describe("cleanCitations · el código citado queda intacto", () => {
  it("un índice en código nunca es un marcador fuera de rango", () => {
    expect(cleanCitations("Usa `lista[5]` para el sexto [1].", 2)).toBe("Usa `lista[5]` para el sexto [1].");
    expect(cleanCitations("En Python, `m[1][1]` da 5 [1].", 2)).toBe("En Python, `m[1][1]` da 5 [1].");
  });

  it("sangría y espacios dentro de un bloque no se tocan, con o sin fuentes", () => {
    const block = "```python\ndef f(x):\n    return x[3]\n```\nVer [1].";
    expect(cleanCitations(block, 1)).toBe(block);
    const spaced = "```\na = 1 ;\nb  =  2\n    c  ,  d\n```";
    expect(cleanCitations(spaced, undefined)).toBe(spaced);
    expect(cleanCitations(spaced, 0)).toBe(spaced);
    expect(cleanCitations(spaced, 3)).toBe(spaced);
  });

  it("un bloque abierto al final (mientras llega) también es código", () => {
    const open = "Así:\n```js\nconst  v = arr[9];";
    expect(cleanCitations(open, 1)).toBe(open);
  });

  it("la prosa alrededor del código se sigue limpiando", () => {
    expect(cleanCitations("Mira `x[2]` aquí [7] y allí [1] .", 2)).toBe("Mira `x[2]` aquí y allí [1].");
  });

  it("maskCode y unmaskCode son inversas; un texto con los caracteres privados no se enmascara", () => {
    const t = "a `b[1]` c\n```\nd[2]\n```";
    const m = maskCode(t)!;
    expect(m.masked).not.toContain("b[1]");
    expect(unmaskCode(m.masked, m.pieces)).toBe(t);
    expect(maskCode("x  y")).toBeNull();
  });
});

describe("cleanCitations · lo que ya hacía", () => {
  it("el literal [n], los numerados fuera de rango y la lista de referencias caen", () => {
    expect(cleanCitations("Dato [n] y otro [9] y bueno [2].", 3)).toBe("Dato y otro y bueno [2].");
    expect(cleanCitations("Respuesta [1].\nSources:\n[1] x", 1)).toBe("Respuesta [1].");
  });

  it("sin conteo, los numerados no se tocan", () => {
    expect(cleanCitations("Dato [9].", undefined)).toBe("Dato [9].");
  });
});

describe("cleanCitations · las curas del móvil (#492, #498)", () => {
  it("un marcador repetido se muestra una vez", () => {
    expect(cleanCitations("Dato [1] [1] fin.", 2)).toBe("Dato [1] fin.");
    expect(cleanCitations("Dato A [1]. [1]", 2)).toBe("Dato A [1].");
    expect(cleanCitations("Dato A [1]. [1].", 2)).toBe("Dato A [1].");
  });

  it("los marcadores tras el último punto entran en la frase", () => {
    expect(cleanCitations("menú [3]. [2]", 3)).toBe("menú [3][2].");
  });

  it("no toca lo que no es una repetición", () => {
    expect(cleanCitations("Dato A [1]. Dato B [1].", 2)).toBe("Dato A [1]. Dato B [1].");
    expect(cleanCitations("arr[2] [2] es el índice [1].", 2)).toBe("arr[2] [2] es el índice [1].");
    const para = "reposo [1].\n\n[1] También bebe agua.";
    expect(cleanCitations(para, 2)).toBe(para);
    const year = "He became Emperor in 1804. [1]";
    expect(cleanCitations(year, 2)).toBe(year);
  });

  it("sin conteo no deduplica ni mueve", () => {
    expect(cleanCitations("Arroz [2] [2] y frijoles.", undefined)).toBe("Arroz [2] [2] y frijoles.");
    expect(cleanCitations("menú [3]. [2]", undefined)).toBe("menú [3]. [2]");
  });

  it("queda bajo presupuesto con una respuesta hostil de código y marcadores", () => {
    const hostile = ("`a[1]` [1] [1]. ```\n    x  =  y[2]\n``` [2]. ".repeat(400)) + "```" + " [1]".repeat(2000);
    const t0 = performance.now();
    cleanCitations(hostile, 3);
    expect(performance.now() - t0).toBeLessThan(60);
  });
});
