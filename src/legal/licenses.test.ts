/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * licenses.test.ts — F-26: toda etiqueta `license` del catálogo de
 * escritorio resuelve en el registro gobernado (src/legal/licenses.ts)
 * con nombre completo y URL oficial, y las etiquetas con condiciones
 * llevan su nota en los tres idiomas. Gemela de la batería del móvil
 * (R1–R3), más los pines de Llama y Gemma (R4–R5), que el catálogo del
 * móvil no trae y cuya obligación no puede descansar solo en el DTO.
 */
import { describe, expect, it } from "vitest";
import { DESKTOP_CATALOG } from "../core/catalog.js";
import { licenseInfo } from "./licenses.js";
import esJson from "../i18n/locales/es.json" with { type: "json" };
import enJson from "../i18n/locales/en.json" with { type: "json" };
import ptJson from "../i18n/locales/pt.json" with { type: "json" };

const get = (o: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o);

describe("F-26 · el registro de licencias del catálogo", () => {
  it("R1 · toda licencia del catálogo tiene nombre y enlace oficial (un modelo nuevo no entra sin ella)", () => {
    for (const entry of DESKTOP_CATALOG) {
      const info = licenseInfo(entry.license);
      expect(info, `${entry.id}: «${entry.license}» no está en src/legal/licenses.ts`).not.toBeNull();
      expect(info!.name.length).toBeGreaterThan(0);
      expect(info!.url).toMatch(/^https:\/\//);
    }
  });

  it("R2 · las notas de condiciones existen en los tres idiomas", () => {
    const keys = new Set(
      DESKTOP_CATALOG.map((e) => licenseInfo(e.license)?.noteKey).filter(Boolean) as string[],
    );
    expect(keys.size).toBeGreaterThan(0);
    for (const k of keys)
      for (const loc of [esJson, enJson, ptJson]) expect(get(loc, k), k).toBeTypeOf("string");
  });

  it("R3 · la licencia LFM lleva su nota del tope comercial", () => {
    expect(licenseInfo("LFM Open License v1.0")?.noteKey).toBe("licenses.notes.lfm");
    expect(String(get(enJson, "licenses.notes.lfm"))).toMatch(/10/);
  });

  it("R4 · la Llama lleva su nota (pin de registro de su obligación)", () => {
    expect(licenseInfo("Llama 3.1 Community License")?.noteKey).toBe("licenses.notes.llama");
  });

  it("R5 · la Gemma lleva su nota (una sola clave para los dos modelos)", () => {
    expect(licenseInfo("Gemma Terms of Use")?.noteKey).toBe("licenses.notes.gemma");
  });
});
