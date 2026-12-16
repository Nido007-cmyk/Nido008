/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * LlamaEngine — la fachada del motor con la forma que las piezas
 * portadas del móvil consumen (tanda 14, costura de plataforma
 * nombrada). El móvil habla con llama.rn a través de su
 * `src/inference/LlamaEngine.ts`; en PC esa hoja no existe y las
 * piezas portadas (el ejecutor de `src/routing/executor.ts`, el
 * bucle de `src/agent/loop/`) importan este módulo. Aquí vive la
 * traducción a node-llama-cpp, y solo aquí: ningún llamador toca
 * la librería nativa por otra vía para generar.
 *
 * Contrato, el del móvil en su sustancia:
 *   - `load(filename)`: carga el GGUF del catálogo cuyo nombre
 *     instalado es ese (`<id>.gguf`), verificado en tamaño y
 *     huella por la vía única (`verifiedModelPath`) antes de que
 *     el parser nativo vea un byte, con el contexto que el plan
 *     de escritorio aprueba para esta máquina
 *     (`planDesktopContext`). Si ese mismo fichero ya reside, no
 *     hace nada. Sin directorio de modelos registrado
 *     (`setLlamaModelsDir`), la carga falla en claro.
 *   - `generate(...)`: sesión EFÍMERA por llamada — secuencia
 *     nueva, historial fijado desde los mensajes de la llamada y
 *     secuencia desechada al terminar; el historial vive en el
 *     llamador (el bucle, el ejecutor), nunca aquí. Honra
 *     `nPredict` como techo de tokens, la temperatura tal como se
 *     pasa (o la del preset nombrado, con la tabla del móvil),
 *     `signal` como parada y `timeoutMs` como corte duro: al
 *     cortar, avisa por `onTimeout` y RESUELVE con el texto
 *     parcial acumulado, como hace el motor del móvil al parar
 *     una compleción; no lanza por parada ni por plazo.
 *   - `responseFormat` con `json_schema` se sirve con la gramática
 *     que node-llama-cpp deriva del esquema; `json_object`, con la
 *     gramática de un objeto JSON genérico.
 *   - `getModelInfo()` dice el fichero residente EN LA FORMA EN
 *     QUE SE PIDIÓ CARGAR (el ejecutor compara contra esa forma)
 *     y el contexto con el que cargó; `null` sin modelo.
 *   - `hasEmbeddedChatTemplate()` lee la plantilla de chat de los
 *     metadatos del GGUF cargado, no una tabla.
 *   - `countTokens(text)`: conteo real con el tokenizador del
 *     modelo residente, la misma convención que `LocalEngine`
 *     (sin tokens especiales).
 *   - Cada generación real se asienta en la telemetría del
 *     dispositivo al terminar (G-1, sub-pieza D-1), en la
 *     forma del móvil: el modelo que la produjo, los tokens
 *     generados contados con el tokenizador residente sobre
 *     el texto asentado, sus tiempos y su stopReason
 *     resuelto antes de asentar. La vía determinista del
 *     bucle no pasa por aquí y conserva su propio asiento.
 *   - La fachada es la dueña del registro del CrashGuard y
 *     del registro de sesión nativa (ronda 9, H-1 y H-5):
 *     los dos ficheros viven junto a los modelos y su IO es
 *     a prueba de fallos (si no se pueden leer o escribir,
 *     el motor sigue como antes). Cada carga asienta el
 *     registro al abrir (con el cruce de la sesión primero)
 *     y planea con su factor; la marca del pendiente va
 *     antes de crear el contexto; la confirmación llega
 *     tras una generación asentada o una descarga con orden
 *     de un modelo vivo. El gestor pide el factor por su
 *     costura (settleCrashGuard), nunca abre el fichero.
 *   - generate() toma la puerta M1 al llamar y la suelta al
 *     asentarse (ronda 9): mientras haya generaciones en
 *     línea, el trabajo nativo de fondo (el re-incrustado y
 *     los índices) no computa en paralelo. La marca de
 *     sesión abre con la primera generación en línea y
 *     cierra con la última.
 *
 * `LocalEngine` (src/core/engine.ts) no se toca: sigue siendo el
 * motor de la fundación para sus llamadores. Esta fachada retiene
 * su propio modelo y su propio contexto, como el motor del móvil
 * retiene el suyo.
 */

import { readFileSync, statSync } from "node:fs";
import { freemem, totalmem } from "node:os";
import { join } from "node:path";
import { DraftSequenceTokenPredictor, getLlama, LlamaChatSession, LlamaCompletion } from "node-llama-cpp";
import type { LlamaContext, LlamaContextSequence, LlamaGrammar, LlamaModel } from "node-llama-cpp";
import { DESKTOP_CATALOG, type CatalogEntry } from "../core/catalog.js";
import { DEFAULT_SYSTEM_PROMPT, type ChatMessageInput, type LoadReadback, type SamplingPresetName } from "../core/engine.js";
import { verifiedModelPath } from "../core/loadPath.js";
import {
  estimateWorkingSet,
  kvBytesPerElement,
  planDesktopContext,
  type KvCacheType,
  type MachineSnapshot,
} from "../core/ram.js";
import {
  crossNativeSessionRecord,
  holdBackgroundIndexingForSession,
  NATIVE_SESSION_FILENAME,
  parseNativeSessionRecord,
  resetBackgroundIndexingHold,
  type NativeSessionRecord,
} from "../diagnostics/nativeSession.js";
import { lastReembedProgress } from "../rag/reembed.js";
import { writeFileDurable } from "../security/durableFs.js";
import { nativeGateBegin, nativeGateEnd } from "./nativeGate.js";
import {
  confirmCrashGuardRecord,
  parseCrashGuardRecord,
  settleCrashGuardRecord,
  type CrashGuardRecord,
} from "./memoryLadder.js";
import { recordInferenceEvent, type TelemetryStopReason } from "./telemetry.js";
import {
  draftCompatible,
  draftFits,
  draftPredictorOptions,
  draftStatsFrom,
  speculativeDecision,
  type DraftStats,
  type SpeculativeSkipReason,
} from "./speculative.js";
import { findRepetitionLoop, trimRepetitionLoop } from "./repetitionGuard.js";
import { trimToCompleteSentences } from "./completeSentences.js";

export type { ChatMessageInput, SamplingPresetName };

export interface FacadeModelInfo {
  filename: string;
  nCtx: number;
}

export interface FacadeGenerateArgs {
  messages?: ChatMessageInput[];
  prompt?: string;
  nPredict: number;
  temperature?: number;
  samplingPreset?: SamplingPresetName;
  onToken?: (chunk: string) => void;
  timeoutMs?: number;
  onTimeout?: () => void;
  signal?: AbortSignal;
  telemetryContext?: { taskType?: string };
  responseFormat?: { type: "json_object" | "json_schema"; json_schema?: { schema: object } };
}

/** La tabla de presets del móvil (SAMPLING_PRESETS, 0.1.108). */
const SAMPLING_PRESETS: Record<SamplingPresetName, { temperature: number; minP: number; repeatPenalty?: number }> = {
  structured: { temperature: 0.1, minP: 0 },
  factual: { temperature: 0.3, minP: 0, repeatPenalty: 1.1 },
  chat: { temperature: 0.7, minP: 0, repeatPenalty: 1.1 },
};

/** T-10 del móvil: semilla fija de los presets reproducibles. */
const DETERMINISTIC_SEED = 1234567;

let modelsDir: string | null = null;

/**
 * Registra el directorio de modelos de la instalación. Lo llama la
 * carcasa al arrancar (y los instrumentos de la pasada); sin él,
 * `load` no sabe dónde mirar y falla en claro.
 */
export function setLlamaModelsDir(dir: string): void {
  modelsDir = dir;
}

/**
 * El directorio de modelos registrado, o null si aún no se registró.
 * Lo lee el censo de presencia en disco de la fábrica del turno
 * (H-1 de la caza de errores de la tanda 14): la presencia se mide
 * contra este directorio, nunca se declara.
 */
export function llamaModelsDir(): string | null {
  return modelsDir;
}

/**
 * Decodificación especulativa (speculative.ts): quién lee el
 * ajuste. Lo registra la carcasa al arrancar (el ajuste vive en
 * la bóveda); sin lector, o si la lectura falla, el ajuste
 * cuenta como apagado, que es su valor por defecto. Se lee en
 * cada carga, así que un cambio vale desde la próxima carga.
 */
let speculativeSettingReader: (() => Promise<boolean>) | null = null;

export function setSpeculativeSettingReader(reader: (() => Promise<boolean>) | null): void {
  speculativeSettingReader = reader;
}

async function readSpeculativeSetting(): Promise<boolean> {
  if (!speculativeSettingReader) return false;
  try {
    return (await speculativeSettingReader()) === true;
  } catch {
    return false;
  }
}

/** ¿Está el fichero del borrador en disco con su tamaño firmado? */
function draftOnDisk(entry: CatalogEntry): boolean {
  if (!modelsDir) return false;
  try {
    return statSync(join(modelsDir, `${entry.id}.gguf`)).size === entry.fileBytes;
  } catch {
    return false;
  }
}

/** Lo que la fachada sabe del borrador de la carga residente. */
export interface SpeculativeState {
  /** El id del borrador cargado, o null si el objetivo va solo. */
  draftId: string | null;
  /** Por qué va solo (null si lleva borrador). */
  skipped: SpeculativeSkipReason | "load-failed" | "incompatible" | null;
}

function machineSnapshot(): MachineSnapshot {
  return { totalRamBytes: totalmem(), freeRamBytes: freemem() };
}

/** El fichero del registro del CrashGuard, junto a los modelos. */
const CRASH_GUARD_FILENAME = "nido-crash-guard.json";

/**
 * El nombre del tipo de KV con el que un contexto se creó (su
 * perfil de memoria, para el registro de sesión): la librería
 * lo da como su enumeración ggml numérica (F16 = 1, Q8_0 = 8);
 * si alguna versión lo diera como texto, pasa tal cual.
 */
function kvProfileName(kv: unknown): string | null {
  if (typeof kv === "string") return kv;
  if (typeof kv === "number") return kv === 1 ? "F16" : kv === 8 ? "Q8_0" : `ggml-${kv}`;
  return null;
}

class LlamaEngineFacade {
  private model: LlamaModel | null = null;
  private context: LlamaContext | null = null;
  private entry: CatalogEntry | null = null;
  private loadedFilename: string | null = null;
  private contextSize = 0;
  /**
   * H-3 (ronda 9): el tipo de KV con el que el contexto
   * residente se creó de verdad; es el que la huella del
   * crédito simétrico se estima con, como el gestor estima
   * la suya con el tipo del intento que cargó.
   */
  private loadedKvCacheType: KvCacheType = "F16";
  /** La lectura de vuelta de la carga residente (VEL-1). */
  private loadReadback: LoadReadback | null = null;
  /** El borrador de la carga residente (speculative.ts), si lo lleva. */
  private draftModel: LlamaModel | null = null;
  private draftContext: LlamaContext | null = null;
  private draftEntry: CatalogEntry | null = null;
  private speculativeSkip: SpeculativeState["skipped"] = null;
  /** La aceptación del borrador en la última generación (null sin borrador). */
  private lastDraftStats: DraftStats | null = null;
  private inFlight: AbortController | null = null;
  /** Serializa las generaciones: una a la vez, como el motor del móvil. */
  private queue: Promise<unknown> = Promise.resolve();
  /**
   * #116 (adopción de la cola, ciclo de vida): la reclamación del
   * fondo sobre el motor compartido. Mientras un fondo la
   * sostiene, ningún otro fondo reclama; y un fondo no
   * reclama si hay generaciones en línea (la principal o
   * las encoladas): difiere en vez de encolarse a ciegas.
   */
  private backgroundClaimed = false;
  /**
   * El prompt efectivamente enviado en la última generación (los
   * mensajes en su forma serializada, o el prompt crudo): el
   * registro que la pasada del turno guarda para cobrar el cerco
   * de I-1 sobre lo que el modelo vio de verdad, no sobre lo que
   * se suponía que veía. Solo la última generación; sin historial.
   */
  private lastSentPrompt: string | null = null;
  /** Ronda 9 (H-1): la copia en proceso del registro del CrashGuard. */
  private crashGuardCache: CrashGuardRecord | null = null;
  /** Ronda 9 (H-5): la copia en proceso del registro de sesión nativa. */
  private nativeSessionCache: NativeSessionRecord | null = null;
  /** El cruce de la sesión corre una vez por proceso (la forma del móvil). */
  private nativeSessionCrossed = false;
  /** Generaciones llamadas y aún no asentadas (la marca de sesión cierra con la última). */
  private generationsInLine = 0;

  /**
   * Paridad con el móvil (lastCut, 0.1.92): ¿la última generación
   * se detuvo por el TOPE de tokens? El hecho lo da la librería
   * (stopReason «maxTokens»); la cuenta del tokenizador sobre el
   * texto asentado es solo el respaldo. Para la nota de la pantalla.
   */
  private lastHitLimit = false;
  get lastCut(): boolean {
    return this.lastHitLimit;
  }

  /** El prompt de la última generación, o null si aún no hubo ninguna. */
  get lastPromptSent(): string | null {
    return this.lastSentPrompt;
  }

  /** Tokens del borrador propuestos y aceptados en la última generación (null sin borrador). */
  get lastSpeculativeStats(): DraftStats | null {
    return this.lastDraftStats;
  }

  /** El borrador de la carga residente, o por qué va sin él. */
  getSpeculativeState(): SpeculativeState {
    return {
      draftId: this.draftEntry?.id ?? null,
      skipped: this.isLoaded ? this.speculativeSkip : null,
    };
  }

  get isLoaded(): boolean {
    return this.model !== null && this.context !== null;
  }

  /**
   * ¿Hay alguna generación corriendo o encolada? La pregunta
   * sobre una foto la mira antes de pedir memoria: si el chat
   * está escribiendo, no se descarga el modelo bajo sus pies.
   */
  get isGenerating(): boolean {
    return this.generationsInLine > 0 || this.inFlight !== null;
  }

  getModelInfo(): FacadeModelInfo | null {
    if (!this.isLoaded || this.loadedFilename === null) return null;
    return { filename: this.loadedFilename, nCtx: this.contextSize };
  }

  hasEmbeddedChatTemplate(): boolean {
    if (!this.model) return false;
    const metadata = this.model.fileInfo?.metadata as
      | { tokenizer?: { chat_template?: unknown } }
      | undefined;
    const template = metadata?.tokenizer?.chat_template;
    return typeof template === "string" && template.length > 0;
  }

  countTokens(text: string): number {
    if (!this.model) throw new Error("LlamaEngine: no hay modelo residente para contar tokens");
    return this.model.tokenize(text).length;
  }

  async load(
    filename: string,
    kvCacheType?: KvCacheType,
    approved?: { contextSize: number },
  ): Promise<void> {
    // H-1 (ronda 9): asentar el registro es lo primero que
    // una carga hace, también la que no carga nada (la forma
    // del móvil), y su factor manda en el plan de esta carga.
    const safety = this.settleCrashGuard();
    if (this.isLoaded && this.loadedFilename === filename) return;
    if (!modelsDir) {
      throw new Error("LlamaEngine: el directorio de modelos no está registrado (setLlamaModelsDir)");
    }
    const base = filename.split(/[\\/]/).pop() ?? filename;
    const entry = DESKTOP_CATALOG.find((e) => `${e.id}.gguf` === base);
    if (!entry) {
      throw new Error(`LlamaEngine: «${filename}» no es un fichero del catálogo de escritorio`);
    }
    // H-3 (ronda 9): un solo plan manda en la carga. Con
    // contexto aprobado (la vía del gestor, que ya juzgó su
    // plan contra la foto honesta de H-4), el aprobado manda
    // verbatim y no hay segundo juicio. Sin aprobación (la
    // vía del ejecutor), la fachada planea lo suyo con el
    // crédito simétrico del residente — la misma cuenta que
    // el gestor hace con el saliente — y un plan rojo
    // RECHAZA: hasta aquí cargaba en silencio en el suelo
    // de 2048, contra el veredicto de su propio plan.
    let contextSize: number;
    let planKvCacheType: KvCacheType | null = null;
    // La foto antes de cargar, con el crédito del residente que
    // sale: la del plan, y la misma contra la que se juzga si el
    // borrador cabe junto al objetivo (speculative.ts).
    const snapshot = machineSnapshot();
    if (this.entry && this.contextSize > 0) {
      snapshot.releasableBytes =
        estimateWorkingSet(
          this.entry,
          this.contextSize,
          kvBytesPerElement(this.loadedKvCacheType),
        ).totalBytes + this.residentDraftBytes();
    }
    if (approved) {
      contextSize = approved.contextSize;
    } else {
      const plan = planDesktopContext(entry, snapshot, { safety });
      if (!plan || plan.fit === "red") {
        throw new Error(
          `LlamaEngine: ${entry.label} no cabe en la memoria de esta máquina ni en su contexto mínimo`,
        );
      }
      contextSize = plan.contextSize;
      planKvCacheType = plan.kvCacheType;
    }
    // La marca va tras planear y antes de crear el contexto:
    // si el proceso muere en la carga, el pendiente queda
    // persistido y el siguiente arranque lo cobra. Con
    // aprobado, la marca nombra el contexto aprobado: es la
    // carga que de verdad se intenta.
    this.crashGuardMarkPending(filename, contextSize);
    // La vía única de carga: tamaño y huella verificados antes del parser.
    const modelPath = await verifiedModelPath(modelsDir, entry);
    const llama = await getLlama({ skipDownload: true }).catch((err: unknown) => {
      throw new Error(
        "LlamaEngine: el binario local del motor no está disponible y NIDO nunca descarga ni compila binarios al usar la app (sin conexión por diseño).",
        { cause: err },
      );
    });
    // VEL-1: la flash attention se pide EXPRESA al nacer el
    // modelo («auto») y el contexto se intenta con ella,
    // cayendo en cascada a crearla sin ella si la creación
    // lanza, como en la vía del núcleo. Lo que corrió queda en
    // la lectura de vuelta (getLoadReadback).
    // VEL-3B: la KV nace con el tipo que el plan declara: el
    // de esta fachada (su propio plan) o el del gestor cuando
    // lo pasa, que es el planificador de registro. La cascada
    // es la de la vía del núcleo, con su peldaño final a F16
    // solo para el plan q8.
    // VEL-4: la descarga a GPU se pide EXPRESA («auto», como
    // en la vía del núcleo) y las capas resueltas quedan en
    // la lectura de vuelta. `useMmap` no se pasa: medido y
    // fuera en el acto 0 de VEL-4.
    const model = await llama.loadModel({
      modelPath,
      defaultContextFlashAttention: "auto",
      gpuLayers: "auto",
    });
    const contextOptions = {
      contextSize,
      batchSize: 512,
      threads: 0,
    };
    const effectiveKv = kvCacheType ?? planKvCacheType ?? "F16";
    const kvOptions =
      effectiveKv === "Q8_0"
        ? {
            experimentalKvCacheKeyType: "Q8_0" as const,
            experimentalKvCacheValueType: "Q8_0" as const,
          }
        : {};
    let context: LlamaContext;
    try {
      context = await model.createContext({
        ...contextOptions,
        ...kvOptions,
        flashAttention: true,
      });
    } catch {
      try {
        context = await model.createContext({
          ...contextOptions,
          ...kvOptions,
          flashAttention: false,
        });
      } catch (err) {
        if (effectiveKv !== "Q8_0") throw err;
        context = await model.createContext({ ...contextOptions, flashAttention: false });
      }
    }
    // El borrador va tras el objetivo, con su mismo contexto y
    // su mismo tipo de KV; cualquier fallo deja el objetivo solo.
    const resolvedKv: KvCacheType =
      kvProfileName(context.kvCacheKeyType) === "Q8_0" ? "Q8_0" : "F16";
    const draft = await this.loadDraft(llama, entry, context, {
      contextSize,
      kvCacheType: resolvedKv,
      snapshot,
      safety,
    });
    await this.disposeNow();
    this.model = model;
    this.context = context;
    this.draftModel = draft.model;
    this.draftContext = draft.context;
    this.draftEntry = draft.entry;
    this.speculativeSkip = draft.skipped;
    this.entry = entry;
    this.loadedFilename = filename;
    this.contextSize = contextSize;
    this.loadedKvCacheType = effectiveKv;
    this.loadReadback = {
      flashAttentionSupported: model.flashAttentionSupported,
      defaultContextFlashAttention: model.defaultContextFlashAttention,
      contextFlashAttention: context.flashAttention,
      kvCacheKeyType: context.kvCacheKeyType,
      kvCacheValueType: context.kvCacheValueType,
      gpuLayers: model.gpuLayers,
    };
  }

  /** Los bytes estimados del borrador residente (0 si no hay). */
  private residentDraftBytes(): number {
    if (!this.draftEntry || this.contextSize <= 0) return 0;
    return estimateWorkingSet(
      this.draftEntry,
      this.contextSize,
      kvBytesPerElement(this.loadedKvCacheType),
    ).totalBytes;
  }

  /**
   * Carga el borrador de un objetivo si toca (speculative.ts):
   * ajuste encendido, pareja medida, máquina de 8 GiB o más,
   * fichero en disco, los dos caben juntos sin quitar contexto,
   * la vía única de carga verifica su huella y la librería lo da
   * por compatible con el objetivo. Nunca lanza: si
   * algo falla, el objetivo va solo y la razón queda dicha.
   */
  private async loadDraft(
    llama: Awaited<ReturnType<typeof getLlama>>,
    target: CatalogEntry,
    targetContext: LlamaContext,
    plan: { contextSize: number; kvCacheType: KvCacheType; snapshot: MachineSnapshot; safety: number },
  ): Promise<{
    model: LlamaModel | null;
    context: LlamaContext | null;
    entry: CatalogEntry | null;
    skipped: SpeculativeState["skipped"];
  }> {
    const none = (skipped: SpeculativeState["skipped"]) => ({
      model: null,
      context: null,
      entry: null,
      skipped,
    });
    const decision = speculativeDecision({
      enabled: await readSpeculativeSetting(),
      targetId: target.id,
      totalRamBytes: plan.snapshot.totalRamBytes,
      catalog: DESKTOP_CATALOG,
      draftPresent: draftOnDisk,
    });
    if (!decision.use) return none(decision.reason);
    const fits = draftFits({
      target,
      draft: decision.draft,
      contextSize: plan.contextSize,
      kvBytesPerElement: kvBytesPerElement(plan.kvCacheType),
      snapshot: plan.snapshot,
      safety: plan.safety,
    });
    if (!fits) return none("no-room");
    let draftModel: LlamaModel | null = null;
    try {
      const draftPath = await verifiedModelPath(modelsDir ?? "", decision.draft);
      draftModel = await llama.loadModel({
        modelPath: draftPath,
        defaultContextFlashAttention: "auto",
        gpuLayers: "auto",
      });
      const kvOptions =
        plan.kvCacheType === "Q8_0"
          ? {
              experimentalKvCacheKeyType: "Q8_0" as const,
              experimentalKvCacheValueType: "Q8_0" as const,
            }
          : {};
      const draftContext = await draftModel.createContext({
        contextSize: plan.contextSize,
        batchSize: 512,
        threads: 0,
        ...kvOptions,
      });
      if (!draftCompatible(targetContext, draftContext)) {
        try {
          await draftContext.dispose();
        } catch { /* disposición en mejor esfuerzo */ }
        try {
          await draftModel.dispose();
        } catch { /* disposición en mejor esfuerzo */ }
        return none("incompatible");
      }
      return { model: draftModel, context: draftContext, entry: decision.draft, skipped: null };
    } catch {
      try {
        await draftModel?.dispose();
      } catch { /* disposición en mejor esfuerzo */ }
      return none("load-failed");
    }
  }

  /** La lectura de vuelta de la carga residente (VEL-1), o null. */
  getLoadReadback(): LoadReadback | null {
    return this.loadReadback;
  }

  /** Descarga el modelo residente y su contexto. */
  async unload(): Promise<void> {
    // H-1 (ronda 9): la descarga con orden confirma el
    // CrashGuard SOLO si a la entrada había un contexto vivo
    // (la justicia del móvil): la descarga interna sin
    // residente — la que load() hace al entrar y la del
    // arnés entre casos — no confirma nada, o borraría el
    // conteo que el asentamiento acaba de hacer.
    const hadLiveContext = this.isLoaded;
    await this.disposeNow();
    if (hadLiveContext) this.crashGuardConfirm();
  }

  private async disposeNow(): Promise<void> {
    const context = this.context;
    const model = this.model;
    const draftContext = this.draftContext;
    const draftModel = this.draftModel;
    this.context = null;
    this.model = null;
    this.draftContext = null;
    this.draftModel = null;
    this.draftEntry = null;
    this.speculativeSkip = null;
    this.entry = null;
    this.loadedFilename = null;
    this.contextSize = 0;
    this.loadedKvCacheType = "F16";
    this.loadReadback = null;
    try {
      await context?.dispose();
    } catch { /* disposición en mejor esfuerzo */ }
    try {
      await model?.dispose();
    } catch { /* disposición en mejor esfuerzo */ }
    try {
      await draftContext?.dispose();
    } catch { /* disposición en mejor esfuerzo */ }
    try {
      await draftModel?.dispose();
    } catch { /* disposición en mejor esfuerzo */ }
  }

  // ------------------------------------------------------ El registro (ronda 9)
  //
  // Los dos registros se escriben DURABLES (writeFileDurable:
  // temporal, fsync, renombrado, fsync del directorio), nunca
  // directos — cura de la cola de PC, espejo del #473 del móvil.
  // Se escriben justo antes de cargar un modelo, el momento de
  // más riesgo: un corte a mitad de la escritura directa dejaba
  // el JSON roto y el parse de la siguiente lectura caía al
  // registro vacío (la cuenta de cierres perdida, la muerte
  // generando sin contar). La escritura sigue siendo de mejor
  // esfuerzo: el try/catch de cada una manda, y sin el fichero
  // el motor sigue como antes.

  private crashGuardPath(): string {
    return join(modelsDir ?? "", CRASH_GUARD_FILENAME);
  }

  private nativeSessionPath(): string {
    return join(modelsDir ?? "", NATIVE_SESSION_FILENAME);
  }

  private crashGuardRead(): CrashGuardRecord {
    if (this.crashGuardCache) return this.crashGuardCache;
    let raw: string | null = null;
    if (modelsDir) {
      try {
        raw = readFileSync(this.crashGuardPath(), "utf8");
      } catch {
        raw = null;
      }
    }
    this.crashGuardCache = parseCrashGuardRecord(raw);
    return this.crashGuardCache;
  }

  private crashGuardWrite(record: CrashGuardRecord): void {
    this.crashGuardCache = record;
    if (!modelsDir) return;
    try {
      writeFileDurable(this.crashGuardPath(), JSON.stringify(record));
    } catch {
      // Mejor esfuerzo: sin el fichero, el motor sigue como antes.
    }
  }

  private nativeSessionRead(): NativeSessionRecord | null {
    if (this.nativeSessionCache) return this.nativeSessionCache;
    if (!modelsDir) return null;
    let raw: string | null = null;
    try {
      raw = readFileSync(this.nativeSessionPath(), "utf8");
    } catch {
      raw = null;
    }
    this.nativeSessionCache = parseNativeSessionRecord(raw);
    return this.nativeSessionCache;
  }

  private nativeSessionWrite(record: NativeSessionRecord): void {
    this.nativeSessionCache = record;
    if (!modelsDir) return;
    try {
      writeFileDurable(this.nativeSessionPath(), JSON.stringify(record));
    } catch {
      // Mejor esfuerzo, como el registro del CrashGuard.
    }
  }

  /**
   * El cruce de la sesión nativa dentro del asentamiento
   * (H-5): una vez por proceso. Si el proceso anterior se
   * desvaneció generando, el cruce cobra su choque y consume
   * el pendiente para que el asentamiento no lo cuente dos
   * veces; devuelve el registro del CrashGuard ajustado, o
   * null si el cruce no contó nada.
   */
  private nativeSessionCross(before: CrashGuardRecord): CrashGuardRecord | null {
    if (this.nativeSessionCrossed) return null;
    this.nativeSessionCrossed = true;
    const session = this.nativeSessionRead();
    if (!session) return null;
    const { record: crossed, countedCrash, holdBackground } =
      crossNativeSessionRecord(session);
    if (crossed !== session) this.nativeSessionWrite(crossed);
    if (holdBackground) holdBackgroundIndexingForSession();
    if (!countedCrash) return null;
    return { crashes: Math.min(before.crashes + 1, 10), pending: null };
  }

  /**
   * Asienta el registro y devuelve el factor que manda en la
   * próxima carga. Corre primero el cruce de la sesión (H-5)
   * y después el asentamiento del pendiente. Reasentar sin un
   * pendiente de por medio no cuenta nada: el conteo vive en
   * el pendiente. El gestor lo pide por su costura; la propia
   * carga lo corre al abrir.
   */
  settleCrashGuard(): number {
    let before = this.crashGuardRead();
    const adjusted = this.nativeSessionCross(before);
    if (adjusted) {
      before = adjusted;
      this.crashGuardWrite(adjusted);
    }
    const { record, safety } = settleCrashGuardRecord(before, {
      modelAlive: this.isLoaded,
    });
    if (record !== before) this.crashGuardWrite(record);
    return safety;
  }

  /** La marca: el pendiente se persiste antes de crear el contexto. */
  private crashGuardMarkPending(model: string, nCtx: number): void {
    const before = this.crashGuardRead();
    this.crashGuardWrite({
      crashes: before.crashes,
      pending: { model, nCtx, at: Date.now() },
    });
  }

  /** Una carga confirmada: contador a cero, sin pendiente. */
  private crashGuardConfirm(): void {
    const before = this.crashGuardRead();
    if (before.crashes === 0 && before.pending === null) return;
    this.crashGuardWrite(confirmCrashGuardRecord(before));
  }

  /**
   * La marca de apertura de una generación (H-5): el registro
   * de sesión nombra el modelo y el contexto residentes, el
   * tipo de KV con el que el contexto se creó y el progreso
   * del re-incrustado, y conserva el crossedAt y el veredicto
   * del registro anterior. La llama generate() (paso 4).
   */
  private nativeSessionMarkStart(): void {
    if (!this.isLoaded || this.loadedFilename === null) return;
    const prev = this.nativeSessionRead();
    const progress = lastReembedProgress();
    this.nativeSessionWrite({
      at: Date.now(),
      model: this.loadedFilename,
      nCtx: this.contextSize,
      memoryProfile: kvProfileName(this.loadReadback?.kvCacheKeyType),
      reembed: { running: progress.running, done: progress.done, total: progress.total },
      generating: true,
      cleanExitAt: null,
      crossedAt: prev?.crossedAt ?? null,
      verdict: prev?.verdict ?? null,
    });
  }

  /** La marca de cierre: la última generación en línea se asentó. */
  private nativeSessionMarkEnd(): void {
    const prev = this.nativeSessionCache ?? this.nativeSessionRead();
    if (!prev || prev.at <= 0) return;
    this.nativeSessionWrite({ ...prev, generating: false });
  }

  /**
   * La estampa de salida limpia (H-5): la carcasa la llama en
   * su before-quit. Escribe cleanExitAt sobre el registro
   * vivo, en mejor esfuerzo; sin registro no estampa nada.
   */
  stampNativeSessionCleanExit(): void {
    const prev = this.nativeSessionCache ?? this.nativeSessionRead();
    if (!prev || prev.at <= 0) return;
    this.nativeSessionWrite({ ...prev, cleanExitAt: Date.now() });
  }

  /**
   * El borrado total olvida la copia del registro (la forma
   * del móvil): los ficheros mueren con models/ en el
   * inventario del borrado, y sin este reset la copia en
   * proceso los resucitaría en la siguiente carga.
   */
  resetCrashGuardMemory(): void {
    this.crashGuardCache = null;
  }

  /** El olvido de la sesión: su copia, su bandera de cruce y la M3. */
  resetNativeSessionMemory(): void {
    this.nativeSessionCache = null;
    this.nativeSessionCrossed = false;
    resetBackgroundIndexingHold();
  }

  /** Para la generación en vuelo, si la hay (la parada del llamador). */
  stop(): void {
    this.inFlight?.abort();
  }

  /**
   * #116: intenta reclamar el motor para un trabajo de
   * fondo (el resumen). Devuelve la función de suelta, o
   * `null` si el motor está ocupado: con generaciones en
   * línea (corriendo o encoladas, que `generationsInLine`
   * cuenta al llamar) o con otro fondo ya reclamado. La
   * suelta es idempotente. La generación principal no
   * pasa por aquí: manda siempre, y el fondo lo sabe
   * porque su reclamación es la que falla.
   */
  tryClaimBackground(): (() => void) | null {
    if (this.generationsInLine > 0 || this.backgroundClaimed) return null;
    this.backgroundClaimed = true;
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      this.backgroundClaimed = false;
    };
  }

  generate(args: FacadeGenerateArgs): Promise<string> {
    // M1 (ronda 9): la puerta se toma AL LLAMAR, síncrona, no
    // al ejecutar: una generación encolada también excluye al
    // fondo, porque su turno llega sin avisar. La marca de
    // sesión abre a la vez: si el proceso muere con
    // generaciones en línea, el registro lo dice.
    nativeGateBegin();
    this.generationsInLine += 1;
    this.nativeSessionMarkStart();
    const run = this.queue.then(() => this.generateNow(args));
    this.queue = run.catch(() => undefined);
    // H-1 (ronda 9): la generación asentada confirma el
    // CrashGuard, en la forma del móvil (tras una generación
    // asentada o una descarga con orden). Al asentarse, en
    // éxito o en error, la marca cierra si era la última en
    // línea y la puerta se suelta.
    return run
      .then((text) => {
        this.crashGuardConfirm();
        return text;
      })
      .finally(() => {
        this.generationsInLine -= 1;
        if (this.generationsInLine === 0) this.nativeSessionMarkEnd();
        nativeGateEnd();
      });
  }

  private async generateNow(args: FacadeGenerateArgs): Promise<string> {
    if (!this.model || !this.context) {
      throw new Error("LlamaEngine: generate sin modelo residente");
    }
    // G-1 (sub-pieza de registro, D-1): el asiento de la
    // generación en la telemetría, en la forma del móvil
    // (su LlamaEngine.ts:1811 de la 0.1.112): tStart al
    // entrar, el primer token cronometrado en el callback
    // y el stopReason resuelto antes de asentar, en el
    // finally de la generación. Sin modelo residente no
    // hay generación que asentar: la guarda de arriba
    // lanza antes de que el reloj arranque.
    const tStart = Date.now();
    let firstTokenAt: number | null = null;
    let stopReason: TelemetryStopReason = "completed";
    const preset = args.samplingPreset ? SAMPLING_PRESETS[args.samplingPreset] : undefined;
    const temperature = args.temperature ?? preset?.temperature ?? 0.7;
    const minP = preset?.minP;
    const seed =
      args.samplingPreset === "structured" || args.samplingPreset === "factual"
        ? DETERMINISTIC_SEED
        : undefined;

    // Parada y plazo comparten un mismo controlador: la señal del
    // llamador y el temporizador abortan la misma generación.
    const controller = new AbortController();
    this.inFlight = controller;
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (args.signal) {
      if (args.signal.aborted) controller.abort();
      else args.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
    const timer =
      args.timeoutMs !== undefined && args.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            try {
              args.onTimeout?.();
            } catch { /* el aviso no tumba la generación */ }
            controller.abort();
          }, args.timeoutMs)
        : null;

    this.lastSentPrompt =
      args.messages !== undefined
        ? JSON.stringify(args.messages)
        : (args.prompt ?? null);
    // A-U6 (F-1): el parcial de ESTA generación, acumulado chunk
    // a chunk antes de reenviarlo, en la forma del móvil (su
    // fachada acumula `streamed` en su callback de tokens y el
    // texto asentado de una generación interrumpida es ese
    // parcial). Vive en una local de la llamada, nunca en
    // estado de la instancia: dos generaciones encoladas no
    // comparten parcial, y una generación que completa sigue
    // devolviendo el texto de la librería, no esta
    // concatenación. Sin él, la fachada perdía el parcial en
    // sus dos vías y un turno parado asentaba 0 caracteres.
    let streamed = "";
    // Paridad con el móvil (repetitionGuard, m-26/m-78/M4): cada 8
    // trozos se busca un bucle de repetición en el parcial. Al
    // encontrarlo se deja de reenviar texto, la parada se programa
    // para el siguiente macrotask (nunca desde dentro del callback
    // de la librería) y el texto asentado se recorta a la primera
    // aparición — solo en prosa: la salida con gramática/JSON se
    // corta pero no se recorta, para no romper lo que se va a
    // parsear. Un modelo pequeño en bucle quemaba la generación
    // entera hasta el plazo, repitiendo la misma frase en pantalla.
    const guardLoops = args.responseFormat === undefined;
    let loopCut = false;
    let chunkCount = 0;
    let generationSettled = false;
    const onToken = (chunk: string) => {
      if (firstTokenAt === null) firstTokenAt = Date.now();
      streamed += chunk;
      chunkCount += 1;
      if (!loopCut && chunkCount % 8 === 0 && findRepetitionLoop(streamed)) {
        loopCut = true;
        setTimeout(() => {
          if (!generationSettled) controller.abort();
        }, 0);
      }
      if (!loopCut) args.onToken?.(chunk);
    };
    let settled = "";
    // El veredicto de parada de la librería (promptWithMeta /
    // generateCompletionWithMeta), o null si la vía no lo dio.
    let libStopReason: string | null = null;
    const onStop = (reason: string) => {
      libStopReason = reason;
    };
    this.lastHitLimit = false;
    this.lastDraftStats = null;
    try {
      const grammar = await this.grammarFor(args.responseFormat);
      // Con borrador residente, la secuencia lleva su predictor
      // (speculative.ts). Si el contexto del borrador no da
      // secuencia, se genera sin él: el texto es el mismo.
      let draftSequence: LlamaContextSequence | null = null;
      if (this.draftContext) {
        try {
          draftSequence = this.draftContext.getSequence();
        } catch {
          draftSequence = null;
        }
      }
      const sequence = draftSequence
        ? this.context.getSequence({
            tokenPredictor: new DraftSequenceTokenPredictor(draftSequence, draftPredictorOptions()),
          })
        : this.context.getSequence();
      try {
        if (args.messages && args.messages.length > 0) {
          settled = await this.generateFromMessages(sequence, args, {
            temperature,
            minP,
            seed,
            grammar,
            signal: controller.signal,
            onToken,
            onStop,
            streamed: () => streamed,
          });
        } else if (args.prompt !== undefined) {
          settled = await this.generateFromPrompt(sequence, args, {
            temperature,
            minP,
            seed,
            grammar,
            signal: controller.signal,
            onToken,
            onStop,
            streamed: () => streamed,
          });
        } else {
          throw new Error("LlamaEngine: generate necesita messages o prompt");
        }
      } finally {
        if (draftSequence) this.lastDraftStats = draftStatsFrom(sequence.tokenPredictions);
        await sequence.dispose().catch(() => undefined);
        // La librería suelta el predictor con la secuencia, pero
        // no la secuencia del borrador: esa se suelta aquí.
        if (draftSequence) await draftSequence.dispose().catch(() => undefined); // silencio-justificado: soltar la secuencia del borrador es limpieza de mejor esfuerzo, como la del objetivo
      }
    } catch (err) {
      // Parada o plazo (F-4): las vías de abajo ya resuelven con
      // el texto parcial cuando el aborto las alcanza; un error
      // de aborto que se escape hasta aquí resuelve con el
      // mismo parcial acumulado, nunca a un turno caído por una
      // parada pedida ni a una burbuja en 0 caracteres.
      if (controller.signal.aborted && (timedOut || loopCut || args.signal?.aborted)) {
        settled = streamed;
      } else {
        stopReason = "error";
        throw err;
      }
    } finally {
      generationSettled = true;
      if (timer) clearTimeout(timer);
      if (args.signal) args.signal.removeEventListener("abort", onExternalAbort);
      // El recorte del bucle, solo si la guarda lo marcó en ESTA
      // generación (m-78 del móvil: un texto que termina solo y
      // «parece» repetido no se toca).
      if (loopCut && guardLoops && settled.length > 0) settled = trimRepetitionLoop(settled);
      // Nunca enseñar una frase cortada (completeSentences del
      // móvil, tanda 8 + M-39): si la generación se cortó — tope de
      // tokens, plazo, parada del usuario o bucle — y el texto no
      // cierra frase, se asienta hasta la última frase completa.
      // Sin corte no se toca nada; la salida estructurada, nunca.
      if (stopReason !== "error" && settled.length > 0) {
        let hitLimit: boolean;
        if (libStopReason !== null) {
          hitLimit = libStopReason === "maxTokens";
        } else {
          let n = 0;
          try {
            n = this.countTokens(settled);
          } catch {
            n = 0;
          }
          hitLimit = args.nPredict !== undefined && args.nPredict > 0 && n >= args.nPredict;
        }
        this.lastHitLimit = hitLimit;
        const wasCut = hitLimit || timedOut || loopCut || args.signal?.aborted === true;
        if (guardLoops) settled = trimToCompleteSentences(settled, wasCut);
      }
      if (this.inFlight === controller) this.inFlight = null;
      // El asiento, en la forma del móvil: el stopReason se
      // resuelve antes de asentar (el plazo si el
      // temporizador cortó; la parada si la señal del
      // llamador cortó una generación que resolvió con el
      // parcial; ambos rebajan un «completed»).
      if (stopReason === "completed") {
        if (timedOut) stopReason = "timeout";
        else if (args.signal?.aborted || loopCut) stopReason = "stopped";
      }
      const totalMs = Date.now() - tStart;
      const ttftMs = firstTokenAt === null ? null : firstTokenAt - tStart;
      const genMs = totalMs - (ttftMs ?? 0);
      // Solo tokens generados en el acto: el contador es el
      // tokenizador residente sobre el texto asentado de
      // ESTA generación. El prompt nunca se tokeniza para
      // esta cifra y lo cacheado vive del lado del prompt
      // (hueco de rivales nº 4, Anexo A.2 del estudio).
      let tokenCount = 0;
      if (settled.length > 0) {
        try {
          tokenCount = this.countTokens(settled);
        } catch {
          tokenCount = 0;
        }
      }
      const promptChars = this.lastSentPrompt?.length ?? 0;
      recordInferenceEvent({
        ts: tStart,
        // El nombre base, sin el directorio: la fachada la
        // cargan dos manos con dos formas del mismo nombre
        // (el gestor, «<id>.gguf»; el ejecutor de turnos,
        // «models/<id>.gguf», la forma del catálogo del
        // pipeline) y el asiento es uno solo, el que la
        // agregación de G-1 cose contra el id del catálogo.
        // Es la normalización que aboutData ya hace sobre
        // getModelInfo().filename por la misma causa.
        // loadedFilename no se toca: el pipeline lo compara
        // contra su forma con prefijo para medir residencia.
        modelId:
          this.loadedFilename === null
            ? null
            : (this.loadedFilename.split("/").pop() ?? this.loadedFilename),
        taskType: args.telemetryContext?.taskType,
        promptChars,
        promptTokensEst: Math.ceil(promptChars / 3),
        completionTokens: tokenCount,
        ttftMs,
        totalMs,
        // Paridad con el móvil (0.1.118 p7/p9 + 0.1.123 E-2):
        // genMs corre desde el primer token (totalMs − ttft),
        // así que los tokens producidos DENTRO de esa ventana
        // son tokenCount − 1; contar el primero también
        // inflaba la velocidad un token por generación.
        tokensPerSec: genMs > 0 && tokenCount > 1 ? ((tokenCount - 1) / genMs) * 1000 : null,
        stopReason,
        samplingPreset: args.samplingPreset,
        temperature,
        nPredict: args.nPredict,
        ...(this.lastDraftStats
          ? {
              draftProposed: this.lastDraftStats.proposed,
              draftAccepted: this.lastDraftStats.accepted,
            }
          : {}),
      });
    }
    return settled;
  }

  private async grammarFor(
    responseFormat: FacadeGenerateArgs["responseFormat"],
  ): Promise<LlamaGrammar | undefined> {
    if (!responseFormat) return undefined;
    const llama = await getLlama({ skipDownload: true });
    if (responseFormat.type === "json_schema" && responseFormat.json_schema?.schema) {
      return llama.createGrammarForJsonSchema(responseFormat.json_schema.schema as never);
    }
    if (responseFormat.type === "json_object") {
      return llama.createGrammarForJsonSchema({ type: "object" } as never);
    }
    return undefined;
  }

  private async generateFromMessages(
    sequence: ReturnType<LlamaContext["getSequence"]>,
    args: FacadeGenerateArgs,
    opts: {
      temperature: number;
      minP?: number;
      seed?: number;
      grammar?: LlamaGrammar;
      signal: AbortSignal;
      onToken: (chunk: string) => void;
      onStop?: (reason: string) => void;
      streamed: () => string;
    },
  ): Promise<string> {
    const messages = args.messages ?? [];
    const system = messages.find((m) => m.role === "system");
    const rest = messages.filter((m) => m !== system);
    const lastUser = [...rest].reverse().find((m) => m.role === "user");
    if (!lastUser) throw new Error("LlamaEngine: la llamada no trae mensaje de usuario");
    const history = rest.slice(0, rest.lastIndexOf(lastUser));
    const session = new LlamaChatSession({
      contextSequence: sequence,
      // Sin mensaje de sistema en la llamada, el de NIDO: la sesión
      // nunca conversa sin prompt de sistema (lección medida de la
      // tanda 1 en src/core/engine.ts).
      systemPrompt: system?.content ?? DEFAULT_SYSTEM_PROMPT,
    });
    if (history.length > 0) {
      session.setChatHistory(
        history.map((m) =>
          m.role === "assistant"
            ? { type: "model" as const, response: [m.content] }
            : { type: "user" as const, text: m.content },
        ),
      );
    }
    try {
      const promptOpts = {
        maxTokens: args.nPredict,
        temperature: opts.temperature,
        minP: opts.minP,
        seed: opts.seed,
        grammar: opts.grammar,
        signal: opts.signal,
        onTextChunk: opts.onToken,
      };
      // Con meta cuando la librería la ofrece: su stopReason dice si
      // la respuesta llegó al tope (la forma de generationCut.ts del
      // móvil: el hecho lo da el motor, no una cuenta).
      if (typeof session.promptWithMeta === "function") {
        const meta = await session.promptWithMeta(lastUser.content, promptOpts);
        opts.onStop?.(meta.stopReason);
        return meta.responseText;
      }
      return await session.prompt(lastUser.content, promptOpts);
    } catch (err) {
      // A-U6 (F-2): al abortar manda el parcial acumulado. El
      // historial de la sesión nunca contiene la respuesta en
      // vuelo (la librería solo lo asigna al completar, y el
      // aborto lanza antes), así que extraer de él devolvía la
      // cadena vacía o, con historial, la respuesta ANTERIOR;
      // la extracción queda como red para cualquier vía en que
      // la librería sí la hubiera asentado.
      if (opts.signal.aborted) return opts.streamed() || extractModelText(session);
      throw err;
    }
  }

  private async generateFromPrompt(
    sequence: ReturnType<LlamaContext["getSequence"]>,
    args: FacadeGenerateArgs,
    opts: {
      temperature: number;
      minP?: number;
      seed?: number;
      grammar?: LlamaGrammar;
      signal: AbortSignal;
      onToken: (chunk: string) => void;
      onStop?: (reason: string) => void;
      streamed: () => string;
    },
  ): Promise<string> {
    const completion = new LlamaCompletion({ contextSequence: sequence });
    try {
      const completionOpts = {
        maxTokens: args.nPredict,
        temperature: opts.temperature,
        minP: opts.minP,
        seed: opts.seed,
        grammar: opts.grammar,
        signal: opts.signal,
        onTextChunk: opts.onToken,
      };
      if (typeof completion.generateCompletionWithMeta === "function") {
        const meta = await completion.generateCompletionWithMeta(args.prompt ?? "", completionOpts);
        opts.onStop?.(meta.metadata.stopReason);
        return meta.response;
      }
      return await completion.generateCompletion(args.prompt ?? "", completionOpts);
    } catch (err) {
      // A-U6 (F-3): la vía sin plantilla devolvía la cadena
      // vacía por construcción ante cualquier aborto; resuelve
      // con el parcial acumulado, como la de con plantilla.
      if (opts.signal.aborted) return opts.streamed();
      throw err;
    }
  }
}

/** El texto del modelo en el historial de una sesión abortada. */
function extractModelText(session: LlamaChatSession): string {
  const history = session.getChatHistory();
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (item && item.type === "model") {
      return item.response.filter((r): r is string => typeof r === "string").join("");
    }
  }
  return "";
}

/** La instancia que las piezas portadas importan, como en el móvil. */
export const llamaEngine = new LlamaEngineFacade();
