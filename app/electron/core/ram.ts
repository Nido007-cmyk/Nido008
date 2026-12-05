/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Matemática de memoria de NIDO PC — implementación original para
 * escritorio de la misma contabilidad física que la casa ya usa en el
 * móvil (pesos + caché KV exacta + cómputo + logits), con la política
 * de presupuesto rehecha para un PC:
 *
 *  - No hay reserva telefónica de 2 GiB ni peldaño de emergencia de
 *    1024: un PC tiene sistema operativo de escritorio, swap y nadie
 *    lo mata por memoria como Android. La reserva es proporcional:
 *    máx(2 GiB, 20 % del total) con techo de 8 GiB — lo que el sistema
 *    y las demás apps necesitan para respirar.
 *  - La escalera de contexto sube hasta 32 768 (el escritorio sí
 *    puede pagar la KV) y el suelo sigue siendo 2048: por debajo, un
 *    chat con fuentes no respira, igual que en el móvil.
 *  - El veredicto de color es el mismo contrato honesto de la casa:
 *    verde = cabe en el techo con KV fp16; amarillo = cabe degradado
 *    (peldaño menor o KV q8); rojo = no cabe ni así. Y la insignia ES
 *    el veredicto de la vía de carga, no una segunda estimación.
 *
 * Todo es puro y testeable: ninguna función lee el sistema; la foto
 * de la máquina entra como parámetro. La única excepción es la hoja de
 * lectura del final (alineación al móvil, cierre R2), que sirve al
 * contrato `ram-monitor` del móvil para `inference/ramBudget.ts`.
 */

import { availableParallelism, cpus, freemem, totalmem } from "node:os";

export const MIB = 1024 * 1024;
export const GIB = 1024 * MIB;

/** Arquitectura de un modelo, lo que la fórmula de KV necesita. */
export interface ArchProfile {
  layers: number;
  kvHeads: number;
  headDim: number;
  vocab: number;
  /**
   * Atención híbrida (p. ej. Gemma 3): de las `layers`, este número
   * son capas de ventana deslizante cuya KV crece solo hasta
   * `slidingWindowTokens`, no hasta el contexto. Sin estos campos el
   * perfil es de atención plena en todas las capas. Extensión pedida
   * por el estudio de catálogo grande (2026-11-16): sin ella, la KV
   * de un Gemma 3 salía como una cota muy por encima de la real y el
   * 27B se pintaba rojo en máquinas donde es verde.
   */
  slidingWindowLayers?: number;
  slidingWindowTokens?: number;
}

export interface ModelSpec {
  id: string;
  /** Tamaño del GGUF en disco, en bytes. */
  fileBytes: number;
  arch: ArchProfile;
  /** Contexto máximo que el modelo admite (su config, no un deseo). */
  maxContext: number;
}

/** Foto de la máquina en un momento dado. */
export interface MachineSnapshot {
  totalRamBytes: number;
  /** RAM libre ahora mismo; undefined si la lectura no llegó. */
  freeRamBytes?: number;
  /** Lo que un modelo residente liberaría al ser sustituido. */
  releasableBytes?: number;
}

/** Lo que la propia app de escritorio ocupa antes de cargar un modelo. */
export const APP_BASELINE_BYTES = 256 * MIB;

/** Micro-lote de referencia en escritorio (sin la presión térmica del móvil). */
export const DESKTOP_UBATCH = 512;

/** Bytes por elemento de KV: fp16 (defecto de llama.cpp) y q8_0. */
export const KV_FP16_BYTES = 2;
export const KV_Q8_BYTES = 1;

/**
 * El tipo de KV con el que un contexto nace (VEL-3B, KV por
 * plan): "F16" es el defecto de llama.cpp y el tipo rápido en
 * CPU; "Q8_0" es el par homogéneo comprimido, que parte la KV
 * por la mitad y en esta pila CPU cuesta velocidad de
 * evaluación (medido en la parada de VEL-3: el par universal
 * triplicaba la espera de cada prompt largo). Por eso el tipo
 * no es universal: lo declara el plan. Verde y amarillo de
 * peldaño nacen F16; solo el amarillo que únicamente cabe en
 * el suelo nace Q8_0, y su plan lo dice.
 */
export type KvCacheType = "F16" | "Q8_0";

/** Bytes por elemento de un tipo de KV declarado. */
export function kvBytesPerElement(type: KvCacheType): number {
  return type === "Q8_0" ? KV_Q8_BYTES : KV_FP16_BYTES;
}

/** Escalera de contexto de escritorio, de mayor a menor. */
export const DESKTOP_CONTEXT_LADDER: readonly number[] = [
  32768, 16384, 8192, 6144, 4096, 3072, 2048,
];

/** Suelo de contexto: por debajo, un chat con fuentes no respira. */
export const MIN_CONTEXT = 2048;

/**
 * Techo de contexto prometido según el presupuesto de la máquina
 * (la misma idea que el techo por clase del móvil, con clases de
 * escritorio). La KV de los Qwen3 es pesada — 8 cabezas KV × 128 —
 * y a 32 768 tokens se come ella sola 3,5 GiB: prometer 32k en una
 * máquina de 8 GB condenaría a amarillo hasta al modelo ligero.
 * La promesa honesta por clase: presupuesto ≥ 8 GiB → 32 768;
 * ≥ 4 GiB → 16 384; por debajo → 8 192. «Verde» significa caber en
 * EL TECHO DE TU CLASE, y la escalera baja desde ahí.
 */
export function ceilingForBudget(budgetBytes: number): number {
  if (budgetBytes >= 8 * GIB) return 32768;
  if (budgetBytes >= 4 * GIB) return 16384;
  return 8192;
}

/**
 * Reserva para el sistema operativo y las demás aplicaciones.
 * Proporcional con suelo y techo: una máquina de 8 GiB reserva 2 GiB;
 * una de 16, 3,2 GiB; una de 32, 6,4 GiB; una de 64 no pasa de 8 GiB.
 */
export function systemReserveBytes(totalRamBytes: number): number {
  if (totalRamBytes <= 0) return 0;
  const proportional = Math.floor(totalRamBytes * 0.2);
  return Math.min(Math.max(proportional, 2 * GIB), 8 * GIB);
}

/** Huella exacta de la caché KV de un contexto. */
export function kvCacheBytes(
  arch: ArchProfile,
  contextSize: number,
  bytesPerElement: number = KV_FP16_BYTES,
): number {
  const windowLayers = Math.min(arch.slidingWindowLayers ?? 0, arch.layers);
  const fullLayers = arch.layers - windowLayers;
  const windowTokens = Math.min(contextSize, arch.slidingWindowTokens ?? contextSize);
  const positions = fullLayers * contextSize + windowLayers * windowTokens;
  return 2 * positions * arch.kvHeads * arch.headDim * bytesPerElement;
}

/**
 * Término de cómputo: el búfer de logits del micro-lote
 * (ubatch × vocabulario × fp32) más un espacio de trabajo del grafo
 * de 128 MiB a 4096 de contexto, escalado linealmente. Es una
 * asignación deliberadamente conservadora — un pre-flight que se
 * adelanta molesta; uno que se retrasa, rompe — y queda pendiente de
 * calibración contra cargas reales en PC (ver CHECKPOINT).
 */
const GRAPH_WORKSPACE_AT_4K = 128 * MIB;

export function computeBytes(
  contextSize: number,
  ubatch: number = DESKTOP_UBATCH,
  vocab: number = 152064,
): number {
  const batchLogits = ubatch * vocab * 4;
  const graph = Math.ceil((GRAPH_WORKSPACE_AT_4K * Math.max(contextSize, 0)) / 4096);
  return batchLogits + graph;
}

/** Logits de salida: una fila por llamada de decodificación. */
export function logitsBytes(vocab: number): number {
  return Math.max(vocab, 0) * 4;
}

export interface WorkingSet {
  weightsBytes: number;
  kvBytes: number;
  computeBytes: number;
  logitsBytes: number;
  totalBytes: number;
}

/** El conjunto de trabajo estimado de un modelo a un contexto dado. */
export function estimateWorkingSet(
  spec: ModelSpec,
  contextSize: number,
  kvBytesPerElement: number = KV_FP16_BYTES,
): WorkingSet {
  const weightsBytes = Math.max(spec.fileBytes, 0);
  const kv = kvCacheBytes(spec.arch, contextSize, kvBytesPerElement);
  const compute = computeBytes(contextSize, DESKTOP_UBATCH, spec.arch.vocab);
  const logits = logitsBytes(spec.arch.vocab);
  return {
    weightsBytes,
    kvBytes: kv,
    computeBytes: compute,
    logitsBytes: logits,
    totalBytes: weightsBytes + kv + compute + logits,
  };
}

/**
 * Presupuesto disponible para modelos en esta foto de la máquina:
 * la menor de (total − reserva − base de la app) y (libre +
 * liberable), cuando la lectura en vivo existe. Sin lectura en vivo
 * manda la cuenta por el total. Nunca negativo.
 */
export function availableBudgetBytes(snapshot: MachineSnapshot): number {
  if (snapshot.totalRamBytes <= 0) return 0;
  const byTotal =
    snapshot.totalRamBytes - systemReserveBytes(snapshot.totalRamBytes) - APP_BASELINE_BYTES;
  let available = byTotal;
  if (snapshot.freeRamBytes !== undefined) {
    const releasable = Math.max(snapshot.releasableBytes ?? 0, 0);
    available = Math.min(byTotal, snapshot.freeRamBytes + releasable);
  }
  return Math.max(available, 0);
}

export type Fit = "green" | "yellow" | "red" | "unknown";

export interface ContextPlan {
  /** Contexto elegido (el techo si es verde; un peldaño si es amarillo). */
  contextSize: number;
  /** El techo: nunca por encima del máximo del modelo ni de 32 768. */
  ceiling: number;
  fit: Fit;
  /** Conjunto de trabajo del plan elegido. */
  workingSet: WorkingSet;
  /** Presupuesto contra el que se juzgó. */
  budgetBytes: number;
  /** Qué se degradó y por qué, en una frase; "" si el plan es el techo. */
  note: string;
  /**
   * El tipo de KV con el que el contexto de este plan nace
   * (VEL-3B): la vía de carga lo recibe del plan, no lo
   * decide por su cuenta. "Q8_0" solo en el amarillo de
   * suelo; en el rojo es "F16" (su workingSet es el suelo
   * en fp16 y nada llega a cargar).
   */
  kvCacheType: KvCacheType;
}

/**
 * El factor del CrashGuard, saneado (ronda 9, H-1): un
 * número finito se acota a [0, 1]; cualquier otra cosa es 1
 * (sin factor). El factor reduce SOLO el presupuesto contra
 * el que se juzga la cabida; nunca el techo de clase, que se
 * deriva del presupuesto crudo, como en el móvil: la
 * escalera baja bajo el mismo techo.
 */
function safetyFactor(safety: number | undefined): number {
  return safety !== undefined && Number.isFinite(safety)
    ? Math.min(Math.max(safety, 0), 1)
    : 1;
}

/** La cláusula del factor en la nota del plan (la frase de memoryLadder.ts). */
function safetyNoteClause(safety: number): string {
  return safety < 1 ? `budget at ${Math.round(safety * 100)}% after a memory crash` : "";
}

/**
 * El tipo de KV que corresponde a un tamaño de contexto
 * contra el presupuesto de una foto (VEL-3B): F16 si el
 * conjunto de trabajo en fp16 cabe a ese tamaño; Q8_0 si
 * solo cabe con la KV comprimida (o si no cabe de ninguna
 * manera: el intento de menor huella es el último que se
 * prueba). Es la re-derivación que la degradación usa al
 * bajar de peldaño: el tipo sale de esta cuenta cada vez,
 * nunca se hereda del plan caído. Con `opts.safety` (ronda
 * 9), el juicio corre contra el presupuesto reducido por
 * el factor: el reintento del gestor deriva su tipo del
 * mismo plan que juzgó, no de uno sin factor.
 */
export function kvCacheTypeAt(
  spec: ModelSpec,
  snapshot: MachineSnapshot,
  contextSize: number,
  opts?: { safety?: number },
): KvCacheType {
  const budget = availableBudgetBytes(snapshot);
  const effectiveBudget = Math.floor(budget * safetyFactor(opts?.safety));
  return estimateWorkingSet(spec, contextSize, KV_FP16_BYTES).totalBytes <= effectiveBudget
    ? "F16"
    : "Q8_0";
}

/**
 * El plan de contexto para cargar un modelo en esta máquina.
 * null si la foto no trae RAM usable: sin medición no se juzga.
 *
 * Con `opts.safety` (ronda 9, H-1: el factor del CrashGuard
 * ya asentado), la cabida, el suelo q8 y los `budgetBytes`
 * del plan se juzgan contra el presupuesto reducido por el
 * factor, y la nota gana la cláusula del factor cuando este
 * degrada; el techo de clase se deriva del presupuesto
 * crudo. Sin opts, el plan es byte a byte el de siempre. Las
 * tarjetas no pasan factor nunca: su veredicto es el de la
 * máquina, con factor 1 (la forma de compatibility.ts del
 * móvil); el factor es estado de la vía de carga.
 */
export function planDesktopContext(
  spec: ModelSpec,
  snapshot: MachineSnapshot,
  opts?: { safety?: number },
): ContextPlan | null {
  if (snapshot.totalRamBytes <= 0) return null;
  const budget = availableBudgetBytes(snapshot);
  const safety = safetyFactor(opts?.safety);
  const effectiveBudget = Math.floor(budget * safety);
  const ceiling = Math.min(spec.maxContext, ceilingForBudget(budget));
  const rungs = [ceiling, ...DESKTOP_CONTEXT_LADDER.filter((c) => c < ceiling)];
  const clause = safetyNoteClause(safety);
  const withClause = (base: string): string =>
    [base, clause].filter((part) => part.length > 0).join("; ");

  for (const contextSize of rungs) {
    const ws = estimateWorkingSet(spec, contextSize, KV_FP16_BYTES);
    if (ws.totalBytes <= effectiveBudget) {
      return {
        contextSize,
        ceiling,
        fit: contextSize === ceiling ? "green" : "yellow",
        workingSet: ws,
        budgetBytes: effectiveBudget,
        note: withClause(
          contextSize === ceiling
            ? ""
            : `context stepped down from ${ceiling} to ${contextSize} to fit this machine's RAM`,
        ),
        kvCacheType: "F16",
      };
    }
  }
  // Última palabra de la vía de carga: el suelo con KV q8_0.
  const floorQ8 = estimateWorkingSet(spec, MIN_CONTEXT, KV_Q8_BYTES);
  if (floorQ8.totalBytes <= effectiveBudget) {
    return {
      contextSize: MIN_CONTEXT,
      ceiling,
      fit: "yellow",
      workingSet: floorQ8,
      budgetBytes: effectiveBudget,
      note: withClause(`fits only at the ${MIN_CONTEXT} floor with q8 KV cache`),
      kvCacheType: "Q8_0",
    };
  }
  const floor = estimateWorkingSet(spec, MIN_CONTEXT, KV_FP16_BYTES);
  return {
    contextSize: MIN_CONTEXT,
    ceiling,
    fit: "red",
    workingSet: floor,
    budgetBytes: effectiveBudget,
    note: withClause("does not fit even at the floor with q8 KV cache"),
    kvCacheType: "F16",
  };
}

export type RedSource = "device" | "moment";

/**
 * La fuente de un rojo ya juzgado (la distinción de
 * la 0.1.116 del móvil): «device» si la foto
 * canónica — la del total solo, sin libre ni
 * liberable — también lo juzga rojo; «moment» si
 * solo la foto viva lo impone. null si el plan no
 * es rojo. La canónica nunca es peor que la viva
 * (su presupuesto es el mayor de los dos), así que
 * todo rojo tiene exactamente una fuente.
 */
export function redSourceForPlan(
  spec: ModelSpec,
  snapshot: MachineSnapshot,
  plan: ContextPlan | null,
): RedSource | null {
  if (!plan || plan.fit !== "red") return null;
  const canonical = planDesktopContext(spec, {
    totalRamBytes: snapshot.totalRamBytes,
  });
  return canonical !== null && canonical.fit === "red"
    ? "device"
    : "moment";
}

/** Formato corto para diagnósticos: "5.4". */
export function toGib(bytes: number): string {
  return (bytes / GIB).toFixed(1);
}

// ---------------------------------------------------------------------------
// Hoja de lectura de la RAM real (alineación al móvil, cierre R2)
// ---------------------------------------------------------------------------
//
// `inference/ramBudget.ts` se adopta del 0.1.108 tal cual y su única hoja
// de plataforma es el módulo nativo `ram-monitor` del móvil. Estas cuatro
// funciones son esa hoja en el escritorio, con las firmas y los tipos del
// contrato del móvil (modules/ram-monitor/index.ts): la lógica y las
// entradas del presupuesto son las del móvil; aquí solo se lee la máquina.

/** Lo que el sistema tiene libre ahora (contrato `AvailableMemory` del móvil). */
export interface AvailableMemory {
  availBytes: number;
  thresholdBytes: number;
  lowMemory: boolean;
}

/** Memoria del proceso (contrato `MemoryInfo` del móvil). */
export interface MemoryInfo {
  rssBytes: number;
  totalPssBytes: number;
}

/** RAM total de la máquina; 0 si no se puede leer (como el móvil). */
export function getDeviceTotalRamBytes(): number {
  try {
    return totalmem();
  } catch {
    return 0;
  }
}

/**
 * RSS del proceso. El escritorio no tiene la cifra PSS de Android: se
 * declara 0, que el contrato del móvil lee como «sin cifra de cruce».
 */
export function getMemoryInfo(): MemoryInfo {
  return { rssBytes: process.memoryUsage().rss, totalPssBytes: 0 };
}

/**
 * Memoria disponible ahora (libuv: MemAvailable en Linux, la disponible
 * del sistema en Windows y macOS); null sin lectura, como el móvil. El
 * escritorio no tiene el umbral de cierre de apps de Android: umbral 0 y
 * `lowMemory` falso.
 */
export function getAvailableMemory(): AvailableMemory | null {
  try {
    const availBytes = freemem();
    return availBytes > 0 ? { availBytes, thresholdBytes: 0, lowMemory: false } : null;
  } catch {
    return null;
  }
}

/** Núcleos lógicos de la máquina; null sin lectura, como el móvil. */
export function getProcessorCount(): number | null {
  try {
    const n = typeof availableParallelism === "function" ? availableParallelism() : cpus().length;
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

