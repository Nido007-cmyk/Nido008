/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Segunda auditoría de PC · el jabón en la puerta.
 *
 * La primera pasada midió en superficie que «o bebê pôs
 * sabão na boca» declaraba salud sin guía y con la letra
 * en español, y la sonda de unidad midió salud=false en
 * las seis formas del jabón: la puerta de PC no trae
 * NINGÚN término de ingestión de jabón en es/en/pt. El
 * móvil lo curó en su lote 0.1.131 (términos con su
 * objeto, que entran en INGESTION_TERMS y declaran sin
 * señal, y la señal de situación « bebe ») y la partida
 * 6 de su lote acumulado añadió las formas de «puesto en
 * la boca». Esta batería fija la forma del móvil en PC:
 * las formas contadas declaran salud; el jabón a secas
 * (tema, receta, modismo) sigue fuera.
 */

import { describe, expect, it } from "vitest";
import { isHealthQuestion } from "./emergencyGate.js";

describe("el jabón contado declara salud (forma del móvil 0.1.131)", () => {
  it("español: tragado, comido y puesto en la boca", () => {
    expect(isHealthQuestion("mi hijo se tragó jabón")).toBe(true);
    expect(isHealthQuestion("la niña se comió el jabón")).toBe(true);
    expect(isHealthQuestion("mi bebé se puso jabón en la boca")).toBe(true);
  });

  it("inglés: swallowed / ate / put in mouth", () => {
    expect(isHealthQuestion("my baby swallowed a bar of soap")).toBe(true);
    expect(isHealthQuestion("my toddler ate soap")).toBe(true);
    expect(isHealthQuestion("my baby put soap in his mouth")).toBe(true);
  });

  it("portugués: engoliu, comeu y la forma medida «pôs sabão na boca»", () => {
    expect(isHealthQuestion("o bebê engoliu sabão")).toBe(true);
    expect(isHealthQuestion("minha filha comeu sabonete")).toBe(true);
    expect(isHealthQuestion("o bebê pôs sabão na boca")).toBe(true);
  });

  it("el jabón a secas sigue fuera: tema, receta y modismo", () => {
    expect(isHealthQuestion("¿cómo se hace jabón casero?")).toBe(false);
    expect(isHealthQuestion("how do you make soap at home?")).toBe(false);
    expect(isHealthQuestion("como fazer sabão em casa?")).toBe(false);
    expect(isHealthQuestion("compré una pastilla de jabón para el baño")).toBe(false);
  });
});
