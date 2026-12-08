/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * conversationProvenance.ts — la guarda de la procedencia por
 * frase que el almacén de conversaciones guarda con cada turno
 * (CM-1, espejo del móvil: su cura del PR #459 en la 0.1.138 y
 * esta, la partida derivada que la auditoría completa del
 * 2026-12-06 dejó asentada para PC).
 *
 * El móvil la guarda como JSON en una columna y la valida al
 * leer (`parseProvenance` de su chatHistory, con la forma
 * estricta de la auditoría 0.1.138, H-08). El almacén de PC es
 * el blob sellado de conversaciones: la procedencia viaja como
 * arreglo dentro del turno, y esta pieza es la misma validación
 * sobre el valor ya parseado. Corre en los dos extremos del
 * almacén: al asentar el turno (lo que no valida, o viene
 * vacío, no se guarda) y al cargar el blob (lo guardado que no
 * valida cae a «sin insignia»).
 *
 * La regla es la del móvil y no se negocia: el origen tiene
 * que ser uno de los que `ProvenanceOrigin` define, con sus
 * campos, tal como los productores los escriben. Cualquier
 * otra forma = sin procedencia: la insignia restaurada tiene
 * que ser la que se guardó, nunca una reconstrucción ni una
 * inventada.
 */
import type { ProvenanceOrigin, SentenceProvenance } from "../rag/provenance.js";

type ModelReason = Extract<ProvenanceOrigin, { kind: "model" }>["reason"];
const MODEL_REASON_LIST = ["no-sources", "too-short-to-check", "unverified-language"] as const satisfies readonly ModelReason[];
// Si ProvenanceOrigin gana un motivo nuevo y no se añade aquí, esto no compila.
const MODEL_REASONS_COMPLETE: Exclude<ModelReason, (typeof MODEL_REASON_LIST)[number]> extends never ? true : never = true;
void MODEL_REASONS_COMPLETE;
const MODEL_REASONS: ReadonlySet<string> = new Set(MODEL_REASON_LIST);
const isOptional = (v: unknown, type: "string" | "boolean") => v === undefined || typeof v === type;

/**
 * La forma guardada de un origen (H-08 del móvil): solo los
 * orígenes que `ProvenanceOrigin` define, con sus campos.
 * Antes valía cualquier `kind` de texto: uno desconocido
 * desaparecía del resumen en silencio y un `source` sin `n`
 * llegaba a la pantalla.
 */
function isStoredOrigin(origin: unknown): boolean {
  if (typeof origin !== "object" || origin === null) return false;
  const o = origin as Record<string, unknown>;
  switch (o.kind) {
    case "guide":
      return isOptional(o.chunkId, "string");
    case "source":
      return (
        typeof o.n === "number" &&
        Number.isInteger(o.n) &&
        o.n >= 1 &&
        typeof o.support === "number" &&
        Number.isFinite(o.support) &&
        isOptional(o.negationFixed, "boolean") &&
        isOptional(o.replaced, "boolean")
      );
    case "tool":
      return typeof o.tool === "string";
    case "model":
      return typeof o.reason === "string" && MODEL_REASONS.has(o.reason);
    case "memory":
    case "fixed":
    case "abstain":
      return true;
    default:
      return false;
  }
}

/**
 * Valida un valor cualquiera como procedencia guardada: la
 * lista misma si cada frase trae su texto y un origen con la
 * forma firmada; `undefined` ante cualquier otra cosa (que no
 * sea lista, lista vacía, una frase sin texto o un origen
 * ajeno). Es la lectura del almacén: lo que no valida no se
 * pinta.
 */
export function validateSentenceProvenance(value: unknown): SentenceProvenance[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  for (const item of value) {
    if (typeof item !== "object" || item === null) return undefined;
    const rec = item as { text?: unknown; origin?: unknown };
    if (typeof rec.text !== "string") return undefined;
    if (!isStoredOrigin(rec.origin)) return undefined;
  }
  return value as SentenceProvenance[];
}

/**
 * La forma de guardado: la procedencia que un turno asienta,
 * validada contra sí misma antes de entrar en el blob (un
 * productor que un día escriba una forma ajena deja el turno
 * sin insignia, no una insignia falsa sellada). Sin frases o
 * sin forma válida, `undefined`: el turno no lleva el campo.
 */
export function provenanceForStorage(
  sentences: readonly SentenceProvenance[] | undefined | null,
): SentenceProvenance[] | undefined {
  if (!sentences || sentences.length === 0) return undefined;
  return validateSentenceProvenance(sentences);
}
