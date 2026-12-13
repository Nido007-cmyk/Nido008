/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * sourceLabel.test.ts — la etiqueta de la fuente y la
 * cabecera de página en su forma pura (E6, paso 7; contrato
 * §7.1): la página sale del metadato en los tres idiomas, y
 * sin página la etiqueta es la del móvil, solo el documento.
 */
import { describe, it, expect } from "vitest";
import { sourceLabel, sourcePageHeader } from "./sourceLabel.js";

describe("la etiqueta de la fuente desde el metadato", () => {
  it("con página: «{documento} · pág. {n}» en es y pt, «{document} · p. {n}» en en", () => {
    expect(sourceLabel("Contrato de alquiler", 7, "es")).toBe("Contrato de alquiler · pág. 7");
    expect(sourceLabel("Contrato de alquiler", 7, "pt")).toBe("Contrato de alquiler · pág. 7");
    expect(sourceLabel("Rental contract", 7, "en")).toBe("Rental contract · p. 7");
  });

  it("sin página (txt, imagen, corpus): solo el documento, como en el móvil", () => {
    for (const lang of ["es", "en", "pt"] as const) {
      expect(sourceLabel("Notas de la reunión", null, lang)).toBe("Notas de la reunión");
      expect(sourceLabel("Notas de la reunión", undefined, lang)).toBe("Notas de la reunión");
    }
  });

  it("ronda 15 · H-5: con colección, la etiqueta la nombra en medio y la página sigue cerrando", () => {
    expect(sourceLabel("Informe", 7, "es", "Informes 2024")).toBe("Informe · Informes 2024 · pág. 7");
    expect(sourceLabel("Informe", 7, "pt", "Informes 2024")).toBe("Informe · Informes 2024 · pág. 7");
    expect(sourceLabel("Report", 7, "en", "Reports 2024")).toBe("Report · Reports 2024 · p. 7");
    expect(sourceLabel("Informe", null, "es", "Informes 2024")).toBe("Informe · Informes 2024");
  });

  it("ronda 15 · H-5: sin colección, la etiqueta es la de hoy al carácter en sus dos formas", () => {
    expect(sourceLabel("Informe", 7, "es")).toBe("Informe · pág. 7");
    expect(sourceLabel("Informe", null, "es")).toBe("Informe");
    expect(sourceLabel("Report", 7, "en")).toBe("Report · p. 7");
  });

  it("la cabecera del panel: «pág. 7 de 128» con total, «pág. 7» sin él, null sin página", () => {
    expect(sourcePageHeader(7, 128, "es")).toBe("pág. 7 de 128");
    expect(sourcePageHeader(7, 128, "pt")).toBe("pág. 7 de 128");
    expect(sourcePageHeader(7, 128, "en")).toBe("p. 7 of 128");
    expect(sourcePageHeader(7, null, "es")).toBe("pág. 7");
    expect(sourcePageHeader(7, null, "en")).toBe("p. 7");
    expect(sourcePageHeader(null, 128, "es")).toBeNull();
    // Un total menor que la página es un dato roto: no se enseña.
    expect(sourcePageHeader(7, 3, "es")).toBe("pág. 7");
  });
});

describe("auditoría 0.1.146 del móvil: el título de una guía se pinta sin guion largo", () => {
  it("«Guía — Apartado» se pinta con punto medio; el resto no cambia", async () => {
    const { displaySourceTitle, sourceLabel } = await import("./sourceLabel.js");
    expect(displaySourceTitle("Fuga de gas: cómo reconocerla — Reconocer la fuga")).toBe("Fuga de gas: cómo reconocerla · Reconocer la fuga");
    expect(displaySourceTitle("Ottawa")).toBe("Ottawa");
    expect(sourceLabel("Guía — Apartado", 3, "es")).toBe("Guía · Apartado · pág. 3");
  });
});
