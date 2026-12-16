/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Decodificación especulativa en PC: la forma del móvil
 * (src/inference/speculative.ts de la 0.1.127), con el
 * predictor de borrador de node-llama-cpp.
 *
 * Un modelo pequeño (el borrador) propone varios tokens y el
 * grande (el objetivo) los comprueba de una vez. El objetivo
 * decide cada token, así que el texto no cambia; solo puede
 * cambiar la velocidad, y no siempre a mejor: el borrador
 * gasta cálculo, y la nota de medida del móvil
 * (docs/perf/ESPECULATIVA_2026-11-28.md) registra este
 * predictor más lento en una máquina de dos núcleos. Por eso:
 *
 *  - Solo parejas de la MISMA familia con el mismo vocabulario,
 *    las dos firmadas en el catálogo de escritorio, y solo las
 *    que la medida de PC dejó más rápidas
 *    (docs/perf/ESPECULATIVA_PC_*.md). Hoy no hay ninguna: ver
 *    SPECULATIVE_DRAFTS. Lo vigila speculative.test.ts sobre el
 *    catálogo entero.
 *  - Solo en máquinas con 8 GiB o más de RAM total, con el
 *    ajuste encendido (apagado por defecto) y el borrador
 *    descargado y verificado.
 *  - El borrador y su KV entran en el MISMO presupuesto que el
 *    objetivo, al mismo contexto y con el mismo tipo de KV: si
 *    con él no cabe, se carga el objetivo solo. Nunca se quita
 *    contexto para hacerle sitio.
 *  - Si el borrador falla al cargar, o la librería no lo da por
 *    compatible con el objetivo (mismo tipo de vocabulario, mismos
 *    tokens especiales y mismo texto de cada token: el chequeo que
 *    el propio predictor hace al empezar a generar, y que lanzaría
 *    a mitad de un turno), el objetivo sigue solo. Lo de «misma
 *    familia» no basta: la medida de PC encontró que Qwen3-8B y
 *    Qwen3-14B del publicador oficial no casan con Qwen3-0.6B ni
 *    Qwen3-1.7B de otro publicador (tokens especiales distintos).
 *
 * Este módulo es puro: la fachada (LlamaEngine.ts) lo consulta
 * y hace la carga.
 */

import type { CatalogEntry } from "../core/catalog.js";
import {
  availableBudgetBytes,
  estimateWorkingSet,
  GIB,
  type MachineSnapshot,
  type ModelSpec,
} from "../core/ram.js";

/**
 * Modelo objetivo → su borrador (ids del catálogo de escritorio).
 *
 * Vacío a propósito: la medida del 2026-12-16
 * (docs/perf/ESPECULATIVA_PC_2026-12-16.md) no dejó ninguna pareja
 * más rápida en Linux ni en Windows sin tarjeta gráfica, así que
 * no se ofrece ninguna (decisión del dueño: «Sin pareja por ahora»).
 * Una pareja entra aquí solo con una medida que la deje más rápida,
 * y entonces la casilla del grupo Motor aparece sola.
 */
export const SPECULATIVE_DRAFTS: Readonly<Record<string, string>> = Object.freeze({});

let activeDrafts: Readonly<Record<string, string>> = SPECULATIVE_DRAFTS;

/** Las parejas en uso (las de SPECULATIVE_DRAFTS fuera de las pruebas). */
export function speculativeDrafts(): Readonly<Record<string, string>> {
  return activeDrafts;
}

/**
 * Solo para pruebas: cambia las parejas en uso para ejercer la carga
 * con borrador mientras el catálogo no ofrece ninguna. null vuelve a
 * SPECULATIVE_DRAFTS.
 */
export function _setSpeculativeDraftsForTests(drafts: Readonly<Record<string, string>> | null): void {
  activeDrafts = drafts ?? SPECULATIVE_DRAFTS;
}

/** RAM total mínima de la máquina para ofrecerla (la cifra del móvil). */
export const SPECULATIVE_MIN_TOTAL_RAM = 8 * GIB;

/** Tokens que el borrador propone como mucho por paso (n_max del móvil). */
export const SPECULATIVE_MAX_DRAFT_TOKENS = 4;

/** Confianza mínima del borrador para seguir proponiendo (p_min del móvil). */
export const SPECULATIVE_MIN_CONFIDENCE = 0.6;

export type SpeculativeSkipReason =
  | "off"
  | "no-pair"
  | "small-device"
  | "unknown-ram"
  | "no-draft"
  | "no-room";

export type SpeculativeDecision =
  | { use: true; draft: CatalogEntry }
  | { use: false; reason: SpeculativeSkipReason };

/** El borrador del catálogo para un objetivo, o null si no tiene pareja. */
export function draftFor(
  targetId: string | undefined,
  catalog: readonly CatalogEntry[],
): CatalogEntry | null {
  const draftId = targetId ? activeDrafts[targetId] : undefined;
  if (!draftId) return null;
  return catalog.find((e) => e.id === draftId) ?? null;
}

/**
 * ¿Se ofrece el ajuste en esta máquina? Hace falta RAM total
 * suficiente y al menos una pareja medida en el catálogo: sin
 * pareja la casilla no aparece, porque no haría nada.
 */
export function speculativeOffered(
  totalRamBytes: number | null | undefined,
  catalog: readonly CatalogEntry[],
): boolean {
  return (
    typeof totalRamBytes === "number" &&
    Number.isFinite(totalRamBytes) &&
    totalRamBytes >= SPECULATIVE_MIN_TOTAL_RAM &&
    speculativePairNames(catalog).length > 0
  );
}

/**
 * ¿Se carga este objetivo con borrador? (puro, sin la cuenta
 * de memoria: esa la hace `draftFits` con el contexto ya
 * decidido del objetivo). `draftPresent` dice si el fichero
 * del borrador está en disco; la huella la comprueba la vía
 * única de carga después.
 */
export function speculativeDecision(input: {
  enabled: boolean;
  targetId: string | undefined;
  totalRamBytes: number | null | undefined;
  catalog: readonly CatalogEntry[];
  draftPresent: (draft: CatalogEntry) => boolean;
}): SpeculativeDecision {
  if (!input.enabled) return { use: false, reason: "off" };
  const draft = draftFor(input.targetId, input.catalog);
  if (!draft) return { use: false, reason: "no-pair" };
  if (
    typeof input.totalRamBytes !== "number" ||
    !Number.isFinite(input.totalRamBytes) ||
    input.totalRamBytes <= 0
  ) {
    return { use: false, reason: "unknown-ram" };
  }
  if (input.totalRamBytes < SPECULATIVE_MIN_TOTAL_RAM) return { use: false, reason: "small-device" };
  if (!input.draftPresent(draft)) return { use: false, reason: "no-draft" };
  return { use: true, draft };
}

/**
 * ¿Caben objetivo y borrador juntos? Los dos conjuntos de
 * trabajo, al contexto ya decidido del objetivo y con su
 * mismo tipo de KV, contra el presupuesto de la foto tomada
 * ANTES de cargar el objetivo (con el crédito del residente
 * que sale, la cuenta del plan), reducido por el factor del
 * CrashGuard. Sin RAM medida, no cabe.
 */
export function draftFits(input: {
  target: ModelSpec;
  draft: ModelSpec;
  contextSize: number;
  kvBytesPerElement: number;
  snapshot: MachineSnapshot;
  safety?: number;
}): boolean {
  if (input.snapshot.totalRamBytes <= 0) return false;
  const safety =
    input.safety !== undefined && Number.isFinite(input.safety)
      ? Math.min(Math.max(input.safety, 0), 1)
      : 1;
  const budget = Math.floor(availableBudgetBytes(input.snapshot) * safety);
  const target = estimateWorkingSet(input.target, input.contextSize, input.kvBytesPerElement);
  const draft = estimateWorkingSet(input.draft, input.contextSize, input.kvBytesPerElement);
  return target.totalBytes + draft.totalBytes <= budget;
}

/** Las opciones del predictor de borrador de node-llama-cpp. */
export function draftPredictorOptions(): { minTokens: number; maxTokens: number; minConfidence: number } {
  return {
    minTokens: 0,
    maxTokens: SPECULATIVE_MAX_DRAFT_TOKENS,
    minConfidence: SPECULATIVE_MIN_CONFIDENCE,
  };
}

export interface DraftStats {
  /** Tokens que el borrador propuso y el objetivo comprobó. */
  proposed: number;
  /** De esos, los que el objetivo aceptó. */
  accepted: number;
}

/**
 * La aceptación del borrador en una respuesta, leída de las
 * cuentas del predictor (`sequence.tokenPredictions`): lo
 * propuesto es lo comprobado (validado + refutado), lo
 * aceptado es lo validado. null si no hubo nada comprobado o
 * la lectura no es coherente.
 */
export function draftStatsFrom(raw: unknown): DraftStats | null {
  const r = raw as { validated?: unknown; refuted?: unknown } | null | undefined;
  const validated = Number(r?.validated);
  const refuted = Number(r?.refuted);
  if (!Number.isFinite(validated) || !Number.isFinite(refuted)) return null;
  if (validated < 0 || refuted < 0) return null;
  const proposed = Math.floor(validated) + Math.floor(refuted);
  if (proposed <= 0) return null;
  return { proposed, accepted: Math.floor(validated) };
}

/** El nombre corto de un modelo del catálogo («Qwen2.5-7B»), para la pantalla. */
export function shortModelName(entry: CatalogEntry): string {
  return entry.label.replace(/\s*\([^)]*\)\s*$/, "").replace(/-Instruct\b/, "");
}

/** Las parejas medidas, con nombres cortos: objetivo y borrador. */
export function speculativePairNames(
  catalog: readonly CatalogEntry[],
): Array<{ target: string; draft: string }> {
  const pairs: Array<{ target: string; draft: string }> = [];
  for (const [targetId, draftId] of Object.entries(activeDrafts)) {
    const target = catalog.find((e) => e.id === targetId);
    const draft = catalog.find((e) => e.id === draftId);
    if (target && draft) pairs.push({ target: shortModelName(target), draft: shortModelName(draft) });
  }
  return pairs;
}

/**
 * ¿Da la librería el borrador por compatible con el objetivo? Es
 * el mismo chequeo nativo que DraftSequenceTokenPredictor hace al
 * empezar cada generación (ensureDraftContextIsCompatibleForSpeculative):
 * hacerlo al cargar evita que lance a mitad de un turno. La API es
 * interna de node-llama-cpp (versión fijada en package.json); si no
 * está, o lanza, el borrador NO es compatible: se falla cerrado.
 */
export function draftCompatible(targetContext: unknown, draftContext: unknown): boolean {
  const target = (targetContext as { _ctx?: { ensureDraftContextIsCompatibleForSpeculative?: unknown } } | null)?._ctx;
  const draft = (draftContext as { _ctx?: unknown } | null)?._ctx;
  const check = target?.ensureDraftContextIsCompatibleForSpeculative;
  if (typeof check !== "function" || draft === undefined) return false;
  try {
    check.call(target, draft);
    return true;
  } catch {
    return false;
  }
}
