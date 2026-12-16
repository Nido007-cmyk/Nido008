/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { LOCAL_TOOLS } from "../agent/tools/manifest.js";
import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };
import pt from "./locales/pt.json" with { type: "json" };

/**
 * Auditoría de UI 2026-12-15 (alineada con el móvil): Ajustes ›
 * Permisos del agente y su historial enseñaban el nombre interno de cada
 * herramienta («save_note») y la descripción que lee el modelo, escrita
 * solo en español, también a quien usa la app en inglés o portugués.
 * Cada herramienta de LOCAL_TOOLS necesita etiqueta y descripción para
 * personas en las tres lenguas, y la pantalla debe usarlas.
 */
const locales = { en, es, pt } as const;
type Tools = Record<string, { label?: string; description?: string }>;

describe("etiquetas de las herramientas del agente", () => {
  for (const [lang, strings] of Object.entries(locales)) {
    const tools = (strings as { agentPermissions: { tools: Tools } }).agentPermissions.tools;
    it(`${lang}: cada herramienta tiene nombre y descripción para personas`, () => {
      for (const tool of LOCAL_TOOLS) {
        const entry = tools[tool.name];
        expect(entry?.label, `${lang} ${tool.name}.label`).toBeTruthy();
        expect(entry?.description, `${lang} ${tool.name}.description`).toBeTruthy();
        expect(entry!.label, `${lang} ${tool.name}: sin nombre interno`).not.toMatch(/_/);
        expect(entry!.description).not.toBe(tool.description);
      }
    });
    it(`${lang}: no sobran etiquetas de herramientas que ya no existen`, () => {
      const names = new Set(LOCAL_TOOLS.map((t) => t.name));
      expect(Object.keys(tools).filter((k) => !names.has(k))).toEqual([]);
    });
  }

  it("la pantalla y el historial pintan la etiqueta, no el nombre interno", () => {
    const view = readFileSync(new URL("../../app/src/App/SettingsView.tsx", import.meta.url), "utf8");
    const cards = readFileSync(new URL("../../app/src/App/SettingsCards.tsx", import.meta.url), "utf8");
    expect(view).not.toMatch(/>\s*\{tool\.name\}/);
    expect(view).not.toMatch(/>\s*\{tool\.description\}/);
    expect(view).toMatch(/toolLabel\(s, tool\.name\)/);
    expect(cards).not.toMatch(/>\s*\{a\.tool\}/);
    expect(cards).not.toMatch(/tool: a\.tool \}/);
    expect(cards).toMatch(/toolLabel\(s, a\.tool\)/);
  });
});
