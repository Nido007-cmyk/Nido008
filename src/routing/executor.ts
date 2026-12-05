/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El motor de ejecución de planes: corre un RoutingPlan
 * paso a paso contra los servicios reales de inferencia
 * y recuperación. Es orquestación y nada más: aquí no
 * vive lógica de bajo nivel de llama.cpp, y todo lo que
 * toca el modelo pasa por el LlamaEngine de siempre,
 * como en cualquier otro llamante de la app.
 *
 * Va en serie por diseño, no por limitación a arreglar
 * después: la app solo puede tener un contexto de
 * generación residente a la vez, así que un plan con
 * varios papeles paga de verdad el coste de descargar y
 * recargar en cada cambio — y ese coste se cuenta aquí
 * (modelSwitches), no se esconde.
 *
 * El bucle de pasos tiene la misma forma que el de la
 * investigación profunda de orchestrator.ts (la parada
 * se consulta entre pasos, un tiempo generoso por paso,
 * ningún mecanismo de cancelación nuevo): generaliza esa
 * forma en vez de inventar otra. orchestrator.ts no se
 * toca desde aquí y sigue funcionando como antes; esto
 * es infraestructura nueva y separada, no su reemplazo.
 */
import { llamaEngine } from "../inference/LlamaEngine.js";
import { withBoundedRepair } from "../agent/loop/structuredOutput.js";
import { retrieve } from "../rag/retrieve.js";
import { assemblePrompt, assembleChatMessages, contextualizeQuery, ConversationHistory, ANSWER_CONTEXT_CHUNKS } from "../rag/pure.js";
import type { RetrievedChunk } from "../rag/retrieve.types.js";
import { RoutingPlan, RoutingStep } from "./router.js";
import { VerificationStatus } from "./types.js";

/**
 * La residencia del modelo del paso de generación
 * principal, clasificada una sola vez:
 * «cold» — no había nada residente en el motor al
 * empezar esta petición; «switched» — había otra cosa
 * residente y ahora es otro modelo; «resident» — el
 * modelo destino ya era el residente y ni siquiera se
 * llamó a load(). Ver el comentario de
 * PipelineResult.modelResidency.
 */
export type ModelResidency = "cold" | "switched" | "resident";

/**
 * Lo que el ejecutor necesita de un modelo del catálogo,
 * y nada más: se mantiene mínimo y se inyecta
 * (resolveModel) en vez de importar el catálogo entero,
 * para que la pieza se pueda probar sin un catálogo real
 * y no ignore en silencio modelos descubiertos o
 * personalizados que el enrutador pueda nombrar.
 */
export interface ExecutableModel {
  id: string;
  filename: string;
  /**
   * El formato de prompt del paso de generación.
   * true/false espejan ModelCapabilities.usesChatTemplate
   * (src/routing/types.ts); ausente o falso significa
   * «assemblePrompt, sin cambios». «if-embedded» usa la
   * plantilla de chat del propio modelo cuando el GGUF
   * cargado trae una, y assemblePrompt solo cuando no —
   * lo usa el banco de evaluación para medir cada modelo
   * en su propio formato de instrucción.
   */
  usesChatTemplate?: boolean | "if-embedded";
  /**
   * P2.3: the model's context window, for the context budget manager.
   * Absent → callers fall back to 4096.
   */
  defaultNCtx?: number;
  /**
   * Estudio de modelos (2026-10-12): piso de presupuesto de generación
   * para la respuesta final (ModelCapabilities.minGenerationTokens) —
   * un modelo que razona no debe quedarse sin tokens antes de responder.
   */
  minGenerationTokens?: number;
}

export type PromptFormat = "chat-template" | "plain";

export interface PipelineInput {
  query: string;
  systemPrompt?: string;
  /** El styleReminder de la personalidad elegida. */
  styleReminder?: string;
  history?: ConversationHistory;
}

export interface PipelineCallbacks {
  onToken?: (piece: string) => void;
  onStepStart?: (step: RoutingStep) => void;
  /** Se consulta entre paso y paso, el mismo contrato que el shouldStop de orchestrator.ts: parar el motor solo detiene la llamada en vuelo, no un plan de varios pasos. */
  shouldStop?: () => boolean;
  /** ARRANQUE-1b: se invoca justo antes de una carga fría del modelo (la que mide modelLoadMs), para que la superficie enseñe «cargando el modelo» en vez de la fase anterior. Opcional: sin el gancho, la ejecución corre idéntica. */
  onModelLoading?: () => void;
  /** The turn's own abort signal, resolved at call time and handed to llamaEngine.generate so a stop reaches INSIDE a generation, not just between steps — the M-20 pattern the agent loop already uses (agentLoop.ts). A getter, not the signal itself: the executor asks when it is about to generate. (§3.4 del bloque del loop.) */
  signal?: () => AbortSignal | undefined;
}

export interface PipelineResult {
  answer: string;
  plan: RoutingPlan;
  citations: RetrievedChunk[];
  verification: { status: VerificationStatus; note?: string };
  warnings: string[];
  stepsExecuted: number;
  /**
   * Cuántas veces la ejecución de ESTE plan necesitó
   * cambiar el modelo residente (un plan de varios
   * papeles, p. ej. recuperar+generar+verificar con un
   * verificador distinto). Es local al plan, a propósito
   * NO «si el modelo difiere del que la petición anterior
   * dejó cargado»: cada llamada a executeRoutingPlan
   * empieza su cuenta con loadedModelId en null, así que
   * un plan de un solo paso de generación declara siempre
   * 0 aquí viniera lo que viniera de antes — para esa
   * otra pregunta está crossMessageModelSwitch.
   */
  modelSwitches: number;
  /**
   * Si el modelo de verdad residente en el motor (por
   * llamaEngine.getModelInfo(), la fuente real, nunca una
   * suposición sobre lo que la petición anterior dejó)
   * cambió entre el principio y el fin de ESTA ejecución.
   * Falso en un arranque en frío (no había nada residente
   * de lo que cambiar), falso cuando nada cargó con éxito
   * (una carga fallida o saltada no mueve la residencia,
   * sin falsos positivos) y cierto en una transición
   * genuina entre modelos, dentro de este plan o traída
   * de una petición anterior separada.
   */
  crossMessageModelSwitch: boolean;
  /**
   * Los tiempos y la residencia del paso de generación
   * principal en concreto — el paso de verificar no se
   * captura aquí (su coste es mucho menor y secundario).
   * Todo undefined si no corrió ningún paso de generación
   * (p. ej. sin modelo disponible; ver warnings).
   *
   * A propósito NO es la antigua «duración entera de
   * executeRoutingPlan» que adaptiveChat calculaba aparte:
   * estas medidas tienen sus fronteras precisas, por la
   * petición expresa de no limitarse a renombrar el campo
   * viejo conservando sus fronteras de tiempo.
   */
  modelResidency?: ModelResidency;
  /** El tiempo dentro de llamaEngine.load() para el modelo del paso de generación — 0 cuando la residencia es «resident» (no se llamó a load()). */
  modelLoadMs?: number;
  /** Desde que se llamó a llamaEngine.generate() (el modelo ya cargado; el tiempo de carga NO entra) hasta el primer token emitido. */
  ttftMs?: number;
  /** Desde el primer token hasta que generate() resuelve: la duración entera de la llamada MENOS el ttft, en la convención de tokens por segundo que la app ya usa en otros sitios. */
  generationLatencyMs?: number;
  /** Qué formato de prompt usó de verdad el paso de generación: la plantilla del propio modelo o el texto plano de assemblePrompt. */
  promptFormat?: PromptFormat;
  /**
   * Whether any "retrieve" step actually executed during this run — the
   * honest no-result signal (2026-09-28). true only when retrieve() ran;
   * the UI pairs it with citations.length === 0 to render the
   * "no relevant offline sources" note, never for plans that never
   * attempted retrieval.
   */
  retrievalAttempted: boolean;
  timedOut: boolean;
  stopped: boolean;
}

// La misma red de seguridad generosa de las etapas de
// investigación profunda de orchestrator.ts: no es una
// meta de rendimiento (docs/ADAPTIVE_ROUTING.md §14).
const STEP_TIMEOUT_MS = 120_000;

/**
 * El estado de una ejecución de plan, entero en un
 * objeto: la foto de resultado se compone en un solo
 * sitio (snapshot) la acabe quien la acabe — la parada,
 * un fracaso de generación o el fin del bucle — y cada
 * campo nace con su valor honesto.
 */
class PlanRun {
  answer = "";
  citations: RetrievedChunk[] = [];
  verification: { status: VerificationStatus; note?: string } = { status: "not_applicable" };
  readonly warnings: string[] = [];
  stepsExecuted = 0;
  timedOut = false;
  retrievalAttempted = false;

  private loadedModelId: string | null = null;
  private switches = 0;
  // Se lee una vez, antes de que nada de esta ejecución
  // lo toque: el estado residente real en el instante en
  // que la petición empezó, no una suposición.
  private readonly residentBefore: string | null =
    llamaEngine.getModelInfo()?.filename ?? null;

  // La residencia y los tiempos de la generación se
  // capturan una vez, en la PRIMERA carga que sale bien:
  // por el orden de pasos del plan (recuperar, generar,
  // verificar) esa es siempre la del paso de generación,
  // y el coste de carga del verificador, separado y
  // menor, nunca la sobrescribe.
  private residency: ModelResidency | undefined;
  private loadMs: number | undefined;
  private loadCaptured = false;
  ttftMs: number | undefined;
  generationLatencyMs: number | undefined;
  promptFormat: PromptFormat | undefined;

  constructor(
    private readonly plan: RoutingPlan,
    private readonly input: PipelineInput,
    private readonly resolveModel: (modelId: string) => ExecutableModel | undefined,
    private readonly callbacks: PipelineCallbacks,
  ) {}

  readonly markTimedOut = (): void => {
    this.timedOut = true;
  };

  stopAsked(): boolean {
    return this.callbacks.shouldStop?.() ?? false;
  }

  /**
   * Si el modelo residente de verdad cambió entre el
   * principio y este momento. Se re-lee el estado real
   * del motor (nunca el nombre que ensureLoaded se
   * proponía cargar) en el punto en que la función está a
   * punto de devolver, para que una carga fallida o
   * saltada, que nunca movió la residencia, no produzca
   * un falso positivo.
   */
  private crossMessageSwitch(): boolean {
    if (this.residentBefore === null) return false; // arranque en frío: no hay DESDE qué cambiar
    const residentAfter = llamaEngine.getModelInfo()?.filename ?? null;
    return residentAfter !== this.residentBefore;
  }

  /** La foto del resultado tal como va en este instante. */
  snapshot(stopped: boolean): PipelineResult {
    return {
      answer: this.answer,
      plan: this.plan,
      citations: this.citations,
      verification: this.verification,
      warnings: this.warnings,
      stepsExecuted: this.stepsExecuted,
      modelSwitches: this.switches,
      timedOut: this.timedOut,
      crossMessageModelSwitch: this.crossMessageSwitch(),
      modelResidency: this.residency,
      modelLoadMs: this.loadMs,
      ttftMs: this.ttftMs,
      generationLatencyMs: this.generationLatencyMs,
      promptFormat: this.promptFormat,
      retrievalAttempted: this.retrievalAttempted,
      stopped,
    };
  }

  /**
   * Deja el modelo del paso cargado, o declara el fracaso
   * con el aviso de modelo no disponible. La comparación
   * es contra el estado REAL del motor (residentBefore),
   * no solo contra el seguidor propio de esta ejecución:
   * loadedModelId empieza en null en cada llamada y sin
   * esto un modelo ya residente de verdad (caliente de
   * una petición anterior) dispararía un load() redundante.
   * load() del motor ya es no-op cuando nada cambió, así
   * que la conducta observable del motor no cambia: solo
   * se evita medir una ejecución caliente como si su
   * carga costara.
   */
  async ensureLoaded(modelId: string | undefined): Promise<boolean> {
    if (!modelId) return false;
    const model = this.resolveModel(modelId);
    if (!model) {
      this.warnings.push(`model-unavailable:${modelId}`);
      return false;
    }
    const alreadyResident =
      this.loadedModelId === modelId ||
      (this.loadedModelId === null && this.residentBefore === model.filename);
    if (alreadyResident) {
      if (!this.loadCaptured) {
        this.residency = "resident";
        this.loadMs = 0;
        this.loadCaptured = true;
      }
    } else {
      // ARRANQUE-1b: la ventana de carga fría se anuncia
      // antes de abrirla; la residencia caliente no emite.
      this.callbacks.onModelLoading?.();
      const loadStart = performance.now();
      try {
        await llamaEngine.load(model.filename);
      } catch {
        // Un fallo real de carga (fichero corrupto, memoria
        // insuficiente, descarga a medias) se declara con el mismo
        // aviso que un modelo ausente y el paso sigue su curso de
        // fracaso declarado: nunca escapa como excepción del turno
        // (H-3 de la caza de errores de la tanda 14, en su forma
        // viva: la batería del pipeline lo cazó escapando).
        this.warnings.push(`model-unavailable:${modelId}`);
        return false;
      }
      const loadMs = performance.now() - loadStart;
      if (this.loadedModelId !== null) this.switches++;
      if (!this.loadCaptured) {
        this.residency = this.residentBefore === null ? "cold" : "switched";
        this.loadMs = loadMs;
        this.loadCaptured = true;
      }
    }
    this.loadedModelId = modelId;
    return true;
  }

  /** El paso de recuperación. Devuelve cierto si la parada pide cerrar ya. */
  async runRetrieve(): Promise<boolean> {
    // R-03: retrieval sees the conversation — a thin follow-up
    // ("¿En qué sala?") inherits the previous question's terms. The
    // generate step below still uses input.query verbatim: only the
    // search is contextualized, never what the user asked.
    this.citations = await retrieve(
      contextualizeQuery(this.input.query, this.input.history),
      ANSWER_CONTEXT_CHUNKS,
    );
    this.retrievalAttempted = true;
    this.stepsExecuted++;
    // §3.4: la parada se cobra donde la espera acaba, no en la
    // frontera del paso siguiente — con retrieve como último
    // paso del plan, sin esta consulta la parada no dejaba ni
    // marca. La misma forma literal del retorno de frontera.
    return this.stopAsked();
  }

  /**
   * El paso de generación. Devuelve el resultado cerrado
   * si el paso acaba la ejecución (parada o fracaso
   * requerido), o null si el bucle sigue.
   */
  async runGenerate(step: RoutingStep): Promise<PipelineResult | null> {
    const ok = await this.ensureLoaded(step.modelId);
    // §3.4: si la parada llegó durante la recuperación o la
    // carga, la generación ni se intenta. Va antes de la rama
    // de !ok porque la parada manda sobre el diagnóstico de
    // la carga: si la carga además falló, su aviso ya quedó
    // en warnings desde dentro de ensureLoaded, y el
    // asentamiento honesto del turno es «parado».
    if (this.stopAsked()) return this.snapshot(true);
    if (!ok) {
      if (!step.required) return null;
      this.warnings.push("generate-step-failed-no-model");
      return this.snapshot(false);
    }
    // La segunda resolución del modelo (ensureLoaded ya la
    // hizo una vez) es barata — un mapa inyectado, no E/S —
    // y mantiene los datos de capacidades fuera de la
    // preocupación más estrecha de ensureLoaded, que es
    // solo «¿hay algo cargado?».
    const generateModel = this.resolveModel(step.modelId!);
    const { input } = this;

    // Los tiempos se miden desde que generate() se llama
    // de verdad — el modelo ya está cargado a estas
    // alturas, así que modelLoadMs NO entra aquí. El
    // primer token se captura con una envoltura propia en
    // vez de fiarse del onToken del llamante (que puede ni
    // venir) para saber nada de tiempos.
    let firstTokenAt: number | null = null;
    const genStart = performance.now();
    const timedOnToken = (piece: string): void => {
      if (firstTokenAt === null) firstTokenAt = performance.now();
      this.callbacks.onToken?.(piece);
    };

    const useTemplate =
      generateModel?.usesChatTemplate === "if-embedded"
        ? llamaEngine.hasEmbeddedChatTemplate()
        : !!generateModel?.usesChatTemplate;
    this.promptFormat = useTemplate ? "chat-template" : "plain";

    // Estudio de modelos: el piso del modelo (razonamiento) manda
    // sobre el default del paso tanto en la reserva de contexto
    // como en el nPredict real — deben coincidir o el prompt se
    // presupuesta para 512 y se genera con 2048.
    const genTokens = Math.max(step.maxTokens ?? 512, generateModel?.minGenerationTokens ?? 0);

    // Sin fuentes: la recuperación corrió y devolvió cero
    // trozos, así que el prompt le dice al modelo que lo
    // diga en breve en vez de responder de conocimiento
    // general como si las fuentes locales lo respaldaran.
    // (La superficie pinta también su nota determinista:
    // esto es la mitad del prompt.)
    const noSourcesFoundNote = this.retrievalAttempted && this.citations.length === 0;

    // 0.1.102 (turno desfondado): el presupuesto de ensamblado es la
    // ventana CARGADA, no la del catálogo. Con el modelo servido a
    // 1024 por la escalera de RAM y el catálogo diciendo 4096, el
    // prompt nacía imposible (~3354 tokens estimados contra 1024),
    // el motor lo rechazaba y el turno caía a la ruta fija o a la
    // burbuja de error cruda (foto del dueño 2026-11-15).
    const loadedNCtx = llamaEngine.getModelInfo()?.nCtx ?? generateModel?.defaultNCtx ?? 4096;

    // Lo que las dos vías de generación comparten, en un
    // solo sitio: presupuesto, tiempos, parada y muestreo.
    const shared = {
      nPredict: genTokens,
      onToken: timedOnToken,
      timeoutMs: step.timeoutMs ?? STEP_TIMEOUT_MS,
      onTimeout: this.markTimedOut,
      // §3.4: la señal del turno, para que la parada entre
      // en la generación en vuelo (patrón M-20 del agente).
      signal: this.callbacks.signal?.(),
      // P2.4: label for on-device telemetry.
      telemetryContext: { taskType: "research-generate" as const },
      // RAG-GROUNDING 2026-10-11: con fuentes, muestreo factual
      // (0.3) en vez del 0.7 de charla: menos "creatividad" = menos
      // datos inventados alrededor de la fuente.
      samplingPreset: (this.citations.length > 0 ? "factual" : "chat") as "factual" | "chat",
    };
    this.answer = useTemplate
      ? await llamaEngine.generate({
          ...shared,
          messages: assembleChatMessages(
            input.query,
            this.citations,
            input.systemPrompt,
            input.history,
            input.styleReminder,
            noSourcesFoundNote,
            // P2.3: budget history against the model's context window instead
            // of hoping it fits; reserves the step's generation headroom.
            { nCtx: loadedNCtx, reserveGeneration: genTokens },
          ),
        })
      : await llamaEngine.generate({
          ...shared,
          // La ruta sin plantilla tampoco ensamblaba con presupuesto:
          // mismo desborde, misma cura (ventana cargada).
          prompt: assemblePrompt(input.query, this.citations, input.systemPrompt, input.history, input.styleReminder, noSourcesFoundNote, {
            nCtx: loadedNCtx,
            reserveGeneration: genTokens,
          }),
        });

    const genEnd = performance.now();
    // firstTokenAt puede quedarse en null en una respuesta
    // de verdad vacía (parada o tiempo agotado antes de
    // ningún token): toda la llamada cuenta como espera, no
    // como una división por algo indefinido.
    this.ttftMs = (firstTokenAt ?? genEnd) - genStart;
    this.generationLatencyMs = genEnd - genStart - this.ttftMs;
    this.stepsExecuted++;
    return null;
  }

  /** El paso de verificación, con su reintento de reparo acotado. */
  async runVerify(step: RoutingStep): Promise<void> {
    // Sin nada contra lo que comprobar, o sin nada
    // generado, verificar sería pedir a un modelo que
    // corrija un vacío: no es una comprobación con
    // sentido. «not_applicable» es el estado honesto, no
    // «uncertain» (ese implica que lo intentó y no pudo
    // decidir).
    if (this.citations.length === 0 || !this.answer) {
      this.verification = { status: "not_applicable" };
      return;
    }
    const ok = await this.ensureLoaded(step.modelId);
    // §3.4: si la parada llegó durante la carga del
    // verificador, el veredicto ni se intenta — degradar a
    // not_applicable es la letra honesta (la verificación no
    // corrió) y el retorno final asienta la marca de parada.
    if (!ok || this.stopAsked()) {
      this.verification = { status: "not_applicable" };
      return;
    }
    const { input } = this;
    const verifyPrompt = buildVerificationPrompt(input.query, this.answer, this.citations);
    const verifyMessages = buildVerificationMessages(input.query, this.answer, this.citations);
    const useTemplate = llamaEngine.hasEmbeddedChatTemplate();
    // P1.5: one bounded repair retry on verdict *format* failure. A
    // legitimate PARTIAL verdict is not a failure — only retry when
    // the text doesn't start with any valid keyword.
    const generateVerdict = (repairError?: string): Promise<string> => {
      const suffix = repairError
        ? `\n\nYour previous output failed validation: ${repairError}. Respond with exactly one word first: SUPPORTED, PARTIAL, or UNSUPPORTED, then a single sentence.`
        : "";
      const params = useTemplate
        ? {
            messages: [
              verifyMessages[0],
              { role: "user", content: verifyMessages[1].content + suffix },
            ],
          }
        : { prompt: verifyPrompt + suffix };
      return llamaEngine.generate({
        ...params,
        nPredict: step.maxTokens ?? 200,
        temperature: 0.2,
        timeoutMs: step.timeoutMs ?? STEP_TIMEOUT_MS,
        onTimeout: this.markTimedOut,
        // §3.4: intento y reparo heredan la señal por
        // construcción — una parada durante el veredicto lo
        // compone el motor como hace con la principal.
        signal: this.callbacks.signal?.(),
      });
    };
    this.verification = await withBoundedRepair({
      attempt: () => generateVerdict(),
      repair: (_bad, error) => generateVerdict(error),
      validate: (text) =>
        verdictFormatFailure(text)
          ? { ok: false as const, error: "verdict must start with SUPPORTED, PARTIAL, or UNSUPPORTED" }
          : { ok: true as const, value: parseVerificationVerdict(text) },
      fallback: { status: "uncertain" as const, note: "verifier output failed validation twice" },
    });
    this.stepsExecuted++;
  }
}

export async function executeRoutingPlan(
  plan: RoutingPlan,
  input: PipelineInput,
  resolveModel: (modelId: string) => ExecutableModel | undefined,
  callbacks: PipelineCallbacks = {}
): Promise<PipelineResult> {
  const run = new PlanRun(plan, input, resolveModel, callbacks);

  for (const step of plan.steps) {
    if (run.stopAsked()) return run.snapshot(true);
    callbacks.onStepStart?.(step);

    if (step.type === "retrieve") {
      if (await run.runRetrieve()) return run.snapshot(true);
    } else if (step.type === "generate") {
      const closed = await run.runGenerate(step);
      if (closed) return closed;
    } else if (step.type === "verify") {
      await run.runVerify(step);
    } else {
      // «classify»/«synthesize» aún no los produce planRoute:
      // los planes son de una pasada recuperar/generar/
      // verificar. Reservados para una forma de plan de
      // varios pasos futura; no se ignoran en silencio, para
      // que un plan que los nombre no parezca que no hizo nada.
      run.warnings.push(`unhandled-step-type:${step.type}`);
    }
  }

  // §3.4: la marca del cierre se deriva de la última consulta, no
  // va fija a false: con la señal dentro de las generaciones, un
  // plan sin paso tras el interrumpido (recuperar → generar, el
  // corriente del chat) asentaba con el texto parcial y SIN su
  // marca, mientras el mismo clic sobre un plan con verify sí la
  // traía. La marca de un turno no puede depender de si el plan
  // tenía un paso después del interrumpido.
  return run.snapshot(run.stopAsked());
}

/**
 * La pregunta de la verificación es estrecha a propósito
 * (la del plan: no «preguntar a otro modelo si el primero
 * acertó»): si lo que la respuesta afirma lo sostiene la
 * evidencia recuperada. Eso se puede comprobar; la
 * corrección abierta, no.
 */
function buildVerificationPrompt(query: string, answer: string, citations: RetrievedChunk[]): string {
  const evidence = formatEvidence(citations);
  return (
    `Your job is to check one thing: whether the answer below is supported by the evidence ` +
    `given — not whether it reads well, and not whether you agree with it. ` +
    `Begin with exactly one word: SUPPORTED, PARTIAL, or UNSUPPORTED. Then give ` +
    `one sentence saying why.\n\n` +
    `Question: ${query}\n\nEvidence:\n${evidence}\n\nAnswer to check:\n${answer}\n\nVerdict:`
  );
}

/** La forma en mensajes del prompt de verificación, para modelos con plantilla de chat (P1.4). */
function buildVerificationMessages(
  query: string,
  answer: string,
  citations: RetrievedChunk[]
): { role: string; content: string }[] {
  const evidence = formatEvidence(citations);
  return [
    {
      role: "system",
      content:
        `Your job is to check one thing: whether the answer below is supported by the evidence ` +
        `given — not whether it reads well, and not whether you agree with it. ` +
        `Begin with exactly one word: SUPPORTED, PARTIAL, or UNSUPPORTED. Then give ` +
        `one sentence saying why.`,
    },
    {
      role: "user",
      content: `Question: ${query}\n\nEvidence:\n${evidence}\n\nAnswer to check:\n${answer}\n\nVerdict:`,
    },
  ];
}

/** La evidencia numerada que los dos formatos de verificación comparten. */
function formatEvidence(citations: RetrievedChunk[]): string {
  return citations.map((c, i) => `[${i + 1}] ${c.title}\n${c.body}`).join("\n\n");
}

const VERDICT_KEYWORDS = ["SUPPORTED", "UNSUPPORTED", "PARTIAL"] as const;

/** Si el texto del verificador no empieza por ninguna palabra de veredicto válida. */
function verdictFormatFailure(text: string): boolean {
  const upper = text.trim().toUpperCase();
  return !VERDICT_KEYWORDS.some((word) => upper.startsWith(word));
}

const VERDICT_STATUSES: Array<[string, VerificationStatus]> = [
  ["SUPPORTED", "passed"],
  ["UNSUPPORTED", "failed"],
  ["PARTIAL", "uncertain"],
];

function parseVerificationVerdict(text: string): { status: VerificationStatus; note?: string } {
  const trimmed = text.trim();
  const note = trimmed.slice(0, 200) || undefined;
  const upper = trimmed.toUpperCase();
  for (const [word, status] of VERDICT_STATUSES) {
    if (upper.startsWith(word)) return { status, note };
  }
  // El verificador no siguió la forma pedida: incertidumbre
  // genuina, no un cuelgue — se le pidió una forma de
  // respuesta concreta y no llegó.
  return { status: "uncertain", note };
}
