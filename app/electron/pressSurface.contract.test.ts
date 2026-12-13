/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Press · Pieza 3: la superficie del menú «Exportar»
 * (el `ExportControl` de App.tsx), como contrato sobre
 * la fuente, en la forma de los contratos de superficie
 * de la casa: el renderer no tiene arnés DOM y su
 * contrato es la forma del gesto en el código.
 *
 * Gobierno: estudios/PREP-SUPERFICIE-PRESS.md §8
 * (nacimiento firmado: 5R/2V).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();

// El corte nace en la tabla de caras de la superficie:
// es parte de la pieza (la fila la pinta desde ella).
const start = appSrc.indexOf("const PRESS_FACES");
const end = indexOfTopLevel(appSrc, "\nfunction SplitControl", start);
const block = appSrc.slice(start, end > start ? end : undefined);

describe("Press · la superficie del menú de exportar", () => {
  it("1 · el menú ofrece «Guardar como PDF» tras Markdown y texto, con su clave (R)", () => {
    expect(start).toBeGreaterThan(-1);
    const md = block.indexOf('P("exportAsMarkdown")');
    const txt = block.indexOf('P("exportAsText")');
    const pdf = block.indexOf('P("exportAsPdf")');
    expect(md).toBeGreaterThan(-1);
    expect(txt).toBeGreaterThan(md);
    expect(pdf).toBeGreaterThan(txt);
  });

  it("2 · la fila de la cara se pinta con las tres caras y la recordada marcada (R)", () => {
    expect(block).toContain('P("pressFaceLabel")');
    expect(block).toContain('"serif"');
    expect(block).toContain('"sans"');
    expect(block).toContain('"mono"');
    // La recordada se marca contra la cara vigente.
    expect(block).toMatch(/face === f|f === face/);
  });

  it("3 · mientras se construye, la opción PDF queda deshabilitada (R)", () => {
    expect(block).toContain("disabled={building}");
    expect(block).toContain("setBuilding(true)");
  });

  it("4 · el éxito avisa con exportedTo y la ruta, y el fallo con exportPdfFailed (R)", () => {
    expect(block).toContain('P("exportedTo")');
    expect(block).toContain("r.path");
    expect(block).toContain('P("exportPdfFailed")');
  });

  it("5 · cambiar la cara la guarda con prefsSet en el acto (R)", () => {
    expect(block).toMatch(/prefsSet\(\{\s*pressFace/);
  });

  it("6 · Markdown y texto siguen en su orden y con sus claves (V)", () => {
    expect(block).toContain('save("md")');
    expect(block).toContain('save("txt")');
    expect(block).toContain('P("exportAsMarkdown")');
    expect(block).toContain('P("exportAsText")');
  });

  it("7 · el arrastre fuera sigue ofreciendo el .md de hoy (V)", () => {
    expect(block).toContain("dragOutPayload");
    expect(block).toContain("exportDragStart");
  });
});
