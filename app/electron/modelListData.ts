/**
 * La foto de la máquina, la lista de modelos y la recomendación.
 * Salieron de services.ts sin cambios; services.ts los sigue reexportando.
 */
import { existsSync } from "node:fs";
import { freemem, totalmem } from "node:os";
import path from "node:path";
import { licenseInfo, LLAMA_ATTRIBUTION } from "../../src/legal/licenses.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { DESKTOP_CATALOG, defaultModelForBudget } from "../../src/core/catalog.js";
import { planDesktopContext, redSourceForPlan, type MachineSnapshot } from "../../src/core/ram.js";
import { canonicalBudgetBytes } from "../../src/core/machine.js";
import { dirs } from "./services.ts";

// ---------------------------------------------------------------------
// Modelos, ajustes y el Acerca de
// ---------------------------------------------------------------------

export function machineSnapshot(): MachineSnapshot {
  return { totalRamBytes: totalmem(), freeRamBytes: freemem() };
}

/**
 * El nombre llano del modelo (P-1, DISENO-PC §1.5): la cabecera
 * del chat y el bloque de la recomendación enseñan la familia y
 * el tamaño, sin cuantización ni sufijos técnicos; el nombre
 * técnico entero vive en el gestor de modelos. La derivación es
 * mecánica sobre la etiqueta de catálogo: fuera el paréntesis de
 * cuantización, fuera «Instruct», la fecha de la revisión y los
 * sufijos de arquitectura, y el guion de familia pasa a espacio.
 */
export function plainModelLabel(label: string): string {
  return label
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/-A\d+B\b/g, "")
    .replace(/\bInstruct\b/g, "")
    .replace(/-?2507\b/g, "")
    .replace(/\bIT\b/g, "")
    .replace(/^([A-Za-z][A-Za-z]*[0-9.]*)-/, "$1 ")
    .replace(/\s+/g, " ")
    .trim()
    // Auditoría final (F-1): los recortes de sufijo dejan el
    // guion que los unía («Qwen3 4B-», «Qwen2.5 1.5B-»): el
    // nombre llano cierra sin separador colgante.
    .replace(/[-\s]+$/, "");
}

/**
 * F-26: la licencia de la tarjeta, resuelta en el registro
 * gobernado (src/legal/licenses.ts): el nombre completo y la
 * URL del texto oficial viajan en las 20 tarjetas; la clave
 * de la nota, solo en las etiquetas con carga (LFM, Llama y
 * Gemma); y la atribución «Built with Llama», como dato
 * propio, solo en la tarjeta sujeta a esa licencia. Los dos
 * canales que pintan modelos (modelList y serializeCard) la
 * sirven con esta misma forma. La sourceUrl del catálogo no
 * viaja: es el espejo de la descarga, no la fuente de los
 * términos.
 */
export function licenseFields(entry: { license: string }): {
  licenseName: string | null;
  licenseUrl: string | null;
  licenseNoteKey: string | null;
  licenseAttribution: string | null;
} {
  const info = licenseInfo(entry.license);
  return {
    licenseName: info?.name ?? null,
    licenseUrl: info?.url ?? null,
    licenseNoteKey: info?.noteKey ?? null,
    licenseAttribution:
      entry.license === "Llama 3.1 Community License" ? LLAMA_ATTRIBUTION : null,
  };
}

export function modelList(): unknown {
  const d = dirs();
  const resident = llamaEngine.getModelInfo()?.filename ?? null;
  const residentBase = resident ? resident.split("/").pop() : null;
  return DESKTOP_CATALOG.map((entry) => {
    const installed = existsSync(path.join(d.models, `${entry.id}.gguf`));
    const snapshot = machineSnapshot();
    // Un proyector no tiene contexto propio: sin plan ni insignia.
    const plan = installed && entry.kind !== "projector" ? planDesktopContext(entry, snapshot) : null;
    const w = plan?.workingSet;
    return {
      id: entry.id,
      label: entry.label,
      plainLabel: plainModelLabel(entry.label),
      kind: entry.kind,
      license: entry.license,
      ...licenseFields(entry),
      sizeBytes: entry.fileBytes,
      installed,
      resident: residentBase === `${entry.id}.gguf`,
      // El veredicto de encaje entero (H-M4): green/yellow/red/
      // unknown de planDesktopContext, no un booleano que llama
      // «cabe» a cualquier plan medido.
      fit: plan?.fit ?? "unknown",
      redSource: redSourceForPlan(entry, snapshot, plan),
      contextSize: plan?.contextSize ?? null,
      // §5 del bloque del loop (H-LOOP-7): la cuenta que el plan
      // ya calcula, con la forma de serializeCard, también en
      // esta serialización: la ficha la enseña desde el
      // bootstrap, en arranque limpio, sin esperar a la lista
      // del gestor (que paga el censo) ni a cargar el modelo.
      breakdown: w
        ? {
            weights: w.weightsBytes,
            kv: w.kvBytes,
            compute: w.computeBytes,
            logits: w.logitsBytes,
            total: w.totalBytes,
          }
        : null,
      budgetBytes: plan?.budgetBytes ?? null,
    };
  });
}

export function recommendation(): unknown {
  const snapshot = machineSnapshot();
  // CM-3: la recomendación es de la máquina, no del
  // instante (la lección de machine.ts:69): el
  // presupuesto y el plan salen de la foto canónica,
  // la del total, la misma cuenta que decide el
  // chip de la lista. La escalera no se toca.
  const budget = canonicalBudgetBytes(snapshot.totalRamBytes);
  // El incumplimiento de P-R2, en su mitad de superficie
  // (auditoría de modelos, H-M1 y H-M3): la recomendación
  // enseñada es la calculada firmada, la escalera de escritorio
  // sobre el mismo presupuesto que el bloque enseña en su cuenta.
  // La función del móvil recomendaba siempre el 1.5B (o el 0.5B
  // ausente, con su undefined alcanzable: H-M2) tuviera la
  // máquina 6 o 64 GiB. La diferencia aceptada P-R2 en sí sigue
  // cerrando en E4.
  const recommended = defaultModelForBudget(budget);
  const entry = DESKTOP_CATALOG.find((e) => e.id === recommended.id);
  const plan = entry
    ? planDesktopContext(entry, { totalRamBytes: snapshot.totalRamBytes })
    : null;
  return {
    budgetBytes: budget,
    modelId: recommended.id,
    label: entry?.label ?? recommended.id,
    plainLabel: entry ? plainModelLabel(entry.label) : recommended.id,
    sizeBytes: entry?.fileBytes ?? null,
    fit: plan?.fit ?? "unknown",
    contextSize: plan?.contextSize ?? null,
    totalRamBytes: snapshot.totalRamBytes,
  };
}
