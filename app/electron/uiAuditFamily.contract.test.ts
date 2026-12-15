/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría de UI 2026-12-15 · la familia del error de Contactos de la
 * 0.1.147 del móvil (filas que exprimen o cortan su contenido), buscada
 * en el PC. Cada caso cobra en la hoja real la regla que lo arregla:
 *
 * 1. Barra lateral con letra extra grande en una ventana de 800 de alto:
 *    las recientes se aplastaban a 0 y el pie con «Plegar» quedaba bajo
 *    el borde. Las piezas fijas no se encogen, las recientes guardan
 *    unas líneas y la barra se desplaza si aún no cabe.
 * 2. Pista de progreso de descarga: 18 px fijos cortaban la línea cuando
 *    envolvía. La pista crece con su texto.
 * 3. Fila del modelo: la píldora «Recomendado» exprimía el nombre hasta
 *    partirlo en trozos. Ahora la píldora baja de línea entera.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** La hoja sin los bloques @media: las reglas del régimen ancho. */
function topLevel(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const at = src.indexOf("@media", i);
    if (at < 0) { out += src.slice(i); break; }
    out += src.slice(i, at);
    let depth = 0;
    let j = src.indexOf("{", at);
    for (; j < src.length; j++) {
      if (src[j] === "{") depth++;
      else if (src[j] === "}" && --depth === 0) break;
    }
    i = j + 1;
  }
  return out;
}

/** Todas las declaraciones de un selector exacto, unidas en orden. */
function decls(selector: string): string {
  let body = "";
  for (const m of topLevel(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(",").map((s) => s.trim()).includes(selector)) body += m[2];
  }
  return body;
}

describe("auditoría UI · filas que no exprimen ni cortan", () => {
  it("la barra lateral se desplaza en vertical y no en horizontal", () => {
    expect(decls(".sidebar")).toMatch(/overflow-y:\s*auto/);
    expect(decls(".sidebar")).toMatch(/overflow-x:\s*hidden/);
  });

  it("las piezas fijas de la barra no se encogen y las recientes guardan sitio", () => {
    expect(decls(".sidebar > *")).toMatch(/flex-shrink:\s*0/);
    const recents = decls(".sidebar > .recents");
    expect(recents).toMatch(/flex:\s*1 1 auto/);
    expect(recents).toMatch(/min-height:\s*\d+(\.\d+)?em/);
  });

  it("el asa de arrastre queda dentro del borde recortado", () => {
    expect(decls(".sidebar-resizer")).toMatch(/right:\s*0\b/);
  });

  it("la pista de progreso crece con su texto", () => {
    const track = decls(".progress-track");
    expect(track).toMatch(/min-height:\s*18px/);
    expect(track).not.toMatch(/(^|;)\s*height:\s*18px/);
    expect(decls(".progress-text")).toMatch(/display:\s*block/);
  });

  it("la píldora «Recomendado» baja de línea en vez de partir el nombre", () => {
    expect(decls(".model-row-title")).toMatch(/flex-wrap:\s*wrap/);
    expect(decls(".model-row-title .source-chip")).toMatch(/white-space:\s*nowrap/);
  });
});
