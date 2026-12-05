/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El vocabulario de tipos del enrutado adaptativo.
 *
 * Solo declaraciones: este fichero no contiene conducta.
 * Lo consumen el clasificador, el planificador de rutas y
 * el ejecutor, y su forma es el contrato entre ellos: la
 * clase de tarea que el clasificador decide, el rol que el
 * plan pide, el paso que el ejecutor corre y el veredicto
 * que la verificación devuelve. Las capacidades de un
 * modelo concreto viven aquí también, como dato curado a
 * mano: nunca se infieren del nombre del fichero ni de su
 * etiqueta comercial.
 */

/**
 * La clase de tarea de una consulta, decidida antes de
 * enrutar. «greeting» va aparte de «chat» a propósito: el
 * saludo social puro no busca nada, mientras que el cajón
 * de «chat» también recoge peticiones de información
 * dichas como orden («cuéntame qué es un agujero negro»),
 * que sí deben recuperar. «conversation» es la charla que
 * no es saludo: bromas, preguntas sobre el propio
 * asistente, la hora. Saludo y conversación no tocan la
 * recuperación.
 */
export type TaskType =
  | "greeting"
  | "conversation"
  | "chat"
  | "lookup"
  | "research"
  | "summarize"
  | "compare"
  | "calculate"
  | "extract"
  | "translate"
  | "code"
  | "unknown";

/**
 * Un papel dentro de un plan, no un modelo concreto. La
 * app solo puede tener residente un contexto de
 * generación a la vez, así que un plan con varios papeles
 * los ejecuta en serie (cargar el modelo del papel A,
 * correr, descargar, cargar el del B), pagando el coste
 * real de cada cambio: el papel es una abstracción de
 * planificación, no la promesa de modelos en paralelo.
 */
export type ModelRole =
  | "fast"
  | "general"
  | "reasoning"
  | "verifier"
  | "embedding";

/**
 * La configuración de enrutado con nombre que la persona
 * elige o ajusta. Se persiste en los ajustes con el mismo
 * patrón JSON que el tema, la personalidad o el idioma.
 */
export type RoutingPreset =
  | "simple"
  | "balanced"
  | "research"
  | "custom";

/** Una etapa de un plan de ejecución. */
export type RoutingStepType =
  | "classify"
  | "retrieve"
  | "generate"
  | "verify"
  | "synthesize";

/**
 * El desenlace de un paso de verificación, cuando el plan
 * lo trae. No significa «la respuesta es verdad»: el
 * verificador comprueba el plan contra la evidencia, no
 * juzga el mundo. «uncertain» es un desenlace real y
 * esperado, no un fallo: con un modelo pequeño en el
 * aparato, la verificación a menudo no puede confirmar ni
 * negar con limpieza.
 */
export type VerificationStatus =
  | "not_run"
  | "passed"
  | "failed"
  | "uncertain"
  | "not_applicable";

/**
 * Para qué sirve de verdad un modelo concreto, como dato
 * explícito y curado. Salvo `roles`, todo es opcional, y
 * el tipo aguanta un modelo sin nada de esto declarado:
 * una capacidad no se afirma sin una fuente que la
 * sostenga.
 */
export interface ModelCapabilities {
  /** Los papeles para los que el modelo está curado. Vacío = aún no evaluado, no «ninguno». */
  roles: ModelRole[];
  supportsStructuredOutput?: boolean;
  supportsLongContext?: boolean;
  supportsToolLikeTasks?: boolean;
  /**
   * Solo para modelos confirmados que necesitan (y cuyo
   * GGUF incrusta) una plantilla de chat de verdad: el
   * ejecutor construye entonces la lista de mensajes por
   * papeles y deja que llama.cpp aplique la plantilla
   * jinja del propio modelo, en vez de la forma de
   * completado armada a mano. Ausente o falso es el
   * defecto seguro: la forma de prompt de siempre, sin
   * cambio alguno para ese modelo. Nunca se pone a un
   * modelo cuya conducta con plantilla no se haya
   * comprobado.
   */
  usesChatTemplate?: boolean;
  /**
   * Para modelos cuya plantilla incrusta el pensamiento
   * por defecto (la familia Qwen3 emite bloques <think>
   * antes de responder): el motor pide a la vía de
   * mensajes que lo apague, para que la plantilla inyecte
   * el bloque vacío y el modelo responda directo, y retira
   * cualquier bloque que aun así se cuele en el texto
   * final. Ausente o falso, la conducta heredada, con los
   * parámetros nativos idénticos. Solo tiene sentido con
   * usesChatTemplate.
   */
  noThink?: boolean;
  /**
   * La receta de muestreo del fabricante para este modelo
   * (su generation_config oficial o su tarjeta), aplicada
   * por el motor como capa BAJO los ajustes por tarea: lo
   * que el llamador pide expresamente manda, luego el
   * ajuste de la tarea, luego estos defectos. Existe
   * porque ningún ajuste de tarea fija topK ni topP, y sin
   * esta capa las recetas publicadas nunca llegaban a la
   * llamada nativa.
   */
  sampling?: ModelSamplingDefaults;
  /**
   * El caso contrario a noThink: modelos de razonamiento
   * cuyo pensamiento NO debe apagarse. El motor retira el
   * bloque <think> del texto final asentado, para que el
   * historial, la memoria y los analizadores vean la
   * respuesta, mientras el modelo sigue razonando por
   * dentro.
   */
  stripReasoning?: boolean;
  /**
   * Suelo del presupuesto de generación en las vías de
   * respuesta final: un modelo de razonamiento puede
   * gastar entero el defecto pensando y no dejar
   * respuesta. Los presupuestos estructurados, pequeños a
   * propósito, no se tocan: el suelo solo aplica donde se
   * está produciendo una respuesta completa.
   */
  minGenerationTokens?: number;
  /** Estimación basta de memoria de trabajo, con la misma base de aproximación que la comprobación previa del motor. */
  estimatedMemoryMb?: number;
  /**
   * Estimación basta de velocidad. Nunca inventada: solo
   * se declara cuando hay telemetría real o un banco
   * explícito que la sostenga; sin eso, ausente.
   */
  estimatedTokensPerSecond?: number;
}

/** Los defectos de muestreo que el fabricante declara para un modelo del catálogo. */
export interface ModelSamplingDefaults {
  temperature?: number;
  topK?: number;
  topP?: number;
  repeatPenalty?: number;
}
