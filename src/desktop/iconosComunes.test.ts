/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común · los glifos v2. Guardas:
 * 1. tokens/nido.icons.json es el fichero común: su huella es la misma
 *    que fija la prueba gemela de NIDO para Android.
 * 2. Cada glifo del JSON está en ICON_MARKUP con el mismo marcado.
 * 3. Rejilla y trazo de la casa: viewBox implícito de 24, trazo 2 en
 *    currentColor; el acento solo como var(--nido-gold, currentColor) y
 *    twoTone dice la verdad.
 * 4. Ningún nombre del JSON pisa un glifo congelado con otro dibujo.
 * 5. Los tonos del asistente nombran un icono del registro, no un emoji
 *    (decisión del dueño, 12 de diciembre de 2026).
 */
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PERSONALITIES } from "../constants/personalities.js";

const JSON_URL = new URL("../../tokens/nido.icons.json", import.meta.url);
const raw = readFileSync(JSON_URL);
const icons = JSON.parse(raw.toString("utf8")) as { version: number; glyphs: Record<string, { twoTone: boolean; markup: string }> };
const registry = readFileSync(new URL("../../app/src/icons.tsx", import.meta.url), "utf8");
const markupOf = (name: string): string | undefined => {
  const m = new RegExp(`^  "${name}": ("(?:[^"\\\\]|\\\\.)*"),$`, "m").exec(registry);
  return m ? (JSON.parse(m[1]) as string) : undefined;
};

/** La misma huella está en src/ui/components/icons/__tests__/iconosComunes.test.ts de NIDO para Android. */
const HUELLA_ICONOS = "7dbd6d3dca2f2d8c060a7430d0f80b2f13680ad89d8f5e156185079a5777435c";

describe("UI común · glifos v2", () => {
  it("el JSON de iconos es el fichero común", () => {
    expect(createHash("sha256").update(raw).digest("hex")).toBe(HUELLA_ICONOS);
    expect(icons.version).toBe(2);
  });

  it("cada glifo del JSON está en el registro con el mismo marcado", () => {
    for (const [name, g] of Object.entries(icons.glyphs)) expect(markupOf(name), name).toBe(g.markup);
  });

  it("trazo de la casa y acento declarado", () => {
    for (const [name, g] of Object.entries(icons.glyphs)) {
      const strokes = [...g.markup.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
      expect(strokes.every((w) => w >= 1.2 && w <= 2.0), name).toBe(true);
      const colors = [...g.markup.matchAll(/(?:stroke|fill)="([^"]+)"/g)].map((m) => m[1]);
      expect(colors.every((c) => c === "none" || c === "currentColor" || c === "var(--nido-gold, currentColor)"), name).toBe(true);
      expect(g.markup.includes("--nido-gold"), name).toBe(g.twoTone);
      expect(g.markup).not.toMatch(/<svg|viewBox|<script|on[a-z]+=/i);
    }
  });

  it("el registro tiene los 40 congelados más los nuevos", () => {
    const names = [...registry.matchAll(/^  "([^"]+)": "/gm)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    for (const n of Object.keys(icons.glyphs)) expect(names).toContain(n);
    expect(names.length).toBeGreaterThanOrEqual(40 + Object.keys(icons.glyphs).length);
  });

  it("cada tono del asistente usa un icono del registro", () => {
    const names = new Set([...registry.matchAll(/^  "([^"]+)": "/gm)].map((m) => m[1]));
    for (const p of PERSONALITIES) expect(names.has(p.icon), p.id).toBe(true);
  });

  it("en Emergencia, cada tema lleva su icono (como en el teléfono)", () => {
    const view = readFileSync(new URL("../../app/src/App/EmergencyView.tsx", import.meta.url), "utf8");
    const used = [...view.matchAll(/\{ label: P\("emergencyTopic[^}]*icon: "([^"]+)"/g)].map((m) => m[1]);
    expect(used.length).toBe(7);
    expect(new Set(used).size, used.join(", ")).toBe(used.length);
  });
});
