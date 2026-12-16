/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * El buscador de Ajustes encuentra la tarjeta de las herramientas MCP
 * (pieza 7), y sus palabras no le quitan el aterrizaje a las tarjetas
 * que ya estaban en su pestaña.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { settingsSearchLanding } from "../src/App/settingsSearch.ts";

const load = (lang: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), "src/i18n/locales", `${lang}.json`), "utf8")) as Record<string, unknown>;

describe("buscador de Ajustes · herramientas MCP", () => {
  it.each([
    ["es", "mcp"],
    ["es", "argumentos"],
    ["en", "mcp"],
    ["en", "arguments"],
    ["pt", "mcp"],
    ["pt", "argumentos"],
  ])("%s «%s» aterriza en la tarjeta de MCP", (lang, q) => {
    expect(settingsSearchLanding(load(lang), "tone", q)).toBe("pcMcp");
  });

  it("los permisos del agente siguen siendo de su tarjeta", () => {
    expect(settingsSearchLanding(load("es"), "tone", "permisos")).toBe("agentPermissions");
    expect(settingsSearchLanding(load("en"), "tone", "permissions")).toBe("agentPermissions");
  });

  it("los textos de la pregunta de cada llamada no entran en la búsqueda", () => {
    expect(settingsSearchLanding(load("es"), "tone", "recortó")).not.toBe("pcMcp");
  });
});
