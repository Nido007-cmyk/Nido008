/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Motor de NIDO PC: envoltura propia y mínima sobre node-llama-cpp
 * (bindings de Node para llama.cpp). El motor hace tres cosas y solo
 * tres: cargar un GGUF local con el contexto que la matemática de
 * ram.ts aprobó, responder a un prompt en una sesión de chat, y
 * devolver las cifras medidas de la generación (tokens y tiempo) para
 * que la casa nunca prometa velocidades que no midió.
 *
 * Sin red: este módulo no descarga nada. El fichero ya está en disco
 * o no hay motor.
 *
 * La cirugía de E4 (paso 5) deja el motor completo para el gestor:
 *
 *   - Retiene el contexto además del modelo, y `unload()` camina
 *     la cadena de liberación en su orden: sesión → secuencia →
 *     contexto → modelo. Tras `unload()`, `ask` y `countTokens`
 *     fallan con el mismo «engine not loaded» (regresión cobrada
 *     de la tanda 1: el modelo retenido no puede sobrevivir a la
 *     descarga, o el conteo contaría sobre un modelo muerto).
 *   - La carga cierra el TOCTOU (D-4, mecanismo firmado): el
 *     fichero verificado se copia a un directorio privado del
 *     proceso (nombre no adivinable, fuera del directorio de
 *     modelos) y `loadModel` carga desde la copia; la copia se
 *     retira tras la carga. Ni una sustitución ni una carrera
 *     de enlaces sobre el nombre instalado pueden colar bytes
 *     no verificados entre la verificación y el parser.
 *   - `ask` acepta el prompt de sistema y el muestreo por
 *     llamada: un prompt de sistema distinto del de la carga
 *     corre en una sesión efímera sobre una secuencia nueva
 *     del contexto retenido, que se desecha al terminar.
 */

import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getLlama, LlamaChatSession } from "node-llama-cpp";
import type { GgmlType, LlamaContext, LlamaModel } from "node-llama-cpp";
import type { CatalogEntry } from "./catalog.js";
import { verifiedModelPath, verifyModelFile } from "./loadPath.js";
import type { KvCacheType } from "./ram.js";

/**
 * Alineación al móvil, cierre R1 (paso 6): los dos tipos del motor del
 * móvil que el bucle del turno (`agent/loop/agentLoop.ts`) y
 * `toolCallJson.ts` consumen, copiados de `inference/LlamaEngine.ts` del
 * 0.1.108. LlamaEngine no se porta (su hoja es llama.rn); el contrato de
 * tipos se resuelve en esta costura del motor de PC.
 */
export interface ChatMessageInput {
  role: string;
  content: string;
}

export type SamplingPresetName = "structured" | "factual" | "chat";

export interface GenerationStats {
  promptTokens: number;
  answerTokens: number;
  generationSeconds: number;
  /** Tokens de respuesta por segundo, medidos en esta máquina. */
  tokensPerSecond: number;
}

export interface EngineAnswer {
  text: string;
  stats: GenerationStats;
}

/**
 * La lectura de vuelta de una carga (VEL-1): lo que la librería
 * resolvió de verdad, leído de sus propios getters tras cargar,
 * nunca lo que se le pidió. Hasta esta tanda ninguna vía pedía
 * flash attention ni leía la resolución: corría el defecto de
 * node-llama-cpp (sin petición, el defecto es la cadena «auto»
 * cuando el modelo la soporta y false cuando no) sin que la
 * casa lo pidiera ni lo supiera. La fijación asentada en el
 * acto 0 de VEL-1: la petición expresa es
 * `defaultContextFlashAttention: "auto"` al cargar el modelo y
 * `flashAttention: true` al crear el contexto, con reintento
 * expreso en false si la creación lanza (la cascada del móvil:
 * su perfil CPU corre FA en «auto» y cae al perfil siguiente).
 * `contextFlashAttention` registra lo que CORRIÓ: true si el
 * primer intento aterrizó, false si corrió la cascada. La
 * sonda del dirimen midió sobre esta pila que la resolución
 * sin petición ya era «auto» en los tres modelos de la casa:
 * la ganancia de la fijación es que quede pedida, leída y
 * guardada por batería, no una mejora de velocidad, y ningún
 * texto la declara como tal.
 */
export interface LoadReadback {
  flashAttentionSupported: boolean;
  defaultContextFlashAttention: boolean | "auto";
  contextFlashAttention: boolean | "auto";
  /**
   * Los tipos de KV del contexto que corrió, leídos de sus
   * getters (VEL-3B): la enumeración ggml de la librería
   * (F16 = 1, Q8_0 = 8). Registran lo que la creación
   * resolvió de verdad, no el tipo que el plan pidió: si la
   * cascada cayó a F16, aquí se lee F16.
   */
  kvCacheKeyType: GgmlType;
  kvCacheValueType: GgmlType;
  /**
   * Las capas que corrieron en GPU, leídas del getter del
   * modelo tras cargar (VEL-4): 0 en una máquina sin GPU es
   * la verdad de esa máquina dicha en voz alta, y es lo que
   * la superficie de G-1 enseña. Hasta esta tanda nadie
   * pedía la descarga ni la leía: era un comentario.
   */
  gpuLayers: number;
}

/** El prompt de sistema por defecto: NIDO nunca conversa sin el suyo. */
export const DEFAULT_SYSTEM_PROMPT =
  "You are NIDO, a private offline assistant. Answer directly, briefly and honestly. " +
  "If you do not know something, say so.";

/** La tabla de presets del móvil (SAMPLING_PRESETS, 0.1.108). */
const SAMPLING_PRESETS: Record<
  SamplingPresetName,
  { temperature: number; topK: number; topP: number; minP: number; repeatPenalty?: number }
> = {
  structured: { temperature: 0.1, topK: 20, topP: 0.8, minP: 0 },
  factual: { temperature: 0.3, topK: 20, topP: 0.8, minP: 0, repeatPenalty: 1.1 },
  chat: { temperature: 0.7, topK: 20, topP: 0.8, minP: 0, repeatPenalty: 1.1 },
};

/** El muestreo histórico de `ask` sin opciones: el de la tanda 1. */
const DEFAULT_SAMPLING = { temperature: 0.7, topK: 20, topP: 0.8 };

export interface AskOptions {
  maxTokens?: number;
  /** Prompt de sistema de esta llamada; otro distinto corre en sesión efímera. */
  systemPrompt?: string;
  /** Preset nombrado o valores sueltos; lo suelto manda sobre el preset. */
  samplingPreset?: SamplingPresetName;
  temperature?: number;
  topP?: number;
  topK?: number;
}

/**
 * Las cifras de una generación, como función pura (F-PC63):
 * el cociente se guarda en su forma firmada — solo con tokens
 * y transcurso positivo hay velocidad; en cualquier otro caso
 * es 0, lo no medido declarado, nunca infinito ni `null` en
 * JSON. El transcurso lo mide el reloj fino en `ask`.
 */
export function measuredStats(answerTokens: number, generationSeconds: number): GenerationStats {
  return {
    promptTokens: -1, // la sesión no expone el conteo del prompt; no se inventa
    answerTokens,
    generationSeconds,
    tokensPerSecond:
      generationSeconds > 0 && answerTokens > 0 ? answerTokens / generationSeconds : 0,
  };
}

export class LocalEngine {
  private session: LlamaChatSession | null = null;
  /**
   * El modelo cargado, RETENIDO (E3, tanda 1): sin esta referencia no
   * hay tokenizador disponible tras la carga y todo conteo de tokens
   * sería estimación. La sesión sola no expone ni el modelo ni el
   * conteo; el modelo retenido es lo que hace real a `countTokens`.
   */
  private model: LlamaModel | null = null;
  /** El contexto, RETENIDO (E4, paso 5): la secuencia de la sesión nace de él. */
  private context: LlamaContext | null = null;
  /** El prompt de sistema con el que cargó la sesión residente. */
  private systemPrompt: string = DEFAULT_SYSTEM_PROMPT;
  /**
   * La lectura de vuelta de la carga residente (VEL-1), o null
   * si no hay modelo cargado. Pública porque es el resultado de
   * carga que las superficies y VEL-4 consumen.
   */
  loadReadback: LoadReadback | null = null;

  private constructor() {}

  /**
   * Carga un GGUF local y abre el contexto al tamaño aprobado.
   * gpuLayers: "auto" deja que llama.cpp decida la descarga a GPU;
   * en máquinas sin GPU el motor corre en CPU, sin que nadie tenga
   * que configurar nada.
   *
   * La sesión nace SIEMPRE con prompt de sistema: es la paridad con
   * el móvil (que nunca conversa sin el suyo) y además es un
   * requisito medido de esta pila — sin mensaje de sistema, la
   * plantilla de chat de Qwen3 en node-llama-cpp produce una
   * generación vacía (0 tokens, cazado y reproducido en la tanda 1;
   * ver CHECKPOINT). Nunca «arreglarlo» quitando el prompt: el
   * prompt es de NIDO, no del motor.
   */
  static async load(
    modelsDir: string,
    entry: CatalogEntry,
    contextSize: number,
    kvCacheType: KvCacheType = "F16",
    systemPrompt: string = DEFAULT_SYSTEM_PROMPT,
  ): Promise<LocalEngine> {
    // La vía de carga (auditoría de ataque 1, A-2): la ruta sale del
    // directorio de modelos y de la entrada del catálogo, verificada
    // en tamaño y huella ANTES de que el parser nativo vea un byte.
    // Ningún llamante puede pasar una URI ni una ruta arbitraria.
    const modelPath = await verifiedModelPath(modelsDir, entry);
    // skipDownload (A-3): sin binario local válido, node-llama-cpp
    // descargaría binarios de GitHub o compilaría llama.cpp desde la
    // red. NIDO es offline por diseño: lo ejecutable llega con la
    // app o no llega, y la ausencia se dice, no se disimula.
    const llama = await getLlama({ skipDownload: true }).catch((err: unknown) => {
      throw new Error(
        "The local engine binary for this machine is not available, and NIDO never downloads or builds binaries at runtime (offline by design). Reinstall NIDO PC to restore the engine.",
        { cause: err },
      );
    });
    // D-4: la carga lee una copia instantánea en un directorio
    // privado del proceso, no el nombre instalado. La copia se
    // verifica a su vez (tamaño y huella) antes de cargar:
    // una sustitución que cayera entre la verificación del
    // instalado y la copia muere en esa segunda puerta, y tras
    // ella el nombre privado no es alcanzable por ninguna
    // carrera. Coste declarado al firmar el mecanismo: un
    // fileBytes extra de disco durante la carga y el tiempo
    // de la copia con su verificación.
    const staging = await mkdtemp(path.join(tmpdir(), "nido-load-"));
    const stagedPath = path.join(staging, `${entry.id}.gguf`);
    let model: LlamaModel;
    try {
      await copyFile(modelPath, stagedPath);
      await verifyModelFile(stagedPath, entry);
      // VEL-1: la flash attention se pide EXPRESA al nacer el
      // modelo («auto»: la resuelve la librería según el modelo
      // y el backend), la forma del perfil CPU del móvil.
      // VEL-4: la descarga a GPU se pide EXPRESA con el mismo
      // «auto» (llama.cpp decide cuántas capas caben en la
      // GPU que haya; sin GPU, cero, y la lectura de vuelta
      // lo dice). `useMmap` no se pasa: medido y fuera en el
      // acto 0 de VEL-4 (sin ganancia clara más allá del
      // ruido y, en esta vía staged, con un cambio al
      // mecanismo D-4 que la ganancia no paga).
      model = await llama.loadModel({
        modelPath: stagedPath,
        defaultContextFlashAttention: "auto",
        gpuLayers: "auto",
      });
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    }
    // VEL-1: el contexto se intenta primero CON flash attention
    // y, si la creación lanza, cae en cascada a crearla sin ella
    // y sin error (la cascada del móvil entre perfiles). Lo que
    // corrió queda leído en la lectura de vuelta, abajo.
    // VEL-3B: la KV nace con el tipo que el plan declara. Solo
    // si el plan dice Q8_0 se pide el par homogéneo (la V
    // cuantizada exige flash attention en esta pila: por eso
    // el primer intento la lleva); en F16 no se pasa nada,
    // porque el defecto de la librería ya es F16. La cascada
    // gana un último peldaño solo para el plan q8: si la
    // creación con su KV lanza dos veces, se crea en F16
    // antes que no crear, y la lectura registra lo que corrió.
    const contextOptions = {
      contextSize,
      batchSize: 512,
      // 0 = el máximo de hilos que el hardware admite: en escritorio
      // no hay la presión térmica ni de batería del móvil, y la orden
      // de la casa es usar toda la máquina.
      threads: 0,
    };
    const kvOptions =
      kvCacheType === "Q8_0"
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
        if (kvCacheType !== "Q8_0") throw err;
        context = await model.createContext({ ...contextOptions, flashAttention: false });
      }
    }
    const engine = new LocalEngine();
    engine.model = model;
    engine.context = context;
    // VEL-1: la lectura de vuelta se asienta desde los getters
    // del modelo y del contexto que de verdad corrieron.
    engine.loadReadback = {
      flashAttentionSupported: model.flashAttentionSupported,
      defaultContextFlashAttention: model.defaultContextFlashAttention,
      contextFlashAttention: context.flashAttention,
      kvCacheKeyType: context.kvCacheKeyType,
      kvCacheValueType: context.kvCacheValueType,
      gpuLayers: model.gpuLayers,
    };
    engine.systemPrompt = systemPrompt;
    engine.session = new LlamaChatSession({
      contextSequence: context.getSequence(),
      systemPrompt,
    });
    return engine;
  }

  /**
   * Descarga el motor caminando la cadena de liberación en su
   * orden: sesión (que dispone su secuencia) → contexto →
   * modelo. Cada paso va en mejor esfuerzo para que un fallo
   * de disposición no deje los demás sin caminar; al final,
   * ninguna referencia queda viva.
   */
  async unload(): Promise<void> {
    const session = this.session;
    const context = this.context;
    const model = this.model;
    this.session = null;
    this.context = null;
    this.model = null;
    this.loadReadback = null;
    try {
      session?.dispose({ disposeSequence: true });
    } catch { /* disposición en mejor esfuerzo */ }
    try {
      await context?.dispose();
    } catch { /* disposición en mejor esfuerzo */ }
    try {
      await model?.dispose();
    } catch { /* disposición en mejor esfuerzo */ }
  }

  /**
   * Conteo REAL de tokens con el tokenizador del GGUF cargado: la
   * implementación de `TokenCounter` (src/agent/loop/contextBudget.ts)
   * que el presupuesto y los routers reciben inyectada en producción.
   *
   * Convención fijada (E3, tanda 1), la misma de la fixture sellada
   * del estimador: SIN tokens especiales. `model.tokenize(text)` en
   * node-llama-cpp no añade BOS/EOS ni interpreta el texto como
   * tokens especiales (su parámetro `specialTokens` va en falso por
   * defecto y aquí no se toca), así que la cuenta es la del texto
   * pelado, comparable fila a fila contra `realTokens` de la fixture.
   * Caso de calibración: Qwen3-0.6B, cuyo fichero es por huella el
   * mismo que midió la fixture en 2026-11-11; sus cuentas quedan
   * validadas contra el máximo congelado en
   * src/agent/loop/tokenizerFixture.test.ts.
   */
  countTokens(text: string): number {
    if (!this.model) throw new Error("engine not loaded");
    return this.model.tokenize(text).length;
  }

  /**
   * Una pregunta, una respuesta, con sus cifras medidas. El
   * segundo argumento admite la forma histórica (el tope de
   * tokens como número, la que el banco usa) y la de opciones.
   */
  async ask(prompt: string, options: AskOptions | number = {}): Promise<EngineAnswer> {
    if (typeof options === "number") options = { maxTokens: options };
    if (!this.session || !this.context) throw new Error("engine not loaded");
    const preset = options.samplingPreset ? SAMPLING_PRESETS[options.samplingPreset] : undefined;
    const sampling = {
      temperature: options.temperature ?? preset?.temperature ?? DEFAULT_SAMPLING.temperature,
      topP: options.topP ?? preset?.topP ?? DEFAULT_SAMPLING.topP,
      topK: options.topK ?? preset?.topK ?? DEFAULT_SAMPLING.topK,
      minP: preset?.minP,
      // node-llama-cpp cobra la penalización por repetición como
      // objeto { penalty }; la tabla del móvil trae el factor.
      repeatPenalty: preset?.repeatPenalty ? { penalty: preset.repeatPenalty } : undefined,
    };
    const run = async (session: LlamaChatSession): Promise<EngineAnswer> => {
      let answerTokens = 0;
      // Reloj fino (F-PC63): performance.now() es monótono y
      // resuelve bajo el milisegundo; Date.now() dejaba
      // generaciones enteras en un transcurso de cero.
      const started = performance.now();
      const text = await session.prompt(prompt, {
        maxTokens: options.maxTokens ?? 256,
        ...sampling,
        onToken: () => {
          answerTokens += 1;
        },
      });
      const generationSeconds = (performance.now() - started) / 1000;
      return { text: text.trim(), stats: measuredStats(answerTokens, generationSeconds) };
    };
    if (options.systemPrompt === undefined || options.systemPrompt === this.systemPrompt) {
      return run(this.session);
    }
    // Sesión efímera: secuencia nueva del contexto retenido con
    // el prompt de sistema de esta llamada, desechada al salir.
    const ephemeral = new LlamaChatSession({
      contextSequence: this.context.getSequence(),
      systemPrompt: options.systemPrompt,
    });
    try {
      return await run(ephemeral);
    } finally {
      try {
        ephemeral.dispose({ disposeSequence: true });
      } catch { /* disposición en mejor esfuerzo */ }
    }
  }
}
