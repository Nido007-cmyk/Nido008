/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * device_time y la una en singular (partida de la cola de contraste
 * PC↔móvil, vigía sobre la PR #893 del móvil): el device_time de PC
 * decía siempre «Ahora son las» / «Agora são», también a la 1:06. El
 * móvil ya componía la forma singular; aquí queda clavada con el
 * reloj fijado, como la P-08 del móvil: sin fijarlo, la prueba solo
 * fallaría una hora al día. La mordida: quitar la forma singular de
 * handlers.ts deja en rojo los casos de la 1:06 en es y pt, y las
 * 13:06 clavan que el plural no se tocó.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildToolHandlers, setHandlerLangForTest } from "./handlers.js";
import { withTempNidoDb } from "../../test/tempNidoDb.js";

afterEach(() => {
  vi.useRealTimers();
  setHandlerLangForTest(null);
});

async function deviceTimeAt(hours: number, minutes: number, lang: "es" | "en" | "pt"): Promise<string> {
  return withTempNidoDb(async () => {
    setHandlerLangForTest(lang);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 16, hours, minutes));
    try {
      const handlers = buildToolHandlers();
      return await handlers["device_time"]({});
    } finally {
      vi.useRealTimers();
    }
  });
}

describe("device_time — la una en singular, con reloj fijo", () => {
  it("es: a la 1:06 dice «Ahora es la 1:06»", async () => {
    expect(await deviceTimeAt(1, 6, "es")).toContain("Ahora es la 1:06");
  });

  it("es: a las 13:06 y a las 2:06 sigue el plural", async () => {
    expect(await deviceTimeAt(13, 6, "es")).toContain("Ahora son las 13:06");
    expect(await deviceTimeAt(2, 6, "es")).toContain("Ahora son las 2:06");
  });

  it("pt: à 1:06 diz «Agora é 1:06»", async () => {
    expect(await deviceTimeAt(1, 6, "pt")).toContain("Agora é 1:06");
  });

  it("pt: às 13:06 sigue «Agora são»", async () => {
    expect(await deviceTimeAt(13, 6, "pt")).toContain("Agora são 13:06");
  });

  it("en: la frase no cambia", async () => {
    expect(await deviceTimeAt(1, 6, "en")).toContain("It is now 1:06 AM");
    expect(await deviceTimeAt(13, 6, "en")).toContain("It is now 1:06 PM");
  });
});
