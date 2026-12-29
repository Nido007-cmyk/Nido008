/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * turnPipeline.ts — el pipeline del turno entero de NIDO PC
 * (tanda 14). Es la composición, en el orden firmado por
 * PUERTAS-TURNO §2 y la listeza de la tanda, de las piezas que el
 * árbol ya trae portadas del móvil; ninguna regla nace aquí: este
 * módulo pone cada pieza en su sitio del turno y devuelve a la
 * superficie todo lo que ella enseña (texto servido, fuentes,
 * tarjeta de evidencia, modo del juez, nota de contexto).
 *
 * El orden del turno:
 *   1. Las respuestas fijas de seguridad (`matchSafetyAnswer`)
 *      con su orden interno sellado (autolesión primero, antes
 *      del tope de longitud; monóxido después): sirven sin
 *      modelo, sin recuperación y sin puertas posteriores. Su
 *      clase del número queda en espera hasta el paso 3: el
 *      número que sirve es el de los packs si un pack respondió,
 *      y el de la tabla solo como respaldo (así lo compone
 *      ChatScreen: «número de los packs si ningún pack
 *      respondió»). Los escalones de situación y de salud de la
 *      escalera de precedencia no sirven aquí: su sede en el
 *      turno de la app es la puerta sin fuentes del paso 7 (con
 *      guía, la guía manda; sin fuentes, el texto seguro), y el
 *      escalón de hechos no abstiene (ley del dueño de
 *      2026-11-09, 0.1.90: la pregunta de hechos sin peligro
 *      genera).
 *      Con una foto en el envío (pieza 5 del informe comparativo,
 *      la precedencia de decidePhotoRoute del móvil), lo que gana
 *      tras la seguridad es la pregunta sobre la foto
 *      (`deps.askAboutPhoto`, ruta «photo»): la identidad, la
 *      charla fija, los hechos de los packs y la bifurcación del
 *      agente no contestan por ella.
 *   2. La identidad de la casa (`answerKnowledgeQuery`) y la
 *      charla fija (`matchCanned`): sin modelo.
 *   3. Los hechos de los packs (`composeFactsAnswer`), leídos
 *      frescos en cada turno por el proveedor inyectado; si
 *      ningún pack respondió y la clase del número quedó en
 *      espera, sirve el texto de la tabla de seguridad.
 *   4. La bifurcación del agente: clasificación determinista
 *      (`classifyIntent`) y sonda de memoria; si la puerta abre,
 *      el bucle (`runAgentLoop`) sirve el turno con el adaptador
 *      de producción y los handlers reales, con la confirmación
 *      de política construida por `describePolicyConfirmation`
 *      (cláusula H-3: el diálogo del turno nace de esa pieza,
 *      sobre la decisión de política, en el idioma del turno).
 *   5. La puerta antes de la bifurcación (segunda red, mitad del
 *      turno): `gatePreemptsDeepResearch` decide si el modo de
 *      investigación de este turno queda preemptado y el turno
 *      cae a la ruta protegida con los post-chequeos activos; el
 *      conmutador de la persona no se toca (la decisión es por
 *      turno). La mitad del orquestador es de E10: aquí no se
 *      monta orquestador alguno, ni provisional.
 *   6. La guía literal (`answerFromGuide`): recupera una vez y,
 *      si una guía es la mejor clara, sirve su texto palabra por
 *      palabra; la recuperación se reutiliza en lo que sigue.
 *   7. La puerta previa sin fuentes: la lista léxica primero
 *      (`isHealthQuestion` || `isEmergencySituation`); la capa
 *      por significado solo si la lista no cerró y no hay
 *      fuentes; `noSourcesOutcome` decide: texto seguro servido
 *      SIN cargar el modelo de generación, o generar.
 *   8. El presupuesto de contexto verificado (`applyContextBudget`
 *      con el conteo real del motor residente): la conversación
 *      que se genera es la presupuestada, y su cifra alimenta la
 *      nota de contexto P-2 (el cruce del 80 % y el de turnos
 *      dejados, contados aquí; la superficie decide la nota).
 *   9. La generación por el ejecutor (`planRoute` +
 *      `executeRoutingPlan`): elige plan, no juzga.
 *  10. El juez (`verifyGroundedAnswer`) con el contexto semántico
 *      construido en su forma firmada (cláusula H-1): tras
 *      generar, en el mismo bloque que juzga, con el texto final
 *      y los fragmentos que el juez va a mirar; antes de juzgar,
 *      el cableado garantiza la residencia del e5
 *      (`embeddingEngine.ensureLoaded`) y el constructor, que
 *      nunca carga el motor, devuelve el contexto o null; el
 *      resultado (o undefined) entra como ÚLTIMO argumento del
 *      juez. Sin e5 residente, el juez juzga en su modo léxico
 *      válido y el turno responde igual. La política de
 *      descarga por inactividad del e5 vive en
 *      `embeddingIdleUnloadDue` (cláusula H-1/E-1) como
 *      decisión gobernada con su batería; en PC ningún pulso
 *      la invoca, así que el e5 residente no se descarga por
 *      inactividad.
 *  11. Los post-chequeos (solo si el turno no fue de
 *      investigación servida): primero el de sin fuentes
 *      (`noSourcesOutcome` con la misma unión lista/significado)
 *      y después la sustitución con fuentes
 *      (`shouldSubstituteSafeText` con el veredicto, la
 *      procedencia frase a frase y los packs importados
 *      verificados leídos frescos este turno).
 *  12. La tarjeta de evidencia (`buildEvidenceCard`) sobre las
 *      fuentes servidas, con la fuente coronada por el juez
 *      cuando la hay; con texto fijo servido, sin tarjeta.
 *
 * El resumen de la conversación crecida lo produce el llamador
 * con `summarizeConversation` sobre la misma costura del motor
 * (E-6) y lo persiste sobre el almacén de E2: es pieza del
 * registro de integración, no de este orden.
 */

import { gateActionClaims } from "../agent/loop/actionClaims.js";
import { existsSync } from "node:fs";
import { totalmem } from "node:os";
import { join } from "node:path";
import { runAgentLoop, type AgentEngine, type AgentLoopOptions } from "../agent/loop/agentLoop.js";
import { matchCanned } from "../agent/loop/cannedResponses.js";
import { previousUserText } from "../agent/loop/crisisSeguimiento.js";
import { agentFallbackText } from "../agent/loop/fallbackText.js";
import { recordInferenceEvent } from "../inference/telemetry.js";
import {
  PHOTO_N_PREDICT,
  PHOTO_TEMPERATURE,
  photoFailureText,
  settlePhotoTurn,
} from "../vision/photoQuestion.js";
import {
  emergencyTableTextForRegion,
  matchSafetyAnswer,
  unknownCountryText,
  withCountryNumber,
  withEmergencyCall,
} from "../agent/loop/safetyAnswers.js";
import {
  applyContextBudget,
  budgetConfigFor,
  ContextOverflowError,
  type BudgetMessage,
} from "../agent/loop/contextBudget.js";
import { classifyIntent } from "../agent/loop/intent.js";
import { isGenericMemoryQuestionShape, memoryGateHit, type MemoryQueryData } from "../agent/loop/memoryQuery.js";
import { extractRememberFact } from "../agent/loop/rememberRouter.js";
import { chatChoiceStore, choiceTurnKind } from "../agent/loop/toolRouter.js";
import { describePolicyConfirmation } from "../agent/policy/confirmText.js";
import type { PolicyDecision } from "../agent/policy/policyEngine.js";
import type { ToolHandler } from "../agent/tools/dispatcher.js";
import type { ToolDefinition } from "../agent/tools/manifest.js";
import { queryMentionsMcp } from "../mcp/tools.js";
import i18n from "../i18n/index.js";
import { getDisabledTools } from "../agent/tools/toolPermissions.js";
import { composeLessonAnswer, guideLessonFor, type GuideNode } from "../guide/guideLessons.js";
import { productionAgentEngine } from "../inference/agentEngine.js";
import { llamaEngine, llamaModelsDir } from "../inference/LlamaEngine.js";
import { MODEL_CATALOG } from "../models/manifest.js";
import {
  DEFAULT_MAX_TOKENS,
  getActiveModelId,
  getAdaptiveRoutingEnabled,
  getChosenEmergencyRegion,
  getMaxTokens,
  getModelRoleAssignments,
  getRoutingPreset,
} from "../models/settings.js";
import {
  planResearch,
  runDeepResearch,
  type ResearchSessionSnapshot,
  type ResearchStyle,
} from "../services/orchestrator.js";
import { researchBudget } from "../services/researchBudgets.js";
import { planCoverage, type ResearchPlan } from "../services/researchPlan.js";
import { renderReportStyle, type ResearchReceipt } from "../services/researchReport.js";
import { embeddingEngine } from "../rag/embed.js";
import { buildEvidenceCard, servedSourceIndex, type EvidenceCardData } from "../rag/evidenceCard.js";
import { verifyGroundedAnswer, type GroundingChunk, type GroundingResult } from "../rag/grounding.js";
import { answerFromGuide, answerFromGuideKey, coherenceSubstitute, crisisFirstAid, type GuideAnswer } from "../rag/guideAnswerRun.js";
import { crisisNeedsHelpNow, withFirstAid } from "../rag/saidGuide.js";
import { guideAnswerProvenance } from "../rag/guideAnswer.js";
import { findDateConflicts, findNumberConflicts, type NumberConflict } from "../rag/sourceCheck.js";
import type { SentenceProvenance } from "../rag/provenance.js";
import {
  composeFactsAnswer,
  composeCrisisAnswer,
  composeFactsAnswerForRegion,
  crisisWithoutLine,
  crisisQuestionKind,
  emergencyRegions,
  foldText,
  type PackFact,
  type PackRegion,
} from "../rag/packFacts.js";
import { contextualizeQuery } from "../rag/pure.js";
import type { RetrievedChunk } from "../rag/retrieve.types.js";
import { buildJudgeSemanticContext, type JudgeSemanticContext } from "../rag/semanticContext.js";
import { answerKnowledgeQuery } from "../rag/selfKnowledge.js";
import { semanticDanger } from "../services/semanticDanger.js";
import { verifiedImportedPacks } from "../services/packImporter.js";
import {
  gatePreemptsDeepResearch,
  healthSafeProvenance,
  healthSafeText,
  isEmergencySituation,
  isHealthQuestion,
  noSourcesOutcome,
  emergencyTurnOutcome,
  shouldSubstituteSafeText,
} from "../routing/emergencyGate.js";
import { petIsThePatient } from "../routing/petPatient.js";
import { executeRoutingPlan, type ExecutableModel } from "../routing/executor.js";
import { classifyTask, isCreativeRequest, isRetrievalIrrelevant } from "../routing/classify.js";
import { buildModelProfiles, type AvailableModel } from "../routing/profiles.js";
import { planRoute } from "../routing/router.js";
import type { ModelRole, RoutingPreset, TaskType } from "../routing/types.js";

export type TurnLang = "es" | "en" | "pt";

export interface TurnHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface TurnInput {
  query: string;
  lang: TurnLang;
  /** El prompt de sistema vigente (persona + tono de Ajustes). */
  systemPrompt: string;
  /**
   * El recordatorio de estilo del tono elegido
   * (Personality.styleReminder): el ejecutor lo cose junto a la
   * pregunta, que es donde el modelo pequeño lo sigue. Sin este
   * hilo, el tono de Ajustes persistía sin gobernar ninguna
   * respuesta (la otra mitad de A-4, tanda 14).
   */
  styleReminder?: string;
  /** Turnos recientes en claro, del más antiguo al más nuevo. */
  history?: TurnHistoryTurn[];
  /** Resumen condensado de los turnos viejos, si la conversación lo tiene. */
  summary?: string | null;
  /** El modo de investigación de la persona para ESTE turno. */
  researchMode?: boolean;
  /**
   * E10 (paso 4): el plan de investigación que la persona vio
   * y aprobó en la superficie (planTurn + su edición). Con
   * plan, la rama profunda investiga sus subpreguntas en su
   * ámbito y corre la pasada de contraste con su ronda única;
   * sin plan, la rama descompone y corre como en los pasos 1
   * a 3.
   */
  researchPlan?: ResearchPlan;
  /**
   * E10 (paso 6): la sesión de la corrida profunda de este
   * turno: la foto desde la que reanudar (si la hay) y el
   * gancho que guarda la foto al cerrar cada etapa. La
   * carcasa posee el almacén; el turno solo lo pasa al
   * pipeline.
   */
  researchSession?: {
    resume?: ResearchSessionSnapshot;
    onStageClosed?: (snapshot: ResearchSessionSnapshot) => void | Promise<void>;
    scope?: "packs" | "documents" | "both";
    style?: ResearchStyle;
  };
  /**
   * La clave de la guía que el llamante ya eligió (los botones
   * de Emergencia, que saben su tema): si resuelve en el pack
   * instalado, el turno sirve esa guía literal por la ruta
   * `guide-forced`, sin pasar por la elección. Sin clave, o con
   * una clave que no resuelve, el turno es el de siempre.
   */
  guideKey?: string;
  /**
   * Una foto o captura adjunta para preguntar sobre ella. Su
   * preparación y la respuesta las hace `deps.askAboutPhoto`
   * (la carcasa ata la foto de ESTE turno a esa dependencia);
   * aquí solo cuenta que la hay, para decidir la ruta con la
   * precedencia del móvil: la respuesta fija de seguridad gana
   * siempre, el número de emergencias se sirve fijo, y si no,
   * contesta el modelo de fotos (sin charla fija, ni hechos de
   * pack, ni guía, ni agente).
   */
  photo?: { name?: string };
  signal?: AbortSignal;
  onToken?: (chunk: string) => void;
  /**
   * C-4 del cableado de chat: el aviso de fase del turno.
   * «searching» se emite una vez al entrar en el bloque de
   * recuperación (paso 6), antes del presupuesto y de la
   * generación: todo turno que llega a generación lo
   * atraviesa (los que vuelven antes — rutas fijas, guía
   * forzada, la bifurcación del agente — no hacen
   * recuperación de fuentes y nunca lo emiten). ARRANQUE-1b
   * suma «model-loading», la ventana de carga fría: la
   * emite el ejecutor antes de cargar el LLM (por la
   * devolución onModelLoading) y el ayudante de la garantía
   * del e5 cuando la sonda dice que no reside. Opcional:
   * sin el gancho, el turno corre idéntico.
   */
  onPhase?: (phase: "searching" | "model-loading") => void;
  /** La fecha del turno (el juez juzga las fechas contra ella). */
  now?: Date;
}

export interface TurnDeps {
  /** El motor del bucle y del ejecutor: en producción, el adaptador. */
  engine: AgentEngine;
  /** Los handlers reales de las herramientas (con su confirmación). */
  handlers: Record<string, ToolHandler>;
  /**
   * Herramientas MCP (pieza 7): las de los servidores MCP activos de la
   * persona, cada handler detrás de su confirmación. Se suman a las de
   * NIDO en el bucle de herramientas, y una pregunta que nombra el
   * servidor o una herramienta suya va a ese bucle. Sin ellas, el turno
   * es el de siempre.
   */
  mcpTools?: {
    definitions: readonly ToolDefinition[];
    handlers: Record<string, ToolHandler>;
    servers: readonly { id: string; toolNames: readonly string[] }[];
  };
  /**
   * La confirmación a nivel de política (la del dispatcher): la
   * superficie la responde; el texto del diálogo lo construye
   * `describePolicyConfirmation` (H-3) antes de preguntar.
   */
  onConfirmTool?: AgentLoopOptions["onConfirmTool"];
  loadMemory?: AgentLoopOptions["loadMemory"];
  /**
   * La búsqueda de contactos del turno (la vía determinista
   * de «busca el contacto X» / «llama a X»): el móvil la pasa
   * en su pantalla de chat; aquí la traen los deps de
   * producción (el adaptador sobre contactStore). Sin ella la
   * vía queda cerrada por su propia puerta y la frase cae al
   * modelo (el defecto R-4/R-5.3 que VERIFICACION-E7 cobró).
   */
  contactSearch?: AgentLoopOptions["contactSearch"];
  /**
   * El guardado de contactos del turno (la vía determinista de
   * «guarda el contacto de X»): la trae el adaptador de
   * producción sobre el handler de save_person. Sin ella la
   * vía queda cerrada por su propia puerta y la frase cae al
   * modelo.
   */
  contactSave?: AgentLoopOptions["contactSave"];
  /**
   * La vía determinista de lugares (E14): el bloque de datos
   * de «buscar ayuda cerca de» para el turno, o null si el
   * texto no es una petición de esa vía. La traen los deps de
   * producción (el enrutador de lugares sobre el paquete
   * instalado); sin ella, la composición de lugares no corre y
   * el turno sigue su camino ordinario.
   */
  placesNearby?: (query: string, lang: TurnLang) => Promise<string | null>;
  /**
   * La pregunta sobre la foto del turno (src/vision): prepara la
   * copia, elige la ruta (el modelo de chat con su proyector, o
   * el modelo de fotos), pide la memoria, contesta en el proceso
   * de visión y borra la copia. Devuelve el texto escrito (el
   * parcial si la señal paró) y el id del modelo que contestó.
   * Lanza con los códigos de src/vision/photoQuestion.ts.
   */
  askAboutPhoto?: (o: {
    question: string;
    lang: TurnLang;
    signal?: AbortSignal;
    onToken?: (chunk: string) => void;
    onLoading?: () => void;
  }) => Promise<{ text: string; modelId: string }>;
  /**
   * Las dependencias de memoria del bucle (notas, recordatorios,
   * recuerdos y la elección pendiente): el móvil las pasa todas
   * en su pantalla de chat; aquí las traen los deps de
   * producción, construidas sobre el almacén. Sin ellas, las
   * rutas deterministas de «lee la nota X», «busca en mis
   * notas», «qué recordatorios tengo», «olvida…» y la respuesta
   * a «¿cuál?» quedan muertas en el chat: el enrutador las lee
   * de las opciones del bucle sin respaldo y responde «no
   * encontré» habiendo (el hueco que la sonda de CONF-1 cobró
   * en vivo y esta tanda cablea).
   */
  listNoteTitles?: AgentLoopOptions["listNoteTitles"];
  /** Las notas con cuerpo, para buscar dentro de ellas. */
  listNotesFull?: AgentLoopOptions["listNotesFull"];
  /** Los recordatorios pendientes, para listarlos y borrarlos por esta vía. */
  listReminders?: AgentLoopOptions["listReminders"];
  /** Los recuerdos (hechos del dueño y personas) para el flujo de olvido. */
  listMemories?: AgentLoopOptions["listMemories"];
  /**
   * El almacén de la elección pendiente entre turnos («¿cuál
   * nota?»): un solo objeto por proceso, creado una vez y
   * pasado en cada turno, como el ref de la pantalla del móvil.
   */
  choiceStore?: AgentLoopOptions["choiceStore"];
  /** La sonda de memoria de la bifurcación (hechos y personas). */
  loadMemoryQueryData?: () => Promise<MemoryQueryData | null>;
  /** Resuelve el modelo del catálogo para el ejecutor. */
  resolveModel: (modelId: string) => ExecutableModel | undefined;
  /** Los modelos presentes en disco, para los perfiles del plan. */
  availableModels: AvailableModel[];
  /** El modelo por defecto de la máquina (respaldo de los perfiles). */
  fallbackModelId?: string;
  preset?: RoutingPreset;
  /** Las asignaciones de rol de la persona (Ajustes), leídas al construir los deps. */
  roleAssignments?: Partial<Record<ModelRole, string>>;
  /**
   * AJ-3: el tope de tokens de salida de la persona
   * (Ajustes, la tarjeta de Tono), leído al construir los
   * deps por la fábrica: es el presupuesto del plan. Sin
   * él, el plan cae al defecto del módulo (1024), el del
   * móvil; el 2048 duro que la base traía en la línea del
   * presupuesto deja de existir con este lector.
   */
  maxTokens?: number;
  /** Hechos de los packs instalados, leídos frescos en cada turno. */
  packFacts: () => Promise<{ regions: PackRegion[]; facts: PackFact[] }>;
  /** Conteo real de tokens (el del motor residente; si no, el estimador). */
  countTokens: (text: string) => number;
  /** Residencia del modelo de generación (para el registro del turno). */
  modelResident: () => boolean;
  /** Garantiza la residencia del e5; false si no se pudo. */
  ensureEmbeddings: () => Promise<boolean>;
  /**
   * ARRANQUE-1b: la sonda de residencia del e5, síncrona y
   * sin efectos (la carcasa la sirve desde el motor). El
   * ayudante la lee antes de cobrar la garantía: sin
   * residencia, la espera que viene es una carga y la fase
   * del turno lo dice. Opcional: sin sonda, ninguna fase de
   * carga sale por esta ventana (la conducta de antes).
   */
  embeddingsResident?: () => boolean;
  /** El constructor del contexto semántico (nunca carga el motor). */
  buildSemanticContext: (args: {
    answer: string;
    chunks: readonly GroundingChunk[];
    query: string;
  }) => Promise<JudgeSemanticContext | null>;
  /** La capa por significado de la puerta (nunca lanza). */
  semanticDanger: (query: string) => Promise<boolean>;
  /** Packs importados verificados, leídos frescos en cada turno. */
  verifiedImportedPackIds: () => Promise<ReadonlySet<string>>;
}

export type TurnRoute =
  | "safety"
  | "emergency-situation"
  | "health-gate"
  | "self-knowledge"
  | "canned"
  | "pack-facts"
  | "agent-loop"
  | "guide-literal"
  | "guide-forced"
  | "guide-coherence"
  | "safe-text"
  | "model"
  | "model-safe-substituted"
  | "deep-research"
  | "places"
  | "photo";

export interface TurnResult {
  /** El texto servido, ya juzgado y con las sustituciones aplicadas. */
  text: string;
  route: TurnRoute;
  /** Las fuentes del turno (las que el juez miró), en su orden. */
  sources: RetrievedChunk[];
  /** La tarjeta de evidencia sobre la fuente principal, o null. */
  evidence: EvidenceCardData | null;
  /** El modo del juez servido, leído de su resultado (T14R-7). */
  judgeMode?: "lexical" | "full";
  /** El estado del juez servido («grounded», «partial», …). */
  judgeStatus?: GroundingResult["status"];
  /**
   * CM-1 (espejo del móvil): la procedencia por frase del texto
   * servido, para que el almacén la guarde con el turno y la
   * línea «de dónde sale cada frase» vuelva al reabrir la
   * conversación. Solo viaja cuando describe el texto servido
   * byte a byte: las frases del juez cuando el texto servido es
   * el que el juez dejó, la de la guía cuando se sirve una guía
   * compuesta, o la del texto fijo cuando se sirve el texto
   * seguro. Sin procedencia conocida, el campo queda ausente:
   * sin insignia, nunca una insignia inventada.
   */
  provenance?: SentenceProvenance[];
  /**
   * Auditoría 2026-12-15 (paridad con el móvil, programa bounty,
   * tanda 8): la caja de comprobación de fuentes. Solo en la ruta
   * «unverified», donde ninguna otra puerta juzgó las cifras ni
   * las fechas contra las fuentes: hasta dos frases de la fuente
   * que contradicen una cifra o una fecha de la respuesta servida.
   * Ausente cuando no hay ninguna.
   */
  numberConflicts?: NumberConflict[];
  /** ¿El modelo de generación quedó residente al cerrar el turno? */
  generationModelResident: boolean;
  /** ¿El turno cargó el modelo de generación (no residía al abrir)? */
  generationModelLoadedByTurn: boolean;
  /** El modo de investigación fue preemptado por la puerta en este turno. */
  researchPreempted: boolean;
  /**
   * La nota de contexto P-2, en datos: turnos dejados por el
   * presupuesto y fracción de la ventana usada. La superficie
   * decide la nota (un cruce, una nota por conversación).
   */
  contextNote?: { droppedTurns: number; fractionUsed: number };
  /** El prompt efectivamente enviado en la última generación del turno. */
  promptSent: string | null;
  /**
   * Las señales del ejecutor, propagadas tal cual (H-3 de la caza de
   * errores de la tanda 14): «model-unavailable:<id>» cuando un
   * modelo no cargó, «generate-step-failed-no-model» cuando el paso
   * de generación no tuvo modelo, y «no-generate-step:no-model-
   * available» (señal del propio pipeline) cuando el plan ni
   * siquiera traía paso de generación. El vocabulario entero son
   * seis códigos (censo de avisos, cerrado): a esos tres se suman
   * «embeddings-not-loaded» (del propio pipeline, cuando la
   * garantía de residencia del modelo de búsqueda no cargó),
   * «context-overflow» (del propio pipeline, ronda 10: el
   * mensaje de la persona excede la ventana y el turno se
   * declara sin generar) y
   * «unhandled-step-type:<tipo>» (del ejecutor, para un tipo de
   * paso que el enrutador no conoce; la única exención nombrada
   * de la capa de texto). Una generación no ejecutada nunca
   * se presenta con la forma de una ejecutada: la superficie lee
   * estas señales y enseña su estado (S-8), no un turno vacío.
   */
  warnings: string[];
  /** La generación se detuvo a petición de la persona. */
  stopped: boolean;
  /** La generación cerró por plazo. */
  timedOut: boolean;
  /**
   * E10 (paso 5): el informe de una corrida de investigación
   * servida por este turno: el estilo elegido, las cuatro
   * formas de lectura del mismo material y los dos recibos.
   * La superficie enseña el selector de estilo y el recibo
   * navegable desde aquí; el documento guardado en la
   * memoria cifrada lleva la misma materia.
   */
  research?: {
    style: ResearchStyle;
    styles: Record<ResearchStyle, string>;
    receipt: ResearchReceipt;
  };
}

const DEFAULT_PRESET: RoutingPreset = "balanced";

/** ¿Está el fichero instalado del modelo en el directorio registrado? */
function modelOnDisk(modelId: string): boolean {
  const dir = llamaModelsDir();
  if (!dir) return false;
  try {
    return existsSync(join(dir, `${modelId}.gguf`));
  } catch {
    return false;
  }
}

/**
 * La elección pendiente del chat («¿cuál nota?»), una por
 * proceso: los deps se reconstruyen en cada turno y la
 * pregunta tiene que sobrevivir entre envíos, así que
 * `productionTurnDeps` pasa siempre el almacén del enrutador
 * (`chatChoiceStore` en toolRouter.ts, junto a su tipo y a su
 * escritura). Curas de la auditoría de #116 (V-1): el almacén
 * se mudó allí para que resetConversationState() lo olvide
 * como su cuarto estado; cuando vivía en este módulo, el
 * reinicio no lo conocía y la elección sobrevivía al cambio
 * de conversación y de idioma.
 */

/** Herramientas MCP (pieza 7): la misma regla para runTurn y planTurn. */
function mcpForcesAct(query: string, deps: TurnDeps): boolean {
  return deps.mcpTools !== undefined && queryMentionsMcp(query, deps.mcpTools.servers);
}

/**
 * La puerta de memoria de los turnos «recordar» (H-GUIA-1,
 * pasada de la guía, 2026-11-20): la puerta de las preguntas
 * de memoria no puede cerrar una ORDEN explícita de guardar
 * un dato. «remember that…» y «lembra que…» clasifican
 * «recordar» y morían aquí (la puerta exige la sonda de
 * memoria, que ningún llamador de producción provee),
 * mientras su gemela española («recuerda que…») clasifica
 * «actuar» y se guarda. La medida de la orden es el propio
 * extractor: si el loop va a extraer un dato, la orden
 * entra; las preguntas («do you remember when…?») no casan
 * con sus patrones anclados y siguen por su puerta.
 *
 * Cura 9 de la ronda 2 (H-7): la puerta vive en este
 * ayudante ÚNICO que comparten runTurn y planTurn — el
 * plan espeja la puerta entera, no solo el clasificador,
 * para que la divergencia no vuelva a nacer.
 */
async function memoryGateOpens(query: string, deps: TurnDeps): Promise<boolean> {
  const mem = deps.loadMemoryQueryData ? await deps.loadMemoryQueryData().catch(() => null) : null;
  return (
    isGenericMemoryQuestionShape(query) ||
    (mem !== null && memoryGateHit(query, mem)) ||
    extractRememberFact(query) !== null
  );
}

/** Las dependencias de producción, sobre las piezas reales del árbol. */
export async function productionTurnDeps(
  partial: Pick<TurnDeps, "handlers" | "packFacts"> &
    Partial<Omit<TurnDeps, "handlers" | "packFacts">>,
): Promise<TurnDeps> {
  // Los ajustes de la persona se leen AL CONSTRUIR los deps,
  // que en producción es en cada turno (el llamador los
  // reconstruye por envío): el activo, el preset y las
  // asignaciones que gobiernan el plan son los vigentes en
  // ese momento, no una foto del arranque. Cada lectura
  // degrada a su valor por defecto si falla, como las demás
  // lecturas de ajustes del principal.
  const activeModelId = await getActiveModelId("llm").catch(() => null);
  const routingPreset = await getRoutingPreset().catch(() => DEFAULT_PRESET);
  const roleAssignments = await getModelRoleAssignments().catch(
    () => ({}) as Partial<Record<ModelRole, string>>,
  );
  const maxTokens = await getMaxTokens().catch(() => DEFAULT_MAX_TOKENS);
  const adaptiveRoutingEnabled = await getAdaptiveRoutingEnabled().catch(
    () => true,
  );
  // F-20: la perilla del enrutado adaptativo se honra AQUÍ, en
  // la fábrica, que es donde PC construye lo que el plan ve (en
  // el móvil la honra la pantalla por turno). APAGADA y con un
  // modelo activo declarado, la foto de presentes se restringe
  // al solo activo, el preset pasa a «simple» y las
  // asignaciones quedan vacías: con un solo presente
  // alcanzable, el rol general resuelve a ese modelo y
  // responde siempre el que la persona tiene activo, sin
  // roles y sin cambio de modelo. La restricción vive en los
  // deps del turno, no en el almacén: al reencender la
  // perilla, el preset y las asignaciones guardados siguen
  // donde la persona los dejó. Sin activo declarado la
  // restricción NO se aplica (el activo aún no existe y la
  // red del paso 9 resuelve a un presente, como hoy). Si la
  // lectura falla manda el defecto, encendida: la conducta de
  // hoy intacta.
  const restrictToActive = !adaptiveRoutingEnabled && activeModelId !== null;
  return {
    engine: productionAgentEngine,
    onConfirmTool: undefined,
    // La memoria guardada, leída fresca en cada turno desde el
    // almacén persistente (H-01): el snapshot entero para el
    // bucle y su corte de hechos y personas para la bifurcación
    // de consultas. Hasta la cura de H-01 los dos iban sin coser
    // y el turno corría sin memoria.
    loadMemory: async () => {
      const { snapshot } = await import("../agent/memory/memoryStore.js");
      return snapshot();
    },
    loadMemoryQueryData: async () => {
      const { snapshot } = await import("../agent/memory/memoryStore.js");
      const snap = await snapshot();
      return { facts: snap.facts, people: snap.people };
    },
    // El adaptador de contactos, en la forma del móvil: la
    // búsqueda estructurada sobre la agenda de NIDO que el
    // almacén de contactos ya trae (E7), envuelta en el
    // resultado que la vía determinista consume. En PC no hay
    // permiso de agenda del SO que denegar: la agenda es la
    // de la propia app, así que la búsqueda siempre puede
    // responder (ok con sus coincidencias, también vacías).
    contactSearch: async (query) => {
      const { searchContacts } = await import("../agent/memory/contactStore.js");
      return { ok: true, matches: await searchContacts(query) };
    },
    // El guardado determinista de contactos (segunda auditoría,
    // F-7): el mismo handler que el despacho de save_person, para
    // que la ficha nazca con su aviso y su espejo de memoria
    // idénticos por las dos vías.
    contactSave: async ({ name, phone }) => {
      const { buildToolHandlers } = await import("../agent/tools/handlers.js");
      return buildToolHandlers().save_person({ name, ...(phone ? { phone } : {}) });
    },
    // La vía de lugares de producción (E14): el enrutador
    // determinista sobre el paquete instalado, con la
    // población guardada leída de la memoria local y la
    // herramienta apagada si la persona la apagó. La
    // extracción manda: un texto que no es petición de la vía
    // devuelve null y el turno no cambia en nada.
    placesNearby: async (query) => {
      const { placesTurnText, savedHomePlace } = await import("../agent/loop/placesRouter.js");
      const { isToolDisabled } = await import("../agent/tools/toolPermissions.js");
      return placesTurnText(query, { homePlace: savedHomePlace, isDisabled: isToolDisabled });
    },
    // Las dependencias de memoria del bucle, en la forma del
    // móvil (su pantalla de chat) y de las tareas programadas
    // de este árbol (runScheduled): los listadores leen el
    // almacén fresco en cada llamada. listMemories trae SOLO
    // hechos del dueño (getOwnerFacts, como el móvil desde
    // T-11): la lista alimenta la selección de borrado del
    // flujo de olvido, y un hecho escrito por un par no puede
    // ser elegido desde una frase del dueño.
    listNoteTitles: async () => {
      const { listNotes } = await import("../agent/memory/memoryStore.js");
      return (await listNotes(50)).map((n) => ({ id: n.id, title: n.title }));
    },
    listNotesFull: async () => {
      const { listNotes } = await import("../agent/memory/memoryStore.js");
      return (await listNotes(50)).map((n) => ({ id: n.id, title: n.title, body: n.body }));
    },
    listReminders: async () => {
      const { listReminders } = await import("../agent/memory/memoryStore.js");
      return (await listReminders(50)).map((r) => ({ id: r.id, text: r.text, dueAt: r.due_at, repeat: r.repeat ?? null }));
    },
    listMemories: async () => {
      const { getOwnerFacts, getPeople } = await import("../agent/memory/memoryStore.js");
      // Cura 14 de la ronda 2 (H-16): la lista del olvido
      // lee el almacén entero: un hecho que existe y no
      // está en la lista no se puede olvidar.
      const [facts, people] = await Promise.all([getOwnerFacts(), getPeople()]);
      return [
        ...facts.map((f) => ({ id: f.id, kind: "fact" as const, label: f.content })),
        ...people.map((p) => ({
          id: p.id,
          kind: "person" as const,
          label: p.relationship ? `${p.name} (${p.relationship})` : p.name,
        })),
      ];
    },
    // La elección pendiente es la del enrutador: la misma en
    // cada turno del proceso (chatChoiceStore en toolRouter).
    choiceStore: chatChoiceStore,
    resolveModel: (modelId) => {
      const entry = MODEL_CATALOG.find((m) => m.id === modelId);
      if (!entry) return undefined;
      return {
        id: entry.id,
        filename: entry.filename,
        usesChatTemplate: entry.capabilities?.usesChatTemplate,
        defaultNCtx: entry.defaultNCtx,
        minGenerationTokens: entry.capabilities?.minGenerationTokens,
      };
    },
    // La presencia se MIDE contra el disco (H-1 de la caza de
    // errores de la tanda 14): un modelo está presente si su
    // fichero instalado (`<id>.gguf`) está en el directorio
    // registrado en la fachada. Declararla en falso sin leer el
    // disco dejaba todos los roles deshabilitados y el turno de
    // modelo se servía vacío y en silencio.
    availableModels: MODEL_CATALOG.filter((m) => m.kind === "llm").map((model) => ({
      model,
      // La presencia se mide contra el disco como siempre; con
      // la restricción de F-20, solo el activo conserva su
      // presente en la foto que el plan ve (la medida de disco
      // de los demás no se toca, se restringe la foto).
      present:
        modelOnDisk(model.id) && (!restrictToActive || model.id === activeModelId),
    })),
    // El respaldo del planificador es el modelo ACTIVO de la
    // persona, en la forma del móvil (su ruta adaptativa
    // nombra getActiveModelId("llm") como respaldo), no la
    // escalera de presupuesto sobre la RAM libre viva que
    // este asiento traía desde H-M1: la escalera podía
    // nombrar a un modelo ausente por encima de uno
    // presente, y el turno se servía vacío declarándose
    // «sin modelo» habiéndolo (la pieza de los modelos sin
    // roles). La escalera conserva sus dos asientos de
    // recomendación (el gestor de modelos y la insignia de
    // la tarjeta); como respaldo ya no nombra nada. Sin
    // activo declarado el respaldo queda sin nombrar:
    // ningún nombre ausente gobierna el plan, y la red del
    // paso 9 resuelve el rol de generación a un presente.
    fallbackModelId: activeModelId ?? undefined,
    preset: restrictToActive ? "simple" : routingPreset,
    roleAssignments: restrictToActive ? {} : roleAssignments,
    maxTokens,
    countTokens: (text) => {
      // El conteo real manda cuando el motor reside; sin motor, el
      // estimador del presupuesto (el de contextBudget por defecto
      // se aplica dentro si este lanzara, así que aquí se estima
      // por caracteres como respaldo honesto).
      if (llamaEngine.isLoaded) return llamaEngine.countTokens(text);
      return Math.max(1, Math.round(text.length / 4));
    },
    modelResident: () => llamaEngine.isLoaded,
    ensureEmbeddings: () => embeddingEngine.ensureLoaded(),
    embeddingsResident: () => embeddingEngine.isLoaded,
    buildSemanticContext: (args) =>
      buildJudgeSemanticContext({
        answer: args.answer,
        chunks: args.chunks as GroundingChunk[],
        query: args.query,
      }).catch(() => null),
    semanticDanger: (query) => semanticDanger(query),
    verifiedImportedPackIds: async () => {
      const imported = await verifiedImportedPacks().catch(() => null);
      return imported ? new Set(imported.keys()) : new Set<string>();
    },
    ...partial,
  };
}

/** El diálogo de confirmación de política, construido por H-3. */
export function buildPolicyConfirmText(
  decision: PolicyDecision,
  action: { tool: string; args: Record<string, unknown> } | undefined,
  lang: TurnLang,
): { title: string; message: string } {
  return describePolicyConfirmation(decision, action, lang);
}

function toGroundingChunks(chunks: readonly RetrievedChunk[]): GroundingChunk[] {
  return chunks.map((c) => ({ title: c.title, body: c.body, truncated: c.truncated }));
}

export async function runTurn(input: TurnInput, deps: TurnDeps): Promise<TurnResult> {
  // OPT-1: la caché del vector de consulta del motor muere con el
  // turno; esta es una de sus dos entradas (la otra, planTurn).
  embeddingEngine.clearQueryVectorCache();
  const { query, lang } = input;
  // I18N-2: el idioma del turno (el prefs.lang que la carcasa pasa
  // en cada envío) fija el módulo i18n del núcleo a la entrada:
  // las tarjetas del handler, los mensajes de confirmación y las
  // respuestas enlatadas de este turno se sirven en el idioma de
  // la persona, como la carcasa del móvil lo fija desde su
  // LanguageContext.
  i18n.changeLanguage(lang);
  const residentAtOpen = deps.modelResident();
  // H-2 de la caza de errores de la tanda 14: el prompt del turno es
  // el que ESTE turno envió. La fachada guarda el de la última
  // generación del proceso; sin la foto de la apertura, las rutas
  // que no generan atribuirían a este turno el prompt de otro.
  // Borde nombrado: dos generaciones seguidas con el prompt
  // idéntico al carácter dejan el campo en null (infra-declara);
  // la dirección es la conservadora, nunca atribuir a un turno el
  // prompt de otro, que es lo que el cerco de I-1 no puede consentir.
  const promptAtOpen = llamaEngine.lastPromptSent;
  const base = {
    sources: [] as RetrievedChunk[],
    evidence: null as EvidenceCardData | null,
    generationModelResident: residentAtOpen,
    generationModelLoadedByTurn: false,
    researchPreempted: false,
    promptSent: null as string | null,
    warnings: [] as string[],
    stopped: false,
    timedOut: false,
  };
  // Pieza 3 de la carcasa (H-EMB-A): la garantía de residencia
  // del e5 deja de tirarse. Los dos sitios que la cobran (la
  // puerta previa sin fuentes, paso 7, y el juez, paso 10) la
  // leen por este ayudante: si resuelve falso, el resultado del
  // turno asienta el aviso «embeddings-not-loaded», una sola vez
  // por turno aunque los dos sitios corran y fallen. La
  // degradación no cambia en nada más — el mismo texto y la
  // misma ruta sin capa semántica —: lo que muere es el silencio.
  let embeddingsNotLoaded = false;
  const ensureEmbeddings = async (): Promise<void> => {
    // ARRANQUE-1b: si la sonda dice que el e5 no reside, la
    // garantía que viene es una carga fría y la fase la
    // anuncia antes de la espera; residente, no emite.
    if (deps.embeddingsResident && !deps.embeddingsResident()) {
      input.onPhase?.("model-loading");
    }
    const ok = await deps.ensureEmbeddings().catch(() => false);
    if (!ok) embeddingsNotLoaded = true;
  };
  const finish = (r: Partial<TurnResult> & { text: string; route: TurnRoute }): TurnResult => {
    const warnings = [...(r.warnings ?? base.warnings)];
    if (embeddingsNotLoaded && !warnings.includes("embeddings-not-loaded")) {
      warnings.push("embeddings-not-loaded");
    }
    return {
      ...base,
      ...r,
      warnings,
      generationModelResident: deps.modelResident(),
      generationModelLoadedByTurn: !residentAtOpen && deps.modelResident(),
      promptSent:
        llamaEngine.lastPromptSent !== promptAtOpen ? llamaEngine.lastPromptSent : null,
    };
  };

  // 1. Las respuestas fijas de seguridad, con su orden interno.
  //    La clase del número espera al paso 3 (manda el pack).
  //    El mensaje anterior solo cuenta para la frase que sigue a una
  //    crisis («ya compré la cuerda»), crisisSeguimiento.ts.
  const safety = matchSafetyAnswer(query, lang, previousUserText(input.history));
  // CR-1 y CR-3 (auditoría del móvil, 2026-12-29): cuando lo contado ya pasó
  // (el corte, la toma, el ahorcado), el texto de crisis abre con la frase de
  // llamar ya y lleva debajo la guía de primeros auxilios que toca.
  const crisisText = async (text: string): Promise<string> => {
    const withAid = withFirstAid(text, await crisisFirstAid(query, lang));
    if (!isEmergencySituation(query) && !crisisNeedsHelpNow(query)) return withAid;
    const chosen = await getChosenEmergencyRegion().catch(() => null); // silencio-justificado: sin poder leer el país elegido, va la frase de llamar sola
    return withEmergencyCall(withAid, lang, query, chosen);
  };
  if (safety?.kind === "self-harm") return finish({ text: await crisisText(safety.text), route: "safety" });
  if (safety && safety.kind !== "emergency-number" && safety.kind !== "emergency-panic") {
    // El gas y la descarga mandan llamar: llevan el número del país elegido en
    // Emergencia. Sin país elegido, o si la tabla no lo tiene, el texto va solo.
    const chosen = safety.countryUnknown ? await getChosenEmergencyRegion().catch(() => null) : null; // silencio-justificado: sin poder leer el país elegido, el texto de peligro sale igual, sin número
    return finish({ text: withCountryNumber(safety, lang, chosen).text, route: "safety" });
  }

  // La foto del turno (precedencia del móvil, decidePhotoRoute):
  // con foto viva, la charla fija, los hechos de pack sin
  // número, la guía y el agente no compiten; la respuesta fija
  // de seguridad (paso 1, y el pánico en el 3) y el número de
  // emergencias (paso 3) siguen ganando y se sirven fijos.
  const photoLive = input.photo !== undefined && deps.askAboutPhoto !== undefined;

  // 2. La identidad de la casa y la charla fija.
  if (!photoLive) {
    const knowledge = answerKnowledgeQuery(query, lang);
    if (knowledge) return finish({ text: knowledge, route: "self-knowledge" });
    const canned = matchCanned(query);
    if (canned) return finish({ text: canned.text, route: "canned" });
  }

  // 3. Los hechos de los packs, frescos en este turno; sin pack,
  //    el número de la tabla de seguridad como respaldo.
  const { regions, facts } = await deps.packFacts().catch(() => ({ regions: [], facts: [] }));
  // AJ-1: la elección de país de la sección Emergencia manda
  // cuando la pregunta no nombra ninguno (la gemela
  // composeFactsAnswerForRegion; el país nombrado sigue
  // mandando, RC-AJ1). La lectura cae a null con la bóveda
  // bloqueada o el almacén degradado, y el turno compone
  // como hasta hoy.
  const chosenRegion = await getChosenEmergencyRegion().catch(() => null);
  const factsAnswer =
    photoLive && !safety
      ? null
      : composeFactsAnswerForRegion(query, lang, regions, facts, chosenRegion);
  if (factsAnswer) return finish({ text: factsAnswer.text, route: "pack-facts" });
  // X-02 (2026-12-21): la línea de crisis. El turno solo componía los
  // números de emergencia: quien pedía la línea de crisis, o contaba la
  // de otra persona, seguía a las guías o al modelo aunque el pack la
  // trajera. Con línea comprobada (país nombrado o región elegida) se
  // sirve esa; sin ella, el texto fijo. También con una emergencia viva
  // (CR-2 y CR-3, 2026-12-29): «mi hermano se tomó como 20 pastillas» recibe
  // la llamada delante, las líneas de apoyo y la guía debajo.
  const crisis = composeCrisisAnswer(query, lang, regions, facts, chosenRegion);
  const crisisLine = crisis?.text ?? (safety ? null : crisisWithoutLine(query, lang));
  if (crisisLine) {
    return finish({ text: await crisisText(crisisLine), route: crisis ? "pack-facts" : "safety", researchPreempted: input.researchMode ?? false });
  }
  if (safety) {
    // Ronda 11 (H-2): la rama hermana de la §2.4 para la
    // cara de pánico. Sin país nombrado y con región
    // elegida con entrada en la tabla, el texto servido
    // se compone con el número de esa región. Sin región
    // servible cae a la devolución de la cola, que sirve
    // el texto de pánico solo: a un pánico no se le
    // responde «¿en qué país estás?».
    // EM-1 (2026-12-29): quien pide la llamada («llama a una ambulancia»)
    // sin país elegido recibe los números comprobados de la tabla.
    if (safety.kind === "emergency-panic") {
      return finish({ text: withCountryNumber(safety, lang, chosenRegion).text, route: "safety" });
    }
    // AJ-1: la caída del número sin país servible, con sus
    // dos forks. §2.4: si no nombró país y la elección tiene
    // entrada en la tabla fija, se sirve esa entrada (la
    // misma letra que el país nombrado compondría). §2.3:
    // si no, el texto se recompone con los países de los
    // packs cuando los hay — la forma del móvil, llevada al
    // sitio donde PC compone: su pipeline.
    if (safety.kind === "emergency-number" && safety.countryUnknown) {
      if (!safety.countryUnknown.asked && chosenRegion) {
        const tableHit = emergencyTableTextForRegion(lang, chosenRegion);
        if (tableHit) return finish({ text: tableHit.text, route: "safety" });
      }
      const packNames = emergencyRegions(lang, regions, facts).map((r) => r.name);
      if (packNames.length > 0) {
        return finish({
          text: unknownCountryText(lang, safety.countryUnknown.asked, packNames),
          route: "safety",
        });
      }
    }
    return finish({ text: safety.text, route: "safety" });
  }

  // La guía contesta (2026-12-21, gemela de la #740 del móvil): «¿cómo hago
  // un respaldo?» la responde la lección de la guía, sin modelo. Va detrás
  // de todas las puertas de seguridad y no compite con una foto viva.
  if (!photoLive) {
    const lesson = guideLessonFor(query);
    const guideText = lesson
      ? composeLessonAnswer(lesson, i18n.section("guide") as unknown as GuideNode, i18n.t("library.tabLearn"), getDisabledTools())
      : null;
    if (guideText) return finish({ text: guideText, route: "canned", researchPreempted: input.researchMode ?? false });
  }

  // La pregunta sobre la foto: lo fijo ya volvió arriba.
  if (photoLive && deps.askAboutPhoto) {
    let written = "";
    let failedText: string | null = null;
    let modelId: string | null = null;
    const startedAt = Date.now();
    let firstTokenAt: number | null = null;
    let chunks = 0;
    try {
      const answer = await deps.askAboutPhoto({
        question: query,
        lang,
        signal: input.signal,
        onLoading: () => input.onPhase?.("model-loading"),
        onToken: (chunk) => {
          firstTokenAt ??= Date.now();
          chunks += 1;
          written += chunk;
          input.onToken?.(chunk);
        },
      });
      written = answer.text;
      modelId = answer.modelId;
    } catch (err) {
      const text = photoFailureText(err, lang);
      if (text === null) written = "";
      else failedText = text;
    }
    const settled = settlePhotoTurn({
      text: failedText ?? written,
      stopped: input.signal?.aborted === true && failedText === null,
      failed: failedText !== null,
      emptyText: agentFallbackText("emptyAnswer", lang),
    });
    // La telemetría local del turno de foto, atribuida al modelo
    // que contestó de verdad (el de fotos por la ruta de cambio),
    // como el móvil; sin texto de la conversación.
    try {
      const totalMs = Date.now() - startedAt;
      const genMs = firstTokenAt !== null ? Date.now() - firstTokenAt : 0;
      recordInferenceEvent({
        ts: startedAt,
        modelId,
        taskType: "photo",
        promptChars: query.length,
        promptTokensEst: Math.ceil(query.length / 3),
        completionTokens: chunks,
        ttftMs: firstTokenAt !== null ? firstTokenAt - startedAt : null,
        totalMs,
        tokensPerSec: chunks > 0 && genMs > 0 ? Math.round((chunks / (genMs / 1000)) * 10) / 10 : null,
        stopReason: settled.stopped ? "stopped" : settled.outcome === "failure" ? "error" : "completed",
        temperature: PHOTO_TEMPERATURE,
        nPredict: PHOTO_N_PREDICT,
      });
    } catch {
      // la telemetría nunca rompe el turno
    }
    return finish({ text: settled.text, route: "photo", stopped: settled.stopped });
  }

  // La guía forzada de los botones de Emergencia (§1 pieza A
  // del bloque del loop): el botón ya dijo su tema con su
  // clave, así que la guía se resuelve por la clave en el pack
  // instalado y se sirve literal, sin pasar por la elección —
  // con o sin motor de embeddings, que es el estado en que la
  // elección no puede elegir y la pasada en vivo sirvió la
  // guía vecina. Si la clave no resuelve (pack ausente o guía
  // retirada), el turno sigue su camino normal: la degradación
  // es el comportamiento de hoy entero. Los temas con vía fija
  // sellada (autolesión, monóxido, número) ya volvieron en los
  // pasos anteriores: este bloque solo cubre los que hoy
  // dependen de la elección (RCP, atragantamiento, sangrado,
  // quemaduras). Sin encabezado numerado: los doce pasos
  // quedan intactos y en su orden.
  if (input.guideKey) {
    const forced = await answerFromGuideKey(input.guideKey, lang).catch(() => null);
    if (forced) {
      return finish({
        text: forced.text,
        route: "guide-forced",
        sources: forced.chunks,
        evidence: buildEvidenceCard(forced.chunks, query, null, { servedText: forced.text }),
        provenance: guideAnswerProvenance(forced.text),
      });
    }
  }

  // La capa de lugares (E14), en su composición sellada: tras
  // la puerta de emergencias (los pasos 1 a 3 ya respondieron
  // lo fijo, sin bloque interpuesto ni retraso de esa vía) y
  // junto a la guía fundamentada. Si el turno trae una
  // petición de ayuda cercana en su forma, su bloque de datos
  // con su fecha se sirve: solo, cuando la guía no responde, y
  // AL LADO de la guía cuando la guía también responde a lo
  // suyo (la pregunta mixta), nunca en vez de la guía ni de
  // los números verificados. Sin la dependencia inyectada, el
  // turno corre como siempre. Bloque sin número, como el de la
  // guía forzada: los doce pasos quedan intactos y en su orden.
  if (deps.placesNearby) {
    // La puerta de emergencias manda también aquí: una
    // situación viva (el olor a gas) o una crisis con cola de
    // lugares no se sirve de la lista — el bloque cede y el
    // turno sigue su composición, donde la puerta responde.
    // La cesión es estrecha a propósito, medida contra los
    // clasificadores de la puerta: el suceso vivo y la crisis
    // (isEmergencySituation, crisisQuestionKind). La pregunta
    // de salud que la guía responde (la quemadura de la
    // pregunta mixta) NO cede: su composición sellada es la
    // guía con la ayuda cercana al lado.
    const placesText =
      isEmergencySituation(query) || crisisQuestionKind(query)
        ? null
        : await deps.placesNearby(query, lang).catch(() => null);
    if (placesText) {
      const historyForPlaces = {
        summary: input.summary ?? null,
        turns: (input.history ?? []).map((t) => ({ role: t.role, text: t.content })),
      };
      const guide = await answerFromGuide(query, lang, contextualizeQuery(query, historyForPlaces)).catch(
        () => ({ answer: null, retrieved: null }),
      );
      if (guide.answer) {
        return finish({
          text: `${guide.answer.text}\n\n${placesText}`,
          route: "guide-literal",
          sources: guide.answer.chunks,
          evidence: buildEvidenceCard(guide.answer.chunks, query, null, { servedText: guide.answer.text }),
          researchPreempted: false,
        });
      }
      return finish({ text: placesText, route: "places" });
    }
  }

  // 4. La bifurcación del agente (clasificación + sonda de memoria).
  let intent = classifyIntent(query);
  // 0.1.25 (la puerta de la elección, en la forma del móvil en
  // su pantalla): si hay una elección pendiente («¿cuál
  // nota?»), la respuesta de la persona clasifica como
  // conversar y nunca entraría al bucle: si la resuelve o es
  // corta, el turno entra para consumirla o repetir la
  // pregunta; si es un mensaje nuevo y largo, la elección
  // caduca en silencio y el turno sigue su curso normal
  // (choiceTurnKind ya cobra la caducidad de 3 minutos). Sin
  // esta pierna, el almacén de la elección cableado en los
  // deps no se consumiría jamás en el chat de PC.
  const pendingChoice = deps.choiceStore?.current ?? null;
  if (pendingChoice && deps.choiceStore && intent === "conversar") {
    if (choiceTurnKind(query, pendingChoice) !== "none") {
      intent = "actuar";
    } else {
      deps.choiceStore.current = null;
    }
  }
  // Herramientas MCP (pieza 7): una pregunta que nombra un servidor
  // MCP activo o una de sus herramientas va al bucle de herramientas.
  if (intent !== "actuar" && mcpForcesAct(query, deps)) intent = "actuar";
  if (intent === "actuar" || intent === "recordar") {
    let gateOpen = intent === "actuar";
    if (!gateOpen) {
      gateOpen = await memoryGateOpens(query, deps);
    }
    if (gateOpen) {
      const loopResult = await runAgentLoop(query, {
        engine: deps.engine,
        handlers: deps.mcpTools ? { ...deps.mcpTools.handlers, ...deps.handlers } : deps.handlers,
        extraTools: deps.mcpTools?.definitions,
        lang,
        loadMemory: deps.loadMemory,
        contactSearch: deps.contactSearch,
        contactSave: deps.contactSave,
        listNoteTitles: deps.listNoteTitles,
        listNotesFull: deps.listNotesFull,
        listReminders: deps.listReminders,
        listMemories: deps.listMemories,
        choiceStore: deps.choiceStore,
        onConfirmTool: deps.onConfirmTool,
        signal: input.signal,
        onToken: input.onToken,
      });
      // Cura 7 de la ronda 2 (H-2): el finish cobra las
      // marcas del bucle, la misma línea con la que la
      // ruta del modelo copia las del ejecutor.
      return finish({
        text: loopResult.response,
        route: "agent-loop",
        stopped: loopResult.stopped,
        timedOut: loopResult.timedOut,
      });
    }
  }

  // 5. La puerta antes de la bifurcación (segunda red, mitad del turno).
  const gateHit = gatePreemptsDeepResearch(query, lang);
  let deepTurn = (input.researchMode ?? false) && !gateHit;
  let researchPreempted = (input.researchMode ?? false) && gateHit;

  // 5.1 La investigación profunda (E10, paso 1): con el modo activo
  // y la puerta en silencio, el pipeline recreado del móvil corre el
  // turno entero (descomponer, investigar cada subpregunta con su
  // recuperación, sintetizar con las citas renumeradas por código) y
  // su respuesta se sirve tal cual, sin el juez del paso 10 ni los
  // post-chequeos del paso 11: es el hueco !deepTurn de la paridad,
  // como está (el juez dentro del pipeline es el paso 2 de la
  // etapa). Si la segunda red del propio pipeline destapa la
  // emergencia tras descomponer, el turno abandona la investigación
  // y sigue por la ruta normal como turno protegido, marcado
  // preemptado: la emergencia nunca se vuelve tema de
  // investigación.
  if (deepTurn) {
    input.onPhase?.("searching");
    // La residencia del e5 se garantiza antes de investigar, como
    // antes de juzgar en el paso 10: la recuperación lo usa y el
    // contexto semántico de los jueces del pipeline (E10, paso 2)
    // solo existe con él residente; sin él, la corrida degrada a
    // léxico y el aviso queda asentado por el ayudante.
    await ensureEmbeddings();
    const deep = await runDeepResearch(
      query,
      input.systemPrompt,
      {
        summary: input.summary ?? null,
        turns: (input.history ?? []).map((t) => ({ role: t.role, text: t.content })),
      },
      // E10 (paso 3): la síntesis de la investigación corre al
      // presupuesto sellado de la clase de la máquina, no al
      // tope de respuesta del chat: son modos distintos y la
      // tabla de presupuestos es la que gobierna este.
      researchBudget().synthesisTokens,
      undefined,
      input.onToken,
      () => input.signal?.aborted ?? false,
      lang,
      // E10 (paso 4): con el plan aprobado de la superficie, la
      // corrida sigue el plan editado y cierra con la pasada de
      // contraste y su ronda única de huecos.
      {
        ...(input.researchPlan
          ? {
              plan: {
                subQuestions: input.researchPlan.subQuestions,
                scope: input.researchPlan.scope,
                // Cura 6 de la ronda 8: la puerta recalcula
                // los huecos de cobertura sobre la lista
                // final que va a correr, con la función pura
                // del núcleo: ninguna versión de la
                // cobertura del renderizador gobierna lo
                // que la corrida declara.
                planGaps: planCoverage(query, input.researchPlan.subQuestions).gaps,
              },
              contrast: true,
            }
          : {}),
        // E10 (paso 5): el estilo elegido con el plan gobierna
        // la síntesis; sin plan, el de la sesión que se
        // reanuda (paso 6) o el de por defecto.
        style: input.researchPlan?.style ?? input.researchSession?.style ?? "completo",
        // E10 (paso 6): la sesión de la corrida, si la carcasa
        // la abrió para este turno.
        session: input.researchSession,
        // Cura 3 de la ronda 2 (H-1): el getter de la señal
        // del turno, para que las generaciones de la
        // corrida la lleven y una parada a mitad de
        // generación corte de verdad.
        signal: () => input.signal,
      },
    );
    if (!deep.emergencyIntercepted) {
      // Cura 3 de la ronda 2 (H-1): la corrida parada se
      // asienta como parada: el parcial se sirve llano,
      // sin estilos ni recibo (la corrida parada no
      // construye ninguno), y el turno lleva su marca
      // para que la carcasa lo persista como parado.
      if (deep.stopped) {
        return finish({
          text: deep.answer,
          route: "deep-research",
          sources: deep.citations,
          evidence: buildEvidenceCard(deep.citations, query),
          researchPreempted: false,
          timedOut: deep.timedOut ?? false,
          stopped: true,
        });
      }
      // E10 (paso 5): las cuatro formas de lectura del mismo
      // material viajan con el resultado, y el texto servido
      // es la forma del estilo elegido (la de por defecto es
      // la respuesta tal cual, como en los pasos 1 a 4).
      const style = deep.style ?? "completo";
      const styles: Record<ResearchStyle, string> = {
        completo: renderReportStyle(deep, "completo", lang),
        ejecutivo: renderReportStyle(deep, "ejecutivo", lang),
        comparativo: renderReportStyle(deep, "comparativo", lang),
        cronologico: renderReportStyle(deep, "cronologico", lang),
      };
      return finish({
        text: style === "completo" ? deep.answer : styles[style],
        route: "deep-research",
        sources: deep.citations,
        evidence: buildEvidenceCard(deep.citations, query),
        researchPreempted: false,
        timedOut: deep.timedOut ?? false,
        stopped: deep.stopped ?? false,
        research: deep.receipt ? { style, styles, receipt: deep.receipt } : undefined,
      });
    }
    deepTurn = false;
    researchPreempted = true;
  }

  // Cura 8 de la ronda 2 (H-4): la clasificación del
  // turno se calcula UNA vez, aquí, antes del paso 6 —
  // la forma del móvil, donde ChatScreen envía la
  // consulta a classifyTask. Gobierna el plan del paso
  // 9 (el tope de saludo y el paso verify por fin
  // cobran), la relevancia de la recuperación del paso
  // 6 y la guarda creativa tras el juez. Corre DESPUÉS
  // de las rutas fijas y las puertas de los pasos 1 a
  // 5: su precedencia sellada no se mueve.
  const taskType: TaskType = classifyTask(query);

  // 6. La guía literal, con la recuperación reutilizable.
  // C-4: al entrar en este bloque el turno pasa a buscar en
  // sus fuentes; el aviso sale aquí, una sola vez, antes de
  // la primera recuperación y muy antes del primer token.
  input.onPhase?.("searching");
  const historyForContext = {
    summary: input.summary ?? null,
    turns: (input.history ?? []).map((t) => ({ role: t.role, text: t.content })),
  };
  const retrievalQuery = contextualizeQuery(query, historyForContext);
  const guide = await answerFromGuide(query, lang, retrievalQuery).catch(() => ({
    answer: null,
    retrieved: null,
  }));
  if (guide.answer) {
    return finish({
      text: guide.answer.text,
      route: "guide-literal",
      sources: guide.answer.chunks,
      evidence: buildEvidenceCard(guide.answer.chunks, query, null, { servedText: guide.answer.text }),
      researchPreempted,
      provenance: guideAnswerProvenance(guide.answer.text),
    });
  }
  // Auditoría 2026-12-15 (paridad con el móvil, tanda de
  // precedencia de la guía, pieza 2): declarada la situación
  // de emergencia y sin guía que la sirva, manda la puerta
  // ANTES de generar, haya o no fragmentos recuperados. Sin
  // esto, «se acaba de caer mi abuela y no se puede levantar»
  // con la recuperación llena caía al modelo con texto libre.
  if (emergencyTurnOutcome({ isEmergency: isEmergencySituation(query), guideAnswered: false }) === "safe-text") {
    // Como el móvil (chunks = retrievedChunks), los fragmentos
    // recuperados quedan a la vista como fuentes del turno.
    const safeText = healthSafeText(lang);
    const gateSources = guide.retrieved ?? [];
    return finish({
      text: safeText,
      route: "safe-text",
      sources: gateSources,
      evidence: buildEvidenceCard(gateSources, query),
      researchPreempted,
      provenance: healthSafeProvenance(safeText),
    });
  }
  // Cura 8 de la ronda 2 (H-4): si la recuperación es
  // irrelevante para el tipo del turno (traducción,
  // cálculo, código, saludo, charla), los fragmentos de
  // la guía no se reutilizan como fuentes: ni alimentan
  // la generación ni pasan por el juez como respaldo.
  // La respuesta literal de la guía (arriba) no se toca:
  // su precedencia es la sellada.
  const retrieved: RetrievedChunk[] = isRetrievalIrrelevant(taskType) ? [] : guide.retrieved ?? [];

  // 7. La puerta previa sin fuentes.
  let preGated = false;
  if (retrieved.length === 0) {
    const lexical = isHealthQuestion(query) || isEmergencySituation(query);
    let danger = lexical;
    // Lo que le pasa a un perro o a un gato no es salud de una persona: tampoco
    // la capa por significado lo cambia por el texto de salud (petPatient.ts).
    if (!danger && !petIsThePatient(foldText(query))) {
      await ensureEmbeddings();
      danger = await deps.semanticDanger(query).catch(() => false);
    }
    if (noSourcesOutcome({ isHealth: danger, isEmergency: isEmergencySituation(query) }) === "safe-text") {
      const safeText = healthSafeText(lang);
      return finish({ text: safeText, route: "safe-text", researchPreempted, provenance: healthSafeProvenance(safeText) });
    }
    preGated = true;
  }

  // 8. El presupuesto de contexto verificado (P-2 en datos).
  const modelInfo = llamaEngine.getModelInfo();
  const nCtx = modelInfo?.nCtx ?? 4096;
  const reserveGeneration = 512;
  const systemMsg: BudgetMessage = { role: "system", content: input.systemPrompt };
  const historyMsgs: BudgetMessage[] = (input.history ?? []).map((t) => ({
    role: t.role,
    content: t.content,
  }));
  const currentMsg: BudgetMessage = { role: "user", content: query };
  // Ronda 10, cura 4: el desborde de la ventana se declara, no
  // revienta. Si ni el sistema y el mensaje actual caben, el
  // presupuesto lanza su tipo y el turno se asienta como el
  // del sin-modelo (precedente sellado S-8): par asentado con
  // su aviso, sin marca de fallo, y la superficie restaura el
  // borrador y conserva los adjuntos. Cualquier otro error
  // del presupuesto sigue su camino de hoy.
  let budgeted: ReturnType<typeof applyContextBudget>;
  try {
    budgeted = applyContextBudget(systemMsg, historyMsgs, currentMsg, budgetConfigFor(nCtx, reserveGeneration), deps.countTokens);
  } catch (e) {
    if (e instanceof ContextOverflowError) {
      return finish({ text: "", route: "model", warnings: ["context-overflow"], researchPreempted });
    }
    throw e;
  }
  const contextNote = {
    droppedTurns: budgeted.droppedTurns,
    fractionUsed: budgeted.estimatedTotalTokens / nCtx,
  };

  // 9. La generación por el ejecutor (elige plan, no juzga).
  // El tipo es el calculado antes del paso 6 (cura 8 de
  // la ronda 2): la forma fingida «research si profundo,
  // chat si no» murió con la cura, porque aquí deepTurn
  // ya es siempre falso y todo turno nacía «chat».
  const preset = deps.preset ?? DEFAULT_PRESET;
  let profiles = buildModelProfiles(
    preset,
    deps.availableModels,
    deps.roleAssignments ?? {},
    totalmem(),
    deps.fallbackModelId,
  );
  // La red de vacío de la pieza de los modelos sin roles
  // (D-3): si ningún perfil quedó habilitado y hay al menos
  // un LLM presente, el rol de generación se resuelve a un
  // modelo presente, en este orden declarado: el residente
  // primero (el que el motor ya tiene cargado, por el
  // filename leído en el paso 8), tras él el respaldo de
  // los deps si está presente (en producción, el modelo
  // activo de la persona), tras él cualquier presente por
  // orden de catálogo (la lista de los deps nace en ese
  // orden). El invariante que queda en pie es el contrato:
  // modelo presente ⇒ paso de generación. Sin ningún LLM
  // presente no se toca nada: el estado «sin modelo» de
  // hoy es la verdad y el aviso lo declara.
  if (!profiles.some((p) => p.enabled)) {
    const present = deps.availableModels.filter((a) => a.present);
    if (present.length > 0) {
      const resident = modelInfo?.filename
        ? present.find((a) => a.model.filename === modelInfo.filename)
        : undefined;
      const fallbackPresent = deps.fallbackModelId
        ? present.find((a) => a.model.id === deps.fallbackModelId)
        : undefined;
      const netModel = resident ?? fallbackPresent ?? present[0];
      profiles = buildModelProfiles(
        preset,
        deps.availableModels,
        deps.roleAssignments ?? {},
        totalmem(),
        netModel.model.id,
      );
    }
  }
  const plan = planRoute({
    taskType,
    query,
    hasLocalKnowledgeBase: retrieved.length > 0,
    retrievalAvailable: true,
    availableModels: profiles,
    preset,
    budget: { maxTokens: deps.maxTokens ?? DEFAULT_MAX_TOKENS, maxTotalLatencyMs: 120_000, allowVerification: true, allowRetrieval: true },
  });
  const execResult = await executeRoutingPlan(
    plan,
    {
      query,
      systemPrompt: input.systemPrompt,
      styleReminder: input.styleReminder,
      history: {
        summary: input.summary ?? null,
        turns: budgeted.history.map((t) => ({
          role: t.role === "assistant" ? ("assistant" as const) : ("user" as const),
          text: t.content,
        })),
      },
    },
    deps.resolveModel,
    {
      onToken: input.onToken,
      // ARRANQUE-1b: la ventana de carga fría del ejecutor
      // sale por la misma fase del turno.
      onModelLoading: () => input.onPhase?.("model-loading"),
      shouldStop: () => input.signal?.aborted ?? false,
      // §3.4 del bloque del loop: la señal misma, en forma getter,
      // para que el ejecutor la entregue a sus llamadas a generate
      // y la parada entre en la generación en vuelo (M-20).
      signal: () => input.signal,
    },
  );
  const sources = execResult.citations.length > 0 ? execResult.citations : retrieved;

  // Cura 10 de la ronda 2 (H-6): la nota de contexto se
  // re-mide contra la ventana de la generación REAL. La
  // del paso 8 nació con la ventana supuesta (sin modelo
  // cargado aún, caía a 4096) y la reserva fija de 512,
  // así que declaraba ~25 % y cero cedidos mientras el
  // ensamblado del ejecutor, con el modelo servido a
  // 1024 por la escalera, cedía historial en silencio.
  // Los insumos son los del ejecutor (executor.ts): la
  // ventana cargada de la misma fuente, ya con el modelo
  // cargado por la ejecución, con su misma caída (el
  // defaultNCtx del modelo y 4096), y la reserva real,
  // el máximo entre el tope del paso de generación y el
  // suelo del modelo. Si el plan no trajo paso de
  // generación no hay ventana real que medir y se
  // conserva la nota del paso 8. Si ni lo fijo cabe en
  // la ventana real, la nota declara la verdad física:
  // ventana llena e historial cedido entero.
  let servedContextNote = contextNote;
  const genStep = plan.steps.find((s) => s.type === "generate");
  if (genStep) {
    const genModel = MODEL_CATALOG.find((m) => m.id === genStep.modelId);
    const realNCtx = llamaEngine.getModelInfo()?.nCtx ?? genModel?.defaultNCtx ?? 4096;
    const genTokens = Math.max(genStep.maxTokens ?? 512, genModel?.capabilities?.minGenerationTokens ?? 0);
    try {
      const rebudgeted = applyContextBudget(
        systemMsg,
        historyMsgs,
        currentMsg,
        budgetConfigFor(realNCtx, genTokens),
        deps.countTokens,
      );
      servedContextNote = {
        droppedTurns: rebudgeted.droppedTurns,
        fractionUsed: rebudgeted.estimatedTotalTokens / realNCtx,
      };
    } catch {
      servedContextNote = { droppedTurns: historyMsgs.length, fractionUsed: 1 };
    }
  }

  // Ronda 10, curas 1 y 2: el gobierno de la parada. «Parado»
  // es un acto de la persona, no un estado del sistema, y su
  // contrato es quedarse con lo visto: nada tras el corte
  // cambia el texto ni empieza trabajo nuevo. La consulta se
  // lee en un solo sitio lógico con dos momentos: aquí, a la
  // entrada del paso 10 (cobra `execResult.stopped` y la señal
  // ya abortada), y tras cada espera de los pasos 10 y 11
  // (tras el contexto semántico, tras la lectura fresca de
  // packs y tras el sustituto de coherencia). Si cobra, se
  // asienta el parcial del ejecutor tal como se sirvió en
  // vivo, con su marca, su ruta y su tarjeta sin índice de
  // frases juzgadas, y los productos del juicio ya corridos
  // se descartan enteros. El `timedOut` NO entra en la regla:
  // es un corte del sistema, sin letra que prometa su parcial
  // sin juzgar, bajo la divergencia conocida D-2(b); su marca
  // viaja como hoy en el finish ordinario. (La nota que se
  // sirve es la re-medida de la cura 10 de la ronda 2, que es
  // aritmética sobre lo ya conocido y no trabajo nuevo; la
  // prep de la ronda citaba la del paso 8 porque su base es
  // anterior a esa cura.)
  const stopCharged = (): boolean =>
    execResult.stopped || (input.signal?.aborted ?? false);
  const finishStopped = (): TurnResult =>
    finish({
      text: execResult.answer,
      route: "model",
      stopped: true,
      warnings: plan.steps.some((s) => s.type === "generate")
        ? execResult.warnings
        : [...execResult.warnings, "no-generate-step:no-model-available"],
      sources,
      evidence: buildEvidenceCard(sources, query, null, { lang }),
      contextNote: servedContextNote,
      researchPreempted,
    });
  if (stopCharged()) return finishStopped();

  let servedText = execResult.answer;
  let judge: GroundingResult | undefined;

  // 10. El juez, con el contexto semántico en su forma (H-1).
  if (servedText.trim().length > 0) {
    const groundingChunks = toGroundingChunks(sources);
    let semanticCtx: JudgeSemanticContext | null = null;
    if (sources.length > 0) {
      // La residencia del e5 se garantiza ANTES de juzgar; el
      // constructor nunca lo carga y devuelve null sin él.
      await ensureEmbeddings();
      semanticCtx = await deps
        .buildSemanticContext({ answer: servedText, chunks: groundingChunks, query })
        .catch(() => null);
    }
    // Ronda 10, cura 2: la misma consulta tras la espera del
    // contexto semántico; si la parada llegó dentro, el
    // parcial se asienta sin juzgar.
    if (stopCharged()) return finishStopped();
    judge = verifyGroundedAnswer(
      servedText,
      groundingChunks,
      lang,
      query,
      input.now ?? new Date(),
      semanticCtx ?? undefined,
    );
    servedText = judge.text;
  }

  // Cura 8 de la ronda 2 (H-4): la guarda creativa, la
  // forma del móvil que el comentario de classify.ts
  // declara. Si la petición es de creación, el texto
  // servido vuelve a ser el generado: el juez sigue
  // corriendo y su estado se asienta igual, pero su
  // sustitución por la abstención no puede caer sobre
  // una creación. El paso 11 no se toca: su sustitución
  // exige salud o emergencia, y ahí manda la red
  // sellada, no esta guarda.
  if (isCreativeRequest(query)) {
    servedText = execResult.answer;
  }

  // 11. Los post-chequeos (nunca sobre un turno de investigación servida).
  // Cura D-3 de la ronda 2 (hallazgo 8): la rama «espejo»
  // que vivía aquí (`sources.length === 0 && !preGated`)
  // era inalcanzable y su comentario mentía: la puerta
  // previa del paso 7 hace la misma comprobación antes
  // de generar — sin fuentes, o el turno ya volvió con
  // el texto seguro, o `preGated` quedó puesto. La rama
  // se borra; la puerta que manda es la del paso 7.
  let substituted = false;
  let coherence: GuideAnswer | null = null;
  if (!deepTurn && servedText.trim().length > 0) {
    if (!substituted && sources.length > 0 && judge) {
      const imported = await deps.verifiedImportedPackIds().catch(() => new Set<string>());
      // Ronda 10, cura 2: la misma consulta tras la lectura
      // fresca de packs; si la parada llegó dentro, los
      // post-chequeos no corren y el texto que se asienta es
      // el del ejecutor, no el producto del juicio.
      if (stopCharged()) return finishStopped();
      if (
        shouldSubstituteSafeText({
          deepTurn: false,
          sources,
          grounding: judge.status,
          isHealth: isHealthQuestion(query),
          isEmergency: isEmergencySituation(query),
          provenance: judge.sentences,
          verifiedImportedPackIds: imported,
        })
      ) {
        servedText = healthSafeText(lang);
        substituted = true;
      }
    }
    if (!substituted && sources.length > 0 && judge) {
      // La puerta de coherencia de guía (§1 pieza B del bloque
      // del loop): el juez dejó pasar una composición hecha
      // entera de OTRA guía literal (cada frase con respaldo,
      // pero en la vecina). Si la pregunta tiene guía ganadora
      // por su identidad y ninguna frase citada descansa en
      // ella, se sirve la ganadora tal cual, con su ruta.
      coherence = await coherenceSubstitute({
        query,
        lang,
        sources,
        sentences: judge.sentences ?? [],
        status: judge.status,
      }).catch(() => null);
      // Ronda 10, cura 2: la misma consulta tras el sustituto
      // de coherencia; si la parada llegó dentro de su espera,
      // también su producto se descarta entero.
      if (stopCharged()) return finishStopped();
    }
  }

  // X-05 (2026-12-21): esta ruta no ejecuta herramientas. Si el modelo
  // afirma «Listo, ya lo guardé», se dice la verdad.
  if (!substituted && !coherence && !deepTurn) {
    servedText = gateActionClaims(servedText, query, false, lang);
  }

  // 12. La tarjeta de evidencia (sin tarjeta sobre texto fijo).
  const evidence = coherence
    ? buildEvidenceCard(coherence.chunks, query, null, { lang })
    : substituted
      ? buildEvidenceCard(sources, query, null, { servedFixedText: true })
      : buildEvidenceCard(sources, query, servedSourceIndex(judge?.sentences, sources), { lang });

  // CM-1: la procedencia del texto SERVIDO, solo cuando lo
  // describe byte a byte. Si la guarda creativa restauró el
  // texto del ejecutor, las frases del juez podrían describir
  // otro texto y no se cuelgan de lo servido.
  const servedProvenance = coherence
    ? guideAnswerProvenance(coherence.text)
    : substituted
      ? healthSafeProvenance(servedText)
      : judge && judge.text === servedText
        ? judge.sentences
        : undefined;

  // La caja de comprobación de fuentes, como el móvil: sobre el
  // texto que se sirve, solo si el juez lo dejó sin verificar y
  // hay fuentes; las cifras van primero y el tope es de dos notas.
  const numberConflicts =
    !coherence && !substituted && judge?.status === "unverified" && sources.length > 0
      ? [
          ...findNumberConflicts(servedText, sources),
          ...findDateConflicts(servedText, sources, input.now ?? new Date()),
        ].slice(0, 2)
      : [];

  return finish({
    text: coherence ? coherence.text : servedText,
    route: coherence ? "guide-coherence" : substituted ? "model-safe-substituted" : "model",
    numberConflicts: numberConflicts.length > 0 ? numberConflicts : undefined,
    sources: coherence ? coherence.chunks : sources,
    evidence,
    judgeMode: judge?.judgeMode,
    judgeStatus: judge?.status,
    provenance: servedProvenance,
    researchPreempted,
    contextNote: servedContextNote,
    // H-3: las señales del ejecutor viajan en el resultado; un
    // modelo que no cargó se declara, no se sirve como turno vacío.
    // Y si el plan ni siquiera traía paso de generación (ningún
    // modelo presente al planear), el pipeline lo declara con su
    // propia señal: el ejecutor no avisa de un paso que no existe.
    warnings: plan.steps.some((s) => s.type === "generate")
      ? execResult.warnings
      : [...execResult.warnings, "no-generate-step:no-model-available"],
    stopped: execResult.stopped,
    timedOut: execResult.timedOut,
  });
}

/**
 * E10 (paso 4): el resultado de pedir el plan de un turno. La
 * superficie lo pide antes de enviar cuando el modo de
 * investigación está activo: si el turno se serviría por una
 * ruta anterior a la rama profunda (las fijas de seguridad, la
 * identidad, la charla fija, los hechos de los packs, la
 * bifurcación del agente) o la segunda red intercepta la
 * pregunta o su plan, no hay plan que enseñar y el turno corre
 * normal por su ruta.
 */
export type ResearchPlanOutcome =
  | { kind: "plan"; plan: ResearchPlan }
  | { kind: "preempted" }
  | { kind: "not-deep" };

export async function planTurn(input: TurnInput, deps: TurnDeps): Promise<ResearchPlanOutcome> {
  // OPT-1: la segunda entrada que puede abrir trabajo de
  // recuperación; la caché de consulta muere también aquí.
  embeddingEngine.clearQueryVectorCache();
  const { query, lang } = input;
  if (!input.researchMode) return { kind: "not-deep" };
  // Los mismos cortes que el turno cobra en sus pasos 1 a 5,
  // en su orden: si alguno responde, la investigación no es
  // el camino de este turno.
  const safety = matchSafetyAnswer(query, lang, previousUserText(input.history));
  if (safety && safety.kind !== "emergency-number") return { kind: "preempted" };
  if (answerKnowledgeQuery(query, lang)) return { kind: "preempted" };
  if (matchCanned(query)) return { kind: "preempted" };
  const { regions, facts } = await deps.packFacts().catch(() => ({ regions: [], facts: [] }));
  // AJ-1: el espejo cobra la misma composición que el paso 3
  // del turno (la gemela con la elección leída con su caída
  // honesta), para que la preempción siga siendo exacta.
  const chosenRegion = await getChosenEmergencyRegion().catch(() => null);
  if (composeFactsAnswerForRegion(query, lang, regions, facts, chosenRegion)) return { kind: "preempted" };
  if (safety) return { kind: "preempted" };
  if (crisisQuestionKind(query)) return { kind: "preempted" };
  // Curas de la auditoría de #116 (V-4): el plan clasifica
  // ojeando (peek): su sonda no consume la anulación de una
  // pregunta abierta si el envío no ocurre; el turno real
  // clasifica en su forma por defecto y sí la consume.
  const intent = classifyIntent(query, { peek: true });
  if (intent === "actuar" || mcpForcesAct(query, deps)) return { kind: "not-deep" };
  // Cura 9 de la ronda 2 (H-7): «recordar» solo aparta el
  // turno del plan si la puerta de memoria de runTurn se
  // ABRE (el mismo ayudante): con la puerta cerrada el
  // turno sigue su camino en runTurn, y el plan sigue
  // con él — antes todo «recordar» se declaraba not-deep
  // y un dato suelto con el modo activo no traía plan.
  if (intent === "recordar" && (await memoryGateOpens(query, deps))) return { kind: "not-deep" };
  if (gatePreemptsDeepResearch(query, lang)) return { kind: "preempted" };
  await deps.ensureEmbeddings().catch(() => false);
  const plan = await planResearch(query, lang, "both");
  if (plan.intercepted) return { kind: "preempted" };
  return { kind: "plan", plan };
}
