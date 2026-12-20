/**
 * Los tipos que la superficie recibe del proceso principal por el puente.
 * Salieron de App.tsx sin cambios; App.tsx los sigue reexportando.
 */
import { type NidoPanelState, type NidoChatRow } from "./NidoPanel.tsx";
import { type SentenceProvenance } from "../../../src/rag/provenance.js";
import { type PortableMemoryCounts } from "./SettingsCards.tsx";

// ---------------------------------------------------------------------
// El puente, tipado en su forma
// ---------------------------------------------------------------------

/** Una fila de la sección de paquetes (paso 8 de E5), en su forma servida. */
export interface PackRowView {
  kind: string;
  key: string;
  name: string;
  origin: string;
  originLabel: string;
  edition: string | null;
  state: string;
  canInstall: boolean;
  canRemove: boolean;
  filename: string;
  importedAt: string | null;
  verified: boolean | null;
  embeddingWarning: boolean;
}

/** Una guía del índice del lector (B-1), en la forma que el núcleo la sirve. */
export interface PackGuideRow {
  id: number;
  key: string;
  lang: string;
  title: string;
  category: string;
  region: string;
  sources: string;
  verified: string;
}

export interface LibraryDocRow {
  id: string;
  name: string;
  docs: string[];
  docCount: number;
  chunkCount: number;
  sizeBytes: number;
  pageCount: number | null;
  active: boolean;
  pendingVectors: number;
  /** De los pendientes, los saltados por la última pasada (unidad 19). */
  skippedVectors: number;
  createdAt: number;
  lastAccessed: number;
  /** Los avisos persistidos de su importación (B-2), en la forma que el núcleo compone. */
  warnings: { name: string; reason: string; pagesRead?: number; pagesTotal?: number }[];
}

/** Las filas de la lista de Memoria (§2 del bloque del loop,
 * H-LOOP-5): la forma del almacén que el canal sirve, con la
 * fecha del recordatorio ya compuesta en palabras por el
 * proceso principal (`dueLabel`). */
export interface MemoryFactRow {
  id: string;
  content: string;
  // Ronda 16 (H-3 de la caza post-E12 16): la fuente ya
  // viajaba entera en el Fact que el canal sirve; era
  // este tipo el que la cortaba. La unión es la del
  // esquema del almacén («user» | «inferred» | «peer»).
  source: "user" | "inferred" | "peer";
}
export interface MemoryNoteRow {
  id: string;
  title: string;
  body: string;
}
export interface MemoryPersonRow {
  id: string;
  name: string;
  notes?: string;
}
export interface MemoryReminderRow {
  id: string;
  text: string;
  due_at: string | null;
  repeat?: "day" | "week" | "month" | "year" | null;
  done: number;
  dueLabel: string | null;
}

/** Las filas del historial de acciones (O-12): la forma del
 * almacén guardado que el canal `nido:action-log-list` sirve. */
export interface ActionLogRow {
  id: number;
  ts: string;
  tool: string;
  outcome: string;
  confirmed: boolean;
  undone: boolean;
  undo?: { kind: "note" | "reminder"; id: string };
}

/** Las entradas del registro de red (D-8): la forma que el
 * canal `nido:network-log` sirve, la del almacén cifrado. */
export interface NetworkLogRow {
  ts: string;
  kind: string;
  endpoint: string;
  assetId: string;
  bytesExpected: number;
  bytesReceived: number;
  error?: string;
}

// E7 (paso 6): las filas de la sección Agenda, en la forma que
// los canales `nido:agenda-*` sirven (los almacenes del chat).
export interface AgendaEventRow {
  id: string;
  title: string;
  notes: string;
  location: string;
  startsAt: number;
  endsAt: number;
  allDay: boolean;
  rrule: string | null;
  alertOffsetMin: number | null;
  // CARGO-2: la expansión del principal marca las
  // ocurrencias que no son la primera fecha de su serie
  // (se pintan sin botones) y declara la clave de la
  // repetición de la serie, resuelta aquí con la letra
  // de la Agenda.
  occurrence?: boolean;
  repeatKey?: string | null;
}
export interface AgendaNoticeRow {
  id: string;
  kind: string;
  refId: string | null;
  text: string;
  state: string;
  baseLocal: string;
  repeat: string | null;
  nextFireAt: number;
  snoozeUntil: number | null;
  lastFiredAt: number | null;
  missedCount: number;
  snoozeCount: number;
  seriesId: string | null;
  pending: boolean;
  endsAt: number | null;
  remainingMs: number | null;
}
export interface AgendaContactRow {
  id: string;
  name: string;
  relation: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  birthdayYear: number | null;
  phones: { label: string; number: string }[];
  emails: { label: string; address: string }[];
  notes: string;
  alertLeadDays: number;
  nextNoticeAt: number | null;
}

// Puerta .ics/.vcf: el resumen de una importación como
// lo sirve el principal, con códigos que la superficie
// compone en el idioma de la persona.
export interface AgendaImportDiscarded {
  code: string;
  label: string | null;
  prop: string | null;
  text: string;
}

export interface AgendaImportNamedGroup {
  count: number;
  names: string[];
}

export interface AgendaImportSummary {
  rejectedCode: string | null;
  rejectedText: string | null;
  total: number;
  enter: number;
  alreadyPresent: number;
  recurring: number;
  merged: number;
  discarded: AgendaImportDiscarded[];
  named: {
    exdate: AgendaImportNamedGroup;
    valarm: AgendaImportNamedGroup;
    unboundedRrule: AgendaImportNamedGroup;
    tzid: AgendaImportNamedGroup;
    withoutUid: number;
    truncatedFields: number;
  } | null;
}

/** G-1: lo medido en esta computadora junto a un modelo,
 * espejo del campo `measured` del DTO del gestor. */
export interface MeasureInfo {
  speedTokPerSec: number | null;
  generations: number;
  memoryBytes: number | null;
  contextSize: number | null;
  gpuLayers: number | null;
  flashAttention: boolean | null;
  measuredAt: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  plainLabel: string;
  kind: string;
  license: string;
  /** F-26: la licencia resuelta del registro gobernado
   * (src/legal/licenses.ts), servida por el principal: el
   * nombre completo y la URL del texto oficial; la clave
   * de la nota, solo en las etiquetas con carga (LFM,
   * Llama y Gemma); y la atribución de la licencia de
   * Meta como dato, solo en la tarjeta del Llama. */
  licenseName?: string | null;
  licenseUrl?: string | null;
  licenseNoteKey?: string | null;
  licenseAttribution?: string | null;
  sizeBytes: number;
  installed: boolean;
  resident: boolean;
  fit: "green" | "yellow" | "red" | "unknown";
  /** La fuente del rojo: "device" | "moment"
   * cuando fit es "red"; null en otro caso. La
   * pintan la letra (fitText) y los frenos de las
   * dos filas de modelos. */
  redSource?: "device" | "moment" | null;
  contextSize: number | null;
  /** Paridad 0.1.121 p13: el mayor contexto que este
   * modelo ha cargado de verdad en esta computadora. */
  provenContextSize?: number | null;
  /** VEL-3B: el tipo de KV que el plan declara ("F16" o
   * "Q8_0"); la superficie lo enseña como hecho del plan. */
  kvCacheType?: string | null;
  /** Los campos del gestor (E4 paso 6). De ellos, la cuenta
   * (breakdown y budgetBytes) la trae también el bootstrap
   * desde §5 del bloque del loop; el resto llega solo con la
   * lista del gestor. */
  role?: string;
  /** Solo en los proyectores de visión: el id del modelo con el que van. */
  projectorFor?: string | null;
  /** F-22: la descripción gobernada que la ficha pinta,
   * compuesta en el principal por idioma de sesión; null
   * para el modelo no registrado (el bge). */
  description?: string | null;
  breakdown?: {
    weights: number;
    kv: number;
    compute: number;
    logits: number;
    total: number;
  } | null;
  budgetBytes?: number | null;
  degradation?: "none" | "step-down" | "floor-q8";
  recommended?: boolean;
  state?:
    | "active"
    | "downloading"
    | "paused"
    | "partial"
    | "checking"
    | "on-disk"
    | "mismatch"
    | "not-downloaded";
  action?: "use" | "download" | "continue" | "redownload" | "pause" | "none";
  transfer?: { downloadedBytes: number; totalBytes: number; paused: boolean } | null;
  error?: string | null;
  /** G-1: lo medido aquí (solo con la lista del gestor;
   * el bootstrap no lo trae). null entero = nada medido. */
  measured?: MeasureInfo | null;
}

export interface StoredTurn {
  role: "user" | "assistant";
  text: string;
  route?: string;
  judgeMode?: string;
  judgeStatus?: string;
  sources?: {
    title: string;
    /** E6 (paso 7): la etiqueta desde el metadato («Contrato · pág. 7»). */
    label?: string;
    body: string;
    truncated?: boolean;
    rawScore?: number;
    /** La cabecera de página («pág. 7 de 128») y el texto de la página, servidos desde la base. */
    pageHeader?: string;
    pageText?: string;
  }[];
  evidence?: {
    title: string;
    /** E6 (paso 7): la etiqueta de la fuente principal desde su metadato. */
    label?: string;
    highlight: string;
    index: number;
  } | null;
  warnings?: string[];
  timedOut?: boolean;
  researchPreempted?: boolean;
  /** E10 (paso 5): el informe de la investigación de este turno. */
  research?: ResearchTurnData;
  researchReportId?: string;
  stopped?: boolean;
  /** N1: el asistente que asienta un fallo de la generación. */
  failed?: boolean;
  contextNote?: "filling" | "dropping";
  at: string;
  /** Editar respuestas: la marca de la edición a mano. */
  editedAt?: string;
  /** CM-1 (espejo del móvil): la procedencia por frase guardada. */
  provenance?: SentenceProvenance[];
  /** Auditoría 2026-12-15 (espejo del móvil): las notas de la caja
   * de comprobación de fuentes (una cifra o fecha que no coincide). */
  numberConflicts?: Array<{ unit: string; sourceSentence: string; omission?: boolean }>;
  /** La marca persistida de «Reportar» de esta respuesta. */
  reportedAt?: string;
}

export interface Conv {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: StoredTurn[];
  summary: string | null;
  summarizedTurns: number;
}

export interface AboutData {
  version: string;
  build: string;
  repoUrl: string;
  repoOpenUrl: string;
  reportOpenUrl: string;
  copyrightLine: string;
  solanaAddress: string;
  baseAddress: string;
  salvoraNote: string;
  report: string;
  mobileCardUrl: string | null;
}

/**
 * AJ-1: la tarjeta de emergencias tal como viaja en la foto
 * del arranque: la forma de EmergencyCard/CrisisCard de la
 * raíz, declarada aquí porque la superficie solo la lee. El
 * `tel` de cada número no se declara a propósito: en PC el
 * número se enseña como texto y nunca se pinta como acción
 * de llamada (la carcasa tampoco lo ofrece como tal).
 */
export interface EmergencyNumberDto {
  key: string;
  value: string;
  label: string;
  note: string | null;
}

export interface EmergencyCardDto {
  code: string;
  name: string;
  where: string;
  numbers: EmergencyNumberDto[];
  sources: Array<{ title: string; url: string; checked: string }>;
}

export interface CrisisCardDto {
  code: string;
  name: string;
  lines: EmergencyNumberDto[];
  sources: Array<{ title: string; url: string; checked: string }>;
}

export interface Boot {
  ok: boolean;
  vault: { exists: boolean; unlocked: boolean };
  prefs: {
    theme: "daylight" | "night" | "system";
    lang: "es" | "en" | "pt";
    sidebarWidth: number;
    sidebarCollapsed: boolean;
    sourcesPanelWidth: number;
    pressFace: string;
  };
  strings: Record<string, never>;
  models: ModelInfo[];
  recommendation: {
    budgetBytes: number;
    modelId: string;
    label: string;
    plainLabel: string;
    sizeBytes: number | null;
    fit: "green" | "yellow" | "red" | "unknown";
    totalRamBytes: number;
  };
  conversations: Conv[];
  guideVisited?: string[];
  disabledTools?: string[];
  /** Espejo de H-10: el estado de los permisos del agente en la foto. */
  disabledToolsState?: "pending" | "loaded" | "unreadable";
  /** Espejo de H-3: el tipo del bloqueo si la lista es ilegible. */
  disabledToolsUnreadableKind?: "damaged" | "transient" | null;
  personality?: string | null;
  customSystemPrompt?: string;
  // AJ-1: la foto de la sección Emergencia (null sin sesión):
  // la región vigente, los países de los packs y sus tarjetas.
  emergency?: {
    region: string | null;
    countries: Array<{ code: string; name: string }>;
    card: EmergencyCardDto | null;
    crisis: CrisisCardDto | null;
    /** Auditoría 0.1.146 del móvil (B-1): tabla fija si no hay pack con números. */
    fallback?: Array<{ code: string; name: string; text: string }>;
    /** Los packs no se pudieron leer: la sección lo avisa. */
    packsUnreadable?: boolean;
  } | null;
  // H-3: la foto de la superficie de emergencias con la
  // bóveda bloqueada: las caras fijas de la tabla sellada
  // y la tarjeta del número de la región gobernada (la
  // del pack, o el texto de la tabla o el suelo honesto
  // en `numberText`). Null con sesión, y null también si
  // el principal no pudo componerla: la puerta enseña
  // entonces la frase honesta, no media tabla.
  emergencyLocked?: {
    region: string | null;
    selfHarm: string;
    coSymptoms: string;
    coHazard: string;
    numberText: string | null;
    card: EmergencyCardDto | null;
    crisis: CrisisCardDto | null;
  } | null;
  // AJ-breve: la fecha del aviso de ajustes restablecidos
  // (el marcador, consumido por la foto; null si no hubo
  // degradación), el tope de tokens vigente y la bandera
  // del carrusel de ideas.
  settingsRecoveredAt?: string | null;
  // MIG-02: el aviso de la migración de la base de memoria
  // (el marcador, consumido por la foto; null si no hubo
  // cadena): de qué versión a qué versión, para enseñarlo
  // una vez en la pantalla principal.
  memoryMigrated?: { from: number; to: number } | null;
  maxTokens?: number;
  hidePromptIdeas?: boolean;
  /** Cargo 4 · P-A1: el canal del sistema que gobierna el despacho real, servido por la foto. */
  noticesOsChannel?: boolean;
  voiceInputEnabled?: boolean;
  readAloudEnabled?: boolean;
  deepResearchMode?: boolean;
  /** #118-B: las perillas del grupo Motor de la casa Evaluation, servidas por la foto. */
  routingPreset?: string;
  modelRoleAssignments?: Partial<Record<string, string>>;
  adaptiveRoutingEnabled?: boolean;
  /** Decodificación especulativa: se ofrece con 8 GiB o más; el ajuste, el borrador residente y la aceptación de la última respuesta. */
  speculativeOffered?: boolean;
  speculativeEnabled?: boolean;
  speculativeDraftId?: string | null;
  speculativeStats?: { proposed: number; accepted: number } | null;
  /** Las parejas medidas, con los nombres cortos del catálogo. */
  speculativePairs?: Array<{ target: string; draft: string }>;
  sendOnEnter?: boolean;
  fontScaleStep?: string;
  rotationOutcome?: "done" | "recovered" | "failed" | "blocked" | null;
  /** Cargo 4 · P-B1/P-B2: el desenlace de la cirugía de bóveda que falló tras el desmontaje, servido una vez por la foto. */
  surgeryOutcome?: {
    gesture: "restore" | "wipe";
    reason: string;
    names?: string[];
    custodyLevel?: string;
    custodyDropped?: boolean;
  } | null;
  /** Canal D-1(a), paso 0: el arranque deshizo el diario de una restauración cortada; la puerta lo enseña sin sesión. */
  restoreUndoneAtBoot?: boolean;
  voiceSystemReserveEnabled?: boolean;
  noticesShowText?: boolean;
  noticesResident?: boolean | null;
  noticesAutostart?: boolean;
  noticesCustody?: string;
  /** ARR-P2: sin sesión la foto es mínima y el Acerca de va null (su censo se paga tras el desbloqueo). */
  about: AboutData | null;
  /** EV-P3: la marca de los datos guardados que no se pudieron leer al desbloquear; null cuando la lista vacía es la verdad. */
  dataNotice: "unreadable" | "corrupt" | null;
  stats: {
    ramUsedBytes: number;
    ramTotalBytes: number;
    diskUsedBytes: number | null;
    diskTotalBytes: number | null;
    lastGenRate: number | null;
    contextUsedFraction?: number | null;
    appMemoryBytes?: number;
  };
}

/**
 * E10 (paso 4): el plan de investigación tal como viaja por el
 * puente: la forma de `ResearchPlan` de la raíz, declarada aquí
 * porque la superficie solo lo lee y lo devuelve editado.
 */
export interface ResearchPlanData {
  query: string;
  lang: string;
  scope: "packs" | "documents" | "both";
  subQuestions: string[];
  coverage: { covered: string[]; gaps: string[] };
  scopeCounts: { packs: number; documents: number; both: number };
  scopeEmpty: boolean;
  intercepted: boolean;
  /** E10 (paso 5): el estilo de informe elegido con el plan. */
  style: "completo" | "ejecutivo" | "comparativo" | "cronologico";
  estimatedTokens: number;
  estimatedSeconds: number;
  /**
   * Cura 1 de la ronda 8: la foto del presupuesto que el
   * propio plan trajo (la forma de ResearchBudget de la
   * raíz): el panel conoce el techo de su clase por ella y
   * la devuelve en cada re-estimación.
   */
  budget: {
    planMin: number;
    planMax: number;
    decomposeTokens: number;
    chunksPerPass: number;
    subAnswerTokens: number;
    contrastTokens: number;
    gapRounds: number;
    gapSubQuestions: number;
    synthesisTokens: number;
    fallbackRateTokPerSec: number;
  };
}

export type ResearchStyleId = ResearchPlanData["style"];

/** E10 (paso 6): el resumen de una sesión guardada, para la lista. */
export interface ResearchSessionSummaryData {
  id: string;
  query: string;
  stage: "plan" | "passes" | "contrast" | "done";
  updatedAt: string;
  closedPasses: number;
  planSize: number;
}

/**
 * E10 (paso 5): el informe de un turno de investigación, tal
 * como viaja por el puente (la forma de `ResearchReceipt` de
 * la raíz): las cuatro formas de lectura y los dos recibos.
 */
export interface ResearchTurnData {
  style: ResearchStyleId;
  styles: Record<ResearchStyleId, string>;
  receipt: {
    claims: {
      claim: string;
      citations: { n: number; chunkId: string; docId: string; title: string }[];
    }[];
    run: {
      model: string | null;
      priorModels: string[];
      style: ResearchStyleId;
      totalMs: number;
      totalTokens: number;
      stages: { stage: string; ms: number; tokens: number | null }[];
      passes: {
        subQuestion: string;
        sourceCount: number;
        verdict?: { status: string; kept: number; removed: number };
      }[];
      finalJudge: { kept: number; removed: number } | null;
      judgeMs: number;
      fragmentsConsulted: number;
      gapsDeclared: string[];
      gapRoundUsed: boolean;
      contrast: { conflicts: number; duplicates: number; gaps: number; failed: boolean } | null;
    };
  };
}

export interface NidoBridge {
  bootstrap(): Promise<Boot>;
  vaultCreate(password: string): Promise<{ ok: boolean; reason?: string }>;
  vaultUnlock(password: string): Promise<{ ok: boolean; reason?: string }>;
  vaultLock(): Promise<{ ok: boolean }>;
  prefsSet(patch: unknown): Promise<{ ok: boolean; prefs: Boot["prefs"]; strings: Record<string, never> }>;
  turnSend(args: unknown): Promise<{
    ok: boolean;
    reason?: string;
    result?: {
      text: string;
      route: string;
      judgeMode: string | null;
      judgeStatus: string | null;
      warnings: string[];
      stopped: boolean;
      timedOut: boolean;
      contextNote: { droppedTurns: number; fractionUsed: number } | null;
    };
    conversation?: Conv;
  }>;
  turnStop(): Promise<{ ok: boolean }>;
  /** #118-B: el banco de velocidad de la casa Evaluation. */
  speedBench(): Promise<{
    ok: boolean;
    reason?: string;
    result?: {
      runs: { tokPerSec: number; completionTokens: number }[];
      failures: number;
      mean: number | null;
      min: number | null;
      max: number | null;
      modelId: string;
      loadMs: number;
      alreadyLoaded: boolean;
    };
  }>;
  /** E-2 (curas #118-B): la parada del banco en curso. */
  speedBenchStop(): Promise<{ ok: boolean }>;
  researchPlan(args: unknown): Promise<{
    ok: boolean;
    reason?: string;
    outcome?: { kind: "plan" | "preempted" | "not-deep"; plan?: ResearchPlanData };
  }>;
  researchPlanReestimate(args: unknown): Promise<{
    ok: boolean;
    reason?: string;
    coverage?: { covered: string[]; gaps: string[] };
    estimatedTokens?: number;
    estimatedSeconds?: number;
  }>;
  researchReportExport(args: unknown): Promise<{
    ok: boolean;
    reason?: string;
    delivered?: string;
  }>;
  exportSaveDialog(args: { defaultName: string }): Promise<{
    ok: boolean;
    path?: string | null;
  }>;
  exportWrite(args: { path: string; content: string }): Promise<{ ok: boolean }>;
  exportDragStart(args: { fileName: string; content: string }): Promise<{ ok: boolean }>;
  /** Press: compone la conversación como PDF y la guarda con su diálogo; path null es cancelar. */
  exportPdf(args: {
    title: string;
    messages: { role: string; text: string; sources?: string[] }[];
    face: string;
    lang: string;
  }): Promise<{ ok: boolean; reason?: string; path?: string | null }>;
  researchSessions(): Promise<{
    ok: boolean;
    sessions?: ResearchSessionSummaryData[];
  }>;
  researchSessionDelete(args: unknown): Promise<{ ok: boolean }>;
  conversationDeletePending(id: string): Promise<{ ok: boolean; reason?: string; undoWindowMs?: number }>;
  conversationDeleteUndo(id: string): Promise<{ ok: boolean; reason?: string }>;
  conversationDeleteHold(id: string, hold: boolean): Promise<{ ok: boolean; reason?: string }>;
  conversationEditAnswer(args: {
    conversationId: string;
    turnIndex: number;
    text: string;
  }): Promise<{ ok: boolean; reason?: string }>;
  conversationReportAnswer(args: {
    conversationId: string;
    turnIndex: number;
  }): Promise<{ ok: boolean; reason?: string; alreadyReported?: boolean; reported?: boolean }>;
  modelsList(): Promise<{ ok: boolean; models: ModelInfo[]; recommendation: Boot["recommendation"] }>;
  modelsListLight(): Promise<{ ok: boolean; models: ModelInfo[]; recommendation: Boot["recommendation"] }>;
  modelLoad(id: string): Promise<{ ok: boolean; reason?: string; error?: string; errorKind?: string | null; models?: ModelInfo[] }>;
  modelLoadRetryLess(id: string): Promise<{ ok: boolean; reason?: string; error?: string; errorKind?: string | null; models?: ModelInfo[] }>;
  modelDownload(id: string): Promise<{ ok: boolean; reason?: string; error?: string; paused?: boolean; models?: ModelInfo[] }>;
  modelDownloadPause(id: string): Promise<{ ok: boolean }>;
  modelDiscard(id: string): Promise<{ ok: boolean; models?: ModelInfo[] }>;
  modelDelete(id: string): Promise<{ ok: boolean; reason?: string; models?: ModelInfo[] }>;
  settingsSet(args: unknown): Promise<{ ok: boolean }>;
  memorySettings(): Promise<{ ok: boolean; memorySettings?: {
    autoSummarize: boolean; historyTurnThreshold: number;
    maxSavedSessions: number; autoGenerateTitles: boolean;
  } | null }>;
  guideMark(key: string): Promise<{ ok: boolean; guideVisited?: string[] }>;
  guideVisited(): Promise<{ ok: boolean; guideVisited?: string[] }>;
  packsList(): Promise<{ ok: boolean; rows?: PackRowView[]; note?: string }>;
  packInstall(id: string): Promise<{ ok: boolean; reason?: string; error?: string; rows?: PackRowView[]; note?: string }>;
  packImportPath(path: string): Promise<{
    ok: boolean;
    outcome?: { status: string; reason?: string };
    rows?: PackRowView[];
    note?: string;
  }>;
  packFilePath(file: File): string;
  docFilePath(file: File): string;
  documentsImport(
    paths: string[],
    name?: string,
  ): Promise<{
    ok: boolean;
    reason?: string;
    name?: string;
    chunkCount?: number;
    warnings?: { name: string; reason: string; pagesRead?: number; pagesTotal?: number }[];
    searchPending?: boolean;
    /** Ronda 15 (H-2): las colecciones expulsadas por el presupuesto en este gesto, por su nombre. */
    evictedNames?: string[];
  }>;
  documentsList(): Promise<{
    ok: boolean;
    reason?: string;
    rows?: LibraryDocRow[];
    totalBytes?: number;
    budgetBytes?: number;
  }>;
  documentsSetActive(
    id: string,
    active: boolean,
  ): Promise<{ ok: boolean; reason?: string; rows?: LibraryDocRow[]; totalBytes?: number; budgetBytes?: number }>;
  documentsDelete(
    id: string,
  ): Promise<{ ok: boolean; reason?: string; rows?: LibraryDocRow[]; totalBytes?: number; budgetBytes?: number }>;
  documentsExport(id: string): Promise<{ ok: boolean; reason?: string; delivered?: string | null }>;
  packRemove(filename: string): Promise<{ ok: boolean; reason?: string; rows?: PackRowView[]; note?: string }>;
  packGuides(): Promise<{
    ok: boolean;
    reason?: string;
    sections?: { packId: string; name: string; guides: PackGuideRow[] }[];
  }>;
  packGuideRead(
    packId: string,
    guideId: number,
  ): Promise<{
    ok: boolean;
    reason?: string;
    doc?: { title: string; source: string; body: string } | null;
  }>;
  libraryData(): Promise<{
    ok: boolean;
    reason?: string;
    packs?: { id: string; name: string; outdated: boolean }[];
    factCount?: number;
    places?: {
      id: string;
      name: string;
      dataDate: string;
      totalPlaces: number;
      counts: Record<string, number>;
    }[];
  }>;
  memoryList(): Promise<{
    ok: boolean;
    reason?: string;
    facts?: MemoryFactRow[];
    notes?: MemoryNoteRow[];
    people?: MemoryPersonRow[];
    reminders?: MemoryReminderRow[];
  }>;
  memoryDelete(kind: string, id: string): Promise<{ ok: boolean; reason?: string }>;
  agendaData(): Promise<{
    ok: boolean;
    reason?: string;
    events?: AgendaEventRow[];
    contacts?: AgendaContactRow[];
    notices?: AgendaNoticeRow[];
  }>;
  noticeAct(args: unknown): Promise<{ ok: boolean; reason?: string }>;
  tasksList(): Promise<{ ok: boolean; reason?: string; tasks?: unknown[] }>;
  tasksSave(args: unknown): Promise<{ ok: boolean; reason?: string; errors?: string[] }>;
  tasksDelete(args: unknown): Promise<{ ok: boolean; reason?: string }>;
  actionLogList(): Promise<{ ok: boolean; reason?: string; actions?: ActionLogRow[] }>;
  actionLogUndo(id: number): Promise<{ ok: boolean; reason?: string }>;
  actionLogClear(): Promise<{ ok: boolean; reason?: string }>;
  networkLog(): Promise<{ ok: boolean; reason?: string; total?: number; entries?: NetworkLogRow[] }>;
  agendaEventSave(args: unknown): Promise<{ ok: boolean; reason?: string; event?: AgendaEventRow }>;
  agendaEventDelete(id: string): Promise<{ ok: boolean; reason?: string }>;
  agendaContactSave(args: unknown): Promise<{ ok: boolean; reason?: string; contact?: AgendaContactRow }>;
  agendaContactDelete(id: string): Promise<{ ok: boolean; reason?: string }>;
  agendaImportPreview(
    kind: string,
    path: string,
  ): Promise<{ ok: boolean; reason?: string; token?: string | null; summary?: AgendaImportSummary }>;
  agendaImportCommit(
    kind: string,
    token: string,
  ): Promise<{ ok: boolean; reason?: string; inserted?: number; summary?: AgendaImportSummary }>;
  agendaExport(kind: string): Promise<{ ok: boolean; reason?: string; content?: string; defaultName?: string }>;
  copyText(text: string): Promise<{ ok: boolean }>;
  openExternal(url: string): Promise<{ ok: boolean }>;
  confirmResponse(id: string, approved: boolean): void;
  onTurnToken(cb: (p: { conversationId: string; chunk: string }) => void): () => void;
  onTurnPhase(cb: (p: { phase: string }) => void): () => void;
  onConfirmRequest(cb: (p: ConfirmPayload) => void): () => void;
  /** Tarjetas de confirmación que la carcasa dio por respondidas en «no» (drenaje). */
  onConfirmCancelled(cb: (p: { ids: string[] }) => void): () => void;
  // API local (preload.ts, canales nido:local-api-*).
  localApiState(): Promise<LocalApiState | { ok: false; reason: string }>;
  localApiSet(args: { enabled?: boolean; port?: number }): Promise<LocalApiState | { ok: false; reason: string }>;
  localApiRotateKey(): Promise<LocalApiState | { ok: false; reason: string }>;
  onVaultLocked(cb: () => void): () => void;
  // Herramientas MCP (preload.ts, canales nido:mcp-*).
  mcpState(): Promise<McpStateResult>;
  mcpSave(server: { id: string; command: string; args: string[]; enabled: boolean }): Promise<McpStateResult>;
  mcpRemove(id: string): Promise<McpStateResult>;
  mcpSetEnabled(id: string, enabled: boolean): Promise<McpStateResult>;
  mcpReconnect(id: string): Promise<McpStateResult>;
  // Mensajes NIDO (preload.ts, canales nido:p2p-*).
  p2pState(): Promise<NidoPanelState>;
  p2pAcceptTerms(): Promise<NidoPanelState>;
  p2pLinkStart(): Promise<NidoPanelState>;
  p2pLinkStop(): Promise<NidoPanelState>;
  p2pPair(args: {
    code: string;
    disambiguation?: "replace" | "different_person" | "cancel";
    newName?: string;
    replaceTargets?: string[];
  }): Promise<{ ok: boolean; reason?: string; error?: string } & Record<string, unknown>>;
  p2pVerify(pkHex: string, verified: boolean): Promise<{ ok: boolean; reason?: string; error?: string }>;
  p2pConversation(pkHex: string): Promise<{ ok: boolean; reason?: string; messages?: NidoChatRow[] }>;
  p2pSend(pkHex: string, text: string): Promise<{ ok: boolean; reason?: string; error?: string } & Record<string, unknown>>;
  p2pConnect(alias: string): Promise<{ ok: boolean; reason?: string; error?: string }>;
  p2pBlock(pkHex: string, blocked: boolean): Promise<{ ok: boolean; reason?: string; error?: string }>;
  p2pDelete(pkHex: string): Promise<{ ok: boolean; reason?: string; error?: string }>;
  p2pReport(pkHex: string): Promise<{ ok: boolean; reason?: string; error?: string; already?: boolean }>;
  p2pRecoverIdentity(confirmed: boolean): Promise<NidoPanelState>;
  onP2PEvent(cb: (payload: unknown) => void): () => void;
  linkPending(args: { afterSeq: number }): Promise<{
    ok: boolean;
    seq?: number;
    resolution?: import("../../../src/desktop/enlaces.js").LinkResolution;
  }>;
  conversationSearch(args: { query: string }): Promise<{
    ok: boolean;
    reason?: string;
    hits?: { conversationId: string; messageIndex: number }[];
  }>;
  backupExport(args: { destPath: string; backupPassword: string; vaultPassword: string }): Promise<{
    ok: boolean;
    reason?: string;
    message?: string;
    entries?: string[];
  }>;
  // CPC-3: la memoria portable (nido-memory v1). Exportar
  // devuelve la identidad de esta exportación (se enseña
  // una vez y no se guarda); la previa de importar enseña
  // los conteos y la cabecera sin fusionar nada; el gesto
  // devuelve los conteos de la fusión, con los saltados.
  memoryExport(args: { destPath: string; vaultPassword: string }): Promise<{
    ok: boolean;
    reason?: string;
    message?: string;
    fileName?: string;
    counts?: PortableMemoryCounts;
    identity?: string;
  }>;
  memoryImportPreview(args: { srcPath: string; keyText: string }): Promise<{
    ok: boolean;
    reason?: string;
    counts?: PortableMemoryCounts;
    exportedAt?: string;
    appVersion?: string;
  }>;
  memoryImport(args: { srcPath: string; keyText: string }): Promise<{
    ok: boolean;
    reason?: string;
    counts?: PortableMemoryCounts & { skipped: number };
  }>;
  vaultRotateRequest(args: { password: string }): Promise<{ ok: boolean; reason?: string }>;
  // Superficies de bóveda (S-1 + PAQ-2): la vuelta del
  // respaldo (vista previa y gesto) y el borrado total.
  // La vista previa anuncia la versión del formato,
  // cuándo se hizo y qué bases trae; el gesto y el
  // borrado responden con su razón cuando no salen.
  backupRestorePreview(args: { srcPath: string }): Promise<{
    ok: boolean;
    reason?: string;
    version?: number;
    createdAt?: string;
    entries?: string[];
    legacy?: boolean;
  }>;
  backupRestore(args: {
    srcPath: string;
    backupPassword?: string;
    vaultPassword: string;
    noticeAccepted: boolean;
  }): Promise<{ ok: boolean; reason?: string; legacy?: boolean; names?: string[]; message?: string }>;
  // Canal D-1(a): la vuelta con el respaldo desde la
  // puerta bloqueada. La vista previa dirime el formato
  // (el v1 no entra: legacy-not-admitted) y el gesto crea
  // la contraseña de bóveda nueva en el acto y responde
  // con el nivel de custodia resultante y si bajó.
  backupRecoverPreview(args: { srcPath: string }): Promise<{
    ok: boolean;
    reason?: string;
    version?: number;
    createdAt?: string;
    entries?: string[];
    legacy?: boolean;
  }>;
  backupRecover(args: {
    srcPath: string;
    backupPassword?: string;
    newPassword: string;
    newPasswordConfirm: string;
    noticeAccepted: boolean;
  }): Promise<{
    ok: boolean;
    reason?: string;
    names?: string[];
    message?: string;
    custodyLevel?: string;
    custodyDropped?: boolean;
  }>;
  vaultWipe(args: { password: string; scopeAccepted: boolean }): Promise<{
    ok: boolean;
    reason?: string;
    names?: string[];
  }>;
  onLink(cb: (payload: { seq?: number }) => void): () => void;
  onNoticesShow(cb: (p: { target?: string }) => void): () => void;
  checkForUpdates(): Promise<unknown>;
  updateSourceConfigured(): Promise<{ configured?: boolean } | null>;
  // La voz (E9 paso 1): el dictado, por su proceso propio.
  voiceEngineState(): Promise<{ ok: boolean; state?: string }>;
  voiceDictationStart(): Promise<{ ok: boolean; reason?: string }>;
  voiceDictationStop(): Promise<{ ok: boolean }>;
  voiceDictationAudio(samples: ArrayBuffer): void;
  onVoiceEvent(cb: (p: VoiceSessionPayload) => void): () => void;
  // La lectura (E9 paso 2): Kokoro, en el mismo proceso de voz.
  voiceSpeakState(): Promise<{ ok: boolean; state?: string }>;
  voiceSynth(
    text: string,
    lang: string,
    auto?: boolean,
  ): Promise<{ ok: boolean; reason?: string; samples?: ArrayBuffer; sampleRate?: number }>;
  voiceSpeakRelease(): Promise<{ ok: boolean }>;
  // La tarjeta de activos de voz (E9 paso 5).
  voiceAssets(): Promise<{ ok: boolean; rows?: VoiceAssetRow[] }>;
  voiceAssetInstall(id: string): Promise<{ ok: boolean; reason?: string; error?: string }>;
  onVoiceAssetProgress(cb: (p: { id: string; done: number; total: number }) => void): () => void;
}

/** Una fila de la tarjeta de activos de voz. */
export interface VoiceAssetRow {
  id: string;
  label: string;
  kind: string;
  license: string;
  archiveBytes: number;
  state: string;
  verified: boolean;
}

/** El evento de sesión de dictado que llega del proceso de voz. */
export interface VoiceSessionPayload {
  type: "start" | "end" | "result" | "error";
  text?: string;
  code?: string;
  message?: string;
}

/** La foto de la API local (app/electron/localApi.ts, LocalApiStateDto). */
export interface LocalApiState {
  ok: true;
  unlocked: boolean;
  enabled: boolean;
  port: number;
  running: boolean;
  error: "port-in-use" | "start-failed" | null;
  key: string | null;
  baseUrl: string;
}

export interface ConfirmPayload {
  id: string;
  kind: string;
  tool: string;
  title?: string | null;
  scope: string | null;
  message: string;
}

declare global {
  interface Window {
    nido: NidoBridge;
  }
}

// Estado de los servidores MCP (app/electron/mcp.ts).
export interface McpServerView {
  id: string;
  command: string;
  args: string[];
  enabled: boolean;
  status: "off" | "starting" | "ready" | "error";
  error: "spawn-failed" | "exited" | "timeout" | "protocol" | "server-error" | "too-large" | "closed" | null;
  serverName: string | null;
  tools: { name: string; description: string }[];
  skipped: { name: string; reason: "unsupported-params" | "bad-name" | "too-many" }[];
  /** La lista llegó cortada del programa (tope de páginas): hay herramientas que no se ven. */
  toolsTruncated?: boolean;
}
export type McpStateResult =
  | { ok: true; unlocked: boolean; servers: McpServerView[] }
  | { ok: false; reason: string };
