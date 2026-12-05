/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * defaultLang.test.ts — batería de la tanda PV-idioma (PV-1):
 * la decisión pura del idioma de la primera vez.
 *
 * Lo que cobra, caso a caso: `defaultLangForLocale` mapea la
 * locale del sistema a uno de los tres idiomas de la casa en
 * la forma del móvil (es→es, pt→pt, en→en, cualquier otro→en),
 * normalizando a minúsculas y aceptando el guion bajo de las
 * locales POSIX. La función solo decide cuando no hay
 * preferencia guardada; no lee ni escribe ningún fichero, y
 * su cableado en el principal lo cobran los contratos de
 * `app/electron/firstRunLang.contract.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { defaultLangForLocale } from "./defaultLang.js";

describe("defaultLangForLocale · el idioma de la primera vez", () => {
  it("es y es-MX devuelven «es»", () => {
    expect(defaultLangForLocale("es")).toBe("es");
    expect(defaultLangForLocale("es-MX")).toBe("es");
  });

  it("pt y pt-BR devuelven «pt»", () => {
    expect(defaultLangForLocale("pt")).toBe("pt");
    expect(defaultLangForLocale("pt-BR")).toBe("pt");
  });

  it("en y en-US devuelven «en»", () => {
    expect(defaultLangForLocale("en")).toBe("en");
    expect(defaultLangForLocale("en-US")).toBe("en");
  });

  it("fuera de los tres (fr-FR, de-DE) y la cadena vacía devuelven «en»", () => {
    expect(defaultLangForLocale("fr-FR")).toBe("en");
    expect(defaultLangForLocale("de-DE")).toBe("en");
    expect(defaultLangForLocale("")).toBe("en");
  });

  it("la forma rara no rompe: ES-mx y pt_BR devuelven su idioma", () => {
    expect(defaultLangForLocale("ES-mx")).toBe("es");
    expect(defaultLangForLocale("pt_BR")).toBe("pt");
  });
});
