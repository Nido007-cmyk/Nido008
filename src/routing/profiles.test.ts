/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * profiles.test.ts — la resolución de papeles a modelos descargados.
 *
 * Escrita de cero en la auditoría n.º 3 de Claude a PC (F-01), desde
 * la letra de `profiles.ts` y no desde ninguna batería anterior. Lo
 * que se cobra es el orden de resolución que el módulo declara
 * (asignación expresa presente → curado presente → caída marcada →
 * perfil apagado) y la forma de `buildModelProfiles` por
 * configuración.
 */
import { describe, expect, it } from "vitest";
import type { CatalogModel } from "../models/manifest.js";
import type { ModelRole } from "./types.js";
import { buildModelProfiles, PRESET_DEFINITIONS, resolveModelForRole, type AvailableModel } from "./profiles.js";

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;
const RAM_8G = 8 * GIB;

/** Una entrada de catálogo mínima con los papeles curados que se le pidan. */
function entrada(id: string, roles: ModelRole[] | undefined, extra: Partial<CatalogModel> = {}): CatalogModel {
  return {
    id,
    kind: "llm",
    label: id,
    filename: `${id}.gguf`,
    sizeBytes: 900 * MIB,
    sha256: "0".repeat(64),
    sourceUrl: `https://example.invalid/${id}.gguf`,
    license: "apache-2.0",
    required: false,
    ...(roles ? { capabilities: { roles, estimatedMemoryMb: 1200 } } : {}),
    ...extra,
  } as CatalogModel;
}

const enDisco = (m: CatalogModel): AvailableModel => ({ model: m, present: true });
const soloCatalogo = (m: CatalogModel): AvailableModel => ({ model: m, present: false });

const rapido = entrada("rapido-05b", ["fast"]);
const generalista = entrada("generalista-15b", ["general"]);
const razonador = entrada("razonador-3b", ["reasoning", "verifier"]);
const sinEvaluar = entrada("sin-evaluar-1b", undefined);

describe("resolveModelForRole · el orden de resolución", () => {
  it("1. la asignación expresa de la persona manda si su modelo está en disco", () => {
    const p = resolveModelForRole("general", [enDisco(generalista), enDisco(sinEvaluar)], { general: sinEvaluar.id }, RAM_8G);
    expect(p).toMatchObject({ modelId: sinEvaluar.id, role: "general", enabled: true, userOverride: true });
  });

  it("1. la asignación a un modelo que no está descargado no cuenta y la resolución sigue", () => {
    const p = resolveModelForRole("general", [enDisco(generalista), soloCatalogo(razonador)], { general: razonador.id }, RAM_8G);
    expect(p.modelId).toBe(generalista.id);
    expect(p.userOverride).toBe(false);
  });

  it("2. sin asignación, entra el modelo cuyo catálogo cura ese papel", () => {
    const p = resolveModelForRole("reasoning", [enDisco(rapido), enDisco(razonador)], {}, RAM_8G);
    expect(p).toMatchObject({ modelId: razonador.id, enabled: true, userOverride: false });
  });

  it("2. un modelo curado para el papel que solo está en el catálogo nunca se elige", () => {
    const p = resolveModelForRole("reasoning", [soloCatalogo(razonador), enDisco(rapido)], {}, RAM_8G);
    expect(p.modelId).not.toBe(razonador.id);
  });

  it("3. sin curado presente, la caída es el modelo activo o por defecto, y va marcada", () => {
    const p = resolveModelForRole("verifier", [enDisco(rapido), enDisco(sinEvaluar)], {}, RAM_8G, sinEvaluar.id);
    expect(p).toMatchObject({ modelId: sinEvaluar.id, enabled: true, userOverride: false });
    // La marca de la caída: el modelo devuelto no declara el papel.
    expect(sinEvaluar.capabilities?.roles ?? []).not.toContain("verifier");
  });

  it("3. la caída tampoco vale si el modelo por defecto no está en disco", () => {
    const p = resolveModelForRole("verifier", [soloCatalogo(sinEvaluar)], {}, RAM_8G, sinEvaluar.id);
    expect(p.enabled).toBe(false);
  });

  it("4. sin nada disponible devuelve un perfil apagado y explícito, sin lanzar", () => {
    expect(() => resolveModelForRole("embedding", [], {}, RAM_8G)).not.toThrow();
    expect(resolveModelForRole("embedding", [], {}, RAM_8G)).toEqual({
      modelId: "",
      role: "embedding",
      enabled: false,
      userOverride: false,
      compatibilityStatus: "unknown",
    });
  });
});

describe("resolveModelForRole · lo que el perfil informa", () => {
  it("la memoria estimada es la curada cuando el catálogo la trae", () => {
    const p = resolveModelForRole("fast", [enDisco(rapido)], {}, RAM_8G);
    expect(p.estimatedMemoryMb).toBe(1200);
  });

  it("sin cifra curada, la memoria sale de la estimación del contexto y es un número positivo", () => {
    const p = resolveModelForRole("general", [enDisco(sinEvaluar)], { general: sinEvaluar.id }, RAM_8G);
    expect(typeof p.estimatedMemoryMb).toBe("number");
    expect(p.estimatedMemoryMb!).toBeGreaterThan(0);
  });

  it("un modelo mayor que la RAM del aparato no sale en verde", () => {
    const enorme = entrada("enorme-70b", ["general"], { sizeBytes: 40 * GIB });
    const p = resolveModelForRole("general", [enDisco(enorme)], {}, 4 * GIB);
    expect(p.enabled).toBe(true);
    expect(p.compatibilityStatus).not.toBe("green");
  });

  it("con la RAM desconocida (0) la compatibilidad se declara desconocida", () => {
    expect(resolveModelForRole("fast", [enDisco(rapido)], {}, 0).compatibilityStatus).toBe("unknown");
  });
});

describe("buildModelProfiles · un perfil por papel de la configuración", () => {
  it("«simple» pide solo el papel general", () => {
    const ps = buildModelProfiles("simple", [enDisco(generalista), enDisco(rapido)], {}, RAM_8G);
    expect(ps.map((p) => p.role)).toEqual(["general"]);
    expect(ps[0].modelId).toBe(generalista.id);
  });

  it("los papeles de cada configuración salen en el orden de su definición", () => {
    for (const preset of ["simple", "balanced", "research", "custom"] as const) {
      const ps = buildModelProfiles(preset, [enDisco(generalista)], {}, RAM_8G);
      expect(ps.map((p) => p.role)).toEqual(Object.keys(PRESET_DEFINITIONS[preset].roles));
    }
  });

  it("un papel requerido sin modelo vuelve apagado, nunca se omite", () => {
    const ps = buildModelProfiles("research", [enDisco(rapido)], {}, RAM_8G);
    const reasoning = ps.find((p) => p.role === "reasoning");
    expect(PRESET_DEFINITIONS.research.roles.reasoning).toBe("required");
    expect(reasoning).toBeDefined();
    expect(reasoning!.enabled).toBe(false);
  });

  it("«custom» no trae papeles fijos y da una lista vacía", () => {
    expect(PRESET_DEFINITIONS.custom.roles).toEqual({});
    expect(buildModelProfiles("custom", [enDisco(generalista)], {}, RAM_8G)).toEqual([]);
  });
});
