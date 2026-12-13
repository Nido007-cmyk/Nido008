/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
/**
 * UI común (2026-12-12): ninguna letra de PC baja de 12 px (tokens:
 * type.minSize), la misma regla que en el móvil. La letra de cuerpo de
 * PC mide 16, así que un tamaño relativo de 0.75em sobre ella da 12.
 *
 * Esta batería lee las hojas reales: ningún px por debajo de 12, ningún
 * rem por debajo de 0.75 y ningún em por debajo de 0.75 salvo los que se
 * apoyan en un padre más grande, apuntados aquí con la cuenta. No sigue
 * cadenas de em anidados por el DOM: eso solo se ve con la app pintada.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const sheets = ["../../app/src/index.css", "../../app/src/kit/kit.css"]
  .filter((p) => existsSync(new URL(p, import.meta.url)))
  .map((p) => [p, read(p)] as const);
const tokens = JSON.parse(read("../../tokens/nido.tokens.json")) as { type: { minSize: number } };

// .emergency-first mide 1.7em y su etiqueta 0.45em de eso: 0.765em, 12.2 px.
const NESTED = new Map([[".emergency-first-label", 0.45 * 1.7]]);

describe("letra mínima de 12 en PC", () => {
  it("el mínimo es el del token, igual que en el móvil", () => {
    expect(tokens.type.minSize).toBe(12);
  });

  it("ningún tamaño de letra de las hojas baja de 12 px", () => {
    const found: string[] = [];
    for (const [name, css] of sheets) {
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selector = m[1].trim().split("\n").pop()!.trim();
        for (const d of m[2].matchAll(/font-size:\s*([0-9.]+)(px|em|rem)\b/g)) {
          const v = Number(d[1]);
          const px = d[2] === "px" ? v : 16 * (d[2] === "em" ? NESTED.get(selector) ?? v : v);
          if (px < tokens.type.minSize) found.push(`${name} ${selector}: ${d[1]}${d[2]}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});
