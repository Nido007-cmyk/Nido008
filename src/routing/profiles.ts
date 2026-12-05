/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Los perfiles de modelo y las configuraciones con
 * nombre del enrutado adaptativo.
 *
 * Es una capa de configuración: no ejecuta nada ni sabe
 * de la superficie. Responde a una sola pregunta — con
 * lo que de verdad está descargado en este aparato, qué
 * modelo llena cada papel — y a ninguna otra. No decide
 * cuándo se cambia de modelo: solo hay un modelo de
 * generación residente a la vez y un plan con varios
 * papeles los corre en serie; este módulo declara qué
 * hay disponible para cambiar, y tampoco exige tres
 * modelos para funcionar.
 */
import { CatalogModel } from "../models/manifest.js";
import { computeCompatibility, Compatibility } from "../models/compatibility.js";
import { contextSpecForModel } from "../models/defaultModel.js";
import { estimateContextBytes } from "../inference/ramBudget.js";
import { ModelRole, RoutingPreset } from "./types.js";

export interface ModelProfile {
  modelId: string;
  role: ModelRole;
  enabled: boolean;
  /** Cierto si viene de una asignación expresa de la persona; falso si se resolvió solo. */
  userOverride: boolean;
  estimatedMemoryMb?: number;
  estimatedTokensPerSecond?: number;
  compatibilityStatus: Compatibility;
}

/**
 * Qué papeles usa de verdad una configuración, y si cada
 * uno es requerido (sin él la configuración no funciona)
 * u opcional (se salta con gracia si no está disponible;
 * ver la caída de resolveModelForRole). Es dato de
 * configuración, no lógica de ejecución: el enrutador
 * decide si una consulta toma los pasos de recuperar o
 * verificar; esto solo declara qué papeles entran en ese
 * espacio de decisión.
 */
export interface PresetDefinition {
  id: RoutingPreset;
  /** Los papeles que la configuración puede usar, cada uno requerido u opcional. */
  roles: Partial<Record<ModelRole, "required" | "optional">>;
}

function preset(
  id: RoutingPreset,
  roles: PresetDefinition["roles"],
): PresetDefinition {
  return { id, roles };
}

export const PRESET_DEFINITIONS: Record<RoutingPreset, PresetDefinition> = {
  // Un modelo y el mínimo gasto: casa casi al carácter
  // con la conducta de chat de una pasada que la app ya
  // tenía, a propósito, para que elegir «Simple» no sea
  // un cambio de conducta para quien nunca toca los
  // ajustes de enrutado.
  simple: preset("simple", { general: "required" }),
  balanced: preset("balanced", {
    general: "required",
    fast: "optional",
    embedding: "optional",
  }),
  research: preset("research", {
    reasoning: "required",
    general: "optional",
    verifier: "optional",
    embedding: "optional",
  }),
  // Sin papeles fijos: el sentido entero de «Custom» es
  // que la persona decide qué papeles están activos; la
  // fase de superficie trae los controles de encender,
  // apagar y asignar el modelo. Aquí queda vacío a
  // propósito.
  custom: preset("custom", {}),
};

/** Un modelo cuenta como «disponible» para enrutar cuando está en disco, no solo en el catálogo. */
export interface AvailableModel {
  model: CatalogModel;
  present: boolean;
}

/**
 * Resuelve un papel a un modelo descargado concreto.
 *
 * El orden de resolución:
 * 1. La asignación expresa de la persona para este
 *    papel, si ese modelo está en disco.
 * 2. Una entrada curada del catálogo cuyas capacidades
 *    declaren este papel, si está en disco.
 * 3. La caída con gracia: el modelo activo o por defecto,
 *    si hay alguno presente — quien tiene un solo modelo
 *    apto sigue teniendo una app que funciona. La caída
 *    va marcada (userOverride falso, y el modelo
 *    devuelto no declara el papel en sus capacidades),
 *    así que se ve en depuración y en superficie, nunca
 *    es silenciosa.
 * 4. Nada disponible: un perfil desactivado y explícito;
 *    nunca lanza ni enruta a un modelo que no está en
 *    disco.
 */
export function resolveModelForRole(
  role: ModelRole,
  available: AvailableModel[],
  overrides: Partial<Record<ModelRole, string>>,
  deviceRamBytes: number,
  fallbackModelId?: string
): ModelProfile {
  const onDisk = new Map<string, CatalogModel>();
  for (const entry of available) {
    if (entry.present) onDisk.set(entry.model.id, entry.model);
  }

  // Los intentos, en el orden de arriba: [modelo, es asignación expresa].
  const attempts: Array<[CatalogModel | undefined, boolean]> = [
    [overrides[role] ? onDisk.get(overrides[role]!) : undefined, true],
    [[...onDisk.values()].find((m) => m.capabilities?.roles.includes(role)), false],
    [fallbackModelId ? onDisk.get(fallbackModelId) : undefined, false],
  ];
  for (const [model, isOverride] of attempts) {
    if (model) return toProfile(model, role, isOverride, deviceRamBytes);
  }

  const disabled: ModelProfile = {
    modelId: "",
    role,
    enabled: false,
    userOverride: false,
    compatibilityStatus: "unknown",
  };
  return disabled;
}

/** La memoria estimada de un modelo: la curada si la trae; si no, la del contexto que le cabe. */
function memoryEstimateMb(model: CatalogModel, deviceRamBytes: number): number {
  const curated = model.capabilities?.estimatedMemoryMb;
  if (curated !== undefined) return curated;
  const spec = contextSpecForModel(model, deviceRamBytes);
  return Math.round(estimateContextBytes(spec).totalBytes / (1024 * 1024));
}

function toProfile(
  model: CatalogModel,
  role: ModelRole,
  userOverride: boolean,
  deviceRamBytes: number
): ModelProfile {
  const profile: ModelProfile = {
    modelId: model.id,
    role,
    enabled: true,
    userOverride,
    estimatedMemoryMb: memoryEstimateMb(model, deviceRamBytes),
    estimatedTokensPerSecond: model.capabilities?.estimatedTokensPerSecond,
    compatibilityStatus: computeCompatibility(model, deviceRamBytes),
  };
  return profile;
}

/**
 * Resuelve a perfiles todos los papeles que una
 * configuración necesita. Un papel requerido que no se
 * puede resolver a ningún modelo presente se devuelve
 * igualmente (enabled: false) en vez de omitirse, para
 * que el llamante pueda enseñar por qué la configuración
 * no está entera en vez de perder un paso en silencio.
 */
export function buildModelProfiles(
  preset: RoutingPreset,
  available: AvailableModel[],
  overrides: Partial<Record<ModelRole, string>>,
  deviceRamBytes: number,
  fallbackModelId?: string
): ModelProfile[] {
  const { roles } = PRESET_DEFINITIONS[preset];
  const profiles: ModelProfile[] = [];
  for (const role of Object.keys(roles) as ModelRole[]) {
    profiles.push(
      resolveModelForRole(role, available, overrides, deviceRamBytes, fallbackModelId),
    );
  }
  return profiles;
}
