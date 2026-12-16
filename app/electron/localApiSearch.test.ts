/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * El buscador de Ajustes encuentra la tarjeta de la API local, y sus
 * palabras no le quitan el aterrizaje a las tarjetas que ya estaban.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { settingsSearchLanding } from "../src/App/settingsSearch.ts";

const load = (lang: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), "src/i18n/locales", `${lang}.json`), "utf8")) as Record<string, unknown>;

describe("buscador de Ajustes · API local", () => {
  it.each([
    ["es", "openai"],
    ["es", "puerto"],
    ["en", "openai"],
    ["en", "port"],
    ["pt", "openai"],
    ["pt", "127.0.0.1"],
  ])("%s «%s» aterriza en la tarjeta de la API local", (lang, q) => {
    expect(settingsSearchLanding(load(lang), "security", q)).toBe("pcLocalApi");
  });

  it("los textos de la tarjeta de confirmación no entran en la búsqueda", () => {
    expect(settingsSearchLanding(load("es"), "security", "recordatorio")).not.toBe("pcLocalApi");
  });
});
