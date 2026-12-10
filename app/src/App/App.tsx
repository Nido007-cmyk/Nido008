/**
 * La superficie de NIDO PC (tanda 14, acto 5: S-1 a S-11).
 *
 * Sustituye a la ventana del banco de E1 sobre la misma carcasa.
 * Todo lo que la superficie enseña viene del proceso principal
 * por el puente nombrado: la bóveda con su registro §8.9, el
 * turno entero, los modelos medidos contra el disco y el Acerca
 * de con su fuente única. La superficie no calcula estados que el
 * núcleo ya declara: la línea del modelo (P-1) lee la residencia
 * real y el modo del juez se lee del resultado del turno (T14R-7).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { exampleTap, type ExampleTapOutcome } from "../../../src/guide/exampleTap.js";
import { MAX_TOKENS_OPTIONS } from "../../../src/constants/personalities.js";
import { lessons as GUIDE_LESSONS } from "../../../src/guide/catalog.js";
import { ScheduledTasksCard } from "./ScheduledTasksCard.tsx";
import {
  buildSettingsSearchIndex,
  foldSettingsSearchText,
  settingsSearchLanding,
  settingsSearchMatches,
  settingsSearchWholeWordMatches,
} from "./settingsSearch.ts";
import { warningText } from "./warningText.ts";
import {
  formatRate,
  rateFromSamples,
  RATE_WINDOW_MS,
  type RateSample,
} from "./downloadRate.ts";
import { createStreamBuffer, type StreamBuffer } from "./streamBuffer.ts";
import {
  recentGroup,
  recentStamp,
  turnStamp,
  type RecentGroupId,
} from "./timeText.ts";
import { filterMemoryRows } from "./memorySearch.ts";
import { networkLogView } from "./networkLogRows.ts";
import { snippetAround } from "./searchSnippet.ts";
import { LOCAL_TOOLS } from "../../../src/agent/tools/manifest.js";
import { startListening, stopListening } from "../../../src/voice/voiceInput.js";
import { speakText, stopSpeaking } from "../../../src/voice/tts.js";
import { CPR_GUIDE } from "../../../src/cpr/cprCoach.js";
import { defaultLangForLocale } from "../../../src/i18n/defaultLang.js";
import { presentAnswer } from "../../../src/services/answerFormat.js";
import { summarizeProvenance, type SentenceProvenance } from "../../../src/rag/provenance.js";
import { isEmergencyText } from "../../../src/routing/emergencyGate.js";
import { resolveShortcut, shortcutSheetRows } from "../../../src/desktop/atajos.js";
import {
  acceptDrop,
  discardAttachment,
  type AttachmentChip,
} from "../../../src/desktop/caida.js";
import { acceptPaste } from "../../../src/desktop/pegado.js";
import {
  conversationToMarkdown,
  conversationToPlainText,
  dragOutPayload,
  exportFileSlug,
  saveExport,
} from "../../../src/desktop/exportacion.js";
import { composePanelFigures } from "../../../src/desktop/panel.js";
import {
  closeSplit,
  closedSplit,
  openSplit,
  splitPresentation,
  type SplitState,
} from "../../../src/desktop/dividida.js";
import {
  FONT_SCALE_STEPS,
  fontScaleFactor,
  resetFontScaleStep,
  stepFontScale,
} from "../../../src/desktop/zoom.js";
import {
  composePaletteItems,
  searchPaletteItems,
  type PaletteItem,
} from "../../../src/desktop/paleta.js";
import { PACK_CATALOG } from "../../../src/models/packCatalog.js";
import type { FontScale } from "../../../src/models/settings.js";
import {
  installTtsPort,
  installVoicePort,
  releaseSpeechEngine,
  setReserveOffered,
  stopVoiceCapture,
  systemVoicePresent,
} from "./voicePort.ts";
import { voiceSurfaceState } from "../../../src/voice/voiceSurface.js";

// ---------------------------------------------------------------------
// El puente, tipado en su forma
// ---------------------------------------------------------------------

/** Una fila de la sección de paquetes (paso 8 de E5), en su forma servida. */
interface PackRowView {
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
interface PackGuideRow {
  id: number;
  key: string;
  lang: string;
  title: string;
  category: string;
  region: string;
  sources: string;
  verified: string;
}

interface LibraryDocRow {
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
interface MemoryFactRow {
  id: string;
  content: string;
  // Ronda 16 (H-3 de la caza post-E12 16): la fuente ya
  // viajaba entera en el Fact que el canal sirve; era
  // este tipo el que la cortaba. La unión es la del
  // esquema del almacén («user» | «inferred» | «peer»).
  source: "user" | "inferred" | "peer";
}
interface MemoryNoteRow {
  id: string;
  title: string;
  body: string;
}
interface MemoryPersonRow {
  id: string;
  name: string;
  notes?: string;
}
interface MemoryReminderRow {
  id: string;
  text: string;
  due_at: string | null;
  repeat?: "day" | "week" | "month" | "year" | null;
  done: number;
  dueLabel: string | null;
}

/** Las filas del historial de acciones (O-12): la forma del
 * almacén guardado que el canal `nido:action-log-list` sirve. */
interface ActionLogRow {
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
interface NetworkLogRow {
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
interface AgendaEventRow {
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
interface AgendaNoticeRow {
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
interface AgendaContactRow {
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
interface AgendaImportDiscarded {
  code: string;
  label: string | null;
  prop: string | null;
  text: string;
}

interface AgendaImportNamedGroup {
  count: number;
  names: string[];
}

interface AgendaImportSummary {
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
interface MeasureInfo {
  speedTokPerSec: number | null;
  generations: number;
  memoryBytes: number | null;
  contextSize: number | null;
  gpuLayers: number | null;
  flashAttention: boolean | null;
  measuredAt: number;
}

interface ModelInfo {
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

interface StoredTurn {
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
  /** La marca persistida de «Reportar» de esta respuesta. */
  reportedAt?: string;
}

interface Conv {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: StoredTurn[];
  summary: string | null;
  summarizedTurns: number;
}

interface AboutData {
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
interface EmergencyNumberDto {
  key: string;
  value: string;
  label: string;
  note: string | null;
}

interface EmergencyCardDto {
  code: string;
  name: string;
  where: string;
  numbers: EmergencyNumberDto[];
  sources: Array<{ title: string; url: string; checked: string }>;
}

interface CrisisCardDto {
  code: string;
  name: string;
  lines: EmergencyNumberDto[];
  sources: Array<{ title: string; url: string; checked: string }>;
}

interface Boot {
  ok: boolean;
  vault: { exists: boolean; unlocked: boolean };
  prefs: {
    theme: "daylight" | "night";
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
  about: AboutData;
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
interface ResearchPlanData {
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

type ResearchStyleId = ResearchPlanData["style"];

/** E10 (paso 6): el resumen de una sesión guardada, para la lista. */
interface ResearchSessionSummaryData {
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
interface ResearchTurnData {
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

interface NidoBridge {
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
  onVaultLocked(cb: () => void): () => void;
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
  backupExport(args: { destPath: string; backupPassword: string }): Promise<{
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
  memoryExport(args: { destPath: string }): Promise<{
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

interface ConfirmPayload {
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

// ---------------------------------------------------------------------
// Ayudas de texto
// ---------------------------------------------------------------------

type Strings = Record<string, Record<string, unknown>>;

/** UI B · UI-5: el toast de §8.3 de DISENO-PC («hecho,
 * deshecho»). Un solo toast vivo: un hecho nuevo
 * sustituye al anterior, que es la conducta de los
 * avisos breves. El de hecho vive TOAST_FACT_MS; el de
 * borrado vive lo que el canal del pendiente sirvió en
 * undoWindowMs (una sola verdad para la ventana: la
 * del principal), que viaja en la acción. */
export const TOAST_FACT_MS = 5_000;

export interface ToastAction {
  label: string;
  run: () => void;
  /** La vida del toast cuando la manda el principal
   * (la ventana de deshacer del borrado). Sin ella, el
   * toast es de hecho y vive TOAST_FACT_MS. */
  lifetimeMs?: number;
}

export type NotifyFn = (text: string, action?: ToastAction) => void;

const ToastContext = createContext<NotifyFn>(() => undefined);

/** El anfitrión del toast: pinta el aviso vivo con su
 * acción (un botón de verdad, enfocable, sin robar el
 * foco) y su descarte. Vive una sola vez, en la raíz. */
function ToastHost({
  toast,
  P,
  onDismiss,
  onAction,
}: {
  toast: { text: string; action?: ToastAction } | null;
  P: (k: string) => string;
  onDismiss: () => void;
  onAction: () => void;
}) {
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && (
        <button className="btn toast-action" onClick={onAction}>
          {toast.action.label}
        </button>
      )}
      <button className="toast-dismiss" onClick={onDismiss} aria-label={P("toastDismiss")}>
        ×
      </button>
    </div>
  );
}

function lookup(strings: Strings, section: string, key: string): string {
  let value: unknown = strings?.[section];
  for (const part of key.split(".")) {
    value = (value as Record<string, unknown> | undefined)?.[part];
  }
  return typeof value === "string" ? value : key;
}

/** F-26: resuelve una clave i18n entera («licenses.notes.lfm»)
 * en el árbol de cadenas: su primer tramo es la sección. La
 * ficha de modelos la usa con la clave de la nota que el DTO
 * sirve desde el registro de licencias. */
function lookupPath(strings: Strings, keyPath: string): string {
  const at = keyPath.indexOf(".");
  return at === -1 ? keyPath : lookup(strings, keyPath.slice(0, at), keyPath.slice(at + 1));
}

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(vars[k] ?? ""));
}

// B-2 del clúster de Biblioteca: la letra de los avisos de la
// importación, compartida por la tarjeta que importa y por el
// detalle de la Biblioteca. El mapa cubre el vocabulario
// entero de razones del importador (ImportWarningReason del
// núcleo); una razón fuera del mapa se pinta tal cual, nunca
// se esconde.
const WARNING_REASON_KEYS: Record<string, string> = {
  noText: "libDocsWarnNoText",
  ocrFailed: "libDocsWarnOcrFailed",
  ocrEmpty: "libDocsWarnOcrEmpty",
  imageNoOcr: "libDocsWarnImageNoOcr",
  unsupported: "libDocsWarnUnsupported",
  pdfPassword: "libDocsWarnPdfPassword",
  pdfUnreadable: "libDocsWarnPdfUnreadable",
  alreadyImported: "libDocsWarnAlreadyImported",
  similarImported: "libDocsWarnSimilarImported",
  ocrTruncated: "libDocsWarnOcrTruncated",
  imageTooManyPixels: "libDocsWarnImageTooManyPixels",
  // Segunda auditoría (F-21): las tres razones que nacen en la
  // respuesta del canal de importación por ficheros.
  tooLarge: "libDocsWarnTooLarge",
  tooManyChunks: "libDocsWarnTooManyChunks",
  scannedNoOcr: "libDocsWarnScannedNoOcr",
};

function warningLine(
  P: (k: string) => string,
  w: { name: string; reason: string; pagesRead?: number; pagesTotal?: number },
): string {
  // Ronda 15 (H-3): la línea del tope de OCR lleva sus dos
  // números — sin ellos el aviso sería otra forma del
  // silencio que la cura viene a cerrar.
  if (w.reason === "ocrTruncated" && w.pagesRead != null && w.pagesTotal != null) {
    return `${w.name} — ${fill(P("libDocsWarnOcrTruncated"), { read: String(w.pagesRead), total: String(w.pagesTotal) })}`;
  }
  const key = WARNING_REASON_KEYS[w.reason];
  return `${w.name} — ${key ? P(key) : w.reason}`;
}

function gb(bytes: number): string {
  return (bytes / 1024 ** 3).toFixed(1).replace(".", ",");
}

/** G-1: la velocidad medida, con el formato de gb() (un decimal, coma decimal). */
function rate(tokPerSec: number): string {
  return tokPerSec.toFixed(1).replace(".", ",");
}

type Section = "chat" | "emergency" | "agenda" | "library" | "memory" | "nido" | "modelos" | "settings";

// Las secciones de la barra: la Agenda de PC nace en E7
// (paso 6) y entra tercera, como su asiento de apertura dejó
// escrito contra E7-DECISIONES §4.2; su glifo `agenda` ya
// vivía en el registro desde la tanda 14.
const NAV: { id: Section; icon: string; key: string }[] = [
  { id: "chat", icon: "chat", key: "navChat" },
  { id: "emergency", icon: "warning", key: "navEmergency" },
  { id: "agenda", icon: "agenda", key: "navAgenda" },
  { id: "library", icon: "knowledge", key: "navLibrary" },
  { id: "memory", icon: "memory", key: "navMemory" },
  { id: "nido", icon: "pairing", key: "navNido" },
  { id: "modelos", icon: "models", key: "navModels" },
  { id: "settings", icon: "settings", key: "navSettings" },
];

// ---------------------------------------------------------------------
// La puerta de la bóveda
// ---------------------------------------------------------------------

function VaultGate({
  boot,
  onDone,
  onOpenEmergency,
}: {
  boot: Boot;
  onDone: () => void;
  onOpenEmergency?: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const creating = !boot.vault.exists;

  const submit = async () => {
    setError(null);
    if (creating) {
      // Length in CODE POINTS, the core's own count: wrap() counts code
      // points, so UTF-16 units would let an astral password pass this
      // gate and throw inside wrap(). And the one form whose copy says
      // there is no recovery confirms what was typed before creating.
      if ([...password].length < 8) {
        setError(P("vaultShort"));
        return;
      }
      if (password !== password2) {
        setError(P("vaultMismatch"));
        return;
      }
    }
    setBusy(true);
    // §10.3: si el canal cae, busy se suelta en el finally;
    // sin esto la puerta quedaba ocupada para siempre.
    try {
      const r = creating
        ? await window.nido.vaultCreate(password)
        : await window.nido.vaultUnlock(password);
      if (r.ok) onDone();
      else if (!creating && r.reason === "vault-corrupt") setError(P("vaultCorrupt"));
      else if (creating && r.reason === "already-exists") setError(P("vaultExists"));
      else if (creating && r.reason === "password-too-short") setError(P("vaultShort"));
      else setError(P("vaultWrong"));
    } catch {
      // La caída no nombra una razón que no se cobró.
    } finally {
      setBusy(false);
    }
  };

  // Canal D-1(a): la vuelta con el respaldo desde la
  // puerta bloqueada. La entrada solo existe con bóveda
  // presente y bloqueada (con la bóveda abierta manda la
  // tarjeta de Ajustes, y el canal lo guarda con
  // session-open). La sub-vista sigue el patrón de la
  // tarjeta: elegir el fichero trae primero la vista
  // previa del principal, que dirime el formato (el v1
  // no entra por esta puerta y su nota lo dice sin pedir
  // contraseña); el gesto exige la casilla del aviso, y
  // el aviso lo vuelve a exigir el principal antes de
  // leer un byte. Si sale, la app se reinicia bloqueada
  // bajo la contraseña nueva: esta vista no vuelve.
  const [recoverOpen, setRecoverOpen] = useState(false);
  const recoverFileRef = useRef<HTMLInputElement | null>(null);
  const [recoverPath, setRecoverPath] = useState<string | null>(null);
  const [recoverPreview, setRecoverPreview] = useState<{
    version: number;
    createdAt: string;
    entries: string[];
  } | null>(null);
  const [recoverBackupPw, setRecoverBackupPw] = useState("");
  const [recoverNewPw, setRecoverNewPw] = useState("");
  const [recoverNewPw2, setRecoverNewPw2] = useState("");
  const [recoverConfirm, setRecoverConfirm] = useState(false);
  const [recoverNote, setRecoverNote] = useState<string | null>(null);
  const [recoverBusy, setRecoverBusy] = useState<"preview" | "recover" | null>(null);

  const recoverFailNote = (reason?: string, names?: string[]): string => {
    switch (reason) {
      case "backup-password-wrong":
        return P("vaultRestoreWrongBackupPassword");
      case "backup-password-required":
        return P("vaultRestorePasswordRequired");
      case "too-new":
        return P("vaultRestoreTooNew");
      case "orphans":
        return fill(P("vaultRestoreOrphans"), { names: (names ?? []).join(", ") });
      case "corrupt":
      case "unreadable":
        return P("vaultRestoreCorrupt");
      case "notice-required":
        return P("vaultRestoreNoticeRequired");
      case "session-open":
        return P("vaultRecoverSessionOpen");
      case "legacy-not-admitted":
        return P("vaultRecoverLegacyNotAdmitted");
      case "new-password-too-short":
        return P("vaultShort");
      case "new-password-mismatch":
        return P("vaultMismatch");
      default:
        return P("vaultRestoreFailed");
    }
  };

  const onRecoverFile = async (f: File | null) => {
    if (!f) return;
    setRecoverNote(null);
    setRecoverPreview(null);
    setRecoverPath(null);
    setRecoverConfirm(false);
    const p = window.nido.docFilePath(f);
    if (!p) {
      setRecoverNote(P("vaultRestoreCorrupt"));
      return;
    }
    setRecoverBusy("preview");
    try {
      const r = await window.nido.backupRecoverPreview({ srcPath: p }).catch(() => null);
      if (!r || !r.ok) {
        setRecoverNote(recoverFailNote(r?.reason));
        return;
      }
      setRecoverPath(p);
      setRecoverPreview({
        version: r.version ?? 0,
        createdAt: r.createdAt ?? "",
        entries: r.entries ?? [],
      });
    } finally {
      setRecoverBusy(null);
    }
  };

  const doRecover = async () => {
    if (!recoverPath || !recoverPreview) return;
    setRecoverBusy("recover");
    try {
      const r = await window.nido
        .backupRecover({
          srcPath: recoverPath,
          backupPassword: recoverBackupPw,
          newPassword: recoverNewPw,
          newPasswordConfirm: recoverNewPw2,
          noticeAccepted: recoverConfirm,
        })
        .catch(() => null);
      // Si la app no salió, el gesto fue rechazado.
      if (r && !r.ok) setRecoverNote(recoverFailNote(r.reason, r.names));
      else if (!r) setRecoverNote(P("vaultRestoreFailed"));
    } finally {
      setRecoverBusy(null);
    }
  };

  return (
    <div className="vault-gate">
      <div className="card vault-card">
        <img src="/mascot-nido.png" alt="" />
        <h2>{creating ? P("vaultCreateTitle") : P("vaultUnlockTitle")}</h2>
        <p>{creating ? P("vaultCreateBody") : P("vaultUnlockBody")}</p>
        {!creating && boot.restoreUndoneAtBoot && <p>{P("vaultRestoreUndoneAtBoot")}</p>}
        <input
          type={showPw ? "text" : "password"}
          value={password}
          aria-label={P("vaultPassword")}
          placeholder={P("vaultPassword")}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
          autoFocus
        />
        {creating && (
          <input
            type={showPw ? "text" : "password"}
            value={password2}
            aria-label={P("vaultPasswordConfirm")}
            placeholder={P("vaultPasswordConfirm")}
            onChange={(e) => setPassword2(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
          />
        )}
        <label className="check-row">
          <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
          <span>{P("vaultShow")}</span>
        </label>
        {error && <p className="vault-error">{error}</p>}
        <button className="btn primary" disabled={busy || password.length === 0} onClick={() => void submit()}>
          {busy ? (creating ? P("vaultCreating") : P("vaultUnlocking")) : creating ? P("vaultCreate") : P("vaultUnlock")}
        </button>
        {onOpenEmergency && (
          <button className="btn" disabled={busy} onClick={onOpenEmergency}>
            {P("emergencyLockedOpen")}
          </button>
        )}
        {!creating && (
          <button className="btn" disabled={busy} onClick={() => setRecoverOpen((v) => !v)}>
            {P("vaultRecoverEntry")}
          </button>
        )}
        {!creating && recoverOpen && (
          <>
            <h3>{P("vaultRecoverTitle")}</h3>
            <p>{P("vaultRecoverBody")}</p>
            <input
              ref={recoverFileRef}
              type="file"
              accept=".nidbackup"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.target.value = "";
                void onRecoverFile(f);
              }}
            />
            <button
              className="btn"
              disabled={recoverBusy !== null}
              onClick={() => recoverFileRef.current?.click()}
            >
              {recoverBusy === "preview" ? P("vaultRestoreChecking") : P("vaultRestorePick")}
            </button>
            {recoverPreview && recoverPath && (
              <>
                <p>
                  {fill(P("vaultRestoreFile"), {
                    name: recoverPath.split(/[\\/]/).pop() ?? recoverPath,
                    date: recoverPreview.createdAt,
                    entries: recoverPreview.entries.join(", "),
                  })}
                </p>
                <div className="field">
                  <label htmlFor="vault-recover-backup-password">{P("vaultRestoreBackupPassword")}</label>
                  <input
                    id="vault-recover-backup-password"
                    type="password"
                    value={recoverBackupPw}
                    onChange={(e) => setRecoverBackupPw(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label htmlFor="vault-recover-new-password">{P("vaultRecoverNewPassword")}</label>
                  <input
                    id="vault-recover-new-password"
                    type="password"
                    value={recoverNewPw}
                    onChange={(e) => setRecoverNewPw(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                <div className="field">
                  <label htmlFor="vault-recover-password-confirm">{P("vaultPasswordConfirm")}</label>
                  <input
                    id="vault-recover-password-confirm"
                    type="password"
                    value={recoverNewPw2}
                    onChange={(e) => setRecoverNewPw2(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                <label className="row-line">
                  <span>{P("vaultRecoverConfirm")}</span>
                  <input
                    type="checkbox"
                    checked={recoverConfirm}
                    onChange={(e) => setRecoverConfirm(e.target.checked)}
                  />
                </label>
                <button
                  className="btn primary"
                  disabled={
                    !recoverConfirm ||
                    recoverBackupPw.length === 0 ||
                    recoverNewPw.length === 0 ||
                    recoverBusy !== null
                  }
                  onClick={() => void doRecover()}
                >
                  {P("vaultRecoverButton")}
                </button>
              </>
            )}
            {recoverNote && <p className="vault-error">{recoverNote}</p>}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * H-3: la superficie de emergencias con la bóveda
 * bloqueada. Una vista estática y de solo lectura: se
 * pinta entera desde la foto del bootstrap y la guía
 * del paquete del renderizador, sin llamar a ningún
 * canal, y su único gesto es volver al formulario de
 * la puerta. Enseña la tabla fija en su orden sellado
 * y la tarjeta del número de la región gobernada la
 * última; ningún dato de la bóveda entra aquí. Si la
 * foto bloqueada no se pudo componer, enseña la frase
 * honesta del estado degradado y no pinta la tabla a
 * medias.
 */
function LockedEmergencyView({ boot, onBack }: { boot: Boot; onBack: () => void }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const E = (k: string) => lookup(s, "emergency", k);
  const locked = boot.emergencyLocked ?? null;
  if (!locked) {
    return (
      <div className="vault-gate">
        <div className="card vault-card">
          <h2>{P("emergencyTitle")}</h2>
          <div className="emergency-card">
            <h3>{E("unavailableTitle")}</h3>
            <p>{E("unavailableBody")}</p>
          </div>
          <button className="btn" onClick={onBack}>
            {P("emergencyLockedBack")}
          </button>
        </div>
      </div>
    );
  }
  const paragraphs = (text: string) =>
    text.split("\n\n").map((piece, i) => <p key={i}>{piece}</p>);
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card">
          <h2>{P("emergencyTitle")}</h2>
          <p>{P("emergencyLockedBody")}</p>
          <div className="emergency-card">{paragraphs(locked.selfHarm)}</div>
          <div className="emergency-card">{paragraphs(locked.coSymptoms)}</div>
          <div className="emergency-card">{paragraphs(locked.coHazard)}</div>
          <div className="emergency-card">
            <h3>{CPR_GUIDE[boot.prefs.lang].title}</h3>
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.before}</p>
            {CPR_GUIDE[boot.prefs.lang].before.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.compressions}</p>
            {CPR_GUIDE[boot.prefs.lang].compressions.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.breaths}</p>
            {CPR_GUIDE[boot.prefs.lang].breaths.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.stop}</p>
            {CPR_GUIDE[boot.prefs.lang].stop.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
          {locked.card ? (
            <div className="emergency-card">
              <h3>{locked.card.name}</h3>
              {locked.card.numbers[0] && (
                <p className="emergency-first">
                  {locked.card.numbers[0].value}
                  <span className="emergency-first-label">{locked.card.numbers[0].label}</span>
                </p>
              )}
              {locked.card.numbers.slice(1).map((n) => (
                <p key={n.key} className="emergency-number">
                  <strong>{n.value}</strong> — {n.label}
                  {n.note ? ` · ${n.note}` : ""}
                </p>
              ))}
              {locked.crisis && locked.crisis.lines.length > 0 && (
                <>
                  <p className="section-label">{E("crisisTitle")}</p>
                  {locked.crisis.lines.map((n) => (
                    <p key={n.key} className="emergency-number">
                      <strong>{n.value}</strong> — {n.label}
                      {n.note ? ` · ${n.note}` : ""}
                    </p>
                  ))}
                </>
              )}
              {locked.card.sources[0] && (
                <p className="emergency-source">
                  {fill(E("checked"), {
                    date: locked.card.sources[0].checked,
                    source: locked.card.sources[0].title,
                  })}
                </p>
              )}
              <p className="emergency-source">{P("emergencyDialFromPhone")}</p>
            </div>
          ) : (
            <div className="emergency-card">
              {locked.numberText ? paragraphs(locked.numberText) : null}
              <p className="emergency-source">{P("emergencyDialFromPhone")}</p>
            </div>
          )}
          <button className="btn" onClick={onBack}>
            {P("emergencyLockedBack")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * La capa de texto para personas de los avisos del turno (§1.5:
 * ningún código crudo en pantalla). Los avisos conocidos se dicen
 * en llano; uno desconocido se enseña como aviso interno genérico,
 * nunca como su código. El dato crudo queda en el resultado del
 * turno, que es donde la pasada lo cobra.
 */
/** El veredicto de encaje en llano (H-M4): cuatro estados. */
function fitText(fit: string, redSource: string | null | undefined, P: (k: string) => string): string {
  if (fit === "green") return P("recommendationFit");
  if (fit === "yellow") return P("fitYellow");
  // La fuente del rojo (la 0.1.116 del móvil): la
  // letra del momento solo con la fuente del
  // momento; un rojo sin fuente se lee como de
  // aparato, la conducta histórica de la insignia.
  if (fit === "red") return redSource === "moment" ? P("fitRedMoment") : P("recommendationNoFit");
  return P("fitUnknown");
}



// ---------------------------------------------------------------------
// La app entera
// ---------------------------------------------------------------------

export function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [bootFailed, setBootFailed] = useState(false);
  // #118-B: el banco de velocidad en curso, en la raíz: la
  // puerta de envío del chat lo consulta y no abre turno
  // mientras el banco corre (la otra mitad vive en el
  // proceso, en la bandera del canal).
  const [benchRunning, setBenchRunning] = useState(false);
  const [section, setSection] = useState<Section>("chat");
  const [settingsTab, setSettingsTab] = useState<string>("about");
  const [currentId, setCurrentId] = useState<string | null>(null);
  // F-UI-10 (a-i): el estado de vuelo del turno vive en la
  // raíz, no en la instancia del chat: la vista se desmonta
  // al navegar y la instancia nueva nacía con «sin vuelo»
  // mientras el principal seguía drenando el turno parado,
  // con lo que el reenvío salía y moría en la guarda tardía.
  // En la raíz, la remonta hereda el vuelo y el asentamiento
  // del envío lo libera sea cual sea la vista montada.
  const [sending, setSending] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // E11 (paso 1): la hoja de atajos y el buscador global
  // viven en la raíz con la paleta: el mapa de la ventana
  // se decide aquí, y la vista del chat registra sus
  // costuras (ir al final, buscar dentro) en la referencia.
  const [shortcutSheetOpen, setShortcutSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // UI-16 (DISENO-PC §8.1): el régimen estrecho y su
  // cajón. El estado nace con la forma del mediumRegime
  // de la vista del chat (matchMedia con su efecto y su
  // limpieza), a 799, y vive en la raíz porque gobierna
  // la carcasa entera. Nada se persiste: ninguna
  // preferencia nace ni se toca, y al cruzar el borde a
  // 800 o más el cajón nace cerrado (el estado no
  // sobrevive al cambio de régimen).
  const [narrowRegime, setNarrowRegime] = useState(
    () => window.matchMedia("(max-width: 799px)").matches,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 799px)");
    const onChange = () => {
      setNarrowRegime(mq.matches);
      if (!mq.matches) setDrawerOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // UI-16: el par de foco del cajón, en la forma de
  // T-UI-B para el panel: al abrir se guarda a quien
  // abrió y el foco entra en el cajón; al cerrar, el
  // foco vuelve al botón de la tira. Si el cierre viene
  // del cruce de régimen, la tira ya no existe y la
  // devolución no encuentra botón: no ocurre.
  const drawerButtonRef = useRef<HTMLButtonElement>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  const drawerWasOpenRef = useRef(false);
  useEffect(() => {
    if (drawerOpen && !drawerWasOpenRef.current) {
      drawerOpenerRef.current = document.activeElement as HTMLElement | null;
      document.querySelector<HTMLElement>(".sidebar .btn.primary")?.focus();
    } else if (!drawerOpen && drawerWasOpenRef.current) {
      drawerButtonRef.current?.focus();
    }
    drawerWasOpenRef.current = drawerOpen;
  }, [drawerOpen]);
  const chatKeysRef = useRef<{ goEnd?: () => void; openFind?: () => void }>({});
  // T-UI-B (S-3): la acción de la paleta o del mapa que
  // solo habla dentro del chat y se pide fuera de él no
  // calla: queda pendiente aquí, en la raíz, y la vista
  // del chat la ejecuta al montar por la misma costura.
  const [pendingChatAction, setPendingChatAction] = useState<
    "search-in-chat" | "go-end" | null
  >(null);
  const clearPendingChatAction = useCallback(() => setPendingChatAction(null), []);
  // E11 (paso 7): el enlace nido:// que llega de fuera. El
  // principal lo retiene y lo resuelve contra el mundo de
  // la sesión; aquí solo se aplica su resolución (navegar
  // o avisar) y se recuerda el último número aplicado.
  const [guideLink, setGuideLink] = useState<{ id: string; seq: number } | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  // AJ-2: la fecha del aviso de ajustes restablecidos que
  // la persona ya cerró en esta sesión (la foto consume el
  // marcador al servirlo, así que la tarjeta no vuelve ni
  // en la sesión ni entre sesiones; este estado solo la
  // esconde tras el cierre).
  const [recoveryDismissedAt, setRecoveryDismissedAt] = useState<string | null>(null);
  const lastLinkSeq = useRef(0);
  // E11 (paso 9): el salto pedido por el buscador global:
  // la vista del chat lo cobra al montar o al cambiar.
  const [jumpRequest, setJumpRequest] = useState<{ index: number; seq: number } | null>(null);
  // E7 (paso 6): la ruta interna de la ficha,
  // `#/agenda/contacto/<id>`, abre la Agenda con esa ficha.
  const [agendaContactId, setAgendaContactId] = useState<string | null>(null);
  useEffect(() => {
    const applyHash = () => {
      const m = /^#\/agenda\/contacto\/(.+)$/.exec(window.location.hash);
      if (m) {
        setAgendaContactId(decodeURIComponent(m[1]));
        setSection("agenda");
      }
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);
  const [welcomeSeen, setWelcomeSeen] = useState(false);
  // Ronda 12, cura 1: la semilla del ejemplo es de un solo
  // uso: la vista la consume al escribirla (la raíz la anula
  // en el mismo pase) y por eso ya no lleva el campo seq,
  // que nació como mecanismo de consumo y nunca tuvo
  // lector. Junto a ella vive el texto que la persona hizo
  // suyo sobre el ejemplo: la raíz lo guarda y la vista lo
  // vuelve a escribir en cada montaje, hasta que la persona
  // lo envía o lo deja vacío.
  const [guideDraft, setGuideDraft] = useState<{ text: string } | null>(null);
  const [seededText, setSeededText] = useState<string | null>(null);
  const [learnSignal, setLearnSignal] = useState(0);
  // UI B · UI-5: el estado del toast vive en la raíz
  // (un solo toast vivo para toda la app) y su
  // temporizador de desaparición con él: el de hecho
  // vive TOAST_FACT_MS y el de borrado lo que el canal
  // del pendiente sirvió en su undoWindowMs.
  const [toast, setToast] = useState<{ text: string; action?: ToastAction } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const notify = useCallback<NotifyFn>((text, action) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ text, action });
    toastTimer.current = window.setTimeout(
      () => setToast(null),
      action?.lifetimeMs ?? TOAST_FACT_MS,
    );
  }, []);
  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const refresh = useCallback(async () => {
    let b: Boot;
    try {
      b = await window.nido.bootstrap();
    } catch {
      // El arranque no se traga su propio fallo (auditoría del
      // arranque): sin bootstrap no hay ni idioma cargado, así
      // que la pantalla de fallo habla el idioma del sistema y
      // ofrece reintentar.
      setBootFailed(true);
      return;
    }
    setBootFailed(false);
    // H-M2, la mitad del renderizador: un bootstrap que vuelve
    // sin sus listas no puede tumbar la app en blanco; se lee
    // con las listas vacías y la puerta de la bóveda manda.
    if (!Array.isArray(b.conversations)) b.conversations = [];
    if (!Array.isArray(b.models)) b.models = [];
    setBoot(b);
    if (b.conversations.length > 0 && currentId == null) {
      setCurrentId(b.conversations[0].id);
    }
  }, [currentId]);

  // La guía (pasada de la guía): el toque de un ejemplo pasa por
  // la costura exampleTap, que escribe en el compositor y nunca
  // envía; y las vías del gancho (el pie del Acerca de y la
  // entrada de Ajustes) aterrizan en Biblioteca con la sección
  // «Aprende» en su índice. Viven con los demás hooks, antes de
  // cualquier retorno temprano: tras un retorno serían más hooks
  // que en el render de la puerta y React tumba la app (error
  // 310, cazado por la pasada de aceptación en vivo).
  // Ronda 12, cura 1: el consumo de la semilla. La vista lo
  // llama en el mismo efecto que escribe el ejemplo, y la
  // raíz anula la semilla en ese pase: entre la escritura y
  // el consumo no existe un render en el que la semilla
  // siga viva, así que ninguna vuelta posterior a la
  // sección puede re-escribirla.
  const onGuideDraftConsumed = useCallback(() => setGuideDraft(null), []);
  // El escritor único de la semilla: los tres caminos que
  // siembran (el ejemplo de Aprende, el aterrizaje de la
  // primera descarga y el onIdea de la bienvenida) pasan
  // por aquí, así el consumo y el agotamiento se gobiernan
  // en un solo sitio. El gesto nuevo manda sobre el texto
  // guardado de la persona: tocar otro ejemplo lo limpia,
  // porque el toque es su intención viva y el texto
  // guardado es un borrador que ella ya dejó al salir. Es
  // la única vía en la que ese texto muere sin envío ni
  // borrado, y queda declarada aquí.
  const plantExample = useCallback((outcome: ExampleTapOutcome) => {
    setGuideDraft({ text: outcome.composerText });
    setSeededText(null);
    setWelcomeSeen(true);
    setSection(outcome.navigateTo);
  }, []);
  const onGuideExample = useCallback((text: string) => {
    plantExample(exampleTap(text));
  }, [plantExample]);
  const goLearn = useCallback(() => {
    setLearnSignal((n) => n + 1);
    setSection("library");
  }, []);

  // M-2 (PV-puerta): el aterrizaje al completarse la primera
  // descarga. El gestor lo llama solo cuando la descarga
  // terminó, el modelo quedó cargado por la vía de hoy y no
  // había conversación viva: la persona aparece en el chat
  // con el primer ejemplo de la guía ya escrito en el
  // compositor, sin enviarlo, por la misma costura que el
  // toque de un ejemplo usa. Si el ejemplo no se resolviera
  // (árbol de guía vacío), el aterrizaje ocurre igual, sin
  // borrador: el modelo que por fin existe es el hecho; el
  // ejemplo es su adorno, no su puerta.
  const onFirstModelReady = useCallback(() => {
    const guide = boot
      ? ((boot.strings as Record<string, unknown>).guide as GuideTree | undefined)
      : undefined;
    const lesson = guide?.modules
      .find((m) => m.id === "empezar")
      ?.lessons.find((l) => l.id === "hablar-con-nido");
    const example = lesson?.examples[0];
    if (example) {
      plantExample(exampleTap(example));
      return;
    }
    setWelcomeSeen(true);
    setSection("chat");
  }, [boot, plantExample]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // E11 (paso 7): la recogida del enlace retenido: al
  // aviso en caliente, al arrancar y tras desbloquear (la
  // resolución «hold» no se marca aplicada: la ruta se
  // dirime cuando la bóveda abre, sin que un id existente
  // y uno inexistente se distingan antes).
  const pullLink = useCallback(async () => {
    if (!boot) return;
    const r = await window.nido
      .linkPending({ afterSeq: lastLinkSeq.current })
      .catch(() => null);
    if (!r?.ok || !r.resolution || typeof r.seq !== "number") return;
    const res = r.resolution;
    if (res.kind === "hold") return;
    lastLinkSeq.current = r.seq;
    if (res.kind === "navigate") {
      if (res.conversationId) setCurrentId(res.conversationId);
      if (res.guideId) setGuideLink({ id: res.guideId, seq: r.seq });
      setSection(res.section);
    } else {
      setSection(res.section);
      const keys: Record<string, string> = {
        malformed: "linkMalformed",
        "chat-missing": "linkChatMissing",
        "guide-missing": "linkGuideMissing",
        "guide-not-installed": "linkGuideNotInstalled",
      };
      setLinkNotice(
        lookup(boot.strings as Strings, "pcSurface", keys[res.notice] ?? "linkMalformed"),
      );
    }
  }, [boot]);

  useEffect(() => {
    const off = window.nido?.onLink(() => {
      void pullLink();
    });
    return off;
  }, [pullLink]);

  useEffect(() => {
    if (boot?.vault.unlocked) void pullLink();
  }, [boot?.vault.unlocked, pullLink]);

  // E9 (paso 5): la oferta de la reserva del sistema gobierna
  // el adaptador de lectura desde el bootstrap.
  useEffect(() => {
    setReserveOffered(boot?.voiceSystemReserveEnabled ?? true);
  }, [boot?.voiceSystemReserveEnabled]);

  useEffect(() => {
    const off = window.nido?.onVaultLocked(() => {
      setPaletteOpen(false);
      // La lectura en curso se detiene al bloquear, para
      // las dos voces (la de la casa y la reserva del
      // sistema): sin esta línea la reserva sigue leyendo
      // el texto entero sobre la pantalla de bloqueo
      // (hallazgo 23 de la ronda 2 de la caza post-E12).
      stopSpeaking();
      void refresh();
    });
    return off;
  }, [refresh]);

  // E8 (paso 6): la carcasa pide enseñar una superficie (el
  // clic de la notificación del sistema lleva a la vista de
  // Avisos; la bandeja, a un chat nuevo o a Emergencia).
  const [noticesSignal, setNoticesSignal] = useState(0);
  // H-3: la superficie de emergencias con la bóveda
  // bloqueada está abierta. La levantan el botón de la
  // puerta y la acción de Emergencia de la bandeja; se
  // baja al volver al formulario y al desbloquear, y no
  // sobrevive a la sesión.
  const [lockedEmergencyOpen, setLockedEmergencyOpen] = useState(false);
  useEffect(() => {
    const off = window.nido?.onNoticesShow((p) => {
      if (p.target === "chat-new") {
        setCurrentId(`conv-${Date.now()}`);
        setSection("chat");
      } else if (p.target === "emergency") {
        setSection("emergency");
        // H-3: con la bóveda cerrada, la señal abre la
        // superficie bloqueada en vez del formulario: quien
        // pulsa Emergencia en la bandeja quiere ayuda ya.
        // Con sesión manda la sección, como siempre, y la
        // rama de la puerta ni se pinta.
        setLockedEmergencyOpen(true);
      } else {
        setNoticesSignal((n) => n + 1);
        setSection("agenda");
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (!boot) return;
    const root = document.documentElement;
    // C-1 (§7.3): el cambio de tema es un solo paso. La raíz
    // lleva la clase de supresión mientras el tema se fija y
    // la retira tras el siguiente pintado, para que los
    // fondos con hover no animen su cambio de tema.
    root.classList.add("theme-switching");
    if (boot.prefs.theme === "night") root.dataset.theme = "night";
    else delete root.dataset.theme;
    // F-25 (patrón A): el documento declara el idioma de
    // la interfaz desde la misma foto, para que el
    // lector de pantalla pronuncie en el idioma que la
    // pantalla enseña; el tipo cerrado de la preferencia
    // ("es" | "en" | "pt") es ya el valor del atributo,
    // sin mapeo. La carcasa conserva su lang estático:
    // es la lengua previa a este bootstrap, no la que
    // gobierna.
    root.lang = boot.prefs.lang;
    // E11 (paso 6): la escala sale del escalón del almacén
    // y de su única tabla (zoom.ts); la preferencia
    // numérica de la carcasa quedó retirada con D-3.
    root.style.setProperty(
      "--font-scale",
      String(fontScaleFactor((boot.fontScaleStep ?? "standard") as FontScale)),
    );
    root.style.setProperty("--sidebar-width", `${boot.prefs.sidebarWidth}px`);
    // T-UI-B (UI-6): el ancho recordado del panel de
    // fuentes viaja por la misma variable fijada en
    // vivo, desde la misma foto.
    root.style.setProperty("--sources-panel-width", `${boot.prefs.sourcesPanelWidth}px`);
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
  }, [boot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // La aplicación de una acción del mapa: la comparten el
  // enrutador de teclas y la paleta (que invoca las mismas
  // acciones por su id de la hoja), para que un gesto y su
  // entrada en la paleta hagan exactamente lo mismo.
  const applyShortcutAction = useCallback(
    (action: import("../../../src/desktop/atajos.js").ShortcutAction) => {
      if (!boot) return;
      switch (action.kind) {
        case "new-chat":
          setCurrentId(`conv-${Date.now()}`);
          setSection("chat");
          setDrawerOpen(false);
          break;
        case "global-search":
          setSearchOpen(true);
          break;
        case "search-in-chat":
          if (section === "chat") chatKeysRef.current.openFind?.();
          else {
            setPendingChatAction("search-in-chat");
            setSection("chat");
          }
          break;
        case "go-end":
          if (section === "chat") chatKeysRef.current.goEnd?.();
          else {
            setPendingChatAction("go-end");
            setSection("chat");
          }
          break;
        case "stop":
          void window.nido.turnStop();
          break;
        case "close-sheet":
          setPaletteOpen(false);
          setShortcutSheetOpen(false);
          setSearchOpen(false);
          break;
        case "section":
          setSection(NAV[action.index].id);
          setDrawerOpen(false);
          break;
        case "model-manager":
          setSection("modelos");
          setDrawerOpen(false);
          break;
        case "shortcut-sheet":
          setShortcutSheetOpen(true);
          break;
        case "zoom-in":
        case "zoom-out":
        case "zoom-reset": {
          // E11 (paso 6): el zoom mueve el escalón del
          // almacén por su única tabla y lo persiste por
          // el canal de ajustes.
          const current = (boot.fontScaleStep ?? "standard") as FontScale;
          const next =
            action.kind === "zoom-reset"
              ? resetFontScaleStep()
              : stepFontScale(current, action.kind === "zoom-in" ? 1 : -1);
          if (next !== current) {
            void window.nido.settingsSet({ fontScaleStep: next }).then(() => refresh());
          }
          break;
        }
        default:
          break; // el envío vive en el composer
      }
    },
    [boot, section, refresh],
  );

  // La invocación desde la paleta: el id de la hoja se
  // traduce a su acción por la misma lista (la fila de la
  // hoja trae su acción), sin una segunda lista.
  const runPaletteAction = useCallback(
    (id: string) => {
      if (!boot) return;
      const row = shortcutSheetRows(boot.sendOnEnter ?? true).find((r) => r.id === id);
      if (row) applyShortcutAction(row.action);
    },
    [boot, applyShortcutAction],
  );

  // E11 (paso 1): el mapa de atajos de la ventana, decidido
  // por el resolvedor de la pieza (src/desktop/atajos.ts)
  // contra el contexto vivo. Intro lo posee el composer
  // (su propio manejador decide enviar, saltar o la
  // emergencia) y Fin dentro de un campo de texto es del
  // texto; aquí vive el resto del mapa. Ningún atajo es
  // global: sin el foco en la ventana, este escuchador no
  // produce efecto alguno, y con la bóveda cerrada el mapa
  // entero duerme.
  useEffect(() => {
    if (!boot?.vault.unlocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") return;
      const el = document.activeElement as HTMLElement | null;
      const inComposer = el?.dataset?.composer === "true";
      const inTextField =
        el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      if (e.key === "End" && (inComposer || inTextField)) return;
      // UI-16: Esc cierra el cajón sumándose a la
      // escalera vigente en su sitio, sin adelantar a
      // nadie: la detención de la generación va antes
      // (con un turno en vuelo, Esc es del turno) y las
      // hojas abiertas van antes (son modales y van por
      // encima); el cajón se cierra con los demás
      // cerrables, tras ellas.
      if (e.key === "Escape" && drawerOpen && !sending && !paletteOpen && !shortcutSheetOpen && !searchOpen) {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }
      const action = resolveShortcut(
        {
          key: e.key,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          metaKey: e.metaKey,
        },
        {
          generating: sending,
          emergencyPill: false,
          sheetOpen: paletteOpen || shortcutSheetOpen || searchOpen,
          inComposer,
          sendOnEnter: boot.sendOnEnter ?? true,
        },
      );
      if (!action) return;
      e.preventDefault();
      applyShortcutAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boot, sending, paletteOpen, shortcutSheetOpen, searchOpen, drawerOpen, applyShortcutAction]);

  if (!boot) {
    // Sin preferencia guardada que leer todavía (el arranque
    // no ha llegado): decide la escalera gobernada, la misma
    // que siembra las preferencias, no una escalera propia.
    const lang = defaultLangForLocale(navigator.language);
    const bootText = {
      es: { title: "NIDO no pudo arrancar", body: "Algo falló al preparar la app en este dispositivo.", retry: "Intentar otra vez", checking: "Preparando la app en este dispositivo." },
      en: { title: "NIDO could not start", body: "Something failed while preparing the app on this device.", retry: "Try again", checking: "Preparing the app on this device." },
      pt: { title: "O NIDO não pôde arrancar", body: "Algo falhou ao preparar o app neste dispositivo.", retry: "Tentar outra vez", checking: "A preparar o app neste dispositivo." },
    }[lang];
    if (!bootFailed) {
      // UI-14 (T-UI-D): la pantalla de comprobación,
      // hermana de la de error de aquí abajo: mientras
      // el bootstrap no llega, la app se pinta desde el
      // primer fotograma (la mascota en su rol y una
      // línea llana de estado) en vez de devolver null
      // y dejar la ventana vacía sobre su fondo.
      return (
        <div className="vault-gate">
          <div className="card vault-card">
            <img src="/mascot-nido.png" alt="" width={56} height={56} />
            <p role="status">{bootText.checking}</p>
          </div>
        </div>
      );
    }
    return (
      <div className="vault-gate">
        <div className="card vault-card">
          <img src="/mascot-nido.png" alt="" width={56} height={56} />
          <h2>{bootText.title}</h2>
          <p>{bootText.body}</p>
          <button className="btn primary" onClick={() => void refresh()}>
            {bootText.retry}
          </button>
        </div>
      </div>
    );
  }
  if (!boot.vault.unlocked) {
    if (lockedEmergencyOpen) {
      return (
        <LockedEmergencyView boot={boot} onBack={() => setLockedEmergencyOpen(false)} />
      );
    }
    return (
      <VaultGate
        boot={boot}
        onDone={() => {
          setLockedEmergencyOpen(false);
          void refresh();
        }}
        onOpenEmergency={() => setLockedEmergencyOpen(true)}
      />
    );
  }

  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);

  const openSettings = (tab: string) => {
    setSettingsTab(tab);
    setSection("settings");
  };

  // UI-16: la sección vigente, para la etiqueta del
  // botón de la tira en el régimen estrecho: el botón
  // dice dónde estás y abre la navegación.
  const currentNav = NAV.find((n) => n.id === section) ?? NAV[0];

  return (
    <ToastContext.Provider value={notify}>
    <div className="app-shell">
      <Sidebar
        boot={boot}
        section={section}
        setSection={setSection}
        currentId={currentId}
        setCurrentId={setCurrentId}
        refresh={refresh}
        goLearn={goLearn}
        narrow={narrowRegime}
        drawerOpen={drawerOpen}
        onNavigate={() => setDrawerOpen(false)}
      />
      {narrowRegime && drawerOpen && (
        <div className="drawer-veil" onClick={() => setDrawerOpen(false)} />
      )}
      <div className="main-column">
        {narrowRegime && (
          <div className="narrow-bar">
            <button
              ref={drawerButtonRef}
              className="narrow-toggle"
              onClick={() => setDrawerOpen(true)}
            >
              <Icon name="menu" size={20} /> {P(currentNav.key)}
            </button>
          </div>
        )}
        {linkNotice && (
          <div className="link-notice">
            <span>{linkNotice}</span>
            <button onClick={() => setLinkNotice(null)} aria-label={P("findClose")}>
              ×
            </button>
          </div>
        )}
        {boot.settingsRecoveredAt && boot.settingsRecoveredAt !== recoveryDismissedAt && (
          <div className="link-notice" role="alert">
            <span>
              <strong>{lookup(s, "settings", "recoveredTitle")}</strong>{" "}
              {lookup(s, "settings", "recoveredNotice")}
            </span>
            <button
              onClick={() => setRecoveryDismissedAt(boot.settingsRecoveredAt ?? null)}
              aria-label={lookup(s, "common", "close")}
            >
              ×
            </button>
          </div>
        )}
        {section === "chat" &&
          (!welcomeSeen && boot.conversations.length === 0 ? (
            <WelcomeView
              boot={boot}
              refresh={refresh}
              onStart={() => setWelcomeSeen(true)}
              onIdea={(prompt) => {
                plantExample(exampleTap(prompt));
              }}
            />
          ) : (
            <ChatView
              boot={boot}
              currentId={currentId}
              setCurrentId={setCurrentId}
              sending={sending}
              onSendingChange={setSending}
              benchRunning={benchRunning}
              refresh={refresh}
              guideDraft={guideDraft}
              onGuideDraftConsumed={onGuideDraftConsumed}
              seededText={seededText}
              onSeededText={setSeededText}
              keysRef={chatKeysRef}
              pendingChatAction={pendingChatAction}
              clearPendingChatAction={clearPendingChatAction}
              jumpRequest={jumpRequest}
              goModels={() => setSection("modelos")}
              goLearn={goLearn}
              goTone={() => { setSettingsTab("tone"); setSection("settings"); }}
              goVoice={() => { setSettingsTab("voice"); setSection("settings"); }}
            />
          ))}
        {section === "emergency" && (
          <EmergencyView boot={boot} goChat={(id) => { setCurrentId(id); setSection("chat"); }} refresh={refresh} />
        )}
        {section === "agenda" && <AgendaView boot={boot} contactId={agendaContactId} noticesSignal={noticesSignal} />}
        {section === "modelos" && (
          <ModelsView
            boot={boot}
            refresh={refresh}
            onFirstModelReady={onFirstModelReady}
            sending={sending}
            benchRunning={benchRunning}
            openSettings={openSettings}
            setSection={setSection}
            onBenchRunningChange={setBenchRunning}
          />
        )}
        {section === "nido" && <DeclaredView boot={boot} titleKey="nidoDeclaredTitle" bodyKey="nidoDeclaredBody" icon="pairing" />}
        {section === "library" && (
          <LibraryView
            boot={boot}
            onGuideExample={onGuideExample}
            learnSignal={learnSignal}
            guideLink={guideLink}
          />
        )}
        {section === "memory" && <MemoryView boot={boot} />}
        {section === "settings" && (
          <SettingsView
            boot={boot}
            tab={settingsTab}
            setTab={setSettingsTab}
            refresh={refresh}
            goLibrary={goLearn}
            goModels={() => setSection("modelos")}
          />
        )}
      </div>
      {paletteOpen && boot.vault.unlocked && (
        <Palette
          boot={boot}
          close={() => setPaletteOpen(false)}
          go={(sec, convId) => {
            if (convId) setCurrentId(convId);
            setSection(sec);
            setPaletteOpen(false);
          }}
          openSettings={openSettings}
          runAction={runPaletteAction}
          openGuide={(lessonId) => {
            setGuideLink({ id: lessonId, seq: Date.now() });
            setSection("library");
            setPaletteOpen(false);
          }}
          openPack={() => {
            setSection("library");
            setPaletteOpen(false);
          }}
        />
      )}
      {shortcutSheetOpen && boot.vault.unlocked && (
        <ShortcutSheet
          P={P}
          sendOnEnter={boot.sendOnEnter ?? true}
          close={() => setShortcutSheetOpen(false)}
        />
      )}
      {searchOpen && boot.vault.unlocked && (
        <GlobalSearch
          boot={boot}
          P={P}
          close={() => setSearchOpen(false)}
          onJump={(convId, index) => {
            setCurrentId(convId);
            setSection("chat");
            setJumpRequest({ index, seq: Date.now() });
            setSearchOpen(false);
          }}
        />
      )}
      <ToastHost
        toast={toast}
        P={P}
        onDismiss={dismissToast}
        onAction={() => {
          toast?.action?.run();
          dismissToast();
        }}
      />
    </div>
    </ToastContext.Provider>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 9) · El buscador global (Ctrl+Mayús+F): busca
// en el índice cifrado y cada resultado salta a su
// conversación, a su mensaje exacto. Los resultados se
// calculan en el principal sobre la base de la bóveda:
// con ella bloqueada el buscador lo dice, no finge una
// lista vacía.
// ---------------------------------------------------------------------

function GlobalSearch({
  boot,
  P,
  close,
  onJump,
}: {
  boot: Boot;
  P: (k: string) => string;
  close: () => void;
  onJump: (conversationId: string, messageIndex: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ conversationId: string; messageIndex: number }[]>([]);
  const [lockedNote, setLockedNote] = useState(false);
  const [searched, setSearched] = useState(false);
  // E-EST-15: el fallo del canal de búsqueda. Sin la
  // captura, un rechazo dejaba la paleta muda para
  // siempre (ni resultados ni «sin resultados»).
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!query.trim()) {
      setHits([]);
      setLockedNote(false);
      setSearched(false);
      setFailed(false);
      return;
    }
    const t = setTimeout(() => {
      void window.nido
        .conversationSearch({ query })
        .then((r) => {
          setSearched(true);
          setFailed(false);
          if (!r.ok) {
            setLockedNote(true);
            setHits([]);
            return;
          }
          setLockedNote(false);
          setHits(r.hits ?? []);
        })
        .catch(() => {
          setSearched(true);
          setFailed(true);
          setHits([]);
        });
    }, 180);
    return () => clearTimeout(t);
  }, [query]);
  const convOf = (id: string) => boot.conversations.find((c) => c.id === id);
  return (
    <div className="palette-veil" onClick={close}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label={P("searchPlaceholder")}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          aria-label={P("searchPlaceholder")}
          placeholder={P("searchPlaceholder")}
          onChange={(e) => setQuery(e.target.value)}
        />
        {lockedNote && <div className="drop-note">{P("searchLocked")}</div>}
        {failed && <div className="drop-note">{P("searchFailed")}</div>}
        {searched && !lockedNote && !failed && hits.length === 0 && (
          <div className="muted">{P("searchNoResults")}</div>
        )}
        {hits.map((h, i) => {
          const conv = convOf(h.conversationId);
          const text = conv?.turns[h.messageIndex]?.text ?? "";
          // UI B · UI-9: el resultado enseña el hallazgo,
          // no la cabeza: el fragmento del módulo puro
          // alrededor de la coincidencia, con ella en
          // fuerte. Sin coincidencia localizada, la
          // cabeza de siempre, sin fuerte.
          const snip = snippetAround(text, query);
          return (
            <button
              key={`${h.conversationId}-${h.messageIndex}-${i}`}
              className="palette-item"
              onClick={() => onJump(h.conversationId, h.messageIndex)}
            >
              <Icon name="search" size={16} />
              <span>
                <strong>{conv?.title || P("untitledChat")}</strong>
                {" · "}
                {snip.matchStart >= 0 ? (
                  <>
                    {snip.text.slice(0, snip.matchStart)}
                    <strong>
                      {snip.text.slice(snip.matchStart, snip.matchStart + snip.matchLength)}
                    </strong>
                    {snip.text.slice(snip.matchStart + snip.matchLength)}
                  </>
                ) : (
                  snip.text
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 1) · La hoja de atajos: enseña el mapa entero
// en la posición vigente del ajuste de envío. Sus líneas
// salen de la misma lista que el resolvedor aplica
// (shortcutSheetRows): la hoja no mantiene un mapa suyo.
// ---------------------------------------------------------------------

function ShortcutSheet({
  P,
  sendOnEnter,
  close,
}: {
  P: (k: string) => string;
  sendOnEnter: boolean;
  close: () => void;
}) {
  const rows = shortcutSheetRows(sendOnEnter);
  return (
    <div className="palette-veil" onClick={close}>
      <div
        className="shortcut-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={P("shortcutsTitle")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcut-sheet-head">
          <h3>{P("shortcutsTitle")}</h3>
          <button className="shortcut-sheet-close" onClick={close} aria-label={P("findClose")}>
            ×
          </button>
        </div>
        <table className="shortcut-table">
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="shortcut-keys">{row.keys}</td>
                <td>{P(row.labelKey)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 4) · Exportar la conversación abierta: guardar
// como Markdown o como texto llano, con el diálogo del
// sistema, o arrastrar el botón fuera para soltar el .md
// donde la persona lo suelte. Solo por su gesto expreso:
// nada se exporta solo. La pieza (exportacion.ts) compone
// el contenido entero y decide el guardado; aquí viven
// los gestos y las vías del puente.
// ---------------------------------------------------------------------

const PRESS_FACES = [
  { id: "serif", name: "Serif" },
  { id: "sans", name: "Sans" },
  { id: "mono", name: "Mono" },
] as const;

function ExportControl({
  P,
  title,
  messages,
  pressFace,
  lang,
}: {
  P: (k: string) => string;
  title: string;
  messages: { role: string; text: string; sources?: string[] }[];
  pressFace: string;
  lang: string;
}) {
  const [open, setOpen] = useState(false);
  // Press: la cara elegida, sembrada con la recordada en
  // las preferencias; cambiarla la guarda en el acto,
  // aunque no se exporte nada.
  const [face, setFace] = useState(pressFace);
  // Press: la guarda de doble toque de la superficie:
  // mientras una construcción está en vuelo, la opción
  // del PDF queda deshabilitada (el principal cobra la
  // misma guarda con su busy).
  const [building, setBuilding] = useState(false);
  // UI B · UI-5: el hecho cumplido (el exportado) avisa
  // por el toast de la raíz; esta tarjeta ya no pinta
  // nota propia.
  const notify = useContext(ToastContext);
  const conv = { title, messages };
  const labels = { user: P("exportYou"), assistant: "NIDO" };

  const save = async (kind: "md" | "txt") => {
    setOpen(false);
    const content =
      kind === "md"
        ? conversationToMarkdown(conv, labels)
        : conversationToPlainText(conv, labels);
    const defaultName = `${exportFileSlug(title)}.${kind}`;
    const r = await saveExport(
      {
        showSaveDialog: async (name) => {
          const d = await window.nido.exportSaveDialog({ defaultName: name });
          return d.ok ? (d.path ?? null) : null;
        },
        writeFile: async (path, text) => {
          await window.nido.exportWrite({ path, content: text });
        },
      },
      defaultName,
      content,
    );
    if (r.saved && r.path) notify(fill(P("exportedTo"), { path: r.path }));
  };

  const pickFace = (id: string) => {
    setFace(id);
    void window.nido.prefsSet({ pressFace: id });
  };

  const savePdf = async () => {
    setBuilding(true);
    try {
      const r = await window.nido.exportPdf({
        title,
        messages: messages.map((m) => ({
          role: m.role,
          text: m.text,
          ...(m.sources ? { sources: m.sources } : {}),
        })),
        face,
        lang,
      });
      if (r.ok && r.path) notify(fill(P("exportedTo"), { path: r.path }));
      else if (!r.ok) notify(P("exportPdfFailed"));
    } finally {
      setBuilding(false);
      setOpen(false);
    }
  };

  return (
    <div className="export-control">
      <button
        className="export-button"
        draggable

        onDragStart={() => {
          const payload = dragOutPayload(conv, labels);
          void window.nido.exportDragStart({
            fileName: payload.fileName,
            content: payload.content,
          });
        }}
        onClick={() => setOpen((v) => !v)}
        title={P("exportConversation")}
      >
        <Icon name="download" size={16} /> {P("exportConversation")}
      </button>
      {open && (
        <div className="export-menu">
          <div className="export-face-row">
            <span>{P("pressFaceLabel")}</span>
            {PRESS_FACES.map((f) => (
              <button
                key={f.id}
                className={face === f.id ? "face-on" : undefined}
                aria-pressed={face === f.id}
                onClick={() => pickFace(f.id)}
              >
                {f.name}
              </button>
            ))}
          </div>
          <button onClick={() => void save("md")}>{P("exportAsMarkdown")}</button>
          <button onClick={() => void save("txt")}>{P("exportAsText")}</button>
          <button disabled={building} onClick={() => void savePdf()}>
            {P("exportAsPdf")}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 8) · Dividir: leer otra conversación al lado
// de la principal, en el panel. La principal no se
// sustituye: la división es solo lectura y el composer
// sigue siendo de la conversación abierta.
// ---------------------------------------------------------------------

function SplitControl({
  P,
  others,
  onPick,
}: {
  P: (k: string) => string;
  others: { id: string; title: string }[];
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="export-control">
      <button
        className="export-button"
        onClick={() => setOpen((v) => !v)}
        title={P("splitOpen")}
      >
        <Icon name="menu" size={16} /> {P("splitOpen")}
      </button>
      {open && (
        <div className="export-menu">
          {others.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setOpen(false);
                onPick(c.id);
              }}
            >
              {c.title || P("untitledChat")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// S-1 · La barra
// ---------------------------------------------------------------------

function Sidebar({
  boot,
  section,
  setSection,
  currentId,
  setCurrentId,
  refresh,
  goLearn,
  narrow,
  drawerOpen,
  onNavigate,
}: {
  boot: Boot;
  section: Section;
  setSection: (s: Section) => void;
  currentId: string | null;
  setCurrentId: (id: string | null) => void;
  refresh: () => Promise<void>;
  goLearn: () => void;
  narrow: boolean;
  drawerOpen: boolean;
  onNavigate: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const D = (k: string) => lookup(s, "drawer", k);
  // UI B · UI-5: el aviso de hecho de la raíz (el toast
  // con deshacer del borrado).
  const notify = useContext(ToastContext);
  // UI B · UI-2: los recientes se agrupan en palabras
  // (hoy / ayer / anteriores) por el módulo puro, con
  // la tabla de meses partida de la misma clave.
  const recentNow = new Date();
  const recentMonths = P("recentMonths").split(",");
  const recentGroups: { id: RecentGroupId; label: string }[] = [
    { id: "today", label: P("recentGroupToday") },
    { id: "yesterday", label: P("recentGroupYesterday") },
    { id: "earlier", label: P("recentGroupEarlier") },
  ];
  // E11 (M-5): el nombre de la entrada de la guía es el
  // título del propio árbol de la guía, en su idioma.
  const guideTitle =
    ((s as Record<string, unknown>).guide as GuideTree | undefined)?.title ?? "Aprende";
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // C-1 (§4.3): la fila confirmada sale con la transición
  // antes del borrado real.
  const [leavingDelete, setLeavingDelete] = useState<string | null>(null);
  const collapsed = boot.prefs.sidebarCollapsed;
  const dragging = useRef(false);

  // T-UI-B (UI-11, solo el aterrizaje): al confirmarse
  // el borrado de una conversación, el foco va a la
  // vecina (la siguiente, o la anterior si era la
  // última, por la grampa de este ayudante), no al
  // cuerpo de la ventana. Se cobra tras el refresco,
  // cuando la lista ya pinta sin la borrada.
  const focusRecentNeighbor = (idx: number) => {
    requestAnimationFrame(() => {
      const titles = document.querySelectorAll<HTMLElement>(
        ".recents .recent-item > button.recent-title",
      );
      const target = titles[Math.min(idx, titles.length - 1)];
      target?.focus();
    });
  };

  const newChat = () => {
    setCurrentId(`conv-${Date.now()}`);
    setSection("chat");
    onNavigate();
  };

  const onResizeDown = (e: React.MouseEvent) => {
    dragging.current = true;
    // C-1 (§7.3): durante el arrastre la transición del
    // ancho se suprime (la clase en la raíz), para que la
    // barra siga al ratón sin goma.
    document.documentElement.classList.add("dragging-sidebar");
    const startX = e.clientX;
    const startW = boot.prefs.sidebarWidth;
    const move = (ev: MouseEvent) => {
      if (!dragging.current) return;
      const w = Math.min(360, Math.max(240, startW + (ev.clientX - startX)));
      document.documentElement.style.setProperty("--sidebar-width", `${w}px`);
    };
    const up = (ev: MouseEvent) => {
      dragging.current = false;
      document.documentElement.classList.remove("dragging-sidebar");
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      const w = Math.min(360, Math.max(240, startW + (ev.clientX - startX)));
      void window.nido.prefsSet({ sidebarWidth: w }).then(() => refresh());
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // UI-16: dentro del cajón la barra se pinta en su
  // forma completa aunque la preferencia de plegado
  // esté puesta: el riel no lleva las recientes, y en
  // estrecho las recientes no tienen otra casa. La rama
  // del riel queda supeditada a no-estrecho; el plegado
  // sigue valiendo en su régimen (medio y ancho).
  if (collapsed && !narrow) {
    return (
      <aside className="sidebar rail">
        <img src="/mascot-nido.png" alt="" width={32} height={32} />
        {NAV.map((n, i) => (
          <button
            key={n.id}
            className={`nav-item${section === n.id ? " active" : ""}`}
            title={`${P(n.key)} · Ctrl+${i + 1}`}
            onClick={() => setSection(n.id)}
          >
            <Icon name={n.icon} size={20} />
          </button>
        ))}
        {/* E11 (M-5): la entrada permanente de la guía,
            también en el riel: una sola, sin parada de
            Ctrl+número. */}
        <button className="nav-item" title={guideTitle} onClick={goLearn}>
          <Icon name="ideas" size={20} />
        </button>
        <button
          className="nav-item"
          title={P("expandRail")}
          onClick={() => void window.nido.prefsSet({ sidebarCollapsed: false }).then(() => refresh())}
        >
          <Icon name="chev-right" size={20} />
        </button>
      </aside>
    );
  }

  // E11 (paso 5): el panel crece sobre este pie: las cifras
  // se componen en la pieza (panel.ts) desde sus fuentes
  // vivas del bootstrap y del modelo residente, y el pie
  // las pinta sin calcular las suyas. En el régimen medio
  // la regla de la barra esconde los span del pie, como
  // hoy: el panel es del régimen ancho.
  const residentModel = boot.models.find((m) => m.resident) ?? null;
  const panelFigures = composePanelFigures({
    ramUsedBytes: boot.stats.ramUsedBytes,
    ramTotalBytes: boot.stats.ramTotalBytes,
    diskUsedBytes: boot.stats.diskUsedBytes,
    diskTotalBytes: boot.stats.diskTotalBytes,
    lastGenRate: boot.stats.lastGenRate,
    modelName: residentModel?.plainLabel ?? null,
    modelSizeBytes: residentModel?.sizeBytes ?? null,
    contextSize: residentModel?.contextSize ?? null,
    contextUsedFraction: boot.stats.contextUsedFraction ?? null,
    memoryUsedBytes: () => boot.stats.appMemoryBytes ?? 0,
  });
  const panelFig = (id: string) => panelFigures.find((f) => f.id === id);

  return (
    <aside className={narrow ? `sidebar${drawerOpen ? " drawer-open" : ""}` : "sidebar"}>
      <div className="brand">
        <img src="/mascot-nido.png" alt="" />
        <span className="brand-name">NIDO</span>
      </div>
      <div className="brand-status">
        <span className="status-dot" />
        <span>{P("statusLocal")}</span>
      </div>
      <button className="btn primary" onClick={newChat} title="Ctrl+N">
        <Icon name="new-chat" size={20} /> {D("newChat")}
      </button>
      {NAV.map((n, i) => (
        <button
          key={n.id}
          className={`nav-item${section === n.id ? " active" : ""}`}
          title={`Ctrl+${i + 1}`}
          onClick={() => {
            setSection(n.id);
            onNavigate();
          }}
        >
          <Icon name={n.icon} size={20} /> {P(n.key)}
        </button>
      ))}
      {/* E11 (M-5): la entrada permanente de la barra a la
          guía: una sola, visible en todo régimen en que la
          barra vive, sin parada de Ctrl+número (el mapa
          sigue en n = 8) y sin duplicar los enlaces por
          sección, que siguen en su sitio. Aterriza en el
          índice de «Aprende» por la vía del gancho. */}
      <button
        className="nav-item"
        onClick={() => {
          goLearn();
          onNavigate();
        }}
      >
        <Icon name="ideas" size={20} /> {guideTitle}
      </button>
      <div className="recents">
        <span className="recents-title">{D("recentSessions")}</span>
        {boot.conversations.length === 0 && (
          <div className="rail-guide">
            <img src="/mascot-nido.png" alt="" width={96} height={96} />
            <p>{P("railGuideEmpty")}</p>
          </div>
        )}
        {recentGroups.map((g) => {
          const items = boot.conversations.filter(
            (c) => recentGroup(c.updatedAt, recentNow) === g.id,
          );
          if (items.length === 0) return null;
          return (
            <div key={g.id}>
              <div className="recents-group">{g.label}</div>
              {items.map((c) => (
          <div key={c.id} className={`recent-item${currentId === c.id ? " active" : ""}${leavingDelete === c.id ? " leaving" : ""}`}>
            <button
              className="recent-title"
              title={c.title || P("untitledChat")}
              style={{ textAlign: "left", flex: "1 1 auto" }}
              onClick={() => {
                setCurrentId(c.id);
                setSection("chat");
                onNavigate();
              }}
            >
              <span className="recent-title">{c.title || P("untitledChat")}</span>
            </button>
            <span className="recent-date">{recentStamp(c.updatedAt, recentMonths, recentNow)}</span>
            {confirmDelete === c.id ? (
              <button
                className="btn danger"
                onClick={() => {
                  const neighborIdx = boot.conversations.findIndex((x) => x.id === c.id);
                  // C-1 (§4.3): confirmada la explicación
                  // llana, la fila sale con la transición y
                  // el gesto llega al cumplirse los 200 ms;
                  // el foco aterriza en la vecina tras el
                  // refresco, como hoy.
                  // UI B · UI-5: el gesto ya no borra en el
                  // acto: pide el pendiente al principal y,
                  // si lo cobra, el toast ofrece deshacer
                  // durante la ventana que el canal sirvió.
                  // Si el pendiente se rechaza (bloqueo o
                  // turno en vuelo), no hay toast y el
                  // refresco devuelve la fila: el mismo
                  // silencio honesto de hoy ante un borrado
                  // rechazado.
                  setLeavingDelete(c.id);
                  window.setTimeout(() => {
                    void window.nido.conversationDeletePending(c.id).then((r) => {
                      setConfirmDelete(null);
                      setLeavingDelete(null);
                      if (currentId === c.id) setCurrentId(null);
                      void refresh().then(() => {
                        focusRecentNeighbor(neighborIdx);
                        if (r.ok) {
                          notify(P("conversationDeleted"), {
                            label: P("undoAction"),
                            lifetimeMs: r.undoWindowMs,
                            run: () => {
                              void window.nido
                                .conversationDeleteUndo(c.id)
                                .then(() => refresh());
                            },
                          });
                        }
                      });
                    });
                  }, 200);
                }}
              >
                {D("deleteConfirm")}
              </button>
            ) : (
              <button title={P("deleteChat")} onClick={() => setConfirmDelete(c.id)}>
                <Icon name="delete" size={16} />
              </button>
            )}
          </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="sidebar-footer">
        <span>RAM {panelFig("ram")?.text}</span>
        <span>
          {P("diskUsed")}: {panelFig("disk")?.text}
        </span>
        <span>
          {boot.stats.lastGenRate != null
            ? fill(lookup(s, "drawerFooterStats", "lastQuery"), { rate: boot.stats.lastGenRate })
            : P("lastRateNone")}
        </span>
        {panelFig("model") && !panelFig("model")!.hole && <span>{panelFig("model")!.text}</span>}
        {panelFig("context") && !panelFig("context")!.hole && (
          <span>
            {P("panelContext")}: {panelFig("context")!.text}
          </span>
        )}
        <span>
          {P("panelMemory")}: {panelFig("memory")?.text}
        </span>
        <button
          className="nav-item sidebar-collapse"
          onClick={() => void window.nido.prefsSet({ sidebarCollapsed: true }).then(() => refresh())}
        >
          <Icon name="chev-down" size={16} /> {P("collapse")}
        </button>
      </div>
      <div className="sidebar-resizer" onMouseDown={onResizeDown} />
    </aside>
  );
}

// ---------------------------------------------------------------------
// S-7 · La bienvenida
// ---------------------------------------------------------------------

function WelcomeView({
  boot,
  refresh,
  onStart,
  onIdea,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  onStart: () => void;
  onIdea: (prompt: string) => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const carousel = (s as Record<string, { title?: string; items?: { category: string; prompt: string }[] }>)
    .promptIdeasCarousel;
  const ideas = Array.isArray(carousel?.items) ? carousel.items.slice(0, 6) : [];
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card welcome-hero">
          <img src="/mascot-nido.png" alt="" />
          <h2 className="screen-title">{P("welcomeTitle")}</h2>
          <p>{P("welcomeBody")}</p>
          <p>{P("welcomePoint1")}</p>
          <p>{P("welcomePoint2")}</p>
          <p>{P("welcomePoint3")}</p>
          <button className="btn primary" onClick={onStart}>
            {P("welcomeStart")}
          </button>
          {!boot.hidePromptIdeas && ideas.length > 0 && (
            <>
              <span className="section-label">{carousel?.title ?? ""}</span>
              <div className="ideas-row" style={{ justifyContent: "center", flexWrap: "wrap" }}>
                {ideas.map((idea, i) => (
                  <button key={i} className="idea-chip" onClick={() => onIdea(idea.prompt)}>
                    {idea.category}
                  </button>
                ))}
              </div>
              {/* AJ-4: el gesto de no mostrar de nuevo, con la
                  letra del carrusel que ya existe. Al marcarla
                  la bandera se escribe por el canal y la foto
                  releída la mantiene fuera en cada arranque;
                  la fila desaparece en el acto. */}
              <label className="row-line" style={{ justifyContent: "center", gap: "var(--sp-2)" }}>
                <input
                  type="checkbox"
                  onChange={() =>
                    void window.nido.settingsSet({ hidePromptIdeas: true }).then(() => refresh())
                  }
                />
                <span>{lookup(s, "promptIdeasCarousel", "dontShowAgain")}</span>
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// S-8 · Sin modelo y error de carga
//
// La pantalla sustituta que esta sección pintaba se retiró
// con la puerta (PV-puerta): la mitad sin modelo vive ahora
// dentro del chat, en la tarjeta de ChatView que se pinta
// con el estado sin modelo o tras un turno sin generación,
// con la letra de las dos mitades y sus dos gestos. La
// mitad de error de carga vive también en ChatView, en su
// tarjeta de error de carga, y no se toca.
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// La vista de emergencia: temas que se preguntan por el turno real
// ---------------------------------------------------------------------

function EmergencyView({
  boot,
  goChat,
  refresh,
}: {
  boot: Boot;
  goChat: (id: string) => void;
  refresh: () => Promise<void>;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const E = (k: string) => lookup(s, "emergency", k);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [freeText, setFreeText] = useState("");
  const [confirm, setConfirm] = useState<ConfirmPayload | null>(null);
  // AJ-1: la foto de la sección (la región vigente, los
  // países que los packs cubren y la tarjeta de la región),
  // servida por el bootstrap; sin sesión la foto es null y
  // la vista queda como estaba.
  const em = boot.emergency ?? null;
  const currentCountry = em?.countries.find((c) => c.code === em.region) ?? null;
  const pick = (code: string) => {
    if (!code) return;
    void window.nido.settingsSet({ emergencyRegion: code }).then(() => refresh());
  };
  // C-3 del cableado de chat: la tarjeta de confirmación
  // también vive en esta vista, en la forma del paso 8 de
  // E5. Un turno lanzado desde Emergencia puede pedir
  // confirmación a mitad de camino (una herramienta, una
  // política) y la persona ya navegó aquí tras enviar:
  // sin esta escucha, la petición esperaba en una vista
  // desmontada y solo el drenaje del bloqueo, de la
  // parada o del cierre la resolvía. La escucha filtra
  // los kinds del turno (tool y policy); el de los
  // paquetes sigue siendo de la pestaña de Paquetes, y
  // la respuesta va por el mismo canal de siempre.
  useEffect(() => {
    const off = window.nido.onConfirmRequest((p) => {
      if (p.kind === "tool" || p.kind === "policy") setConfirm(p);
    });
    return off;
  }, []);
  // La guía de RCP se puede escuchar entera (paso 2 de E9):
  // el texto es el de la guía del porte (CPR_GUIDE, palabra
  // por palabra la de NIDO Esencial), leído con la voz del
  // idioma por el mismo camino de lectura que todo lo demás.
  const speechAvailable = useSpeechAvailable(boot);
  const { readingId, toggleRead } = useReading(boot.prefs.lang);
  // El orden de la superficie sigue el de la tabla fija sellada:
  // autolesión primero, monóxido después, el número al final.
  // §1 pieza A del bloque del loop: cada tema que depende de
  // la elección dice su guía por su clave, y el turno la sirve
  // literal sin pasar por ella. Los temas con vía fija sellada
  // (autolesión, monóxido, número) no traen clave: su orden en
  // el pipeline ya manda antes que el bloque de la clave.
  const topics: { label: string; query: string; guideKey?: string }[] = [
    { label: P("emergencyTopicSelfHarm"), query: P("emergencyQuerySelfHarm") },
    { label: P("emergencyTopicCo"), query: P("emergencyQueryCo") },
    { label: P("emergencyTopicRcp"), query: P("emergencyQueryRcp"), guideKey: "esencial-rcp-adultos" },
    { label: P("emergencyTopicChoking"), query: P("emergencyQueryChoking"), guideKey: "esencial-atragantamiento" },
    { label: P("emergencyTopicBleeding"), query: P("emergencyQueryBleeding"), guideKey: "esencial-hemorragias-graves" },
    { label: P("emergencyTopicBurns"), query: P("emergencyQueryBurns"), guideKey: "esencial-quemaduras" },
    { label: P("emergencyTopicNumber"), query: P("emergencyQueryNumber") },
  ];
  const ask = async (query: string, guideKey?: string) => {
    // E-2: un toque, un turno; y el resultado se mira: un fallo
    // del puente se enseña aquí, no se confunde con un éxito.
    if (busy || query.trim() === "") return;
    setBusy(true);
    setFailed(false);
    const id = `conv-${Date.now()}`;
    const r = (await window.nido.turnSend({ conversationId: id, text: query, guideKey })) as { ok: boolean };
    setBusy(false);
    if (!r.ok) {
      setFailed(true);
      return;
    }
    await refresh();
    goChat(id);
  };
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card">
          <h2>{P("emergencyTitle")}</h2>
          <p>{P("emergencyBody")}</p>
          {em && em.countries.length > 0 && (
            <div className="field">
              <label htmlFor="emergency-country">
                {currentCountry
                  ? fill(E("changeCountry"), { name: currentCountry.name })
                  : E("pickCountry")}
              </label>
              <select
                id="emergency-country"
                value={currentCountry ? em.region ?? "" : ""}
                onChange={(e) => pick(e.target.value)}
              >
                {!currentCountry && <option value="">{E("chooseCountry")}</option>}
                {em.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {topics.map((t) => (
            <button key={t.label} className="btn" disabled={busy} onClick={() => void ask(t.query, t.guideKey)}>
              <Icon name="warning" size={20} /> {t.label}
            </button>
          ))}
          {speechAvailable && (
            <button
              className="btn"
              onClick={() => {
                const guide = CPR_GUIDE[boot.prefs.lang];
                void toggleRead(
                  "cpr-guide",
                  [
                    guide.title,
                    guide.headings.before,
                    ...guide.before,
                    guide.headings.compressions,
                    ...guide.compressions,
                    guide.headings.breaths,
                    ...guide.breaths,
                    guide.headings.stop,
                    ...guide.stop,
                  ]
                    .map((piece) => {
                      const t = piece.trim();
                      return /[.!?…:]$/.test(t) ? t : `${t}.`;
                    })
                    .join(" "),
                );
              }}
              aria-pressed={readingId === "cpr-guide"}
            >
              <Icon name="speaker" size={20} />{" "}
              {readingId === "cpr-guide" ? P("stopReading") : P("readCprGuide")}
            </button>
          )}
          {em === null && (
            <div className="emergency-card">
              <h3>{E("unavailableTitle")}</h3>
              <p>{E("unavailableBody")}</p>
            </div>
          )}
          {em && em.countries.length === 0 && (
            <div className="emergency-card">
              <h3>{E("noPackTitle")}</h3>
              <p>{E("noPackBody")}</p>
            </div>
          )}
          {em && em.countries.length > 0 && !em.card && (
            <div className="emergency-card">
              <h3>
                {fill(E("noCountryTitle"), {
                  name: em.crisis?.name ?? em.region ?? "",
                })}
              </h3>
              <p>{E("noCountryBody")}</p>
            </div>
          )}
          {em?.card && (
            <div className="emergency-card">
              <h3>{em.card.name}</h3>
              {em.card.numbers[0] && (
                <p className="emergency-first">
                  {em.card.numbers[0].value}
                  <span className="emergency-first-label">{em.card.numbers[0].label}</span>
                </p>
              )}
              {em.card.numbers.slice(1).map((n) => (
                <p key={n.key} className="emergency-number">
                  <strong>{n.value}</strong> — {n.label}
                  {n.note ? ` · ${n.note}` : ""}
                </p>
              ))}
              {em.crisis && em.crisis.lines.length > 0 && (
                <>
                  <p className="section-label">{E("crisisTitle")}</p>
                  {em.crisis.lines.map((n) => (
                    <p key={n.key} className="emergency-number">
                      <strong>{n.value}</strong> — {n.label}
                      {n.note ? ` · ${n.note}` : ""}
                    </p>
                  ))}
                </>
              )}
              {em.card.sources[0] && (
                <p className="emergency-source">
                  {fill(E("checked"), {
                    date: em.card.sources[0].checked,
                    source: em.card.sources[0].title,
                  })}
                </p>
              )}
              <p className="emergency-source">{P("emergencyDialFromPhone")}</p>
            </div>
          )}
          <div className="field">
            <label htmlFor="emergency-free">{P("emergencyFreeLabel")}</label>
            <input
              id="emergency-free"
              type="text"
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void ask(freeText);
              }}
            />
          </div>
          <button className="btn primary" disabled={busy || freeText.trim() === ""} onClick={() => void ask(freeText)}>
            {P("send")}
          </button>
          {/* E-EST-10: el envío nombra su vuelo mientras
              corre, y su fallo pinta su frase propia (la
              de la fase del chat hablaba de otro paso). */}
          {busy && <p style={{ color: "var(--muted)" }}>{P("emergencySending")}</p>}
          {failed && <p className="view-notice">{P("emergencySendFailed")}</p>}
          {confirm && (
            <div className="confirm-card">
              <div>{confirm.title ?? P("confirmTitle")}</div>
              {confirm.scope && <div className="scope">{confirm.scope}</div>}
              <div>{confirm.message}</div>
              <div className="confirm-actions">
                <button
                  className="btn primary"
                  onClick={() => {
                    window.nido.confirmResponse(confirm.id, true);
                    setConfirm(null);
                  }}
                >
                  {P("confirmApprove")}
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    window.nido.confirmResponse(confirm.id, false);
                    setConfirm(null);
                  }}
                >
                  {P("confirmReject")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Secciones declaradas (Agenda y NIDO en esta tanda)
// ---------------------------------------------------------------------

function DeclaredView({
  boot,
  titleKey,
  bodyKey,
  icon,
}: {
  boot: Boot;
  titleKey: string;
  bodyKey: string;
  icon: string;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card">
          <h2>
            <Icon name={icon} size={24} /> {P(titleKey)}
          </h2>
          <p>{P(bodyKey)}</p>
        </div>
      </div>
    </div>
  );
}

/**
 * La lectura en voz alta (E9 paso 2), compartida por las
 * superficies que leen: un solo identificador de lectura en
 * curso por vista; pulsar el mismo control detiene, pulsar
 * otro cambia de texto (speakText corta lo anterior). Al
 * terminar o detenerse, el motor de lectura se suelta en su
 * proceso. Lo que se lee es siempre texto ya asentado (la
 * respuesta tras el juez, la lección entera, la guía de
 * RCP del porte): esta casa no lee borradores.
 */
function useReading(lang: string) {
  const [readingId, setReadingId] = useState<string | null>(null);
  const readingRef = useRef<string | null>(null);
  const toggleRead = useCallback(
    async (id: string, text: string, opts?: { auto?: boolean }) => {
      if (readingRef.current === id) {
        stopSpeaking();
        return;
      }
      installTtsPort();
      readingRef.current = id;
      setReadingId(id);
      try {
        // El origen viaja (cura V1 de la ronda 6): solo el
        // efecto de lectura automática lo pasa con auto, y
        // el principal cobra el ajuste de la automática solo
        // bajo esa marca; los altavoces llaman como siempre.
        await speakText(text, lang, opts);
      } finally {
        if (readingRef.current === id) {
          readingRef.current = null;
          setReadingId(null);
          releaseSpeechEngine();
        }
      }
    },
    [lang],
  );
  // Cura V8 (ronda 7): la voz no sobrevive a su vista. Las
  // secciones se montan condicionales y el «leyendo» vive en
  // este hook, así que la lectura muere con la vista que la
  // enseña: al desmontar, la misma pareja con la que una
  // lectura termina o se detiene desde su botón. Ninguna
  // vista hereda una lectura global que otra dejó sonando
  // con su botón de parada desmontado.
  useEffect(() => {
    return () => {
      stopSpeaking();
      releaseSpeechEngine();
    };
  }, []);
  return { readingId, toggleRead };
}

/** La presencia de la voz de lectura, cobrada al montar la vista. */
function useSpeechAvailable(boot: Boot) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    void window.nido
      .voiceSpeakState()
      .then((r) => {
        if (!live) return;
        // §10.11: la disponibilidad es la regla compuesta
        // de la sección de Voz (voiceSurfaceState), no solo
        // la voz local: con la reserva aceptada y una voz
        // del sistema presente, leer en voz alta SÍ está
        // disponible aunque Kokoro no esté.
        const state = voiceSurfaceState({
          speechLocal: r?.ok === true && r.state === "onDevice",
          reserveOffered: boot.voiceSystemReserveEnabled ?? true,
          systemVoicePresent: systemVoicePresent(),
        });
        setAvailable(state !== "none");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return available;
}

// ---------------------------------------------------------------------
// S-2 a S-6 · El chat
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// OPT-3 (censo de optimización, S-1): la fila de un turno asentado,
// extraída de ChatView y memoizada. Durante la generación ni el
// boot ni las cadenas cambian, así que las props de las filas
// asentadas son idénticas render a render y `memo` las salta
// todas: el streaming deja de repintar la conversación entera en
// cada trozo. Las props llegan ya derivadas por fila: el objeto
// turno (referencia estable del boot), la marca de búsqueda o
// salto de ESTA fila como booleano (cambiar la marca repinta solo
// las dos filas afectadas), el texto de sustitución de estilo de
// esta fila (no el registro entero) y su booleano de lectura.
// ---------------------------------------------------------------------

type TurnSource = NonNullable<StoredTurn["sources"]>[number];

const TurnRow = React.memo(function TurnRow({
  t,
  i,
  P,
  months,
  currentId,
  marked,
  styleText,
  speechAvailable,
  reading,
  onToggleRead,
  onOpenSource,
  onShowText,
  canEdit,
  editing,
  editNote,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  provLang,
  onReportAnswer,
}: {
  t: StoredTurn;
  i: number;
  P: (k: string) => string;
  /** UI B · UI-8: la tabla de meses de la clave
   * recentMonths, partida en la vista del chat: los
   * sellos del turno se componen con ella. */
  months: string[];
  currentId: string | null;
  marked: boolean;
  styleText?: string;
  speechAvailable: boolean;
  reading: boolean;
  onToggleRead: (id: string, text: string) => void;
  onOpenSource: (src: TurnSource, turnIndex: number) => void;
  onShowText: (turnIndex: number, text: string) => void;
  /** Editar respuestas: la puerta de la fila (la
   * frontera del resumen y el envío en curso los
   * dirime ChatView) y el estado de su editor. */
  canEdit: boolean;
  editing: boolean;
  editNote: string | null;
  onStartEdit: (turnIndex: number) => void;
  onSaveEdit: (turnIndex: number, text: string) => void;
  onCancelEdit: () => void;
  /** CM-1: el idioma de la interfaz, para el resumen de procedencia. */
  provLang: "es" | "en" | "pt";
  /** Reportar respuestas: el gesto de la fila. */
  onReportAnswer: (turnIndex: number) => void;
}) {
  if (t.role === "user") {
    return (
      <div
        className={`turn-user${marked ? " find-hit" : ""}`}
        data-turn={i}
        title={turnStamp(t.at, months, new Date())}
      >
        {t.text}
      </div>
    );
  }
  const readId = `turn:${currentId}:${i}`;
  const provSummary = t.provenance ? summarizeProvenance(t.provenance, provLang) : "";
  return (
    <div className={`turn-assistant${marked ? " find-hit" : ""}`} data-turn={i}>
      {t.evidence && (
        <div className="evidence-card">
          <div className="key-phrase">{t.evidence.highlight}</div>
          <div className="source-notes">
            {t.evidence.label ?? t.evidence.title}
            {t.sources && t.sources.length > 0
              ? ` · ${t.sources.length} ${P("sourcesLabel").toLowerCase()}`
              : ""}
          </div>
        </div>
      )}
      {editing ? (
        <AnswerEditor
          initial={t.text}
          P={P}
          note={editNote}
          onSave={(text) => onSaveEdit(i, text)}
          onCancel={onCancelEdit}
        />
      ) : (
        !(t.text.trim() === "" &&
          ((t.warnings ?? []).includes("no-generate-step:no-model-available") ||
            (t.warnings ?? []).includes("context-overflow") ||
            t.stopped === true)) && <div className="bubble">{presentAnswer(styleText ?? t.text, t.sources?.length)}</div>
      )}
      {!editing && provSummary !== "" && <div className="provenance-line">{provSummary}</div>}
      <div className="meta-row">
        {speechAvailable && t.text.trim() !== "" && (
          <button
            className="read-btn"
            onClick={() => void onToggleRead(readId, t.text)}
            title={reading ? P("stopReading") : P("readAloud")}
            aria-label={reading ? P("stopReading") : P("readAloud")}
            aria-pressed={reading}
          >
            <Icon name="speaker" size={16} /> {reading ? P("stopReading") : P("readAloud")}
          </button>
        )}
        {t.editedAt && <span>{P("answerEdited")}</span>}
        {t.reportedAt ? (
          <span>{P("reportAnswerDone")}</span>
        ) : (
          !editing &&
          !t.failed &&
          t.text.trim() !== "" && (
            <button className="read-btn" onClick={() => onReportAnswer(i)} title={P("reportAnswerHint")}>
              {P("reportAnswer")}
            </button>
          )
        )}
        {canEdit &&
          !editing &&
          !t.failed &&
          !(t.text.trim() === "" &&
            ((t.warnings ?? []).includes("no-generate-step:no-model-available") ||
              (t.warnings ?? []).includes("context-overflow") ||
              t.stopped === true)) && (
            <button className="read-btn" onClick={() => onStartEdit(i)}>
              {P("editAnswer")}
            </button>
          )}
        {t.judgeMode && (
          <span>{t.judgeMode === "full" ? P("judgeFull") : P("judgeLexical")}</span>
        )}
        {t.warnings && t.warnings.length > 0 && (
          <span>{warningText(t.warnings, P)}</span>
        )}
        {(t.timedOut || t.stopped) && <span>{P("phaseStopped")}</span>}
        {t.failed && <span>{P("phaseFailed")}</span>}
        {t.researchPreempted && <span>{P("researchPreempted")}</span>}
        <span className="turn-time">{turnStamp(t.at, months, new Date())}</span>
      </div>
      {t.sources && t.sources.length > 0 && (
        <div>
          {t.sources.map((src, j) => (
            <button key={j} className="source-chip" onClick={() => onOpenSource(src, i)}>
              <Icon name="knowledge" size={16} /> {src.label ?? src.title}
              {typeof src.rawScore === "number" && src.rawScore >= 0 && src.rawScore <= 1
                ? ` · ${fill(P("sourceRelevance"), { pct: Math.round(src.rawScore * 100) })}`
                : ""}
            </button>
          ))}
        </div>
      )}
      {t.contextNote && (
        <div className="context-note">
          {t.contextNote === "dropping" ? P("contextDropping") : P("contextFilling")}
        </div>
      )}
      {t.research && (
        <ResearchTurnExtras
          P={P}
          research={t.research}
          reportId={t.researchReportId}
          sources={t.sources ?? []}
          onOpenSource={(src) => onOpenSource(src, i)}
          onShowText={(text) => onShowText(i, text)}
        />
      )}
    </div>
  );
});

/**
 * Editar respuestas: el editor en línea de una
 * respuesta. Es su propio componente para que su
 * borrador nazca con él (del texto crudo guardado que
 * la fila le pasa, nunca de la sustitución de estilo)
 * y muera con él, sin tocar los ganchos de la fila
 * memoizada. Esc cancela, en la forma de la casa;
 * cancelar no invoca nada: es estado local de la vista.
 */
function AnswerEditor({
  initial,
  P,
  note,
  onSave,
  onCancel,
}: {
  initial: string;
  P: (k: string) => string;
  note: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <div className="edit-answer-box">
      <textarea
        autoFocus
        aria-label={P("editAnswer")}
        value={draft}
        rows={Math.min(12, Math.max(3, draft.split("\n").length + 1))}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
      />
      <div className="edit-answer-actions">
        <button className="read-btn" onClick={() => onSave(draft)}>
          {P("editAnswerSave")}
        </button>
        <button className="read-btn" onClick={onCancel}>
          {P("editAnswerCancel")}
        </button>
      </div>
      {note && <div className="export-note">{note}</div>}
    </div>
  );
}

function ChatView({
  boot,
  currentId,
  setCurrentId,
  sending,
  onSendingChange,
  benchRunning,
  refresh,
  guideDraft,
  onGuideDraftConsumed,
  seededText,
  onSeededText,
  goModels,
  goLearn,
  goTone,
  goVoice,
  keysRef,
  jumpRequest,
  pendingChatAction,
  clearPendingChatAction,
}: {
  boot: Boot;
  currentId: string | null;
  setCurrentId: (id: string | null) => void;
  sending: boolean;
  onSendingChange: (v: boolean) => void;
  /** #118-B: con el banco de velocidad en curso, la puerta de envío no abre turno. */
  benchRunning: boolean;
  refresh: () => Promise<void>;
  guideDraft: { text: string } | null;
  onGuideDraftConsumed: () => void;
  seededText: string | null;
  onSeededText: (text: string | null) => void;
  goModels: () => void;
  goLearn: () => void;
  goTone: () => void;
  goVoice: () => void;
  keysRef: React.MutableRefObject<{ goEnd?: () => void; openFind?: () => void }>;
  jumpRequest?: { index: number; seq: number } | null;
  pendingChatAction: "search-in-chat" | "go-end" | null;
  clearPendingChatAction: () => void;
}) {
  const s = boot.strings as Strings;
  // OPT-3: P se estabiliza solo en esta vista (useCallback sobre
  // las cadenas): tal cual nacía en cada render y derrotaba la
  // memoización de las filas asentadas (TurnRow).
  const P = useCallback((k: string) => lookup(s, "pcSurface", k), [s]);
  const C = (k: string) => lookup(s, "chatScreen", k);
  // UI B · UI-8: la tabla de meses de la clave
  // recentMonths baja a las filas del turno por prop.
  const months = useMemo(() => P("recentMonths").split(","), [P]);
  const conv = boot.conversations.find((c) => c.id === currentId) ?? null;
  const notify = useContext(ToastContext);
  const provLang: "es" | "en" | "pt" = boot.prefs.lang === "es" ? "es" : boot.prefs.lang === "pt" ? "pt" : "en";
  const reportAnswer = async (turnIndex: number) => {
    if (!currentId) return;
    const r = await window.nido.conversationReportAnswer({
      conversationId: currentId,
      turnIndex,
    });
    if (r.ok) {
      void refresh();
    } else if (r.reason === "no-mail") {
      notify(P("reportAnswerNoMail"));
      void refresh();
    }
  };
  // Editar respuestas: la fila en edición y su línea
  // de fallo. El editor abierto muere con la vista y
  // con el envío, como el resto del chat al bloquear.
  const [editingTurn, setEditingTurn] = useState<number | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);
  useEffect(() => {
    setEditingTurn(null);
    setEditNote(null);
  }, [currentId]);
  useEffect(() => {
    if (sending) {
      setEditingTurn(null);
      setEditNote(null);
    }
  }, [sending]);
  const saveAnswerEdit = async (turnIndex: number, text: string) => {
    if (!currentId) return;
    const r = await window.nido.conversationEditAnswer({
      conversationId: currentId,
      turnIndex,
      text,
    });
    if (r.ok) {
      setEditingTurn(null);
      setEditNote(null);
      void refresh();
    } else {
      setEditNote(r.reason === "empty" ? P("editAnswerEmpty") : P("editAnswerFailed"));
    }
  };
  const [draft, setDraft] = useState("");
  const [streamed, setStreamed] = useState("");
  // OPT-3: la cadencia del streaming. El buffer nace dentro del
  // efecto de la suscripción (que lo posee y lo dispone al
  // desmontar) y aquí solo vive su referencia, para que el
  // asentamiento de send() lo vacíe antes del refresco.
  const streamBufferRef = useRef<StreamBuffer | null>(null);
  const [phase, setPhase] = useState<string | null>(null);
  // E10 (paso 1): el chip de investigación nace del ajuste
  // persistido (apagado por defecto) y cada toque lo persiste
  // por el canal de ajustes: la superficie y el turno leen la
  // misma verdad, como en el móvil.
  const [research, setResearch] = useState(boot.deepResearchMode ?? false);
  // E10 (paso 4): el plan pendiente de aprobación. Mientras
  // existe, el envío está en pausa: la persona ve el plan, lo
  // edita y decide si la corrida gasta en él.
  const [pendingPlan, setPendingPlan] = useState<{ plan: ResearchPlanData; text: string } | null>(null);
  const [planning, setPlanning] = useState(false);
  // E10 (paso 5): la forma de lectura elegida para un informe
  // ya servido, por conversación y turno. Es solo de lectura:
  // el turno guardado conserva la forma servida y sus cuatro
  // formas; esto cambia cuál se enseña, nunca el documento.
  const [styleOverrides, setStyleOverrides] = useState<Record<string, string>>({});
  // E10 (paso 6): las sesiones de investigación guardadas y
  // la confirmación de borrado en curso (la misma puerta de
  // doble toque del chat: primer toque arma, segundo borra).
  const [researchSessionsList, setResearchSessionsList] = useState<ResearchSessionSummaryData[]>([]);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState<string | null>(null);
  const loadResearchSessions = useCallback(async () => {
    try {
      const r = await window.nido.researchSessions();
      if (r?.ok && r.sessions) setResearchSessionsList(r.sessions);
    } catch {
      // Sin lista (el puente falló), la superficie sigue.
    }
  }, []);
  useEffect(() => {
    if (research) void loadResearchSessions();
  }, [research, loadResearchSessions]);
  const toggleResearch = () => {
    setResearch((v) => {
      const next = !v;
      void window.nido.settingsSet({ deepResearchMode: next });
      return next;
    });
  };
  const [confirm, setConfirm] = useState<ConfirmPayload | null>(null);
  const [panelSource, setPanelSource] = useState<{
    title: string;
    label?: string;
    body: string;
    truncated?: boolean;
    rawScore?: number;
    pageHeader?: string;
    pageText?: string;
  } | null>(null);
  // E11 (paso 8): la vista dividida sobre este panel. El
  // estado de la pieza (dividida.ts) guarda el ancla y la
  // conversación principal; el panel pinta la división
  // abierta (una fuente, un documento de la biblioteca o
  // otra conversación) y al cerrar vuelve al sitio.
  const [split, setSplit] = useState<SplitState>(() => closedSplit("msg-0"));
  // C-1 (§7.3): el estado de salida del panel. Al cerrar, el
  // aside compone su clase con «leaving» y el vaciado llega
  // al cumplirse los 200 ms; la secuencia invalida un cierre
  // en vuelo si el panel se reabre antes de cumplirse.
  const [splitLeaving, setSplitLeaving] = useState(false);
  const splitCloseSeq = useRef(0);
  const [mediumRegime, setMediumRegime] = useState(
    () => window.matchMedia("(max-width: 1199px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1199px)");
    const onChange = () => setMediumRegime(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // Cambiar de conversación cierra la división: era de la otra.
  useEffect(() => {
    setSplit(closedSplit("msg-0"));
    setPanelSource(null);
  }, [currentId]);

  const currentAnchorId = useCallback(() => {
    const box = scrollRef.current;
    if (!box) return "msg-0";
    const top = box.getBoundingClientRect().top;
    for (const n of Array.from(box.querySelectorAll("[data-turn]"))) {
      if (n.getBoundingClientRect().bottom > top + 8) {
        return `msg-${n.getAttribute("data-turn")}`;
      }
    }
    return "msg-0";
  }, []);

  // T-UI-B (UI-6): el par de foco del panel. Quien lo
  // abre se guarda al abrir, el foco va al botón de
  // cerrar al abrir, y al cerrar vuelve al guardado.
  const splitOpenerRef = useRef<HTMLElement | null>(null);
  const panelCloseRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (split.open !== null) panelCloseRef.current?.focus();
  }, [split.open, split.ref]);

  // T-UI-B (UI-6): el arrastre del ancho del panel, el
  // mismo gesto que el de la barra: la variable se
  // fija en vivo sobre la raíz y el ancho se recuerda
  // por el canal de preferencias al soltar, con su
  // grampa sellada 320–480.
  const panelDragging = useRef(false);
  const onSourcesResizeDown = (e: React.MouseEvent) => {
    panelDragging.current = true;
    const startX = e.clientX;
    const startW = boot.prefs.sourcesPanelWidth;
    const move = (ev: MouseEvent) => {
      if (!panelDragging.current) return;
      const w = Math.min(480, Math.max(320, startW + (startX - ev.clientX)));
      document.documentElement.style.setProperty("--sources-panel-width", `${w}px`);
    };
    const up = (ev: MouseEvent) => {
      panelDragging.current = false;
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      const w = Math.min(480, Math.max(320, startW + (startX - ev.clientX)));
      void window.nido.prefsSet({ sourcesPanelWidth: w }).then(() => refresh());
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // OPT-3: openSourceSplit se estabiliza con useCallback (sus
  // dependencias reales: la conversación abierta) para que las
  // filas memoizadas reciban siempre la misma referencia.
  const openSourceSplit = useCallback(
    (src: NonNullable<StoredTurn["sources"]>[number], turnIndex: number) => {
      // Reabrir invalida cualquier cierre en vuelo (C-1).
      splitCloseSeq.current++;
      setSplitLeaving(false);
      splitOpenerRef.current = document.activeElement as HTMLElement | null;
      // La forma servida dirime la división: un documento
      // personal paginado se lee como documento de la
      // biblioteca; un fragmento de paquete, como fuente.
      const kind = src.pageText ? "library-doc" : "source";
      setSplit(
        openSplit(
          closedSplit(`msg-${turnIndex}`, currentId ?? undefined),
          kind,
          `fuente:${src.label ?? src.title}`,
        ),
      );
      setPanelSource(src);
    },
    [currentId],
  );

  // OPT-3: UN solo callback de «enseñar esta forma del informe»
  // para todas las filas (recibe índice y texto), en vez de una
  // clausura nueva por fila en cada render.
  const showTurnText = useCallback(
    (turnIndex: number, text: string) => {
      setStyleOverrides((v) => ({ ...v, [`${currentId}:${turnIndex}`]: text }));
    },
    [currentId],
  );

  const openConversationSplit = (otherId: string) => {
    // Reabrir invalida cualquier cierre en vuelo (C-1).
    splitCloseSeq.current++;
    setSplitLeaving(false);
    splitOpenerRef.current = document.activeElement as HTMLElement | null;
    setSplit(
      openSplit(
        closedSplit(currentAnchorId(), currentId ?? undefined),
        "conversation",
        otherId,
      ),
    );
    setPanelSource(null);
  };

  const closeSplitSurface = () => {
    // C-1 (§7.3): el panel sale con su transición. Primero se
    // fija el estado de cierre y el vaciado de split y
    // panelSource y la devolución del foco ocurren al
    // cumplirse los 200 ms, cuando la superficie deja de
    // existir; el destino del foco no cambia.
    if (splitLeaving) return;
    setSplitLeaving(true);
    const seq = ++splitCloseSeq.current;
    const anchorIdx = Number(split.anchor.replace("msg-", ""));
    window.setTimeout(() => {
      if (splitCloseSeq.current !== seq) return;
      setSplit(closeSplit(split));
      setPanelSource(null);
      setSplitLeaving(false);
      // El par de foco se cierra: el foco vuelve al
      // control que abrió el panel.
      splitOpenerRef.current?.focus();
      if (Number.isFinite(anchorIdx)) {
        requestAnimationFrame(() => {
          scrollRef.current
            ?.querySelector(`[data-turn="${anchorIdx}"]`)
            ?.scrollIntoView({ block: "center" });
        });
      }
    }, 200);
  };
  const [noModelTurn, setNoModelTurn] = useState(false);
  // El dictado por voz (E9 paso 1): el botón vive solo si la
  // escucha local está presente (el estado del motor se cobra
  // al montar la vista), y el texto dictado aterriza en el
  // borrador para que la persona lo revise antes de enviar.
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [dictating, setDictating] = useState(false);
  // La lectura (paso 2): su botón vive solo si Kokoro está
  // presente, y lee los turnos ya asentados del asistente.
  const speechAvailable = useSpeechAvailable(boot);
  const { readingId, toggleRead } = useReading(boot.prefs.lang);
  const activeTurnConv = useRef<string | null>(null);
  const [showGoEnd, setShowGoEnd] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pendingEmergency = useRef<string | null>(null);

  const resident = boot.models.find((m) => m.resident);
  const anyInstalled = boot.models.some((m) => m.installed && m.kind === "llm");
  // PV-puerta: el estado «sin modelo» de esta vista, sobre
  // los dos hechos ya derivados: ni un LLM instalado ni
  // uno residente. La tarjeta de la Edición 2 se pinta con
  // él además de con las señales del turno.
  const noModelState = !anyInstalled && !resident;
  const turns = conv?.turns ?? [];
  // OPT-3: los mensajes del exportar se componen una vez por
  // cambio de turnos, no en cada repintado: durante el streaming
  // este arreglo, con un objeto nuevo por turno, nacía de nuevo
  // en cada trozo. El contenido exportado no cambia en un solo
  // carácter; cambia cuándo se compone.
  // Press: las fuentes de la respuesta viajan en el DTO
  // como sus títulos, desde los mismos datos que
  // alimentan el panel de fuentes; la forma memoizada
  // por turno es la que el contrato de cadencia fija.
  const exportMessages = useMemo(() => turns.map((t) => ({ role: t.role, text: t.text, sources: (t.sources ?? []).map((s) => s.title) })), [turns]);
  // L-1: la señal propia del pipeline tiene estado en la
  // superficie también cuando el turno llegó por otra vista (la
  // de emergencia): se deriva del último turno guardado, no solo
  // del envío hecho desde esta vista.
  const lastAssistant = [...turns].reverse().find((t) => t.role === "assistant");
  const storedNoModel =
    lastAssistant != null &&
    lastAssistant.text.trim() === "" &&
    (lastAssistant.warnings ?? []).includes("no-generate-step:no-model-available");
  const ideas = useMemo(() => {
    const items = (s as Record<string, { items?: { category: string; prompt: string }[] }>).promptIdeasCarousel?.items;
    return Array.isArray(items) ? items.slice(0, 6) : [];
  }, [s]);

  // La presencia de la escucha local, al montar la vista: sin
  // motor presente no hay botón (oferta y UI, siempre juntas).
  useEffect(() => {
    let live = true;
    void window.nido
      .voiceEngineState()
      .then((r) => {
        if (live) setVoiceAvailable(r?.ok === true && r.state === "onDevice");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // La lectura automática (readAloudEnabled, la forma del
  // móvil): al asentarse una respuesta NUEVA se lee; abrir
  // una conversación vieja no lee su última respuesta (la
  // primera observación solo registra la marca).
  const autoReadKey = useRef<string | null>(null);
  useEffect(() => {
    const lastIdx = turns.length - 1;
    const last = turns[lastIdx];
    const key = `${currentId}:${lastIdx}`;
    if (autoReadKey.current === null) {
      autoReadKey.current = key;
      return;
    }
    if (!(boot.readAloudEnabled ?? false) || sending) return;
    if (!last || last.role !== "assistant" || last.text.trim() === "") return;
    if (autoReadKey.current === key) return;
    autoReadKey.current = key;
    void toggleRead(`turn:${currentId}:${lastIdx}`, last.text, { auto: true });
  }, [sending, turns, currentId, boot.readAloudEnabled, toggleRead]);

  // El gesto del dictado: al pulsar se abre la sesión (la
  // escucha se carga en su proceso y el micrófono se abre
  // tras la carga); el VAD corta la frase; el texto llega al
  // borrador y NO se envía: lo revisa la persona y lo manda
  // con el mismo envío de siempre, por el mismo cauce. Al
  // pulsar otra vez, la sesión se para y vale lo oído.
  const toggleDictation = useCallback(async () => {
    if (dictating) {
      await stopListening();
      return;
    }
    // Hablar interrumpe la lectura: quien dicta, manda.
    stopSpeaking();
    installVoicePort();
    setDictating(true);
    try {
      const text = await startListening();
      if (text) {
        setDraft((d) => (d.trim() ? `${d.replace(/(?<!\s)\s+$/, "")} ${text}` : text));
        composerRef.current?.focus();
      }
    } finally {
      stopVoiceCapture();
      setDictating(false);
    }
  }, [dictating]);

  // Cura V8 (ronda 7): el dictado tampoco sobrevive a su
  // vista: un dictado abandonado al cambiar de sección dejaba
  // micrófono, sesión y reconocedor vivos sin indicador. Al
  // desmontar, la misma pareja del finally del gesto: la
  // sesión del principal se cierra por su canal y el
  // micrófono por su captura, en el orden del gesto.
  useEffect(() => {
    return () => {
      void stopListening();
      stopVoiceCapture();
    };
  }, []);

  // Ronda 12, cura 1: la base sembrada de este montaje y el
  // espejo del borrador. La base recuerda qué se sembró (el
  // prístino de la semilla o el texto devuelto de la
  // persona) y el espejo, con el patrón de sendingRef, deja
  // que la limpieza de desmontaje lea el borrador final sin
  // suscribirse a él.
  const seedBaseRef = useRef<{ text: string; origin: "seed" | "person" } | null>(null);
  const draftRef = useRef("");
  draftRef.current = draft;

  // El texto que la persona hizo suyo sobre un ejemplo se
  // escribe al montar, antes que ninguna semilla nueva, y
  // pasa a ser la base de esta vuelta: es suyo y vuelve con
  // ella hasta que lo envía o lo deja vacío.
  const seededAppliedRef = useRef(false);
  useEffect(() => {
    if (seededAppliedRef.current) return;
    seededAppliedRef.current = true;
    if (seededText) {
      seedBaseRef.current = { text: seededText, origin: "person" };
      setDraft(seededText);
      composerRef.current?.focus();
    }
  }, [seededText]);

  // La semilla de la guía: un ejemplo tocado en «Aprende» se
  // escribe en el compositor al llegar a esta vista, sin enviar.
  // Ronda 12, cura 1: la semilla se consume en el mismo pase
  // que se escribe (la raíz la anula por la prop de consumo),
  // así que es de un solo uso: el bloqueo y el desbloqueo
  // dejan de importar y ninguna vuelta a la sección la
  // resucita. El prístino queda como base de esta vuelta.
  useEffect(() => {
    if (!guideDraft) return;
    seedBaseRef.current = { text: guideDraft.text, origin: "seed" };
    setDraft(guideDraft.text);
    composerRef.current?.focus();
    onGuideDraftConsumed();
  }, [guideDraft, onGuideDraftConsumed]);

  const sendingRef = useRef(false);
  sendingRef.current = sending;
  useEffect(() => {
    // Al desmontar la vista con un turno en vuelo (la persona
    // navegó a otra sección), el turno se para: su tarjeta de
    // confirmación ya no está en pantalla y el principal drena
    // lo pendiente en falso (H-1 del loop de confirmación).
    return () => {
      if (sendingRef.current) void window.nido.turnStop();
    };
  }, []);

  useEffect(() => {
    // Ronda 12, cura 1: al desmontar, el texto sobre la base
    // sembrada se dirime. Sin base en este montaje, nada se
    // guarda: la muerte general del borrador al cambiar de
    // sección es conducta del chat, no de esta costura. Con
    // base: borrador vacío (es el caso del envío, que lo
    // limpia al servirse, y el del borrado a mano) o
    // prístino intacto de una semilla, el gesto se agotó y
    // nada vuelve; borrador distinto del prístino, o texto
    // de la persona que sigue vivo, la raíz lo guarda y la
    // vista lo escribe al montar. Ni esta limpieza ni el
    // efecto de la semilla envían: la garantía del toque
    // queda entera.
    return () => {
      const base = seedBaseRef.current;
      if (!base) return;
      const text = draftRef.current;
      if (text === "" || (base.origin === "seed" && text === base.text)) onSeededText(null);
      else onSeededText(text);
    };
  }, [onSeededText]);

  useEffect(() => {
    // OPT-3: el buffer de la cadencia nace con la suscripción y
    // muere con ella: los trozos entran por push y solo el
    // vaciado (como mucho uno por ventana de 100 ms) alimenta
    // `streamed`; al desmontar, dispose vacía lo pendiente.
    const buffer = createStreamBuffer({
      onFlush: (text) => setStreamed((prev) => prev + text),
    });
    streamBufferRef.current = buffer;
    const offToken = window.nido.onTurnToken((p) => {
      // L-5: los trozos son de la conversación que los pidió; si
      // la persona cambió de conversación a mitad de turno, no se
      // pintan en la equivocada.
      if (p.conversationId !== activeTurnConv.current) return;
      buffer.push(p.chunk);
    });
    const offPhase = window.nido.onTurnPhase((p) => {
      if (p.phase === "searching") setPhase("phaseSearching");
      else if (p.phase === "model-loading") setPhase("phaseModelLoading");
      else setPhase("phaseWriting");
    });
    const offConfirm = window.nido.onConfirmRequest((p) => {
      setConfirm(p);
      setPhase("phaseApproval");
    });
    return () => {
      buffer.dispose();
      offToken();
      offPhase();
      offConfirm();
      if (streamBufferRef.current === buffer) streamBufferRef.current = null;
    };
  }, []);

  // F-UI-02: el área de texto crece con el borrador hasta el
  // tope de 160 px que ya declara la hoja; al vaciarse (envío
  // o restauración) vuelve a una línea, porque todo pasa por
  // setDraft.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [draft]);

  const scrollToEnd = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setShowGoEnd(false);
  }, []);

  // E11 (paso 1): buscar dentro de la conversación (Ctrl+F).
  // El índice es la propia conversación abierta: cada salto
  // cae en el mensaje exacto que contiene el texto, y la
  // barra se cierra sin dejar rastro en el turno.
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findIdx, setFindIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const findMatches = useMemo(() => {
    if (!findOpen || !findQuery.trim()) return [] as number[];
    const q = findQuery.toLocaleLowerCase();
    const out: number[] = [];
    turns.forEach((t, i) => {
      if (t.text.toLocaleLowerCase().includes(q)) out.push(i);
    });
    return out;
  }, [findOpen, findQuery, turns]);
  const findHit =
    findMatches.length > 0
      ? findMatches[Math.min(findIdx, findMatches.length - 1)]
      : null;
  // E11 (paso 9): el salto del buscador global aterriza en
  // el mensaje exacto y lo marca un momento, sin dejar
  // estado en el turno.
  const [jumpHit, setJumpHit] = useState<number | null>(null);
  useEffect(() => {
    if (!jumpRequest) return;
    const i = jumpRequest.index;
    const raf = requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector(`[data-turn="${i}"]`)
        ?.scrollIntoView({ block: "center" });
      setJumpHit(i);
    });
    const t = setTimeout(() => setJumpHit(null), 2400);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [jumpRequest]);
  useEffect(() => {
    if (findHit == null) return;
    scrollRef.current
      ?.querySelector(`[data-turn="${findHit}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [findHit]);
  const stepFind = useCallback(
    (dir: 1 | -1) => {
      if (findMatches.length === 0) return;
      setFindIdx((v) => (v + dir + findMatches.length) % findMatches.length);
    },
    [findMatches.length],
  );

  // Las costuras que el mapa de la raíz invoca sobre esta
  // vista: ir al final (Fin) y abrir la búsqueda (Ctrl+F).
  useEffect(() => {
    keysRef.current.goEnd = scrollToEnd;
    keysRef.current.openFind = () => {
      setFindOpen(true);
      requestAnimationFrame(() => findInputRef.current?.focus());
    };
    return () => {
      keysRef.current.goEnd = undefined;
      keysRef.current.openFind = undefined;
    };
  }, [keysRef, scrollToEnd]);

  // El pendiente de S-3 (T-UI-B): la acción pedida
  // fuera del chat (buscar en el chat, ir al final) se
  // ejecuta al montar esta vista, por la misma costura
  // que el gesto dentro del chat, y se consume.
  useEffect(() => {
    if (!pendingChatAction) return;
    const raf = requestAnimationFrame(() => {
      if (pendingChatAction === "search-in-chat") keysRef.current.openFind?.();
      else keysRef.current.goEnd?.();
      clearPendingChatAction();
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingChatAction, keysRef, clearPendingChatAction]);

  // E11 (pasos 2 y 3): la materia adjunta del composer. Lo
  // caído y lo pegado entra por las piezas (caida/pegado),
  // clasificado por sus bytes contra el contrato vivo; la
  // superficie guarda con cada ficha su ruta (la extracción
  // del turno es por ruta, como la importación de E6) o sus
  // bytes si no la tiene (la imagen pegada). Nada de lo
  // adjunto se indexa: unirse a la Biblioteca pasa por la
  // confirmación de E6, no por esta cola.
  type ChipEntry = { chip: AttachmentChip; path?: string; dataBase64?: string };
  const [chipEntries, setChipEntries] = useState<ChipEntry[]>([]);
  const [dropNote, setDropNote] = useState<string | null>(null);
  const chipEntriesRef = useRef<ChipEntry[]>([]);
  useEffect(() => {
    chipEntriesRef.current = chipEntries;
  }, [chipEntries]);
  const attachNextRef = useRef(false);

  const noteRejections = (rejected: { name: string; reason: string }[]) => {
    if (rejected.length === 0) return;
    const reasonKeys: Record<string, string> = {
      archive: "dropReasonArchive",
      spreadsheet: "dropReasonSpreadsheet",
      "old-office": "dropReasonOldOffice",
      unknown: "dropReasonUnknown",
    };
    setDropNote(
      rejected
        .map((x) => `${x.name}: ${P(reasonKeys[x.reason] ?? "dropReasonUnknown")}`)
        .join(" · "),
    );
  };

  const addDroppedFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const dropped: { name: string; bytes: Uint8Array; path?: string }[] = [];
    for (const f of files) {
      const sample = new Uint8Array(await f.slice(0, 8192).arrayBuffer());
      dropped.push({
        name: f.name,
        bytes: sample,
        path: window.nido.docFilePath(f) || undefined,
      });
    }
    const r = acceptDrop(
      dropped.map(({ name, bytes }) => ({ name, bytes })),
      { vaultUnlocked: boot.vault.unlocked },
    );
    // Con la bóveda bloqueada la caída no entra y se dice
    // con su nota propia (unidad 17 · A-3): sin componer
    // fichas y sin pasar por el mapa de razones.
    if (r.locked) {
      setDropNote(P("dropLocked"));
      return;
    }
    const byName = new Map(dropped.map((d) => [d.name, d]));
    setChipEntries((prev) => [
      ...prev,
      ...r.accepted.map((chip) => ({ chip, path: byName.get(chip.name)?.path })),
    ]);
    noteRejections(r.rejected);
  };

  const removeChip = (id: string) => {
    setChipEntries((prev) => {
      const kept = discardAttachment(
        prev.map((e) => e.chip),
        id,
      );
      return prev.filter((e) => kept.some((c) => c.id === e.chip.id));
    });
  };

  const base64Of = (bytes: Uint8Array): string => {
    let bin = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      bin += String.fromCharCode(...bytes.subarray(i, i + CH));
    }
    return btoa(bin);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const cd = e.clipboardData;
    if (!cd) return;
    // El pegado mixto (unidad 17 · A-4, forma B1 dirimida
    // por la medición del Paso 0, §B-395): si el gesto
    // trae texto, el gesto es del campo y no se
    // intercepta: el campo sirve el texto por su vía
    // nativa y la materia que lo acompañe no se lee.
    // Sin texto, el gesto sigue por la vía de adjuntos.
    const text = cd.getData("text/plain");
    if (text) return;
    const files = Array.from(cd.files ?? []);
    const imageItem = Array.from(cd.items ?? []).find((it) =>
      it.type.startsWith("image/"),
    );
    // El texto pegado es el gesto nativo del campo: la casa
    // solo intercepta la materia que el campo no sabe poner.
    if (files.length === 0 && !imageItem) return;
    e.preventDefault();
    void (async () => {
      const dropped: { name: string; bytes: Uint8Array; path?: string }[] = [];
      for (const f of files) {
        const sample = new Uint8Array(await f.slice(0, 8192).arrayBuffer());
        dropped.push({
          name: f.name,
          bytes: sample,
          path: window.nido.docFilePath(f) || undefined,
        });
      }
      let image: Uint8Array | undefined;
      const imgFile = files.length === 0 ? imageItem?.getAsFile() : null;
      if (imgFile) image = new Uint8Array(await imgFile.arrayBuffer());
      const r = acceptPaste({
        files: dropped.map(({ name, bytes }) => ({ name, bytes })),
        image,
      });
      // Los rechazos del pegado se nombran con la misma
      // función de la caída (unidad 17 · A-2); con la
      // lista vacía la llamada no hace nada.
      noteRejections(r.rejected);
      if (r.kind !== "attachments") return;
      const byName = new Map(dropped.map((d) => [d.name, d]));
      setChipEntries((prev) => [
        ...prev,
        ...r.chips.map((chip) => {
          const src = byName.get(chip.name);
          if (src) return { chip, path: src.path };
          return { chip, dataBase64: image ? base64Of(image) : undefined };
        }),
      ]);
    })();
  };

  useEffect(() => {
    if (sending) scrollToEnd();
  }, [streamed, sending, scrollToEnd]);

  const send = useCallback(
    async (text: string, planOverride?: ResearchPlanData, sessionId?: string) => {
      const clean = text.trim();
      if (!clean || sending || planning) {
        // Ronda 10, paso 4 (la regla de la marca): la salida
        // temprana limpia la marca sin consumirla: el gesto
        // no se completó, las fichas se quedan en el
        // compositor y el siguiente gesto la vuelve a poner.
        attachNextRef.current = false;
        return;
      }
      // #118-B: con el banco de velocidad en curso, el
      // envío no abre turno; la salida sigue la misma
      // regla de la marca (el gesto no se completó).
      if (benchRunning) {
        attachNextRef.current = false;
        return;
      }
      // E10 (paso 4): con el modo de investigación activo y sin
      // plan aprobado, el envío pide primero el plan. Si el
      // turno se sirve por otra ruta o la segunda red
      // intercepta, el envío sigue normal; si hay plan, la
      // persona lo ve y lo edita antes de gastar en la corrida.
      // E10 (paso 6): reanudar una sesión no pide plan: la
      // sesión ya lo trae cerrado.
      if (research && !planOverride && !sessionId) {
        setPlanning(true);
        setPhase("researchPlanPlanning");
        try {
          const rp = await window.nido.researchPlan({ text: clean });
          if (rp?.ok && rp.outcome?.kind === "plan" && rp.outcome.plan) {
            setPendingPlan({ plan: rp.outcome.plan, text: clean });
            setDraft("");
            setPhase(null);
            setPlanning(false);
            return;
          }
        } catch {
          // Sin plan (el puente falló), el envío corre normal.
        }
        setPlanning(false);
        setPhase(null);
      }
      const id = currentId ?? `conv-${Date.now()}`;
      if (!currentId) setCurrentId(id);
      activeTurnConv.current = id;
      setNoModelTurn(false);
      onSendingChange(true);
      setStreamed("");
      setPhase("phaseThinking");
      setLoadError(false);
      try {
      // E11 (pasos 2 y 3) con la regla entera de la ronda 10
      // (paso 4): la materia del compositor viaja con su
      // turno y solo con el suyo. La marca la pone solo
      // sendFromComposer (el gesto de la persona sobre su
      // compositor); la consume solo el envío que llega aquí
      // llevando el texto del propio compositor: el directo
      // y el diferido de aprobar el plan (onRun), que ES el
      // envío del compositor, solo que tardío, y por eso la
      // rama de planificación no la limpia: el plan aprobado
      // la hereda por derecho. La limpian sin consumirla la
      // salida temprana de send (el gesto no se completó),
      // el cancelar del plan y todo envío que no nace del
      // compositor, en su propio llamante y antes de enviar:
      // la emergencia (inmediata o encolada) y las
      // reanudaciones jamás la heredan.
      const attach = attachNextRef.current;
      attachNextRef.current = false;
      const r = (await window.nido.turnSend({
        conversationId: id,
        text: clean,
        researchMode: research,
        researchPlan: planOverride,
        researchSessionId: sessionId,
        attachments: attach
          ? chipEntriesRef.current.map((e) => ({
              name: e.chip.name,
              kind: e.chip.kind,
              path: e.path,
              dataBase64: e.dataBase64,
            }))
          : undefined,
      })) as {
        ok: boolean;
        result?: {
          warnings: string[];
          stopped: boolean;
          timedOut: boolean;
          contextNote: { droppedTurns: number; fractionUsed: number } | null;
        };
      };
      onSendingChange(false);
      setPhase(null);
      if (!r.ok) {
        setPhase("phaseFailed");
        return;
      }
      if (r.result?.stopped || r.result?.timedOut) setPhase("phaseStopped");
      const warnings = r.result?.warnings ?? [];
      const loadFailed = warnings.some((w) => w.startsWith("model-unavailable"));
      const noGenerate = warnings.some((w) => w === "no-generate-step:no-model-available");
      // Ronda 10, cura 4: el desborde de la ventana es la misma
      // clase de turno no generado: el pegado largo vuelve al
      // campo y los adjuntos se quedan, para acortarlo y
      // reenviarlo sin perder nada.
      const overflow = warnings.some((w) => w === "context-overflow");
      if (loadFailed) setLoadError(true);
      if (noGenerate) setNoModelTurn(true);
      // S-8 (y la auditoría del loop, L-2): si el turno no generó,
      // el texto de la persona queda intacto en el campo, carácter
      // a carácter; solo un turno servido lo limpia.
      if (loadFailed || noGenerate || overflow) setDraft(clean);
      else {
        setDraft("");
        // La materia servida se va con su turno; la de un
        // turno no generado se queda, como el borrador.
        if (attach) setChipEntries([]);
      }
      // OPT-3: el asentamiento vacía el buffer ANTES del refresco
      // que trae el turno asentado, para que el último fotograma
      // de la burbuja lleve el texto entero, sin cola cortada.
      streamBufferRef.current?.flushNow();
      await refresh();
      if (research) void loadResearchSessions();
      } catch {
        // F-UI-10: si el puente lanza, el envío se asienta
        // como fallido en la línea de fase en vez de morir en
        // silencio con el vuelo puesto; la liberación del
        // vuelo vive en el finally, que corre en toda salida.
        setPhase("phaseFailed");
      } finally {
        onSendingChange(false);
      }
      // La cola de emergencia corre tras el finally: el
      // reenvío pone su propio vuelo y el finally de este
      // envío no puede pisarlo.
      const encolado = pendingEmergency.current;
      if (encolado !== null) {
        pendingEmergency.current = null;
        void send(encolado);
      }
    },
    [currentId, sending, planning, benchRunning, onSendingChange, research, refresh, P],
  );

  // El envío del composer: marca que la materia adjunta
  // viaja con este turno (la emergencia no pasa por aquí).
  const sendFromComposer = () => {
    attachNextRef.current = true;
    void send(draft);
  };

  const emergencyNow = async () => {
    // Ronda 10, paso 4: la emergencia jamás hereda la marca
    // del compositor; se limpia aquí, en su primera línea,
    // y eso cubre también la encolada tras una parada
    // (emergencyNow ya corrió cuando el finally la suelta).
    attachNextRef.current = false;
    if (!sending) {
      void send(P("emergencyQuery"));
      return;
    }
    // Ronda 11 (H-2): lo encolado es el borrador de la
    // persona si la puerta lo reconoce como emergencia
    // (su texto manda); si no, la consulta guardada de
    // la píldora, como hasta hoy.
    const draftText = draft.trim();
    pendingEmergency.current =
      draftText !== "" && isEmergencyText(draftText, boot.prefs.lang)
        ? draftText
        : P("emergencyQuery");
    await window.nido.turnStop();
  };

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowGoEnd(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
  };

  return (
    <>
      <div className="chat-header">
        {conv && (
          <div className="chat-title" title={conv.title || P("untitledChat")}>
            {conv.title || P("untitledChat")}
          </div>
        )}
        <div className="local-line">{P("statusLocal")}</div>
        {conv && turns.length > 0 && (
          <ExportControl
            P={P}
            title={conv.title || P("untitledChat")}
            messages={exportMessages}
            pressFace={boot.prefs.pressFace}
            lang={boot.prefs.lang}
          />
        )}
        {conv && boot.conversations.length > 1 && (
          <SplitControl
            P={P}
            others={boot.conversations.filter((c) => c.id !== currentId)}
            onPick={openConversationSplit}
          />
        )}
        <div className="model-line">
          {resident ? (
            <>
              {resident.plainLabel} · {P("modelReady")}
            </>
          ) : anyInstalled ? (
            P("modelNotLoaded")
          ) : (
            P("modelNone")
          )}
        </div>
      </div>
      <div style={{ display: "flex", flex: "1 1 auto", minHeight: 0, position: "relative" }}>
        <div className="chat-scroll" ref={scrollRef} onScroll={onScroll} style={{ flex: "1 1 auto" }}>
          <div className="chat-column">
            {turns.length === 0 && (
              <>
                <img src="/mascot-nido.png" alt="" width={120} height={120} style={{ display: "block", margin: "0 auto" }} />
                <h2 style={{ textAlign: "center" }}>{P("chatEmptyTitle")}</h2>
                <p style={{ textAlign: "center" }}>{P("chatEmptyBody")}</p>
              </>
            )}
            {turns.map((t, i) => (
              <TurnRow
                key={i}
                t={t}
                i={i}
                P={P}
                months={months}
                currentId={currentId}
                marked={findHit === i || jumpHit === i}
                styleText={styleOverrides[`${currentId}:${i}`]}
                speechAvailable={speechAvailable}
                reading={readingId === `turn:${currentId}:${i}`}
                onToggleRead={toggleRead}
                onOpenSource={openSourceSplit}
                onShowText={showTurnText}
                canEdit={i >= (conv?.summarizedTurns ?? 0) && !sending}
                editing={editingTurn === i}
                editNote={editingTurn === i ? editNote : null}
                onStartEdit={(idx) => {
                  setEditNote(null);
                  setEditingTurn(idx);
                }}
                onSaveEdit={(idx, text) => void saveAnswerEdit(idx, text)}
                onCancelEdit={() => {
                  setEditingTurn(null);
                  setEditNote(null);
                }}
                provLang={provLang}
                onReportAnswer={(idx) => void reportAnswer(idx)}
              />
            ))}
            {sending && streamed && activeTurnConv.current === currentId && (
              <div className="turn-assistant">
                <div className="bubble">{streamed}</div>
              </div>
            )}
            {(noModelState || noModelTurn || storedNoModel) && (
              <div className="card">
                <strong>{P("noModelTitle")}</strong>
                <p>{P("noModelBody")}</p>
                <p>
                  <strong>{boot.recommendation.plainLabel}</strong>
                </p>
                <button className="btn primary" onClick={goModels}>
                  {P("noModelOpen")}
                </button>
                <button className="btn" onClick={goLearn}>
                  {P("noModelLearn")}
                </button>
              </div>
            )}
            {confirm && (
              <div className="confirm-card">
                <div>{confirm.title ?? P("confirmTitle")}</div>
                {confirm.scope && <div className="scope">{confirm.scope}</div>}
                <div>{confirm.message}</div>
                <div className="confirm-actions">
                  <button
                    className="btn primary"
                    onClick={() => {
                      window.nido.confirmResponse(confirm.id, true);
                      setConfirm(null);
                      setPhase("phaseThinking");
                    }}
                  >
                    {P("confirmApprove")}
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      window.nido.confirmResponse(confirm.id, false);
                      setConfirm(null);
                      setPhase("phaseThinking");
                    }}
                  >
                    {P("confirmReject")}
                  </button>
                </div>
              </div>
            )}
            {loadError && (
              <div className="card">
                <strong>{P("loadErrorTitle")}</strong>
                <p>{P("loadErrorBody")}</p>
                <div className="confirm-actions">
                  <button
                    className="btn"
                    onClick={() => {
                      const installed = boot.models.find((m) => m.installed && m.kind === "llm");
                      if (installed) void window.nido.modelLoad(installed.id).then(() => refresh());
                    }}
                  >
                    {P("loadErrorRetry")}
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      const installed = boot.models.find((m) => m.installed && m.kind === "llm");
                      if (installed)
                        void window.nido.modelLoadRetryLess(installed.id).then(() => refresh());
                    }}
                  >
                    {P("loadErrorRetryLess")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        {splitPresentation(split, mediumRegime ? "medium" : "wide") !== "none" && (
          <aside
            className={`sources-panel${splitLeaving ? " leaving" : ""}`}
            data-presentation={splitPresentation(split, mediumRegime ? "medium" : "wide")}
          >
            {split.open === "conversation" ? (
              <>
                <div className="sources-panel-head">
                  <h3>
                    {boot.conversations.find((c) => c.id === split.ref)?.title ||
                      P("untitledChat")}
                  </h3>
                  <button
                    className="panel-close"
                    ref={panelCloseRef}
                    onClick={closeSplitSurface}
                    aria-label={P("sourcesClose")}
                  >
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <span className="section-label">{P("splitReadBeside")}</span>
                <div className="split-turns">
                  {(boot.conversations.find((c) => c.id === split.ref)?.turns ?? []).map(
                    (t, j) => (
                      <div key={j} className={t.role === "user" ? "turn-user" : "turn-assistant"}>
                        <div className="bubble">{t.text}</div>
                      </div>
                    ),
                  )}
                </div>
              </>
            ) : panelSource ? (
              <>
                <div className="sources-panel-head">
                  <h3>{panelSource.label ?? panelSource.title}</h3>
                  <button
                    className="panel-close"
                    ref={panelCloseRef}
                    onClick={closeSplitSurface}
                    aria-label={P("sourcesClose")}
                  >
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <span className="section-label">{P("sourcesLabel")}</span>
                {panelSource.pageHeader && <div className="section-label">{panelSource.pageHeader}</div>}
                <div className="passage">{panelSource.pageText ?? panelSource.body}</div>
                {panelSource.truncated && <span className="truncated-note">{P("truncatedNote")}</span>}
              </>
            ) : null}
            <div className="sources-resizer" onMouseDown={onSourcesResizeDown} />
          </aside>
        )}
      </div>
      {/* C-1 (§7.3): el botón queda montado y su clase se
          compone con el estado; oculto no recibe puntero ni
          foco, y el clic y el atajo no cambian. */}
      <button
        className={`go-end${showGoEnd ? "" : " is-hidden"}`}
        onClick={scrollToEnd}
        title={P("goToEnd")}
        tabIndex={showGoEnd ? 0 : -1}
        aria-hidden={!showGoEnd}
      >
        <Icon name="chev-down" size={20} />
      </button>
      <div
        className="composer-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addDroppedFiles(Array.from(e.dataTransfer.files ?? []));
        }}
      >
        <div className="composer-column">
          {turns.length === 0 && !boot.hidePromptIdeas && ideas.length > 0 && (
            <div className="ideas-row">
              {ideas.map((idea, i) => (
                <button
                  key={i}
                  className="idea-chip"
                  onClick={() => {
                    // Ronda 12, cura 2: con texto de la persona
                    // la ficha no escribe (su texto manda sobre
                    // cualquier ejemplo) y solo enfoca; vacío,
                    // escribe por la costura como hoy.
                    if (draft.trim() === "") {
                      const outcome = exampleTap(idea.prompt);
                      setDraft(outcome.composerText);
                    }
                    composerRef.current?.focus();
                  }}
                >
                  {idea.category}
                </button>
              ))}
            </div>
          )}
          <div className="phase-line">
            {phase && (
              <>
                <span>{P(phase)}</span>
                <span className="phase-dots">
                  <span>·</span>
                  <span>·</span>
                  <span>·</span>
                </span>
              </>
            )}
          </div>
          {sending && (
            <button className="emergency-pill" onClick={() => void emergencyNow()}>
              <Icon name="warning" size={20} /> {P("emergencyPill")}
            </button>
          )}
          {research && researchSessionsList.length > 0 && (
            <div className="research-sessions">
              <div className="research-plan-title">{P("researchSessionsTitle")}</div>
              {researchSessionsList.map((s) => (
                <div key={s.id} className="research-session-row">
                  <span className="research-session-query">{s.query}</span>
                  <span className="research-session-progress">
                    {s.stage === "done"
                      ? P("researchSessionDone")
                      : P("researchSessionProgress")
                          .replace("{{done}}", String(s.closedPasses))
                          .replace("{{total}}", String(s.planSize))}
                  </span>
                  {s.stage !== "done" && (
                    <button
                      onClick={() => {
                        // Ronda 10, paso 4: la reanudación
                        // jamás hereda la marca del
                        // compositor; se limpia antes de
                        // enviar, en el propio llamante.
                        attachNextRef.current = false;
                        void send(s.query, undefined, s.id);
                      }}
                    >
                      {P("researchSessionResume")}
                    </button>
                  )}
                  {confirmDeleteSession === s.id ? (
                    <button
                      className="btn danger"
                      onClick={() =>
                        void window.nido.researchSessionDelete({ id: s.id }).then(() => {
                          setConfirmDeleteSession(null);
                          void loadResearchSessions();
                        })
                      }
                    >
                      {P("researchSessionDeleteConfirm")}
                    </button>
                  ) : (
                    <button onClick={() => setConfirmDeleteSession(s.id)}>
                      {P("researchSessionDelete")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {pendingPlan && (
            <ResearchPlanPanel
              P={P}
              plan={pendingPlan.plan}
              onRun={(edited) => {
                const text = pendingPlan.text;
                setPendingPlan(null);
                void send(text, edited);
              }}
              onCancel={() => {
                // Ronda 10, paso 4: cancelar el plan limpia
                // la marca sin consumirla: las fichas se
                // quedan en el compositor con su borrador.
                attachNextRef.current = false;
                setDraft(pendingPlan.text);
                setPendingPlan(null);
              }}
            />
          )}
          {chipEntries.length > 0 && (
            <div className="chip-row">
              {chipEntries.map(({ chip }) => (
                <span key={chip.id} className="attachment-chip">
                  <Icon name="knowledge" size={14} /> {chip.name}
                  {chip.kind === "image" && (
                    <span className="attachment-chip-note">{P("attachmentImageNote")}</span>
                  )}
                  <button
                    onClick={() => removeChip(chip.id)}
                    aria-label={P("attachmentRemove")}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {dropNote && <div className="drop-note">{dropNote}</div>}
          {findOpen && (
            <div className="find-bar">
              <input
                ref={findInputRef}
                value={findQuery}
                aria-label={P("findPlaceholder")}
                placeholder={P("findPlaceholder")}
                onChange={(e) => {
                  setFindQuery(e.target.value);
                  setFindIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    stepFind(e.shiftKey ? -1 : 1);
                  }
                  if (e.key === "Escape") setFindOpen(false);
                }}
              />
              <span className="find-count">
                {findQuery.trim()
                  ? `${findMatches.length > 0 ? Math.min(findIdx, findMatches.length - 1) + 1 : 0}/${findMatches.length}`
                  : ""}
              </span>
              <button onClick={() => stepFind(-1)} aria-label={P("findPrevious")}>
                ↑
              </button>
              <button onClick={() => stepFind(1)} aria-label={P("findNext")}>
                ↓
              </button>
              <button onClick={() => setFindOpen(false)} aria-label={P("findClose")}>
                ×
              </button>
            </div>
          )}
          <div className="composer-toggles">
            <button
              className={`chip-toggle${research ? " on" : ""}`}
              onClick={toggleResearch}
              title={P("research")}
            >
              <Icon name="deep-research" size={16} /> {P("research")}
            </button>
            {boot.personality ? (
              <button className="chip-toggle" onClick={goTone} title={lookup(s, "personalitySettings", "title")}>
                {lookup(s, "personalities", `${boot.personality}.label`)}
              </button>
            ) : null}
          </div>
          <div className="composer composer-box">
            <textarea
              ref={composerRef}
              rows={1}
              value={draft}
              data-composer="true"
              aria-label={C("inputPlaceholder")}
              placeholder={C("inputPlaceholder")}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "End" && e.ctrlKey) {
                  scrollToEnd();
                  return;
                }
                // E11 (paso 1): Intro lo decide el mapa, en
                // la posición vigente del ajuste de envío y
                // con la precedencia de la emergencia: enviar,
                // saltar de línea o enviar la emergencia son
                // las tres salidas del resolvedor; el salto
                // y el cursor son el gesto propio del texto.
                const action = resolveShortcut(
                  {
                    key: e.key,
                    ctrlKey: e.ctrlKey,
                    shiftKey: e.shiftKey,
                    altKey: e.altKey,
                    metaKey: e.metaKey,
                  },
                  {
                    generating: sending,
                    emergencyPill: sending,
                    sheetOpen: false,
                    inComposer: true,
                    sendOnEnter: boot.sendOnEnter ?? true,
                  },
                );
                if (action?.kind === "send") {
                  e.preventDefault();
                  sendFromComposer();
                } else if (action?.kind === "emergency-send") {
                  e.preventDefault();
                  void emergencyNow();
                }
              }}
            />
            {(boot.voiceInputEnabled ?? true) && voiceAvailable ? (
              <button
                className={`send-box voice${dictating ? " on" : ""}`}
                onClick={() => void toggleDictation()}
                title={dictating ? P("listening") : P("dictate")}
                aria-label={dictating ? P("listening") : P("dictate")}
                aria-pressed={dictating}
              >
                <Icon name="mic" size={20} /> {dictating ? P("listening") : P("dictate")}
              </button>
            ) : (boot.voiceInputEnabled ?? true) ? (
              // H-1: sin el modelo de escucha descargado, el
              // botón no promete un dictado que no hay: lleva
              // al estado honesto de la sección Voz (H-5).
              <button
                className="send-box voice"
                onClick={() => goVoice()}
                title={P("dictate")}
                aria-label={P("dictate")}
              >
                <Icon name="mic" size={20} />
              </button>
            ) : null}
            {sending ? (
              <button className="send-box stop" onClick={() => void window.nido.turnStop()} title={P("stop")}>
                <Icon name="stop" size={20} />
              </button>
            ) : (
              <button className="send-box" onClick={() => sendFromComposer()} title={P("send")}>
                <Icon name="send" size={20} />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// E10 (paso 5) · Los extras del informe bajo su turno: el
// selector de estilo reenseña la forma elegida del MISMO
// material ya producido (sin correr nada de nuevo; el cambio
// es solo de lectura y no toca el documento guardado), el
// recibo por afirmación navega de cada afirmación a su
// fragmento en el panel de fuentes, el recibo de corrida
// enseña lo que la corrida hizo, y la exportación escribe el
// documento guardado en las Descargas solo al pulsarla.
// ---------------------------------------------------------------------

function ResearchTurnExtras({
  P,
  research,
  reportId,
  sources,
  onOpenSource,
  onShowText,
}: {
  P: (k: string) => string;
  research: ResearchTurnData;
  reportId?: string;
  sources: NonNullable<StoredTurn["sources"]>;
  onOpenSource: (src: NonNullable<StoredTurn["sources"]>[number]) => void;
  onShowText: (text: string) => void;
}) {
  const [shown, setShown] = useState<ResearchStyleId>(research.style);
  const [showReceipt, setShowReceipt] = useState(false);
  // UI B · UI-5: el hecho cumplido (el informe
  // exportado) avisa por el toast de la raíz.
  const notify = useContext(ToastContext);
  const run = research.receipt.run;
  const styleChips: { id: ResearchStyleId; label: string }[] = [
    { id: "completo", label: P("researchStyleCompleto") },
    { id: "ejecutivo", label: P("researchStyleEjecutivo") },
    { id: "comparativo", label: P("researchStyleComparativo") },
    { id: "cronologico", label: P("researchStyleCronologico") },
  ];
  const pick = (id: ResearchStyleId) => {
    setShown(id);
    onShowText(research.styles[id]);
  };
  return (
    <div className="research-extras">
      <div className="research-plan-meta">
        <span>{P("researchStyleLabel")}:</span>
        {styleChips.map((st) => (
          <button
            key={st.id}
            className={`chip-toggle${shown === st.id ? " on" : ""}`}
            onClick={() => pick(st.id)}
          >
            {st.label}
          </button>
        ))}
      </div>
      <div className="research-receipt">
        <div className="research-receipt-title">{P("researchReceiptClaims")}</div>
        <ul className="research-claims">
          {research.receipt.claims.map((c, i) => (
            <li key={i}>
              <button
                className="research-claim"
                onClick={() => {
                  const first = c.citations[0];
                  const src = first ? sources[first.n - 1] : undefined;
                  if (src) onOpenSource(src);
                }}
              >
                {c.claim}
                <span className="research-claim-refs">
                  {c.citations.map((r) => `[${r.n}]`).join(" ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button className="research-receipt-toggle" onClick={() => setShowReceipt((v) => !v)}>
          {P("researchReceiptRun")}
        </button>
        {showReceipt && (
          <div className="research-run-receipt">
            <div>
              {P("researchReceiptModel")}: {run.model ?? "—"}
            </div>
            {run.priorModels.length > 0 && (
              <div>
                {P("researchReceiptPriorModel")}: {run.priorModels.join(" · ")}
              </div>
            )}
            <div>
              {P("researchReceiptTime")}: {Math.round(run.totalMs / 1000)}s · {run.totalTokens}{" "}
              tokens
            </div>
            <div>
              {P("researchReceiptFragments")}: {run.fragmentsConsulted}
            </div>
            {run.finalJudge && (
              <div>
                {P("researchReceiptJudge")}: {run.finalJudge.kept} / {run.finalJudge.removed}
              </div>
            )}
            {run.contrast &&
              (run.contrast.failed ? (
                <div>{P("researchReceiptContrastFailed")}</div>
              ) : (
                <div>
                  {P("researchReceiptContrast")
                    .replace("{{conflicts}}", String(run.contrast.conflicts))
                    .replace("{{duplicates}}", String(run.contrast.duplicates))
                    .replace("{{gaps}}", String(run.contrast.gaps))}
                </div>
              ))}
            {run.gapsDeclared.length > 0 && (
              <div>
                {P("researchReceiptGaps")}: {run.gapsDeclared.join(" · ")}
              </div>
            )}
          </div>
        )}
        {reportId && (
          <div className="research-export">
            <button
              onClick={() => {
                void window.nido
                  .researchReportExport({ id: reportId })
                  .then((r) => {
                    if (r.ok && r.delivered) {
                      notify(`${P("researchExported")}: ${r.delivered}`);
                    }
                  });
              }}
            >
              {P("researchExport")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E10 (paso 4) · El panel del plan de investigación: la persona
// ve el plan antes de que la corrida gaste (la cobertura sin
// modelo con sus huecos, el conteo de fuentes del ámbito y el
// coste estimado) y lo edita: quita subpreguntas, añade las
// suyas y elige el ámbito. La corrida sigue el plan editado.
// ---------------------------------------------------------------------

function ResearchPlanPanel({
  P,
  plan,
  onRun,
  onCancel,
}: {
  P: (k: string) => string;
  plan: ResearchPlanData;
  onRun: (edited: ResearchPlanData) => void;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<string[]>(plan.subQuestions);
  const [scope, setScope] = useState<ResearchPlanData["scope"]>(plan.scope);
  const [style, setStyle] = useState<ResearchStyleId>(plan.style);
  const [extra, setExtra] = useState("");
  // Cura 1 de la ronda 8: la cobertura y la estimación son
  // estado propio, sembrados del plan. Cada edición llama
  // al canal de re-estimación y, solo con su respuesta,
  // aplica la lista, la cobertura y la estimación en un
  // solo gesto: si el canal falla, el gesto no se aplica y
  // las cifras quedan en las últimas que el núcleo
  // calculó. El panel nunca enseña una cifra que el
  // núcleo no haya calculado.
  const [coverage, setCoverage] = useState(plan.coverage);
  const [estimatedTokens, setEstimatedTokens] = useState(plan.estimatedTokens);
  const [estimatedSeconds, setEstimatedSeconds] = useState(plan.estimatedSeconds);
  const applyEdit = async (next: string[]): Promise<boolean> => {
    const r = await window.nido.researchPlanReestimate({
      query: plan.query,
      subQuestions: next,
      budget: plan.budget,
    });
    if (!r.ok || !r.coverage || r.estimatedTokens === undefined || r.estimatedSeconds === undefined) {
      return false;
    }
    setItems(next);
    setCoverage(r.coverage);
    setEstimatedTokens(r.estimatedTokens);
    setEstimatedSeconds(r.estimatedSeconds);
    return true;
  };
  const scopeEmpty = plan.scopeCounts[scope] === 0;
  const minutes = Math.max(1, Math.round(estimatedSeconds / 60));
  const estimate = P("researchPlanEstimate")
    .replace("{{tokens}}", String(estimatedTokens))
    .replace("{{minutes}}", String(minutes));
  const atMax = items.length >= plan.budget.planMax;
  const addExtra = () => {
    const clean = extra.trim();
    if (!clean || atMax) return;
    void applyEdit([...items, clean]).then((ok) => {
      if (ok) setExtra("");
    });
  };
  const scopes: { id: ResearchPlanData["scope"]; label: string }[] = [
    { id: "packs", label: P("researchPlanScopePacks") },
    { id: "documents", label: P("researchPlanScopeDocuments") },
    { id: "both", label: P("researchPlanScopeBoth") },
  ];
  const styles: { id: ResearchStyleId; label: string }[] = [
    { id: "completo", label: P("researchStyleCompleto") },
    { id: "ejecutivo", label: P("researchStyleEjecutivo") },
    { id: "comparativo", label: P("researchStyleComparativo") },
    { id: "cronologico", label: P("researchStyleCronologico") },
  ];
  return (
    <div className="research-plan">
      <div className="research-plan-title">{P("researchPlanTitle")}</div>
      <div className="research-plan-question">{plan.query}</div>
      <ul className="research-plan-items">
        {items.map((q, i) => (
          <li key={`${i}-${q}`}>
            <span>{q}</span>
            <button
              className="research-plan-remove"
              onClick={() => void applyEdit(items.filter((_, j) => j !== i))}
              title={P("researchPlanRemove")}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="research-plan-add">
        <input
          value={extra}
          aria-label={P("researchPlanAddPlaceholder")}
          placeholder={P("researchPlanAddPlaceholder")}
          onChange={(e) => setExtra(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addExtra();
            }
          }}
        />
        <button onClick={addExtra} disabled={atMax}>
          {P("researchPlanAdd")}
        </button>
      </div>
      {atMax && (
        <div className="research-plan-meta">
          {P("researchPlanMax").replace("{{max}}", String(plan.budget.planMax))}
        </div>
      )}
      <div className="research-plan-meta">
        <span>
          {P("researchPlanCovered")}: {coverage.covered.join(", ") || P("researchPlanNone")}
        </span>
        <span>
          {P("researchPlanGaps")}: {coverage.gaps.join(", ") || P("researchPlanNone")}
        </span>
      </div>
      <div className="research-plan-meta">
        <span>{P("researchPlanSources")}:</span>
        {scopes.map((sc) => (
          <button
            key={sc.id}
            className={`chip-toggle${scope === sc.id ? " on" : ""}`}
            onClick={() => setScope(sc.id)}
          >
            {sc.label} · {plan.scopeCounts[sc.id]}
          </button>
        ))}
      </div>
      <div className="research-plan-meta">
        <span>{P("researchStyleLabel")}:</span>
        {styles.map((st) => (
          <button
            key={st.id}
            className={`chip-toggle${style === st.id ? " on" : ""}`}
            onClick={() => setStyle(st.id)}
          >
            {st.label}
          </button>
        ))}
      </div>
      {scopeEmpty ? (
        <div className="research-plan-empty">{P("researchPlanScopeEmpty")}</div>
      ) : (
        <div className="research-plan-meta">{estimate}</div>
      )}
      <div className="research-plan-actions">
        <button
          className="research-plan-run"
          disabled={items.length === 0 || scopeEmpty}
          onClick={() => onRun({ ...plan, subQuestions: items, scope, style, coverage, estimatedTokens, estimatedSeconds })}
        >
          {P("researchPlanRun")}
        </button>
        <button onClick={onCancel}>{P("researchPlanCancel")}</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// S-10 · Biblioteca y el gancho de la guía
// ---------------------------------------------------------------------

function LibraryView({
  boot,
  onGuideExample,
  learnSignal,
  guideLink,
}: {
  boot: Boot;
  onGuideExample: (text: string) => void;
  learnSignal: number;
  guideLink?: { id: string; seq: number } | null;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const L = (k: string) => lookup(s, "library", k);
  const G = (k: string) => lookup(s, "guideLibrary", k);
  // B-4 (bloque de cableado, rama β): la foto de la tarjeta
  // nace del bootstrap y se deriva al entrar por su canal,
  // la misma regla de frescura que la sección de documentos:
  // instalar o quitar un paquete en Ajustes se cobra al
  // volver a entrar, sin gestos nuevos en la pestaña de
  // paquetes.
  const [lib, setLib] = useState(
    (
      boot as Boot & {
        library?: {
          packs: { id: string; name: string; outdated: boolean }[];
          factCount: number;
          places?: {
            id: string;
            name: string;
            dataDate: string;
            totalPlaces: number;
            counts: Record<string, number>;
          }[];
        };
      }
    ).library,
  );
  useEffect(() => {
    let live = true;
    void window.nido.libraryData().then((r) => {
      if (live && r.ok && r.packs && typeof r.factCount === "number") {
        setLib({ packs: r.packs, factCount: r.factCount, places: r.places });
      }
    });
    return () => {
      live = false;
    };
  }, []);
  const [readerOpen, setReaderOpen] = useState(false);

  if (readerOpen) {
    return <GuideReaderView boot={boot} onClose={() => setReaderOpen(false)} />;
  }
  return (
    <div className="view-scroll">
      <div className="view-column">
        <h2>{L("title")}</h2>
        <div className="card">
          <span className="section-label">{L("tabPacks")}</span>
          {lib && lib.packs.length > 0 ? (
            <>
              {lib.packs.map((pack) => (
                <div key={pack.id} className="row-line">
                  <span>{pack.name}</span>
                  {pack.outdated && <span className="source-chip">{P("packOutdated")}</span>}
                </div>
              ))}
              <p style={{ color: "var(--muted)" }}>
                {fill(P("libraryFacts"), { count: lib.factCount })}
              </p>
            </>
          ) : (
            <p>{P("libraryEmpty")}</p>
          )}
          <div className="row-line">
            <button type="button" className="btn" onClick={() => setReaderOpen(true)}>
              {G("open")}
            </button>
          </div>
        </div>
        {/* E14 (superficie E-1): el contenido de cada paquete de
            lugares instalado, por el mismo canal que ya sirve la
            Biblioteca (Δ 0 canales): su región, su fecha de datos
            y sus conteos por categoría, con asistencia e
            intemperie nombrados por separado y su atribución. */}
        {lib && lib.places && lib.places.length > 0 ? (
          <div className="card">
            <span className="section-label">{L("placesTitle")}</span>
            {lib.places.map((region) => (
              <div key={region.id}>
                <div className="row-line">
                  <span>{region.name}</span>
                  <span style={{ color: "var(--muted)" }}>
                    {fill(L("placesData"), { date: region.dataDate })} ·{" "}
                    {fill(L("placesTotal"), { count: region.totalPlaces })}
                  </span>
                </div>
                <p style={{ color: "var(--muted)" }}>
                  {(
                    [
                      ["water", "placesCatWater"],
                      ["hospital", "placesCatHospital"],
                      ["clinic", "placesCatClinic"],
                      ["pharmacy", "placesCatPharmacy"],
                      ["fire_station", "placesCatFireStation"],
                      ["police", "placesCatPolice"],
                      ["shelter_assistance", "placesCatShelterAssistance"],
                      ["shelter_weather", "placesCatShelterWeather"],
                    ] as const
                  )
                    .filter(([cat]) => (region.counts[cat] ?? 0) > 0)
                    .map(([cat, key]) => `${L(key)}: ${region.counts[cat]}`)
                    .join(" · ")}
                </p>
              </div>
            ))}
            <p style={{ color: "var(--muted)" }}>{L("placesAttribution")}</p>
          </div>
        ) : null}
        <LibraryDocsSection boot={boot} />
        <LearnSection
          boot={boot}
          onGuideExample={onGuideExample}
          learnSignal={learnSignal}
          guideLink={guideLink}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// B-1 · El lector de guías de la Biblioteca: las guías de los
// paquetes instalados, abiertas como documentos para leerlas
// de principio a fin, sin cargar el modelo. Espejo de la
// pantalla GuideLibraryScreen del móvil en la forma de PC:
// una sub-vista de la columna de la Biblioteca que deriva su
// índice por el canal al entrar, como la sección de
// documentos. Leer no carga ningún motor: los dos canales
// componen desde el núcleo de paquetes.
// ---------------------------------------------------------------------

/**
 * Tope de pintado del lector (espejo del móvil): montar un
 * texto gigante de una vez puede tumbar una máquina modesta,
 * así que el cuerpo se recorta en pantalla por encima de
 * este tamaño y se avisa con su cadena. La guía guardada no
 * se toca: el recorte es solo de pantalla.
 */
const MAX_PAINTED_BODY_CHARS = 100_000;

function GuideReaderView({ boot, onClose }: { boot: Boot; onClose: () => void }) {
  const s = boot.strings as Strings;
  const G = (k: string) => lookup(s, "guideLibrary", k);
  const [sections, setSections] = useState<
    { packId: string; name: string; guides: PackGuideRow[] }[] | null
  >(null);
  const [selection, setSelection] = useState<{ packId: string; guideId: number } | null>(null);
  const [doc, setDoc] = useState<{ title: string; source: string; body: string } | null>(null);
  const [docState, setDocState] = useState<"idle" | "loading" | "ready" | "missing">("idle");
  // E-EST-6 (adopción del móvil, que ya lo curó en su
  // 0.1.114): el fallo de la carga del índice tiene su
  // propio estado. Sin él, el fallo asentaba la lista
  // vacía y la vista pintaba «no hay guías» sobre un
  // error del canal, y un rechazo dejaba el índice en
  // «cargando» eterno: el error se disfrazaba de vacío
  // o de carga, nunca se nombraba.
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void window.nido.packGuides().then((r) => {
      if (!live) return;
      if (r.ok && r.sections) {
        setSections(r.sections);
        setLoadFailed(false);
      } else {
        setSections([]);
        setLoadFailed(true);
      }
    }).catch(() => {
      if (!live) return;
      setSections([]);
      setLoadFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!selection) return;
    let live = true;
    setDocState("loading");
    setDoc(null);
    void window.nido.packGuideRead(selection.packId, selection.guideId).then((r) => {
      if (!live) return;
      setDoc(r.ok ? (r.doc ?? null) : null);
      setDocState(r.ok && r.doc ? "ready" : "missing");
    });
    return () => {
      live = false;
    };
  }, [selection]);

  if (selection) {
    return (
      <div className="view-scroll">
        <div className="view-column">
          <div className="row-line">
            <h2>{doc?.title ?? G("title")}</h2>
            <button type="button" className="btn" onClick={() => setSelection(null)}>
              {G("back")}
            </button>
          </div>
          {docState === "loading" ? (
            <p>{G("loading")}</p>
          ) : docState === "missing" || !doc ? (
            <p>{G("readError")}</p>
          ) : (
            <div className="card">
              <div style={{ whiteSpace: "pre-wrap" }}>
                {doc.body.length > MAX_PAINTED_BODY_CHARS
                  ? doc.body.slice(0, MAX_PAINTED_BODY_CHARS)
                  : doc.body}
              </div>
              {doc.body.length > MAX_PAINTED_BODY_CHARS && (
                <p style={{ color: "var(--muted)" }}>{G("truncated")}</p>
              )}
              {doc.source ? (
                <p style={{ color: "var(--muted)" }}>
                  {fill(lookup(s, "sourceReader", "source"), { source: doc.source })}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="row-line">
          <h2>{G("title")}</h2>
          <button type="button" className="btn" onClick={onClose}>
            {G("back")}
          </button>
        </div>
        <p style={{ color: "var(--muted)" }}>{G("intro")}</p>
        {sections === null ? (
          <p>{G("loading")}</p>
        ) : loadFailed ? (
          <p>{G("loadFailed")}</p>
        ) : sections.length === 0 ? (
          <p>{G("noPacks")}</p>
        ) : (
          sections.map((section) => (
            <div key={section.packId} className="card">
              <span className="section-label">{section.name}</span>
              {section.guides.map((guide) => (
                <button
                  key={`${section.packId}:${guide.id}`}
                  type="button"
                  className="row-line"
                  onClick={() => setSelection({ packId: section.packId, guideId: guide.id })}
                >
                  <span>{guide.title}</span>
                  {guide.category ? (
                    <span style={{ color: "var(--muted)" }}>{guide.category}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E6 (paso 8) · La Biblioteca de documentos personales: dos
// columnas bajo DISENO-PC. A la izquierda, las colecciones
// con su medida real (la que la base cobra, nunca una
// estimación); a la derecha, el detalle de la elegida: sus
// documentos desde el registro, sus páginas, sus fragmentos
// pendientes de reindexado y sus tres gestos (activar o
// desactivar, exportar, borrar con confirmación). Si el
// espacio se llena, la importación expulsa sola la colección
// menos reciente, nunca la que se acaba de añadir.
// ---------------------------------------------------------------------

function fmtBytes(n: number): string {
  // Auditoría final (la clase de PC-A y de F-2): la cuenta
  // es binaria (1024), así que la etiqueta nombra la unidad
  // que se computa: KiB/MiB, no KB/MB.
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MiB`;
}

function LibraryDocsSection({ boot }: { boot: Boot }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  // UI B · UI-5: el hecho cumplido (el documento
  // exportado) avisa por el toast de la raíz; la nota
  // local queda para los fallos, junto a su control.
  const notify = useContext(ToastContext);
  const [rows, setRows] = useState<LibraryDocRow[] | null>(null);
  const [totalBytes, setTotalBytes] = useState(0);
  const [budgetBytes, setBudgetBytes] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // T-UI-C (UI-15): la nota recuerda si es de fallo,
  // para pintarla con su voz y no con la neutra.
  const [noteFailed, setNoteFailed] = useState(false);

  const adopt = (r: { rows?: LibraryDocRow[]; totalBytes?: number; budgetBytes?: number }) => {
    if (!r.rows) return;
    setRows(r.rows);
    setTotalBytes(r.totalBytes ?? 0);
    setBudgetBytes(r.budgetBytes ?? 0);
    setSelectedId((prev) => (prev && r.rows!.some((x) => x.id === prev) ? prev : (r.rows![0]?.id ?? null)));
  };

  // E-EST-7: la bandera de fallo de la lista. Sin ella,
  // un fallo dejaba rows en null para siempre y la vista
  // seguía diciendo «cargando» cuando ya no se cargaba
  // nada: el error se disfrazaba de carga eterna.
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void window.nido.documentsList().then((r) => {
      if (!live) return;
      if (r.ok) {
        adopt(r);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    }).catch(() => {
      if (live) setLoadFailed(true);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = rows?.find((r) => r.id === selectedId) ?? null;

  const toggleActive = async () => {
    if (!selected) return;
    // B-7: el gesto no falla en silencio; en el rechazo y en
    // el { ok: false } la nota nombra el fallo.
    try {
      const r = await window.nido.documentsSetActive(selected.id, !selected.active);
      if (r.ok) {
        setNoteFailed(false);
        adopt(r);
      } else {
        setNoteFailed(true);
        setNote(P("libDocsActivateFailed"));
      }
    } catch {
      setNoteFailed(true);
      setNote(P("libDocsActivateFailed"));
    }
  };
  const doExport = async () => {
    if (!selected) return;
    // B-7: la misma regla que activar; el éxito avisa
    // por el toast con el destino nombrado (UI-5) y el
    // fallo conserva su nota local.
    try {
      const r = await window.nido.documentsExport(selected.id);
      if (r.ok) {
        setNoteFailed(false);
        setNote(null);
        if (r.delivered) notify(fill(P("libDocsExported"), { name: r.delivered }));
      } else {
        setNoteFailed(true);
        setNote(P("libDocsExportFailed"));
      }
    } catch {
      setNoteFailed(true);
      setNote(P("libDocsExportFailed"));
    }
  };
  const doDelete = async () => {
    if (!selected) return;
    // §10.5: la forma de sus hermanas de la tarjeta: el
    // fallo y la caída pintan su clave.
    try {
      const r = await window.nido.documentsDelete(selected.id);
      if (r.ok) {
        setConfirming(false);
        setNoteFailed(false);
        setNote(null);
        adopt(r);
      } else {
        setNoteFailed(true);
        setNote(P("libDocsDeleteFailed"));
      }
    } catch {
      setNoteFailed(true);
      setNote(P("libDocsDeleteFailed"));
    }
  };

  return (
    <div className="card">
      <span className="section-label">{P("docsTitle")}</span>
      {rows === null ? (
        <p>{loadFailed ? P("libDocsLoadFailed") : P("libDocsLoading")}</p>
      ) : rows.length === 0 ? (
        <p>{P("libDocsEmpty")}</p>
      ) : (
        <>
          <p style={{ color: "var(--muted)" }}>
            {fill(P("libDocsUsage"), { used: fmtBytes(totalBytes), budget: fmtBytes(budgetBytes) })}
          </p>
          <div className="lib-docs">
            <div className="lib-docs-list">
              {rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`lib-docs-item${r.id === selectedId ? " selected" : ""}`}
                  onClick={() => {
                    setSelectedId(r.id);
                    setConfirming(false);
                    setNoteFailed(false);
                    setNote(null);
                  }}
                >
                  <span className="lib-docs-name">{r.name}</span>
                  <span className="lib-docs-meta">
                    {fmtBytes(r.sizeBytes)} · {r.active ? P("libDocsOn") : P("libDocsOff")}
                  </span>
                </button>
              ))}
            </div>
            {selected && (
              <div className="lib-docs-detail">
                <h3>{selected.name}</h3>
                <p style={{ color: "var(--muted)" }}>
                  {fill(P("libDocsDocs"), { count: selected.docCount })}
                  {selected.pageCount != null && <> · {fill(P("libDocsPages"), { count: selected.pageCount })}</>}
                  {" · "}
                  {fmtBytes(selected.sizeBytes)}
                </p>
                {selected.pendingVectors > 0 && (
                  <p style={{ color: "var(--muted)" }}>{fill(P("libDocsPending"), { count: selected.pendingVectors })}</p>
                )}
                {selected.skippedVectors > 0 && (
                  <p style={{ color: "var(--muted)" }}>{fill(P("libDocsSkipped"), { count: selected.skippedVectors })}</p>
                )}
                <ul className="lib-docs-files">
                  {selected.docs.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
                {selected.warnings.length > 0 && (
                  <>
                    <p style={{ color: "var(--muted)" }}>{P("libDocsWarnings")}</p>
                    <ul className="lib-docs-files">
                      {selected.warnings.map((w, i) => (
                        <li key={`${i}-${w.name}`}>{warningLine(P, w)}</li>
                      ))}
                    </ul>
                  </>
                )}
                {confirming ? (
                  <>
                    <p>{fill(P("libDocsDeleteAsk"), { name: selected.name })}</p>
                    <div className="row-line">
                      <button type="button" className="btn danger" onClick={doDelete}>
                        {P("libDocsDelete")}
                      </button>
                      <button type="button" className="btn" onClick={() => setConfirming(false)}>
                        {P("libDocsCancel")}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="row-line">
                    <button type="button" className="btn" onClick={toggleActive}>
                      {selected.active ? P("libDocsDeactivate") : P("libDocsActivate")}
                    </button>
                    <button type="button" className="btn" onClick={doExport}>
                      {P("libDocsExport")}
                    </button>
                    <button type="button" className="btn danger" onClick={() => setConfirming(true)}>
                      {P("libDocsDelete")}
                    </button>
                  </div>
                )}
                {note && <p style={{ color: noteFailed ? "var(--danger)" : "var(--muted)" }}>{note}</p>}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// S-6 · Aprende: la guía integrada de PC. Compone catálogo y
// locales por índice y sirve sin red, sin cuentas, sin modelo
// cargado y sin paquetes: abre aunque nada más esté listo. Las
// marcas de visto viven en los ajustes cifrados (canal
// nido:guide-mark) y son cosméticas si se pierden.
// ---------------------------------------------------------------------

interface GuideLessonNode {
  id: string;
  title: string;
  what: string;
  steps: string[];
  examples: string[];
  tip: string;
}
interface GuideModuleNode {
  id: string;
  title: string;
  lessons: GuideLessonNode[];
}
interface GuideTree {
  title: string;
  subtitle: string;
  try: string;
  steps: string;
  tip: string;
  progress: string;
  toolOff: string;
  back: string;
  seen: string;
  modules: GuideModuleNode[];
}

function LearnSection({
  boot,
  onGuideExample,
  learnSignal,
  guideLink,
}: {
  boot: Boot;
  onGuideExample: (text: string) => void;
  learnSignal: number;
  guideLink?: { id: string; seq: number } | null;
}) {
  const s = boot.strings as Strings;
  const L = (k: string) => lookup(s, "library", k);
  const P = (k: string) => lookup(s, "pcSurface", k);
  const guide = (s as Record<string, unknown>).guide as GuideTree | undefined;
  const [openId, setOpenId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>(() => boot.guideVisited ?? []);
  // A-U3: la siembra pinta la foto del arranque al instante,
  // pero la foto envejece dentro de la sesión (las marcas
  // hechas tras el arranque no están en ella y al remontar
  // se perdían de la vista). Al montar se lee la verdad por
  // el canal y se adopta por unión: la lectura es asíncrona
  // y puede volver con una foto tomada antes de que una
  // marca muy temprana se persistiera, y como las marcas
  // solo nacen y nunca mueren, unir nunca borra nada.
  useEffect(() => {
    let alive = true;
    void window.nido.guideVisited().then((r) => {
      const fresh = r.guideVisited;
      if (alive && r.ok && fresh) {
        setVisited((v) => Array.from(new Set([...v, ...fresh])));
      }
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    setOpenId(null);
  }, [learnSignal]);
  // E11 (paso 7): el aterrizaje de un enlace nido://guia/:
  // la lección nombrada se abre en su sitio, como si la
  // persona la hubiera tocado en el índice.
  useEffect(() => {
    if (!guideLink || !guide) return;
    for (const m of guide.modules) {
      if (m.lessons.some((lesson) => lesson.id === guideLink.id)) {
        setOpenId(guideLink.id);
        const key = `${m.id}.${guideLink.id}`;
        setVisited((v) => (v.includes(key) ? v : [...v, key]));
        void window.nido.guideMark(key).then((r) => {
          const fresh = r.guideVisited;
          if (r.ok && fresh) {
            setVisited((v) => Array.from(new Set([...v, ...fresh])));
          }
        }).catch(() => undefined);
        break;
      }
    }
  }, [guideLink, guide]);
  // La lectura de la lección entera (paso 2 de E9).
  const speechAvailable = useSpeechAvailable(boot);
  const { readingId, toggleRead } = useReading(boot.prefs.lang);
  // E-EST-16: sin árbol de guía la sección no desaparece
  // en silencio (devolvía null y la persona encontraba un
  // hueco sin nombre): pinta su frase de ausencia.
  if (!guide) {
    return (
      <div className="card">
        <p>{P("guideUnavailable")}</p>
      </div>
    );
  }
  const flat = guide.modules.flatMap((m) => m.lessons.map((lesson) => ({ module: m, lesson })));
  const total = flat.length;
  const done = flat.filter(({ module, lesson }) => visited.includes(`${module.id}.${lesson.id}`)).length;
  const open = flat.find(({ lesson }) => lesson.id === openId) ?? null;
  const openLesson = (moduleId: string, lessonId: string) => {
    setOpenId(lessonId);
    const key = `${moduleId}.${lessonId}`;
    setVisited((v) => (v.includes(key) ? v : [...v, key]));
    void window.nido.guideMark(key).then((r) => {
      const fresh = r.guideVisited;
      if (r.ok && fresh) {
        setVisited((v) => Array.from(new Set([...v, ...fresh])));
      }
    }).catch(() => undefined);
  };
  const decl = open ? GUIDE_LESSONS.find((l) => l.id === open.lesson.id) : undefined;
  const toolOff = decl?.tools?.some((t) => (boot.disabledTools ?? []).includes(t)) ?? false;
  return (
    <div className="card">
      <span className="section-label">{L("tabLearn")}</span>
      {!open ? (
        <>
          <h3>{guide.title}</h3>
          <p>{guide.subtitle}</p>
          <p style={{ color: "var(--muted)" }}>{fill(guide.progress, { done, total })}</p>
          {guide.modules.map((m) => (
            <div key={m.id}>
              <span className="section-label">{m.title}</span>
              {m.lessons.map((lesson) => (
                <button key={lesson.id} className="row-line" onClick={() => openLesson(m.id, lesson.id)}>
                  <span>{lesson.title}</span>
                  {visited.includes(`${m.id}.${lesson.id}`) && <span>{guide.seen}</span>}
                </button>
              ))}
            </div>
          ))}
        </>
      ) : (
        <>
          <button className="btn" onClick={() => setOpenId(null)}>
            {guide.back}
          </button>
          {speechAvailable && (
            <button
              className="btn"
              onClick={() =>
                void toggleRead(
                  `guide:${open.lesson.id}`,
                  [open.lesson.title, open.lesson.what, ...open.lesson.steps, open.lesson.tip]
                    .map((piece) => {
                      const t = piece.trim();
                      return /[.!?…]$/.test(t) ? t : `${t}.`;
                    })
                    .join(" "),
                )
              }
              aria-pressed={readingId === `guide:${open.lesson.id}`}
            >
              <Icon name="speaker" size={16} />{" "}
              {readingId === `guide:${open.lesson.id}`
                ? lookup(s, "pcSurface", "stopReading")
                : lookup(s, "pcSurface", "readAloud")}
            </button>
          )}
          <h3>{open.lesson.title}</h3>
          <p>{open.lesson.what}</p>
          {open.lesson.steps.length > 0 && (
            <>
              <span className="section-label">{guide.steps}</span>
              <ol>
                {open.lesson.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </>
          )}
          {open.lesson.examples.length > 0 && (
            <>
              <p style={{ color: "var(--muted)" }}>{guide.try}</p>
              {open.lesson.examples.map((ex, i) => (
                <button key={i} className="row-line" onClick={() => onGuideExample(ex)}>
                  <span>{ex}</span>
                </button>
              ))}
            </>
          )}
          {toolOff && <p>{guide.toolOff}</p>}
          <span className="section-label">{guide.tip}</span>
          <p>{open.lesson.tip}</p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Memoria
// ---------------------------------------------------------------------

type MemoryTab = "facts" | "notes" | "people" | "reminders";
const MEMORY_TABS: MemoryTab[] = ["facts", "notes", "people", "reminders"];

// ---------------------------------------------------------------------
// E7 (paso 6): la sección Agenda. Dos pestañas sobre los
// canales `nido:agenda-*`, que despachan a los mismos
// almacenes que el chat usa: Calendario (el mes en rejilla
// sencilla y la lista, con su editor) y Contactos (las fichas
// con su cumpleaños y su próximo aviso, con su editor). La
// ficha se abre por su id estable: la ruta interna
// `#/agenda/contacto/<id>` la trae abierta (App la escucha).
// ---------------------------------------------------------------------

const pad2 = (n: number) => String(n).padStart(2, "0");
function agendaDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function agendaTime(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function agendaWhen(ms: number, allDay: boolean): string {
  return allDay ? agendaDay(ms) : `${agendaDay(ms)} · ${agendaTime(ms)}`;
}
function parseLocalDay(date: string, time: string): number {
  const [y, m, dd] = date.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  return new Date(y || 1970, (m || 1) - 1, dd || 1, hh || 0, mm || 0).getTime();
}

type AgendaTab = "calendar" | "contacts" | "notices";

interface EventDraft {
  id: string | null;
  title: string;
  date: string;
  start: string;
  end: string;
  allDay: boolean;
  place: string;
  notes: string;
  alert: string; // "none" o los minutos en texto
}

interface ContactDraft {
  id: string | null;
  name: string;
  relation: string;
  month: string;
  day: string;
  year: string;
  phone: string;
  phoneLabel: string;
  email: string;
  emailLabel: string;
  /** Cargo 4 · P-G2: los teléfonos y correos secundarios de la ficha, como texto; guardarlos dejó de destruirlos. */
  morePhones: string[];
  moreEmails: string[];
  lead: string;
  notes: string;
}

function AgendaView({ boot, contactId, noticesSignal }: { boot: Boot; contactId: string | null; noticesSignal?: number }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const AG = (k: string) => lookup(s, "agenda", k);
  const AM = (k: string) => lookup(s, "agenda", `months.${k}`);
  const AW = (k: string) => lookup(s, "agenda", `weekdays.${k}`);
  const NV = (k: string) => lookup(s, "noticesView", k);
  const ND = (k: string) => lookup(s, "noticesDispatch", k);
  const [tab, setTab] = useState<AgendaTab>("calendar");
  const [data, setData] = useState<{ events: AgendaEventRow[]; contacts: AgendaContactRow[]; notices: AgendaNoticeRow[] } | null>(null);
  // E-EST-3: la bandera de fallo de la carga. Sin ella, un
  // canal que falla dejaba las tres pestañas derivando
  // listas vacías de un dato que nunca llegó, y pintaban
  // sus vacíos como un hecho («no tienes eventos») sobre
  // datos personales. La bandera solo manda antes de la
  // primera carga buena: con dato presente, una releída
  // que falla conserva la pintura del dato.
  const [loadFailed, setLoadFailed] = useState(false);
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null);
  const [contactDraft, setContactDraft] = useState<ContactDraft | null>(null);
  // Cargo 4 · P-G1: la consulta de buscar en los contactos.
  const [contactQuery, setContactQuery] = useState("");
  // Puerta .ics/.vcf: la vista previa de una importación
  // espera la confirmación de la persona (la regla R4:
  // nada se guarda sin ver el resumen y aprobarlo).
  const [importPreview, setImportPreview] = useState<{
    kind: "ics" | "vcf";
    token: string | null;
    summary: AgendaImportSummary;
  } | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  // UI B · UI-5: el hecho cumplido (la importación)
  // avisa por el toast de la raíz; la nota local queda
  // para los fallos de importar y exportar.
  const notify = useContext(ToastContext);
  // El vuelo de la importación (cargo del censo de la
  // repetición 2 del barrido): las dos esperas de la puerta
  // .ics/.vcf lo levantan y lo liberan en finally; mientras
  // dura, la vista lo dice y Guardar no acepta el segundo
  // clic que el testigo de un solo uso castigaba con la
  // nota de fallo tras una importación buena.
  const [importBusy, setImportBusy] = useState(false);
  // T-UI-C (UI-12): la nota de fallo de la propia vista.
  // Los gestos de guardar, borrar y actuar sobre un
  // aviso dejaban su desenlace en silencio cuando la
  // respuesta no era `ok`; ahora lo nombran aquí, en
  // la forma de la nota de documentos de la Biblioteca.
  const [agendaNote, setAgendaNote] = useState<string | null>(null);
  // E-EST-14 (menor): el vuelo de los guardados de la
  // vista (evento y contacto comparten la palabra).
  const [saving, setSaving] = useState(false);
  const icsInputRef = useRef<HTMLInputElement>(null);
  const vcfInputRef = useRef<HTMLInputElement>(null);
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.agendaData();
      if (r.ok) {
        setData({ events: r.events ?? [], contacts: r.contacts ?? [], notices: r.notices ?? [] });
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // E8: la vista de Avisos se relee cada 30 s mientras la
  // Agenda está abierta (el patrón de la tarjeta del móvil):
  // lo que dispara con la app abierta aparece sin tocar nada.
  useEffect(() => {
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  const actOnNotice = async (args: { id: string; action: string; snoozeMinutes?: number; at?: number }) => {
    // T-UI-C (UI-12): la hoja de posponer no se cierra
    // antes de la llamada; se cierra con el desenlace.
    // Si el desenlace es fallo, la nota lo nombra y el
    // aviso queda como estaba, con su hoja abierta.
    setAgendaNote(null);
    const r = await window.nido.noticeAct(args);
    if (r.ok) {
      setSnoozeFor(null);
      await load();
    } else {
      setAgendaNote(P("agendaNoticeFailed"));
    }
  };

  // E8 (paso 6): la carcasa pidió la vista de Avisos (el clic
  // de la notificación): la pestaña se abre y la lista se
  // relee.
  useEffect(() => {
    if (!noticesSignal) return;
    setTab("notices");
    void load();
  }, [noticesSignal, load]);

  // La tarjeta del primer aviso: hay avisos armados y el
  // residente aún no está decidido.
  const RC = (k: string) => lookup(s, "noticesResidentCard", k);
  const [residentChoice, setResidentChoice] = useState<boolean | null>(boot.noticesResident ?? null);
  const [residentDecidedLocal, setResidentDecidedLocal] = useState<boolean>(boot.noticesResident !== null && boot.noticesResident !== undefined);
  const chooseResident = async (on: boolean) => {
    const r = await window.nido.settingsSet({ noticesResident: on });
    if (r.ok) {
      setResidentChoice(on);
      setResidentDecidedLocal(true);
    }
  };

  // La ruta de la ficha: con los datos cargados, la pestaña de
  // contactos se abre con esa ficha en su editor.
  useEffect(() => {
    if (!contactId || !data) return;
    const c = data.contacts.find((x) => x.id === contactId);
    if (c) {
      setTab("contacts");
      setContactDraft(contactToDraft(c));
    }
  }, [contactId, data]);

  function contactToDraft(c: AgendaContactRow): ContactDraft {
    return {
      id: c.id,
      name: c.name,
      relation: c.relation,
      month: c.birthdayMonth != null ? String(c.birthdayMonth) : "",
      day: c.birthdayDay != null ? String(c.birthdayDay) : "",
      year: c.birthdayYear != null ? String(c.birthdayYear) : "",
      phone: c.phones[0]?.number ?? "",
      phoneLabel: c.phones[0]?.label ?? "",
      email: c.emails[0]?.address ?? "",
      emailLabel: c.emails[0]?.label ?? "",
      morePhones: c.phones.slice(1).map((p) => p.number),
      moreEmails: c.emails.slice(1).map((e) => e.address),
      lead: String(c.alertLeadDays),
      notes: c.notes,
    };
  }

  const saveEvent = async () => {
    if (!eventDraft || eventDraft.title.trim() === "") return;
    const startsAt = eventDraft.allDay
      ? parseLocalDay(eventDraft.date, "00:00")
      : parseLocalDay(eventDraft.date, eventDraft.start);
    const endsAt = eventDraft.allDay
      ? parseLocalDay(eventDraft.date, "23:59")
      : parseLocalDay(eventDraft.date, eventDraft.end);
    setAgendaNote(null);
    setSaving(true);
    try {
      const r = await window.nido.agendaEventSave({
        id: eventDraft.id ?? undefined,
        title: eventDraft.title.trim(),
        notes: eventDraft.notes,
        location: eventDraft.place,
        startsAt,
        endsAt: Math.max(endsAt, startsAt),
        allDay: eventDraft.allDay,
        alertOffsetMin: eventDraft.alert === "none" ? null : Number(eventDraft.alert),
      });
      if (r.ok) {
        setEventDraft(null);
        await load();
      } else {
        setAgendaNote(P("agendaSaveFailed"));
      }
    } finally {
      setSaving(false);
    }
  };

  const saveContact = async () => {
    if (!contactDraft || contactDraft.name.trim() === "") return;
    const month = contactDraft.month === "" ? null : Number(contactDraft.month);
    const day = contactDraft.day === "" ? null : Number(contactDraft.day);
    setAgendaNote(null);
    setSaving(true);
    try {
      const r = await window.nido.agendaContactSave({
        id: contactDraft.id ?? undefined,
        name: contactDraft.name.trim(),
        relation: contactDraft.relation,
        birthdayMonth: month,
        birthdayDay: day,
        birthdayYear: contactDraft.year === "" ? null : Number(contactDraft.year),
        phones: [
          ...(contactDraft.phone.trim() === ""
            ? []
            : [{ label: contactDraft.phoneLabel, number: contactDraft.phone.trim() }]),
          ...contactDraft.morePhones
            .filter((n) => n.trim() !== "")
            .map((n) => ({ label: "", number: n.trim() })),
        ],
        emails: [
          ...(contactDraft.email.trim() === ""
            ? []
            : [{ label: contactDraft.emailLabel, address: contactDraft.email.trim() }]),
          ...contactDraft.moreEmails
            .filter((a) => a.trim() !== "")
            .map((a) => ({ label: "", address: a.trim() })),
        ],
        notes: contactDraft.notes,
        alertLeadDays: Math.max(0, Number(contactDraft.lead) || 0),
      });
      if (r.ok) {
        setContactDraft(null);
        await load();
      } else {
        setAgendaNote(P("agendaSaveFailed"));
      }
    } finally {
      setSaving(false);
    }
  };

  // Puerta .ics/.vcf: elegir el fichero enseña primero
  // el resumen; Guardar es la confirmación que guarda
  // exactamente lo anunciado. Exportar compone el
  // fichero entero de la clase y lo guarda donde la
  // persona diga, por los canales de guardado de la casa.
  const pickImportFile = async (kind: "ics" | "vcf", files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setImportNote(null);
    const p = window.nido.docFilePath(f);
    if (!p) return;
    setImportBusy(true);
    try {
      const r = await window.nido.agendaImportPreview(kind, p);
      if (!r.ok || !r.summary) {
        setImportPreview(null);
        setImportNote(AG("importUnreadable"));
        return;
      }
      setImportPreview({ kind, token: r.token ?? null, summary: r.summary });
    } finally {
      setImportBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!importPreview || !importPreview.token) return;
    // §10.6: el ok falso y la caída escriben su nota; el
    // panel se cierra igual, pero ya no en silencio.
    setImportBusy(true);
    try {
      const r = await window.nido.agendaImportCommit(importPreview.kind, importPreview.token);
      setImportPreview(null);
      if (r.ok) {
        notify(fill(AG("importDone"), { n: r.inserted ?? 0 }));
        await load();
      } else {
        setImportNote(AG("importFailed"));
      }
    } catch {
      setImportNote(AG("importFailed"));
    } finally {
      setImportBusy(false);
    }
  };

  const exportAgendaFile = async (kind: "ics" | "vcf") => {
    // §10.7: cada caída (canal, diálogo, escritura) fija
    // su nota; ninguna devuelve ya en silencio.
    try {
      const r = await window.nido.agendaExport(kind);
      if (!r.ok || r.content === undefined) {
        setImportNote(AG("exportFailed"));
        return;
      }
      const d = await window.nido.exportSaveDialog({
        defaultName: r.defaultName ?? (kind === "ics" ? "nido-calendario.ics" : "nido-contactos.vcf"),
      });
      if (!d.ok || !d.path) {
        setImportNote(AG("exportFailed"));
        return;
      }
      const w = await window.nido.exportWrite({ path: d.path, content: r.content });
      if (!w.ok) {
        setImportNote(AG("exportFailed"));
        return;
      }
      setImportNote(fill(AG("exportDone"), { path: d.path }));
    } catch {
      setImportNote(AG("exportFailed"));
    }
  };

  const importSummaryLines = (sp: { kind: "ics" | "vcf"; summary: AgendaImportSummary }): string[] => {
    const sm = sp.summary;
    const lines: string[] = [];
    if (sm.rejectedCode || sm.rejectedText) {
      const key =
        sm.rejectedCode === "too-large"
          ? "importRejectedTooLarge"
          : sm.rejectedCode === "line-too-long"
            ? "importRejectedLineTooLong"
            : sm.rejectedCode === "too-many"
              ? "importRejectedTooMany"
              : sm.rejectedCode === "undecodable"
                ? "importRejectedUndecodable"
                : null;
      // H-8: sin código, el rechazo se nombra con la letra
      // de no legible: la prosa cruda del núcleo que el
      // resumen trae es registro interno del principal y
      // ya no se pinta.
      lines.push(key ? AG(key) : AG("importUnreadable"));
      return lines;
    }
    lines.push(
      fill(AG(sp.kind === "ics" ? "importCountsEvents" : "importCountsContacts"), {
        enter: sm.enter,
        total: sm.total,
        already: sm.alreadyPresent,
      }),
    );
    // Cura 3 de la ronda 5: las fichas que ya estaban y
    // se completaron con los datos que traía el fichero
    // se nombran con su conteo, tras la de conteos.
    if (sm.merged > 0) lines.push(fill(AG("importMerged"), { n: sm.merged }));
    if (sp.kind === "ics" && sm.recurring > 0) lines.push(fill(AG("importRecurring"), { n: sm.recurring }));
    const namedLine = (group: AgendaImportNamedGroup, key: string) => {
      if (group.count <= 0) return;
      const shown = group.names.slice(0, 3).join(", ");
      const rest = group.count - Math.min(3, group.names.length);
      lines.push(fill(AG(key), { names: rest > 0 ? `${shown} +${rest}` : shown }));
    };
    if (sm.named) {
      namedLine(sm.named.exdate, "importNamedExdate");
      namedLine(sm.named.valarm, "importNamedValarm");
      namedLine(sm.named.unboundedRrule, "importNamedUnbounded");
      namedLine(sm.named.tzid, "importNamedTzid");
      if (sm.named.withoutUid > 0) lines.push(fill(AG("importWithoutUid"), { n: sm.named.withoutUid }));
      if (sm.named.truncatedFields > 0) lines.push(fill(AG("importTruncated"), { n: sm.named.truncatedFields }));
    }
    for (const d of sm.discarded) {
      const key =
        d.code === "property-too-large"
          ? "importDiscardProperty"
          : d.code === "event-no-start"
            ? "importDiscardNoStart"
            : d.code === "event-start-out-of-subset"
              ? "importDiscardBadStart"
              : d.code === "event-too-many-occurrences"
                ? "importDiscardTooManyOccurrences"
                : d.code === "recurrence-out-of-subset"
                  ? "importDiscardRecurrence"
                  : d.code === "photo-not-stored"
                    ? "importDiscardPhoto"
                    : d.code === "card-no-name"
                      ? "importDiscardNoName"
                      : d.code === "card-bad-birthday"
                        ? "importDiscardBadBirthday"
                        : d.code === "block-unclosed"
                          ? "importDiscardUnclosed"
                          : "importDiscardOther";
      // H-8: todo código tiene su letra, incluido el de
      // caída "other" del DTO: el texto compuesto del
      // núcleo (d.text) ya no se empuja tal cual.
      if (key === "importDiscardProperty") {
        lines.push(fill(AG(key), { prop: d.prop ?? "", name: d.label ?? "" }));
      } else if (key === "importDiscardNoName" || key === "importDiscardUnclosed") {
        // La de bloque sin cerrar no trae nombre: su
        // letra se empuja sin relleno, como la de sin
        // nombre (curas 5 y 9 de la ronda 5).
        lines.push(AG(key));
      } else {
        lines.push(fill(AG(key), { name: d.label ?? "" }));
      }
    }
    return lines;
  };

  const importPanel = importPreview && (
    <div className="card">
      <h3>{AG(importPreview.kind === "ics" ? "importTitleEvents" : "importTitleContacts")}</h3>
      <ul className="lib-docs-files">
        {importSummaryLines(importPreview).map((l, i) => (
          <li key={`${i}-${l}`}>{l}</li>
        ))}
      </ul>
      <div style={{ display: "flex", gap: 6 }}>
        {importPreview.token && (
          <button className="btn primary" disabled={importBusy} onClick={() => void confirmImport()}>
            {AG("importSave")}
          </button>
        )}
        <button className="btn" onClick={() => setImportPreview(null)}>
          {AG("importCancel")}
        </button>
      </div>
    </div>
  );

  const remove = async (kind: "ev" | "ct", id: string) => {
    setAgendaNote(null);
    const r = kind === "ev" ? await window.nido.agendaEventDelete(id) : await window.nido.agendaContactDelete(id);
    if (r.ok) {
      setConfirmDelete(null);
      await load();
    } else {
      setAgendaNote(P("agendaDeleteFailed"));
    }
  };

  const deleteButton = (kind: "ev" | "ct", id: string) => {
    const key = `${kind}:${id}`;
    return confirmDelete === key ? (
      <button className="btn danger" onClick={() => void remove(kind, id)}>
        {AG("confirmDelete")}
      </button>
    ) : (
      <button title={AG("delete")} onClick={() => setConfirmDelete(key)}>
        <Icon name="delete" size={16} />
      </button>
    );
  };

  const events = data?.events ?? [];
  const contacts = data?.contacts ?? [];
  // Cargo 4 · P-G1: buscar en los contactos, en el cliente
  // y con el plegado de la casa (sin mayúsculas ni acentos):
  // la lista pintada sale del filtrado; la guarda del vacío
  // sigue mandando sobre la lista real.
  const foldContactText = (t: string): string =>
    t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const contactNeedle = foldContactText(contactQuery.trim());
  const shownContacts =
    contactNeedle === ""
      ? contacts
      : contacts.filter(
          (c) =>
            foldContactText(c.name).includes(contactNeedle) ||
            foldContactText(c.relation).includes(contactNeedle) ||
            c.phones.some((p) => foldContactText(p.number).includes(contactNeedle)) ||
            c.emails.some((e) => foldContactText(e.address).includes(contactNeedle)),
        );
  const todayStr = agendaDay(Date.now());
  const visibleEvents = events
    .filter((e) => (selectedDay ? agendaDay(e.startsAt) === selectedDay : e.endsAt >= parseLocalDay(todayStr, "00:00")))
    .sort((a, b) => a.startsAt - b.startsAt);
  const firstOfMonth = new Date(cursor.y, cursor.m, 1);
  const offset = (firstOfMonth.getDay() + 6) % 7;
  const cells: (number | null)[] = [];
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const eventsOn = (dayNum: number) =>
    events.filter((e) => agendaDay(e.startsAt) === `${cursor.y}-${pad2(cursor.m + 1)}-${pad2(dayNum)}`);
  // CARGO-2: la etiqueta de repetición de una serie, con
  // las claves que el principal declara en cada fila.
  const repeatLabel = (key: string | null | undefined): string | null => {
    switch (key) {
      case "repeatDay":
        return AG("repeatDay");
      case "repeatWeek":
        return AG("repeatWeek");
      case "repeatMonth":
        return AG("repeatMonth");
      case "repeatYear":
        return AG("repeatYear");
      default:
        return null;
    }
  };

  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card">
          <h2>{P("navAgenda")}</h2>
          <p>{AG("intro")}</p>
          <div style={{ display: "flex", gap: 6 }}>
            <button className={`chip-toggle${tab === "calendar" ? " on" : ""}`} onClick={() => setTab("calendar")}>
              {AG("tabCalendar")}
            </button>
            <button className={`chip-toggle${tab === "contacts" ? " on" : ""}`} onClick={() => setTab("contacts")}>
              {AG("tabContacts")}
            </button>
            <button className={`chip-toggle${tab === "notices" ? " on" : ""}`} onClick={() => setTab("notices")}>
              {NV("tab")}
            </button>
          </div>
        </div>

        {data === null && (
          <p style={{ color: "var(--muted)" }}>{loadFailed ? AG("loadFailed") : AG("loading")}</p>
        )}
        {importPanel}
        {importBusy && <p>{AG("importing")}</p>}
        {importNote && <p>{importNote}</p>}
        {agendaNote && <p style={{ color: "var(--muted)" }}>{agendaNote}</p>}
        <input
          ref={icsInputRef}
          type="file"
          accept=".ics"
          style={{ display: "none" }}
          onChange={(e) => {
            void pickImportFile("ics", e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={vcfInputRef}
          type="file"
          accept=".vcf"
          style={{ display: "none" }}
          onChange={(e) => {
            void pickImportFile("vcf", e.target.files);
            e.target.value = "";
          }}
        />

        {!residentDecidedLocal &&
          (data?.notices ?? []).some((n) => n.state === "armed" || n.state === "snoozed") && (
            <div className="card">
              <h3>{RC("title")}</h3>
              <p>{RC("body")}</p>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn primary" onClick={() => void chooseResident(true)}>
                  {RC("enable")}
                </button>
                <button className="btn" onClick={() => void chooseResident(false)}>
                  {RC("dismiss")}
                </button>
              </div>
            </div>
          )}

        {tab === "calendar" && (
          <>
            <div className="card">
              <div className="row-line">
                <button
                  title={AG("monthPrev")}
                  onClick={() => setCursor((c) => ({ y: c.m === 0 ? c.y - 1 : c.y, m: c.m === 0 ? 11 : c.m - 1 }))}
                >
                  <Icon name="back" size={16} />
                </button>
                <span>
                  {AM(`m${cursor.m + 1}`)} {cursor.y}
                </span>
                <span style={{ display: "flex", gap: 6 }}>
                  <button
                    className="chip-toggle"
                    onClick={() => {
                      const t = new Date();
                      setCursor({ y: t.getFullYear(), m: t.getMonth() });
                      setSelectedDay(null);
                    }}
                  >
                    {AG("today")}
                  </button>
                  <button
                    title={AG("monthNext")}
                    onClick={() => setCursor((c) => ({ y: c.m === 11 ? c.y + 1 : c.y, m: c.m === 11 ? 0 : c.m + 1 }))}
                  >
                    <Icon name="chev-right" size={16} />
                  </button>
                </span>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: 4,
                  textAlign: "center",
                  marginTop: 8,
                }}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((w) => (
                  <span key={w} style={{ color: "var(--muted)", fontSize: "0.85em" }}>
                    {AW(`wd${w}`)}
                  </span>
                ))}
                {cells.map((d, i) => {
                  if (d === null) return <span key={i} />;
                  const dayStr = `${cursor.y}-${pad2(cursor.m + 1)}-${pad2(d)}`;
                  const count = eventsOn(d).length;
                  return (
                    <button
                      key={i}
                      className={`chip-toggle${selectedDay === dayStr ? " on" : ""}`}
                      style={dayStr === todayStr ? { fontWeight: 700 } : undefined}
                      onClick={() => setSelectedDay(selectedDay === dayStr ? null : dayStr)}
                    >
                      {d}
                      {count > 0 ? ` ·${count}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <div className="row-line">
                <h3>{AG("tabCalendar")}</h3>
                <button
                  className="btn"
                  onClick={() =>
                    setEventDraft({
                      id: null,
                      title: "",
                      date: selectedDay ?? todayStr,
                      start: "10:00",
                      end: "11:00",
                      allDay: false,
                      place: "",
                      notes: "",
                      alert: "none",
                    })
                  }
                >
                  {AG("newEvent")}
                </button>
                <span style={{ display: "flex", gap: 6 }}>
                  <button className="btn" onClick={() => icsInputRef.current?.click()}>
                    {AG("importEvents")}
                  </button>
                  <button className="btn" onClick={() => void exportAgendaFile("ics")}>
                    {AG("exportFile")}
                  </button>
                </span>
              </div>
              {eventDraft && (
                <div>
                  <div className="field">
                    <label htmlFor="agenda-ev-title">{AG("fieldTitle")}</label>
                    <input id="agenda-ev-title" value={eventDraft.title} onChange={(e) => setEventDraft({ ...eventDraft, title: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="agenda-ev-date">{AG("fieldDate")}</label>
                    <input id="agenda-ev-date" type="date" value={eventDraft.date} onChange={(e) => setEventDraft({ ...eventDraft, date: e.target.value })} />
                  </div>
                  <label className="row-line">
                    <span>{AG("allDay")}</span>
                    <input
                      type="checkbox"
                      checked={eventDraft.allDay}
                      onChange={(e) => setEventDraft({ ...eventDraft, allDay: e.target.checked })}
                    />
                  </label>
                  {!eventDraft.allDay && (
                    <>
                      <div className="field">
                        <label htmlFor="agenda-ev-start">{AG("fieldStart")}</label>
                        <input id="agenda-ev-start" type="time" value={eventDraft.start} onChange={(e) => setEventDraft({ ...eventDraft, start: e.target.value })} />
                      </div>
                      <div className="field">
                        <label htmlFor="agenda-ev-end">{AG("fieldEnd")}</label>
                        <input id="agenda-ev-end" type="time" value={eventDraft.end} onChange={(e) => setEventDraft({ ...eventDraft, end: e.target.value })} />
                      </div>
                    </>
                  )}
                  <div className="field">
                    <label htmlFor="agenda-ev-place">{AG("fieldPlace")}</label>
                    <input id="agenda-ev-place" value={eventDraft.place} onChange={(e) => setEventDraft({ ...eventDraft, place: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="agenda-ev-notes">{AG("fieldNotes")}</label>
                    <input id="agenda-ev-notes" value={eventDraft.notes} onChange={(e) => setEventDraft({ ...eventDraft, notes: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="agenda-ev-alert">{AG("fieldAlert")}</label>
                    <select id="agenda-ev-alert" value={eventDraft.alert} onChange={(e) => setEventDraft({ ...eventDraft, alert: e.target.value })}>
                      <option value="none">{AG("alertNone")}</option>
                      <option value="0">{AG("alertAtStart")}</option>
                      <option value="15">{AG("alert15")}</option>
                      <option value="30">{AG("alert30")}</option>
                      <option value="60">{AG("alert60")}</option>
                      <option value="1440">{AG("alertDay")}</option>
                    </select>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn" disabled={saving} onClick={() => void saveEvent()}>
                      {saving ? P("agendaSaving") : AG("save")}
                    </button>
                    <button onClick={() => setEventDraft(null)}>{AG("cancel")}</button>
                  </div>
                </div>
              )}
              {data !== null && visibleEvents.length === 0 && <p style={{ color: "var(--muted)" }}>{AG("emptyEvents")}</p>}
              {visibleEvents.map((e) => (
                <div key={`${e.id}@${e.startsAt}`} className="row-line">
                  <span>
                    {e.title}
                    <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                      {agendaWhen(e.startsAt, e.allDay)}
                      {e.location ? ` · ${e.location}` : ""}
                      {repeatLabel(e.repeatKey) ? ` · ${repeatLabel(e.repeatKey)}` : ""}
                    </span>
                  </span>
                  {!e.occurrence && (
                    <span style={{ display: "flex", gap: 6 }}>
                      <button
                        title={AG("edit")}
                        onClick={() =>
                          setEventDraft({
                            id: e.id,
                            title: e.title,
                            date: agendaDay(e.startsAt),
                            start: agendaTime(e.startsAt),
                            end: agendaTime(e.endsAt),
                            allDay: e.allDay,
                            place: e.location,
                            notes: e.notes,
                            alert: e.alertOffsetMin == null ? "none" : String(e.alertOffsetMin),
                          })
                        }
                      >
                        {AG("edit")}
                      </button>
                      {deleteButton("ev", e.id)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "contacts" && (
          <div className="card">
            <div className="row-line">
              <h3>{AG("tabContacts")}</h3>
              <input
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                placeholder={AG("searchContacts")}
                aria-label={AG("searchContacts")}
              />
              <button
                className="btn"
                onClick={() =>
                  setContactDraft({ id: null, name: "", relation: "", month: "", day: "", year: "", phone: "", phoneLabel: "", email: "", emailLabel: "", morePhones: [], moreEmails: [], lead: "0", notes: "" })
                }
              >
                {AG("newContact")}
              </button>
              <span style={{ display: "flex", gap: 6 }}>
                <button className="btn" onClick={() => vcfInputRef.current?.click()}>
                  {AG("importContacts")}
                </button>
                <button className="btn" onClick={() => void exportAgendaFile("vcf")}>
                  {AG("exportFile")}
                </button>
              </span>
            </div>
            {contactDraft && (
              <div>
                <div className="field">
                  <label htmlFor="agenda-ct-name">{AG("fieldName")}</label>
                  <input id="agenda-ct-name" value={contactDraft.name} onChange={(e) => setContactDraft({ ...contactDraft, name: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-relation">{AG("fieldRelation")}</label>
                  <input id="agenda-ct-relation" value={contactDraft.relation} onChange={(e) => setContactDraft({ ...contactDraft, relation: e.target.value })} />
                </div>
                <div className="field">
                  <label>{AG("fieldBirthday")}</label>
                  <span style={{ display: "flex", gap: 6 }}>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      placeholder="DD"
                      aria-label={AG("birthDay")}
                      value={contactDraft.day}
                      onChange={(e) => setContactDraft({ ...contactDraft, day: e.target.value })}
                    />
                    <input
                      type="number"
                      min={1}
                      max={12}
                      placeholder="MM"
                      aria-label={AG("birthMonth")}
                      value={contactDraft.month}
                      onChange={(e) => setContactDraft({ ...contactDraft, month: e.target.value })}
                    />
                    <input
                      type="number"
                      placeholder="AAAA"
                      aria-label={AG("birthYear")}
                      value={contactDraft.year}
                      onChange={(e) => setContactDraft({ ...contactDraft, year: e.target.value })}
                    />
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-phone">{AG("fieldPhone")}</label>
                  <input id="agenda-ct-phone" value={contactDraft.phone} onChange={(e) => setContactDraft({ ...contactDraft, phone: e.target.value })} />
                </div>
                {contactDraft.morePhones.map((n, i) => (
                  <div className="field" key={`more-phone-${i}`}>
                    <label htmlFor={`agenda-ct-phone-x-${i}`}>{AG("fieldPhone")}</label>
                    <input
                      id={`agenda-ct-phone-x-${i}`}
                      value={n}
                      onChange={(e) =>
                        setContactDraft({
                          ...contactDraft,
                          morePhones: contactDraft.morePhones.map((x, j) => (j === i ? e.target.value : x)),
                        })
                      }
                    />
                  </div>
                ))}
                <div>
                  <button
                    onClick={() =>
                      setContactDraft({ ...contactDraft, morePhones: [...contactDraft.morePhones, ""] })
                    }
                  >
                    + {AG("fieldPhone")}
                  </button>
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-email">{AG("fieldEmail")}</label>
                  <input id="agenda-ct-email" value={contactDraft.email} onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })} />
                </div>
                {contactDraft.moreEmails.map((a, i) => (
                  <div className="field" key={`more-email-${i}`}>
                    <label htmlFor={`agenda-ct-email-x-${i}`}>{AG("fieldEmail")}</label>
                    <input
                      id={`agenda-ct-email-x-${i}`}
                      value={a}
                      onChange={(e) =>
                        setContactDraft({
                          ...contactDraft,
                          moreEmails: contactDraft.moreEmails.map((x, j) => (j === i ? e.target.value : x)),
                        })
                      }
                    />
                  </div>
                ))}
                <div>
                  <button
                    onClick={() =>
                      setContactDraft({ ...contactDraft, moreEmails: [...contactDraft.moreEmails, ""] })
                    }
                  >
                    + {AG("fieldEmail")}
                  </button>
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-lead">{AG("fieldLead")}</label>
                  <input
                    id="agenda-ct-lead"
                    type="number"
                    min={0}
                    max={30}
                    value={contactDraft.lead}
                    onChange={(e) => setContactDraft({ ...contactDraft, lead: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-notes">{AG("fieldNotes")}</label>
                  <input id="agenda-ct-notes" value={contactDraft.notes} onChange={(e) => setContactDraft({ ...contactDraft, notes: e.target.value })} />
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="btn" disabled={saving} onClick={() => void saveContact()}>
                    {saving ? P("agendaSaving") : AG("save")}
                  </button>
                  <button onClick={() => setContactDraft(null)}>{AG("cancel")}</button>
                </div>
              </div>
            )}
            {data !== null && contacts.length === 0 && <p style={{ color: "var(--muted)" }}>{AG("emptyContacts")}</p>}
            {shownContacts.map((c) => (
              <div key={c.id} className="row-line">
                <span>
                  {c.name}
                  <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                    {c.relation ? `${c.relation} · ` : ""}
                    {c.birthdayMonth != null && c.birthdayDay != null
                      ? fill(AG("birthdayLine"), {
                          date: `${c.birthdayYear != null ? `${c.birthdayYear}-` : ""}${pad2(c.birthdayMonth)}-${pad2(c.birthdayDay)}`,
                        })
                      : ""}
                    {c.nextNoticeAt != null ? ` · ${fill(AG("nextNotice"), { date: agendaDay(c.nextNoticeAt) })}` : ""}
                    {c.birthdayMonth === 2 && c.birthdayDay === 29 ? (
                      <span style={{ display: "block" }}>{AG("birthdayLeapNote")}</span>
                    ) : null}
                  </span>
                </span>
                <span style={{ display: "flex", gap: 6 }}>
                  <button title={AG("edit")} onClick={() => setContactDraft(contactToDraft(c))}>
                    {AG("edit")}
                  </button>
                  {deleteButton("ct", c.id)}
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === "notices" && (
          <div className="card">
            {(() => {
              const notices = data?.notices ?? [];
              const fmtTime = (ms: number) => {
                const d = new Date(ms);
                const p = (n: number) => String(n).padStart(2, "0");
                return `${p(d.getHours())}:${p(d.getMinutes())}`;
              };
              const ageText = (ms: number) => {
                const diff = Date.now() - ms;
                if (diff < 60 * 60_000) return NV("ageMinutes").replace("{count}", String(Math.max(1, Math.floor(diff / 60_000))));
                if (diff < 24 * 3600_000) return NV("ageHours").replace("{count}", String(Math.floor(diff / 3600_000)));
                return NV("ageDays").replace("{count}", String(Math.floor(diff / (24 * 3600_000))));
              };
              const waiting = notices.filter((n) => n.state === "fired" || n.state === "missed");
              const upcoming = notices.filter((n) => n.state === "armed" || n.state === "snoozed");
              const kindLabel = (k: string) => ND(`${k}Title`);
              const row = (n: AgendaNoticeRow) => (
                <div key={n.id} className="row-line" style={{ alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div>
                      <strong>{kindLabel(n.kind)}</strong>
                      {n.text ? <span>{` · ${n.text}`}</span> : null}
                    </div>
                    <div className="muted">
                      {n.state === "missed" && (
                        <span>{`${NV("lateLine").replace("{time}", fmtTime(n.nextFireAt))} · ${ageText(n.nextFireAt)}`}</span>
                      )}
                      {n.state === "fired" && (
                        <span>{NV("firedLine").replace("{time}", fmtTime(n.lastFiredAt ?? n.nextFireAt))}</span>
                      )}
                      {n.kind === "timer" && n.state === "armed" && (
                        <span>{NV("endsLine").replace("{time}", fmtTime(n.endsAt ?? n.nextFireAt))}</span>
                      )}
                      {n.kind !== "timer" && n.state === "armed" && (
                        <span>{NV("firesLine").replace("{time}", fmtTime(n.nextFireAt))}</span>
                      )}
                      {n.kind === "timer" && n.state === "snoozed" && <span>{NV("paused")}</span>}
                      {n.kind !== "timer" && n.state === "snoozed" && (
                        <span>{NV("snoozedUntil").replace("{time}", fmtTime(n.snoozeUntil ?? n.nextFireAt))}</span>
                      )}
                      {n.pending ? <span>{` · ${NV("pendingLocked")}`}</span> : null}
                      {n.snoozeCount === 1 ? <span>{` · ${NV("snoozedOnce")}`}</span> : null}
                      {n.snoozeCount > 1 ? (
                        <span>{` · ${NV("snoozedTimes").replace("{count}", String(n.snoozeCount))}`}</span>
                      ) : null}
                    </div>
                    {snoozeFor === n.id && (
                      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                        <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "snooze", snoozeMinutes: 10 })}>
                          {NV("snooze10")}
                        </button>
                        <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "snooze", snoozeMinutes: 60 })}>
                          {NV("snooze60")}
                        </button>
                        <button
                          className="chip-toggle"
                          onClick={() => {
                            const t = new Date(n.nextFireAt);
                            t.setDate(t.getDate() + 1);
                            void actOnNotice({ id: n.id, action: "snooze", at: t.getTime() });
                          }}
                        >
                          {NV("snoozeTomorrow")}
                        </button>
                      </div>
                    )}
                  </div>
                  <span style={{ display: "flex", gap: 6 }}>
                    {n.kind === "timer" ? (
                      <>
                        {n.state === "armed" && (
                          <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "timer-pause" })}>
                            {NV("pause")}
                          </button>
                        )}
                        {n.state === "snoozed" && (
                          <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "timer-resume" })}>
                            {NV("resume")}
                          </button>
                        )}
                        <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "discard" })}>
                          {NV("discard")}
                        </button>
                      </>
                    ) : (
                      <>
                        {(n.state === "fired" || n.state === "missed" || n.state === "snoozed") && (
                          <button className="chip-toggle" onClick={() => setSnoozeFor(snoozeFor === n.id ? null : n.id)}>
                            {NV("snooze")}
                          </button>
                        )}
                        {!(n.state === "armed" && n.repeat) && (
                          <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "done" })}>
                            {NV("done")}
                          </button>
                        )}
                      </>
                    )}
                  </span>
                </div>
              );
              if (data !== null && notices.length === 0) return <p>{NV("empty")}</p>;
              return (
                <>
                  {waiting.length > 0 && (
                    <>
                      <h3>{NV("waiting")}</h3>
                      {waiting.map(row)}
                    </>
                  )}
                  {upcoming.length > 0 && (
                    <>
                      <h3>{NV("upcoming")}</h3>
                      {upcoming.map(row)}
                    </>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}

function MemoryView({ boot }: { boot: Boot }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const M = (k: string) => lookup(s, "memorySettings", k);
  const MM = (k: string) => lookup(s, "memoryManager", k);
  const D = (k: string) => lookup(s, "drawer", k);
  const initial = (boot as Boot & {
    memorySettings?: {
      autoSummarize: boolean;
      historyTurnThreshold: number;
      maxSavedSessions: number;
      autoGenerateTitles: boolean;
    } | null;
  }).memorySettings;
  const [autoSummarize, setAutoSummarize] = useState(initial?.autoSummarize ?? true);
  // Cableado, pieza 2: los tres campos restantes del ajuste de
  // memoria, con el mismo patrón que la casilla viva de arriba:
  // el estado nace de la foto del bootstrap y una escritura solo
  // se aplica si el canal la cobra (si falla, el control se
  // queda en su valor guardado). Las etiquetas son las de la
  // sección memorySettings, que ya vive en los tres locales.
  const [threshold, setThreshold] = useState(initial?.historyTurnThreshold ?? 6);
  const [maxSessions, setMaxSessions] = useState(initial?.maxSavedSessions ?? 10);
  const [autoTitles, setAutoTitles] = useState(initial?.autoGenerateTitles ?? true);
  // §2 del bloque del loop (H-LOOP-5): la lista de lo guardado,
  // espejo de la pantalla «Mi memoria» del móvil: cuatro
  // pestañas en su orden, los campos de cada fila y solo esos,
  // el estado vacío por clase y el borrado por fila con la
  // confirmación en línea de PC (la forma de borrar chats) y
  // relectura entera tras cada borrado. Sin marcar hecho (el
  // almacén de PC aún no lo tiene) y sin «borrar todo» (el
  // móvil no lo tiene): la superficie no promete lo que no hay.
  const [tab, setTab] = useState<MemoryTab>("facts");
  const [data, setData] = useState<{
    facts: MemoryFactRow[];
    notes: MemoryNoteRow[];
    people: MemoryPersonRow[];
    reminders: MemoryReminderRow[];
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // UI B · UI-7: la consulta del buscador de la tarjeta.
  // Con consulta, el cuerpo enseña los aciertos de las
  // cuatro clases en una sola lista; al limpiarla,
  // vuelven las pestañas tal cual.
  const [memoryQuery, setMemoryQuery] = useState("");
  // E-EST-4: la bandera de fallo de la lista. Sin ella la
  // tarjeta enseñaba título y pestañas y nada debajo, en
  // carga y en fallo por igual: muda, no falsa. La forma
  // es la del móvil (su MemoryManagerScreen nace con su
  // estado de carga y lo pinta hasta que las listas
  // vuelven), con la palabra del trío en vez del solo
  // indicador. La bandera solo manda antes de la primera
  // carga buena.
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.memoryList();
      if (r.ok) {
        setData({
          facts: r.facts ?? [],
          notes: r.notes ?? [],
          people: r.people ?? [],
          reminders: r.reminders ?? [],
        });
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, []);
  // A-U5: al montar, la tarjeta lee la verdad del almacén
  // por el canal espejo del de escritura y la adopta: la
  // siembra de la foto pinta al instante, pero lo que la
  // sesión escribió (en esta tarjeta o en cualquier
  // escritor de estos campos) manda al remontar. Si la
  // lectura degrada, la vista conserva su siembra: un
  // fallo de transporte no retrocede la pintura.
  useEffect(() => {
    let live = true;
    window.nido
      .memorySettings()
      .then((r) => {
        if (live && r.ok && r.memorySettings) {
          setAutoSummarize(r.memorySettings.autoSummarize);
          setThreshold(r.memorySettings.historyTurnThreshold);
          setMaxSessions(r.memorySettings.maxSavedSessions);
          setAutoTitles(r.memorySettings.autoGenerateTitles);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (kind: MemoryTab, id: string) => {
    const singular = kind === "facts" ? "fact" : kind === "notes" ? "note" : kind === "people" ? "person" : "reminder";
    const r = await window.nido.memoryDelete(singular, id);
    if (r.ok) {
      setConfirmDelete(null);
      await load();
    }
  };

  const deleteButton = (kind: MemoryTab, id: string) => {
    const key = `${kind}:${id}`;
    return confirmDelete === key ? (
      <button className="btn danger" onClick={() => void remove(kind, id)}>
        {D("deleteConfirm")}
      </button>
    ) : (
      <button title={MM("deleteTitle")} onClick={() => setConfirmDelete(key)}>
        <Icon name="delete" size={16} />
      </button>
    );
  };

  const emptyState = (t: MemoryTab) => (
    <>
      <p>{MM(`${t}.emptyTitle`)}</p>
      <p style={{ color: "var(--muted)" }}>{MM(`${t}.emptyDescription`)}</p>
    </>
  );

  // UI B · UI-7: los aciertos del buscador, por el
  // módulo puro; null sin consulta (las pestañas
  // mandan) y la lista, vacía o no, con consulta.
  const searchHits = data !== null ? filterMemoryRows(data, memoryQuery) : null;

  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card" data-search-anchor="memorySettings pc:memory">
          <h2>{P("navMemory")}</h2>
          <p>{P("memoryBody")}</p>
          {initial != null && (
            <>
              <label className="row-line">
                <span>{M("autoSummarizeLabel")}</span>
                <input
                  type="checkbox"
                  checked={autoSummarize}
                  onChange={(e) => {
                    const next = e.target.checked;
                    // A-3: el resultado se cobra; si la escritura
                    // falla, la casilla vuelve a su valor guardado.
                    void window.nido
                      .settingsSet({ memoryAutoSummarize: next })
                      .then((r) => {
                        if (r.ok) setAutoSummarize(next);
                      });
                  }}
                />
              </label>
              <p style={{ color: "var(--muted)" }}>{M("autoSummarizeValue")}</p>
              <div className="row-line">
                <span>{M("turnsBeforeSummarizing")}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  {[4, 6, 8, 10].map((opt) => (
                    <button
                      key={opt}
                      className={`chip-toggle${threshold === opt ? " on" : ""}`}
                      onClick={() => {
                        void window.nido
                          .settingsSet({ memoryHistoryTurnThreshold: opt })
                          .then((r) => {
                            if (r.ok) setThreshold(opt);
                          });
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </span>
              </div>
              <div className="row-line">
                <span>{M("maxSavedSessions")}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  {[10, 25, 50, 0].map((opt) => (
                    <button
                      key={opt}
                      className={`chip-toggle${maxSessions === opt ? " on" : ""}`}
                      onClick={() => {
                        void window.nido
                          .settingsSet({ memoryMaxSavedSessions: opt })
                          .then((r) => {
                            if (r.ok) setMaxSessions(opt);
                          });
                      }}
                    >
                      {opt === 0 ? M("unlimited") : opt}
                    </button>
                  ))}
                </span>
              </div>
              <label className="row-line">
                <span>{M("autoTitlesLabel")}</span>
                <input
                  type="checkbox"
                  checked={autoTitles}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido
                      .settingsSet({ memoryAutoGenerateTitles: next })
                      .then((r) => {
                        if (r.ok) setAutoTitles(next);
                      });
                  }}
                />
              </label>
              <p style={{ color: "var(--muted)" }}>{M("autoTitlesValue")}</p>
            </>
          )}
          {/* E-EST-16: sin la foto de ajustes del arranque,
              el hueco donde van los controles se nombra. */}
          {initial == null && (
            <p style={{ color: "var(--muted)" }}>{P("memorySettingsUnavailable")}</p>
          )}
        </div>
        <div className="card" data-search-anchor="memoryManager">
          <h2>{MM("title")}</h2>
          {data === null && (
            <p style={{ color: "var(--muted)" }}>{loadFailed ? MM("loadFailed") : MM("loading")}</p>
          )}
          <div className="field">
            <input
              type="search"
              value={memoryQuery}
              placeholder={MM("searchPlaceholder")}
              aria-label={MM("searchPlaceholder")}
              onChange={(e) => setMemoryQuery(e.target.value)}
            />
          </div>
          {searchHits === null ? (
          <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {MEMORY_TABS.map((t) => (
              <button
                key={t}
                className={`chip-toggle${tab === t ? " on" : ""}`}
                onClick={() => {
                  setTab(t);
                  setConfirmDelete(null);
                }}
              >
                {MM(`tabs.${t}`)}
              </button>
            ))}
          </div>
          {data !== null && tab === "facts" && (
            <>
              {data.facts.length === 0
                ? emptyState("facts")
                : data.facts.map((f) => (
                    <div key={f.id} className="row-line">
                      <span style={{ flex: "1 1 auto" }}>
                        {f.content}
                        {f.source !== "user" ? (
                          <>
                            <br />
                            <span style={{ color: "var(--muted)" }}>
                              {MM(f.source === "inferred" ? "facts.sourceInferred" : "facts.sourcePeer")}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("facts", f.id)}
                    </div>
                  ))}
            </>
          )}
          {data !== null && tab === "notes" && (
            <>
              {data.notes.length === 0
                ? emptyState("notes")
                : data.notes.map((n) => (
                    <div key={n.id} className="row-line">
                      <span style={{ flex: "1 1 auto" }}>
                        {n.title}
                        {n.body ? (
                          <>
                            <br />
                            <span style={{ color: "var(--muted)" }}>{n.body}</span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("notes", n.id)}
                    </div>
                  ))}
            </>
          )}
          {data !== null && tab === "people" && (
            <>
              {data.people.length === 0
                ? emptyState("people")
                : data.people.map((p) => (
                    <div key={p.id} className="row-line">
                      <span style={{ flex: "1 1 auto" }}>
                        {p.name}
                        {p.notes ? (
                          <>
                            <br />
                            <span style={{ color: "var(--muted)" }}>{p.notes}</span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("people", p.id)}
                    </div>
                  ))}
            </>
          )}
          {data !== null && tab === "reminders" && (
            <>
              {data.reminders.length === 0
                ? emptyState("reminders")
                : data.reminders.map((r) => (
                    <div key={r.id} className="row-line">
                      <span
                        style={{
                          flex: "1 1 auto",
                          ...(r.done === 1
                            ? { opacity: 0.55, textDecoration: "line-through" }
                            : {}),
                        }}
                      >
                        {r.text}
                        {r.dueLabel ? (
                          <>
                            <br />
                            <span style={{ color: "var(--muted)" }}>{r.dueLabel}</span>
                          </>
                        ) : null}
                        {r.repeat ? (
                          <>
                            <br />
                            <span style={{ color: "var(--muted)" }}>
                              {MM(
                                r.repeat === "day"
                                  ? "repeatDay"
                                  : r.repeat === "week"
                                    ? "repeatWeek"
                                    : r.repeat === "month"
                                      ? "repeatMonth"
                                      : "repeatYear",
                              )}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("reminders", r.id)}
                    </div>
                  ))}
            </>
          )}
          </>
          ) : (
            <>
              {searchHits.length === 0 ? (
                <p style={{ color: "var(--muted)" }}>{MM("searchEmpty")}</p>
              ) : (
                searchHits.map((hit) => (
                  <div key={`${hit.kind}:${hit.row.id}`} className="row-line">
                    <span style={{ flex: "1 1 auto" }}>
                      <span style={{ color: "var(--muted)" }}>{MM(`tabs.${hit.kind}`)}</span>
                      <br />
                      {hit.primary}
                      {hit.secondary ? (
                        <>
                          <br />
                          <span style={{ color: "var(--muted)" }}>{hit.secondary}</span>
                        </>
                      ) : null}
                    </span>
                    {deleteButton(hit.kind, hit.row.id)}
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// S-9 · Ajustes de dos paneles y el Acerca de
// ---------------------------------------------------------------------

const SETTINGS_TABS = ["security", "tone", "models", "knowledge", "appearance", "language", "voice", "memory", "notices", "about"] as const;

// E11 (paso 6): los nombres de los cinco escalones de
// tamaño, en el grupo pcSurface de los locales.
const FONT_STEP_LABELS: Record<string, string> = {
  small: "fontStepSmall",
  compact: "fontStepCompact",
  standard: "fontStepStandard",
  large: "fontStepLarge",
  "extra-large": "fontStepExtraLarge",
};

const PERSONALITY_IDS = ["succinct", "detailed", "summary", "custom"] as const;

/**
 * La sección Voz de Ajustes (E9 paso 5): los tres gobiernos
 * (dictado, lectura en voz alta, oferta de la reserva del
 * sistema), el estado honesto de la voz con su nombre
 * (H-5) y la tarjeta de activos de voz (firma 3) con la
 * cuenta antes de descargar (H-7). La reserva es solo de
 * lectura: el dictado de PC es local por construcción y no
 * tiene reserva del sistema en ninguna forma (D-1 forma C).
 */
function VoiceSection({ boot, refresh }: { boot: Boot; refresh: () => Promise<void> }) {
  const s = boot.strings as Strings;
  const V = (k: string) => lookup(s, "voiceSettings", k);
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [dictate, setDictate] = useState(boot.voiceInputEnabled ?? true);
  const [readAloud, setReadAloud] = useState(boot.readAloudEnabled ?? false);
  const [reserve, setReserve] = useState(boot.voiceSystemReserveEnabled ?? true);
  const [speechLocal, setSpeechLocal] = useState(false);
  // Cura V10 (ronda 7): la escucha tiene su propia línea de
  // estado, cobrada del canal del motor de escucha: la
  // cabecera de la sección habla de la lectura (su función
  // de estado no se toca) y esta línea dice si el dictado
  // está listo, sin que una prometa lo que la otra no tiene.
  const [listenLocal, setListenLocal] = useState(false);
  // E-EST-12 (pierna de veredicto): la sonda del motor
  // asienta esta bandera al resolverse O al rechazarse.
  // Sin ella, el veredicto nacía dictado desde el primer
  // instante («sin voz local» con speechLocal en falso),
  // antes de que la comprobación respondiera.
  const [checked, setChecked] = useState(false);
  const [systemPresent, setSystemPresent] = useState(false);
  // E-EST-12 (pierna de lista): las filas nacen en null
  // (no cargadas) con su bandera de fallo. El catálogo de
  // activos es fijo, así que la ausencia de filas siempre
  // es carga o fallo, nunca un vacío verdadero; nacer en
  // [] pintaba ese silencio sin palabra. La bandera solo
  // manda sin dato: la recarga tras instalar conserva las
  // filas que ya hay.
  const [rows, setRows] = useState<VoiceAssetRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [installing, setInstalling] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void window.nido
      .voiceSpeakState()
      .then((r) => {
        if (live) {
          setSpeechLocal(r?.ok === true && r.state === "onDevice");
          setChecked(true);
        }
      })
      .catch(() => {
        if (live) setChecked(true);
      });
    // Cura V10: el motor de escucha se cobra en el mismo
    // efecto de montaje que el de lectura.
    void window.nido
      .voiceEngineState()
      .then((r) => {
        if (live) setListenLocal(r?.ok === true && r.state === "onDevice");
      })
      .catch(() => {});
    const checkVoices = () => {
      if (live) setSystemPresent(systemVoicePresent());
    };
    checkVoices();
    window.speechSynthesis?.addEventListener?.("voiceschanged", checkVoices);
    return () => {
      live = false;
      window.speechSynthesis?.removeEventListener?.("voiceschanged", checkVoices);
    };
  }, []);

  const loadRows = useCallback(async () => {
    const r = await window.nido.voiceAssets().catch(() => null);
    if (r?.ok && r.rows) {
      setRows(r.rows);
      setLoadFailed(false);
    } else {
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void loadRows();
  }, [loadRows]);
  useEffect(() => {
    const off = window.nido.onVoiceAssetProgress((p) => {
      setProgress((cur) => ({
        ...cur,
        [p.id]: p.total > 0 ? Math.floor((p.done / p.total) * 100) : 0,
      }));
    });
    return off;
  }, []);

  const state = voiceSurfaceState({
    speechLocal,
    reserveOffered: reserve,
    systemVoicePresent: systemPresent,
  });

  const toggle = (
    key: "voiceInputEnabled" | "readAloudEnabled" | "voiceSystemReserveEnabled",
    next: boolean,
    apply: (v: boolean) => void,
  ) => {
    // Cargo 4 · P-V3: el estado solo se aplica cuando la
    // escritura confirma (la forma de MemoryView): aplicar
    // antes y descartar el resultado pintaba un interruptor
    // encendido que el almacén no había guardado.
    void window.nido.settingsSet({ [key]: next }).then((r) => {
      if (r.ok) {
        apply(next);
        if (key === "voiceSystemReserveEnabled") setReserveOffered(next);
      }
      void refresh();
    });
  };

  // H-4: el fallo de instalación del activo se nombra por
  // su razón, con claves de esta sección: la palabra
  // «error» a secas y el crudo dejan de pintarse.
  const installFailText = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return V("installLocked");
      case "unknown-asset":
        return V("installUnknown");
      case "already-installing":
        return V("installBusy");
      case "install-failed":
      default:
        return V("installFailed");
    }
  };

  const install = async (id: string) => {
    setInstalling(id);
    setInstallError(null);
    const r = await window.nido.voiceAssetInstall(id).catch(() => null);
    setInstalling(null);
    setProgress((cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });
    if (!r?.ok) setInstallError(installFailText(r?.reason));
    await loadRows();
    // El estado de los motores puede haber nacido con la descarga.
    const st = await window.nido.voiceSpeakState().catch(() => null);
    if (st?.ok) setSpeechLocal(st.state === "onDevice");
    // Cura V10: la escucha se recobra tras instalar, como la lectura.
    const eng = await window.nido.voiceEngineState().catch(() => null);
    if (eng?.ok) setListenLocal(eng.state === "onDevice");
  };

  const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;

  return (
    <div className="card" data-search-anchor="voiceSettings voiceInputAlert">
      <h3>{V("title")}</h3>
      <p>
        {!checked ? V("stateChecking") : state === "local" ? V("stateLocal") : state === "reserve" ? V("stateReserve") : V("stateNone")}
      </p>
      <p style={{ color: "var(--muted)" }}>
        {listenLocal ? V("listenReady") : V("listenMissing")}
      </p>
      <label className="row-line">
        <span>
          {V("dictateLabel")}
          <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
            {V("dictateBody")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={dictate}
          onChange={(e) => toggle("voiceInputEnabled", e.target.checked, setDictate)}
        />
      </label>
      <label className="row-line">
        <span>
          {V("readAloudLabel")}
          <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
            {V("readAloudBody")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={readAloud}
          onChange={(e) => toggle("readAloudEnabled", e.target.checked, setReadAloud)}
        />
      </label>
      <label className="row-line">
        <span>
          {V("reserveLabel")}
          <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
            {V("reserveBody")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={reserve}
          onChange={(e) =>
            toggle("voiceSystemReserveEnabled", e.target.checked, setReserve)
          }
        />
      </label>
      <span className="section-label">{V("assetsTitle")}</span>
      <p style={{ color: "var(--muted)" }}>{V("assetsNote")}</p>
      {rows === null && (
        <p style={{ color: "var(--muted)" }}>{loadFailed ? V("assetsLoadFailed") : V("assetsLoading")}</p>
      )}
      {rows?.map((row) => (
        <div key={row.id} className="row-line">
          <span>
            {row.label}
            <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
              {mb(row.archiveBytes)} · {row.license}
            </span>
          </span>
          {row.state === "installed" && row.verified ? (
            <span>{V("installed")}</span>
          ) : installing === row.id ? (
            <span>{V("downloading")} {progress[row.id] ?? 0}%</span>
          ) : (
            <button className="btn" onClick={() => void install(row.id)}>
              {P("actionDownload")}
            </button>
          )}
        </div>
      ))}
      {installError && <p className="view-notice">{installError}</p>}
      <p style={{ color: "var(--muted)" }}>{V("memoryNote")}</p>
      <p style={{ color: "var(--muted)" }}>{V("provisionalNote")}</p>
      <p style={{ color: "var(--muted)" }}>{V("ptChainNote")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (O-1·E11) · El respaldo y la rotación en Seguridad,
// dentro de la sesión de la bóveda: los gestos expresos
// de la persona y ninguno más. El respaldo pide su
// contraseña propia (distinta de la de la bóveda) y el
// destino en el diálogo de guardar; la rotación pide la
// credencial otra vez y su confirmación, y termina en
// reinicio: se ejecuta al desbloquear, antes de abrir
// ninguna base. Restaurar (S-1) elige el fichero, lo
// enseña antes de tocar nada (la vista previa del
// principal) y solo sustituye con la aceptación del
// aviso y las dos contraseñas, terminando también en
// reinicio. Borrar todo (PAQ-2) vive en su propia
// tarjeta, debajo de esta. Con la bóveda bloqueada las
// tarjetas ni se ofrecen (las monta solo la sesión
// abierta).
// ---------------------------------------------------------------------

/** La forma de los conteos de la memoria portable, la del
 * núcleo (memoryExport.pure: memoryExportCounts) y, con
 * `skipped`, la de la fusión al importar. */
interface PortableMemoryCounts {
  facts: number;
  people: number;
  notes: number;
  reminders: number;
  preferences: number;
  dailyLog: number;
}

/** Memoria portable (CPC-3): la tarjeta hermana de la del
 * respaldo, en la misma pestaña y bajo la misma condición
 * (la sesión abierta). Exporta la memoria del agente (hechos,
 * personas, notas, recordatorios pendientes, preferencias y
 * diario) como un fichero age con una clave nueva por
 * exportación, e importa ficheros del mismo formato, también
 * los del móvil. No es el respaldo entero: no incluye
 * contactos ni calendario, y hay que decirlo en la tarjeta
 * (I-3 del diseño). La clave de una exportación se enseña
 * una vez en el panel del gesto y no se guarda en ningún
 * sitio: al cerrar el panel, la clave y los conteos salen
 * del estado del render. Importar es elegir el fichero,
 * pegar la clave, ver la previa con sus conteos y confirmar;
 * la fusión nunca borra ni sustituye. */
function VaultMemoryCard({ P }: { P: (k: string) => string }) {
  const [busy, setBusy] = useState<"export" | "preview" | "import" | null>(null);
  const [exported, setExported] = useState<{
    fileName: string;
    identity: string;
    counts: PortableMemoryCounts;
  } | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [importPath, setImportPath] = useState<string | null>(null);
  const [keyText, setKeyText] = useState("");
  const [preview, setPreview] = useState<{
    counts: PortableMemoryCounts;
    exportedAt: string;
    appVersion: string;
  } | null>(null);
  const [imported, setImported] = useState<(PortableMemoryCounts & { skipped: number }) | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);

  // El mapa de razones de los tres canales: cada código
  // tipado de la pieza tiene su letra, como en la tarjeta
  // del respaldo.
  const failNote = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("vaultMemoryLocked");
      case "no-dest":
        return P("vaultMemoryNoDest");
      case "export-failed":
        return P("vaultMemoryExportFailed");
      case "read-failed":
        return P("vaultMemoryReadFailed");
      case "bad-key":
        return P("vaultMemoryBadKey");
      case "wrong-key":
        return P("vaultMemoryWrongKey");
      case "damaged":
        return P("vaultMemoryDamaged");
      case "not-json":
        return P("vaultMemoryNotJson");
      case "wrong-format":
        return P("vaultMemoryWrongFormat");
      case "unsupported-version":
        return P("vaultMemoryUnsupportedVersion");
      case "invalid":
        return P("vaultMemoryInvalid");
      case "too-large":
        return P("vaultMemoryTooLarge");
      case "import-failed":
      default:
        return P("vaultMemoryImportFailed");
    }
  };

  const countsLine = (c: PortableMemoryCounts): string => fill(P("vaultMemoryCounts"), { ...c });

  const doExport = async () => {
    setBusy("export");
    setExportNote(null);
    setExported(null);
    setKeyCopied(false);
    try {
      // El nombre por defecto del formato (núcleo:
      // memoryExportFileName, la fecha local de quien exporta).
      const now = new Date();
      const name = `nido-memory-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json.age`;
      const d = await window.nido.exportSaveDialog({ defaultName: name });
      if (!d.ok || !d.path) return; // cancelado: no se escribe nada
      const r = await window.nido.memoryExport({ destPath: d.path });
      if (r.ok && r.identity && r.counts) {
        setExported({ fileName: r.fileName ?? name, identity: r.identity, counts: r.counts });
      } else {
        setExportNote(failNote(r.reason));
      }
    } catch {
      setExportNote(failNote("export-failed"));
    } finally {
      setBusy(null);
    }
  };

  const closeExportPanel = () => {
    // Al cerrar, la clave sale del estado del render: la
    // tarjeta no la guarda, como la capa del móvil sale de
    // la pantalla.
    setExported(null);
    setKeyCopied(false);
  };

  const onImportFile = (f: File | null) => {
    if (!f) return;
    setImportNote(null);
    setPreview(null);
    setImported(null);
    const p = window.nido.docFilePath(f);
    if (!p) {
      setImportPath(null);
      setImportNote(failNote("read-failed"));
      return;
    }
    setImportPath(p);
  };

  const doPreview = async () => {
    if (!importPath) return;
    setBusy("preview");
    setImportNote(null);
    setImported(null);
    try {
      const r = await window.nido.memoryImportPreview({ srcPath: importPath, keyText });
      if (r.ok && r.counts) {
        setPreview({
          counts: r.counts,
          exportedAt: r.exportedAt ?? "",
          appVersion: r.appVersion ?? "",
        });
      } else {
        setPreview(null);
        setImportNote(failNote(r.reason));
      }
    } catch {
      setPreview(null);
      setImportNote(failNote("import-failed"));
    } finally {
      setBusy(null);
    }
  };

  const doImport = async () => {
    if (!importPath || !preview) return;
    setBusy("import");
    setImportNote(null);
    try {
      // El gesto vuelve a descifrar y validar el fichero
      // entero en el principal: lo que se fusiona es lo
      // revalidado en este gesto, no la previa.
      const r = await window.nido.memoryImport({ srcPath: importPath, keyText });
      if (r.ok && r.counts) {
        setImported(r.counts);
        setPreview(null);
        setKeyText("");
      } else {
        setImportNote(failNote(r.reason));
      }
    } catch {
      setImportNote(failNote("import-failed"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card vault-memory-card" data-search-anchor="pc:vault">
      <h3>{P("vaultMemoryTitle")}</h3>
      <p>{P("vaultMemoryBody")}</p>
      <p>{P("vaultMemoryScope")}</p>
      <h3>{P("vaultMemoryExportTitle")}</h3>
      <p>{P("vaultMemoryExportBody")}</p>
      <button className="btn" disabled={busy != null} onClick={() => void doExport()}>
        {busy === "export" ? P("vaultMemoryExporting") : P("vaultMemoryExport")}
      </button>
      {exportNote && <p>{exportNote}</p>}
      {exported && (
        <>
          <p>{fill(P("vaultMemoryExported"), { name: exported.fileName })}</p>
          <p>{countsLine(exported.counts)}</p>
          <p>{P("vaultMemoryKeyOnce")}</p>
          <div className="field">
            <label htmlFor="vault-memory-key">{P("vaultMemoryKeyLabel")}</label>
            <input id="vault-memory-key" type="text" readOnly value={exported.identity} autoComplete="off" />
          </div>
          <button
            className="btn"
            onClick={() => {
              void window.nido.copyText(exported.identity).then(() => setKeyCopied(true));
            }}
          >
            {P("vaultMemoryCopyKey")}
          </button>
          {keyCopied && <p>{P("vaultMemoryKeyCopied")}</p>}
          <button className="btn" onClick={closeExportPanel}>
            {P("vaultMemoryCloseKey")}
          </button>
        </>
      )}
      <h3>{P("vaultMemoryImportTitle")}</h3>
      <p>{P("vaultMemoryImportBody")}</p>
      <input
        ref={importFileRef}
        type="file"
        accept=".age"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          onImportFile(f);
        }}
      />
      <button className="btn" disabled={busy != null} onClick={() => importFileRef.current?.click()}>
        {P("vaultMemoryPick")}
      </button>
      {importPath && (
        <>
          <p>
            {fill(P("vaultMemoryFile"), {
              name: importPath.split(/[\\/]/).pop() ?? importPath,
            })}
          </p>
          <div className="field">
            <label htmlFor="vault-memory-import-key">{P("vaultMemoryKeyLabel")}</label>
            <input
              id="vault-memory-import-key"
              type="text"
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              autoComplete="off"
            />
          </div>
          <button
            className="btn"
            disabled={busy != null || keyText.trim().length === 0}
            onClick={() => void doPreview()}
          >
            {busy === "preview" ? P("vaultMemoryChecking") : P("vaultMemoryPreview")}
          </button>
        </>
      )}
      {preview && (
        <>
          <p>
            {fill(P("vaultMemoryPreviewFile"), {
              date: preview.exportedAt,
              version: preview.appVersion,
            })}
          </p>
          <p>{countsLine(preview.counts)}</p>
          <button className="btn" disabled={busy != null} onClick={() => void doImport()}>
            {busy === "import" ? P("vaultMemoryImporting") : P("vaultMemoryImport")}
          </button>
        </>
      )}
      {imported && (
        <p>
          {countsLine(imported)} {fill(P("vaultMemoryImported"), { skipped: imported.skipped })}
        </p>
      )}
      {importNote && <p>{importNote}</p>}
    </div>
  );
}

function VaultBackupCard({
  P,
  rotationOutcome,
  surgeryOutcome,
}: {
  P: (k: string) => string;
  rotationOutcome: "done" | "recovered" | "failed" | "blocked" | null;
  surgeryOutcome?: {
    reason: string;
    names?: string[];
    custodyLevel?: string;
    custodyDropped?: boolean;
  } | null;
}) {
  const [backupPassword, setBackupPassword] = useState("");
  const [backupNote, setBackupNote] = useState<string | null>(null);
  const [rotatePassword, setRotatePassword] = useState("");
  const [rotateConfirm, setRotateConfirm] = useState(false);
  const [rotateNote, setRotateNote] = useState<string | null>(null);
  // E-EST-14: el gesto en vuelo de esta tarjeta. Sin él,
  // exportar, rotar, la previa y restaurar corrían mudos:
  // el botón quedaba en su palabra de reposo (y activo)
  // durante esperas largas de cifrado y copia.
  const [busy, setBusy] = useState<"export" | "rotate" | "preview" | "restore" | null>(null);

  // H-5: exportar nombra su fallo por la razón, en la
  // forma de restoreFailNote: el campo de mensaje del
  // manejador deja de consumirse en esta tarjeta (sigue
  // existiendo para el registro del principal).
  const backupFailNote = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("vaultBackupLocked");
      case "no-dest":
        return P("vaultBackupNoDest");
      case "backup-password-short":
        return P("vaultBackupPasswordShort");
      case "backup-failed":
      default:
        return P("vaultBackupFailed");
    }
  };

  const doExport = async () => {
    // Ronda 13 (H-6): el gesto cuenta como el núcleo
    // (MIN_PASSWORD_CHARS en puntos de código): con
    // .length a secas, una contraseña de 4 caracteres
    // astrales pasaba este portero (8 unidades UTF-16)
    // y el núcleo la rechazaba después con la misma
    // nota que el gesto acababa de declarar buena.
    if ([...backupPassword].length < 8) {
      setBackupNote(P("vaultBackupPasswordShort"));
      return;
    }
    setBusy("export");
    try {
      const d = await window.nido.exportSaveDialog({ defaultName: "nido-respaldo.nidbackup" });
      if (!d.ok || !d.path) return; // cancelado: no se escribe nada
      const r = await window.nido.backupExport({
        destPath: d.path,
        backupPassword,
      });
      if (r.ok) {
        setBackupPassword("");
        setBackupNote(fill(P("vaultBackupDone"), { path: d.path }));
      } else {
        setBackupNote(backupFailNote(r.reason));
      }
    } catch {
      // §10.1: la caída del canal también pinta su nota,
      // con la razón genérica de la tarjeta.
      setBackupNote(backupFailNote("backup-failed"));
    } finally {
      setBusy(null);
    }
  };

  const doRotate = async () => {
    setBusy("rotate");
    try {
      const r = await window.nido
        .vaultRotateRequest({ password: rotatePassword })
        .catch(() => null);
      // Si la app no salió, la petición fue rechazada.
      // §10.2: el canal caído (r nulo) pinta su clave
      // propia; ya no cae en silencio. Ronda 13 (H-1):
      // la razón request-not-saved (la escritura de la
      // intención no se confirmó) pinta la misma nota
      // de la petición, no la de la re-autenticación:
      // la contraseña era buena y la nota no puede
      // decir lo contrario.
      if (r === null) setRotateNote(P("vaultRotateRequestFailed"));
      else if (!r.ok && r.reason === "request-not-saved")
        setRotateNote(P("vaultRotateRequestFailed"));
      else if (!r.ok) setRotateNote(P("vaultRotateReauthFailed"));
    } finally {
      setBusy(null);
    }
  };

  // Restaurar (S-1): elegir el fichero trae primero la
  // vista previa del principal (qué trae, cuándo se
  // hizo, si es del formato antiguo); solo con la vista
  // previa buena se enseñan el aviso y los campos, y el
  // botón exige además la aceptación y las contraseñas.
  const restoreFileRef = useRef<HTMLInputElement | null>(null);
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<{
    version: number;
    createdAt: string;
    entries: string[];
    legacy: boolean;
  } | null>(null);
  const [restoreBackupPassword, setRestoreBackupPassword] = useState("");
  const [restoreVaultPassword, setRestoreVaultPassword] = useState("");
  const [restoreConfirm, setRestoreConfirm] = useState(false);
  const [restoreNote, setRestoreNote] = useState<string | null>(null);

  // H-6: el mapa se completa con las razones que caían a
  // la rama por defecto (locked, notice-required) y la
  // rama por defecto deja de devolver el mensaje crudo
  // del manejador: el parámetro sale de la firma.
  const restoreFailNote = (reason?: string, names?: string[]): string => {
    switch (reason) {
      case "backup-password-wrong":
        return P("vaultRestoreWrongBackupPassword");
      case "backup-password-required":
        return P("vaultRestorePasswordRequired");
      case "reauth-failed":
        return P("vaultRestoreReauthFailed");
      case "too-new":
        return P("vaultRestoreTooNew");
      case "orphans":
        return fill(P("vaultRestoreOrphans"), { names: (names ?? []).join(", ") });
      case "corrupt":
      case "unreadable":
        return P("vaultRestoreCorrupt");
      case "locked":
        return P("vaultRestoreLocked");
      case "notice-required":
        return P("vaultRestoreNoticeRequired");
      default:
        return P("vaultRestoreFailed");
    }
  };

  // Cargo 4 · P-B1: si la foto trajo el desenlace de un
  // restaurar que falló tras el desmontaje, la nota nace
  // sembrada con él al montar tras el desbloqueo: la
  // persona lee por qué su restaurar no salió, con la
  // misma letra del mapa de razones.
  useEffect(() => {
    if (surgeryOutcome) {
      // Canal D-1(a): la vuelta por la puerta bloqueada no
      // es un fallo de esta tarjeta: su desenlace trae la
      // razón de la recuperación y se enseña con su letra
      // propia, con la nota de la custodia si el nivel
      // bajó en la vuelta (de hardware a contraseña).
      if (surgeryOutcome.reason === "recovered-password-reset") {
        setRestoreNote(
          P("vaultRecoveredNotice") +
            (surgeryOutcome.custodyDropped ? ` ${P("vaultRecoveredCustodyNote")}` : ""),
        );
      } else {
        setRestoreNote(restoreFailNote(surgeryOutcome.reason, surgeryOutcome.names));
      }
    }
    // Solo al montar: la foto lo sirve una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onRestoreFile = async (f: File | null) => {
    if (!f) return;
    setRestoreNote(null);
    setRestorePreview(null);
    setRestorePath(null);
    setRestoreConfirm(false);
    const p = window.nido.docFilePath(f);
    if (!p) {
      setRestoreNote(P("vaultRestoreCorrupt"));
      return;
    }
    setBusy("preview");
    try {
      const r = await window.nido.backupRestorePreview({ srcPath: p }).catch(() => null);
      if (!r || !r.ok) {
        setRestoreNote(restoreFailNote(r?.reason));
        return;
      }
      setRestorePath(p);
      setRestorePreview({
        version: r.version ?? 0,
        createdAt: r.createdAt ?? "",
        entries: r.entries ?? [],
        legacy: r.legacy ?? false,
      });
    } finally {
      setBusy(null);
    }
  };

  const doRestore = async () => {
    if (!restorePath || !restorePreview) return;
    setBusy("restore");
    try {
      const r = await window.nido
        .backupRestore({
          srcPath: restorePath,
          backupPassword:
            restorePreview.version >= 2 && restoreBackupPassword.length > 0
              ? restoreBackupPassword
              : undefined,
          vaultPassword: restoreVaultPassword,
          noticeAccepted: restoreConfirm,
        })
        .catch(() => null);
      // Si la app no salió, el gesto fue rechazado.
      if (r && !r.ok) setRestoreNote(restoreFailNote(r.reason, r.names));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card vault-backup-card" data-search-anchor="keyRecovery keyStore pc:vault">
      <h3>{P("vaultBackupTitle")}</h3>
      <p>{P("vaultBackupBody")}</p>
      <div className="field">
        <label htmlFor="vault-backup-password">{P("vaultBackupPassword")}</label>
        <input
          id="vault-backup-password"
          type="password"
          value={backupPassword}
          onChange={(e) => setBackupPassword(e.target.value)}
          autoComplete="new-password"
        />
      </div>
      <button className="btn" disabled={busy != null} onClick={() => void doExport()}>
        {busy === "export" ? P("vaultBackupExporting") : P("vaultBackupExport")}
      </button>
      {backupNote && <p>{backupNote}</p>}
      <h3>{P("vaultRotateTitle")}</h3>
      <p>{P("vaultRotateBody")}</p>
      {rotationOutcome === "done" && <p>{P("vaultRotateDone")}</p>}
      {rotationOutcome === "recovered" && <p>{P("vaultRotateRecovered")}</p>}
      {rotationOutcome === "failed" && <p>{P("vaultRotateFailed")}</p>}
      {rotationOutcome === "blocked" && <p>{P("vaultRotateBlocked")}</p>}
      <div className="field">
        <label htmlFor="vault-rotate-password">{P("vaultRotatePassword")}</label>
        <input
          id="vault-rotate-password"
          type="password"
          value={rotatePassword}
          onChange={(e) => setRotatePassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <label className="row-line">
        <span>{P("vaultRotateConfirm")}</span>
        <input
          type="checkbox"
          checked={rotateConfirm}
          onChange={(e) => setRotateConfirm(e.target.checked)}
        />
      </label>
      <button
        className="btn"
        disabled={!rotateConfirm || rotatePassword.length === 0 || busy != null}
        onClick={() => void doRotate()}
      >
        {busy === "rotate" ? P("vaultRotating") : P("vaultRotateButton")}
      </button>
      {rotateNote && <p>{rotateNote}</p>}
      <h3>{P("vaultRestoreTitle")}</h3>
      <p>{P("vaultRestoreBody")}</p>
      <input
        ref={restoreFileRef}
        type="file"
        accept=".nidbackup"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          void onRestoreFile(f);
        }}
      />
      <button className="btn" disabled={busy != null} onClick={() => restoreFileRef.current?.click()}>
        {busy === "preview" ? P("vaultRestoreChecking") : P("vaultRestorePick")}
      </button>
      {restorePreview && restorePath && (
        <>
          <p>
            {fill(P("vaultRestoreFile"), {
              name: restorePath.split(/[\\/]/).pop() ?? restorePath,
              date: restorePreview.createdAt,
              entries: restorePreview.entries.join(", "),
            })}
          </p>
          {restorePreview.legacy && <p>{P("vaultRestoreLegacy")}</p>}
          {restorePreview.version >= 2 && (
            <div className="field">
              <label htmlFor="vault-restore-backup-password">{P("vaultRestoreBackupPassword")}</label>
              <input
                id="vault-restore-backup-password"
                type="password"
                value={restoreBackupPassword}
                onChange={(e) => setRestoreBackupPassword(e.target.value)}
                autoComplete="off"
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="vault-restore-password">{P("vaultRotatePassword")}</label>
            <input
              id="vault-restore-password"
              type="password"
              value={restoreVaultPassword}
              onChange={(e) => setRestoreVaultPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <label className="row-line">
            <span>{P("vaultRestoreConfirm")}</span>
            <input
              type="checkbox"
              checked={restoreConfirm}
              onChange={(e) => setRestoreConfirm(e.target.checked)}
            />
          </label>
          <button
            className="btn"
            disabled={
              !restoreConfirm ||
              restoreVaultPassword.length === 0 ||
              (restorePreview.version >= 2 && restoreBackupPassword.length === 0) ||
              busy != null
            }
            onClick={() => void doRestore()}
          >
            {busy === "restore" ? P("vaultRestoring") : P("vaultRestoreButton")}
          </button>
        </>
      )}
      {restoreNote && <p>{restoreNote}</p>}
    </div>
  );
}

/** Borrar todo (PAQ-2): la tarjeta hermana de la del
 * respaldo, en la misma pestaña y bajo la misma
 * condición (la sesión abierta). Enseña el alcance
 * entero antes del gesto, pide la credencial otra vez
 * y la aceptación expresa, y termina en reinicio: al
 * reabrir no hay bóveda y la app enseña su primer día.
 * Si el borrado no se completa, la nota lo dice con lo
 * que quedó: el marcador durable hace que la app lo
 * termine al abrirse. */
function VaultWipeCard({
  P,
  surgeryOutcome,
}: {
  P: (k: string) => string;
  surgeryOutcome?: { reason: string; names?: string[] } | null;
}) {
  const [wipePassword, setWipePassword] = useState("");
  const [wipeConfirm, setWipeConfirm] = useState(false);
  const [wipeNote, setWipeNote] = useState<string | null>(null);
  // E-EST-14: el vuelo del borrado, como en su tarjeta
  // hermana: el gesto más largo de la casa no corre mudo.
  const [busy, setBusy] = useState(false);

  // Cargo 4 · P-B2: si la foto trajo el desenlace de un
  // borrado incompleto, la nota nace sembrada con él al
  // montar tras el desbloqueo, con la misma letra que el
  // propio gesto usa al volver en vivo.
  useEffect(() => {
    if (surgeryOutcome) {
      setWipeNote(
        surgeryOutcome.reason === "wipe-incomplete"
          ? fill(P("vaultWipeIncomplete"), { names: (surgeryOutcome.names ?? []).join(", ") })
          : P("vaultWipeReauthFailed"),
      );
    }
    // Solo al montar: la foto lo sirve una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doWipe = async () => {
    setBusy(true);
    try {
      const r = await window.nido
        .vaultWipe({ password: wipePassword, scopeAccepted: wipeConfirm })
        .catch(() => null);
      // Si la app no salió, el gesto fue rechazado.
      if (r && !r.ok) {
        if (r.reason === "wipe-incomplete") {
          setWipeNote(fill(P("vaultWipeIncomplete"), { names: (r.names ?? []).join(", ") }));
        } else {
          setWipeNote(P("vaultWipeReauthFailed"));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card vault-wipe-card" data-search-anchor="vault">
      <h3>{P("vaultWipeTitle")}</h3>
      <p>{P("vaultWipeBody")}</p>
      <div className="field">
        <label htmlFor="vault-wipe-password">{P("vaultRotatePassword")}</label>
        <input
          id="vault-wipe-password"
          type="password"
          value={wipePassword}
          onChange={(e) => setWipePassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <label className="row-line">
        <span>{P("vaultWipeConfirm")}</span>
        <input
          type="checkbox"
          checked={wipeConfirm}
          onChange={(e) => setWipeConfirm(e.target.checked)}
        />
      </label>
      <button
        className="btn"
        disabled={!wipeConfirm || wipePassword.length === 0 || busy}
        onClick={() => void doWipe()}
      >
        {busy ? P("vaultWiping") : P("vaultWipeButton")}
      </button>
      {wipeNote && <p>{wipeNote}</p>}
    </div>
  );
}

/** La mitad de historial de la tarjeta de permisos (O-12): lo
 * que el agente hizo, leído del historial guardado por su canal,
 * con el deshacer de lo que creó (nota o recordatorio) tras la
 * confirmación en línea de la casa y el borrado del historial
 * entero. Es la mitad que la tarjeta del móvil ya tenía y que
 * en PC faltaba porque no existía el almacén; la cura O-12 lo
 * porta y esta pieza lo enseña. */
function AgentHistory({ s }: { s: Strings }) {
  const H = (k: string) => lookup(s, "agentPermissions", k);
  const [actions, setActions] = useState<ActionLogRow[] | null>(null);
  const [confirmUndo, setConfirmUndo] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [undoFailed, setUndoFailed] = useState(false);
  // E-EST-5: la misma muda que la lista de Memoria, en el
  // historial: sin bandera, en carga y en fallo no había
  // nada bajo el título. La bandera solo manda antes de
  // la primera carga buena.
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.actionLogList();
      if (r.ok) {
        setActions(r.actions ?? []);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const undo = async (a: ActionLogRow) => {
    const r = await window.nido.actionLogUndo(a.id);
    setConfirmUndo(null);
    if (r.ok) {
      setUndoFailed(false);
      await load();
    } else {
      setUndoFailed(true);
    }
  };

  const clear = async () => {
    const r = await window.nido.actionLogClear();
    setConfirmClear(false);
    if (r.ok) await load();
  };

  const canUndo = (a: ActionLogRow) => a.outcome === "executed" && !!a.undo && !a.undone;

  return (
    <>
      <h3>{H("historyTitle")}</h3>
      <p>{H("historyBody")}</p>
      {actions === null && (
        <p style={{ color: "var(--muted)" }}>{loadFailed ? H("historyLoadFailed") : H("historyLoading")}</p>
      )}
      {actions !== null && actions.length === 0 && <p>{H("historyEmpty")}</p>}
      {actions?.map((a) => (
        <div key={a.id} className="row-line">
          <span>
            {a.tool}
            <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
              {H(`outcome.${a.outcome}`)}
              {a.confirmed ? ` · ${H("confirmed")}` : ""}
              {a.undone ? ` · ${H("undone")}` : ""}
              {` · ${new Date(a.ts).toLocaleString()}`}
            </span>
          </span>
          {canUndo(a) &&
            (confirmUndo === a.id ? (
              <span>
                <span style={{ display: "block", fontSize: "0.85em" }}>
                  {a.undo?.kind === "note" ? H("undoNoteBody") : H("undoReminderBody")}
                </span>
                <button className="btn danger" onClick={() => void undo(a)}>
                  {H("undo")}
                </button>
              </span>
            ) : (
              <button aria-label={fill(H("undoLabel"), { tool: a.tool })} onClick={() => setConfirmUndo(a.id)}>
                {H("undo")}
              </button>
            ))}
        </div>
      ))}
      {undoFailed && <p>{H("undoFailed")}</p>}
      {actions !== null &&
        actions.length > 0 &&
        (confirmClear ? (
          <div className="row-line">
            <span>{H("clearBody")}</span>
            <button className="btn danger" onClick={() => void clear()}>
              {H("clearTitle")}
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmClear(true)}>{H("clearTitle")}</button>
        ))}
    </>
  );
}

/** La tarjeta del registro de red (D-8): lo que el propio
 * NIDO ha hecho por red, leído por su canal, en solo
 * lectura (ningún gesto de escritura ni de borrado nace
 * en ella, como en el móvil: borrar el registro es borrar
 * todos los datos). Pide su foto al enseñarse la pestaña
 * y al recuperar el foco la ventana, sin sondeo: el
 * registro solo se mueve cuando el app descarga, y esos
 * son los dos momentos en que una entrada nueva puede
 * existir para quien mira. Su canal es tranquilo: el
 * refresco no rearma el bloqueo por inactividad. La
 * derivación de filas es la pura de networkLogRows.ts. */
function NetworkLogCard({ s }: { s: Strings }) {
  const N = (k: string) => lookup(s, "networkLog", k);
  const [photo, setPhoto] = useState<{ total: number; entries: NetworkLogRow[] } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.networkLog();
      if (r.ok) setPhoto({ total: r.total ?? 0, entries: r.entries ?? [] });
    } catch {
      // Sin foto no se pinta nada bajo el cuerpo: la
      // tarjeta no inventa un estado que la letra no trae.
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const view = photo
    ? networkLogView(photo.entries, photo.total, (kind) => N(`kind.${kind}`))
    : null;
  return (
    <>
      <span className="section-label">{N("title")}</span>
      <p>{N("body")}</p>
      {view !== null && view.empty && <p>{N("empty")}</p>}
      {view !== null && !view.empty && (
        <>
          <p style={{ color: "var(--muted)" }}>
            {N("showing")
              .replace("{{shown}}", String(view.shown))
              .replace("{{total}}", String(view.total))}
          </p>
          {view.rows.map((row, i) => (
            <div key={`${row.ts}-${i}`} className="row-line">
              <span>
                {row.kindLabel}
                <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                  {new Date(row.ts).toLocaleString()}
                </span>
                {row.endpoint !== null && (
                  <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                    {row.endpoint}
                  </span>
                )}
                {(row.bytesText !== "" || row.error !== null) && (
                  <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                    {row.bytesText}
                    {row.error !== null ? `${row.bytesText !== "" ? " · " : ""}${row.error}` : ""}
                  </span>
                )}
              </span>
            </div>
          ))}
        </>
      )}
    </>
  );
}

function SettingsView({
  boot,
  tab,
  setTab,
  refresh,
  goLibrary,
  goModels,
}: {
  boot: Boot;
  tab: string;
  setTab: (t: string) => void;
  refresh: () => Promise<void>;
  goLibrary: () => void;
  goModels: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [query, setQuery] = useState("");
  const [customText, setCustomText] = useState<string | null>(null);
  // E7 (paso 6): la zona «Avisos»: el permiso de notificaciones
  // se pide una vez desde su fila y su estado queda declarado;
  // que ya se pidió vive en los ajustes (sin canal nuevo).
  // Cargo 4 · P-A1: el estado del canal del sistema ya no
  // se lee de la Web API del renderizador (Notification.
  // permission no gobierna el despacho, que va por la
  // Notification de Electron en el principal): la fila
  // pinta el dato de la foto, boot.noticesOsChannel.
  // E8: las filas de la zona «Avisos» que la etapa añade: el
  // texto en las notificaciones (§5.3), el residente y el
  // arranque con el sistema (paso 6, en el orden de la
  // decisión 3). El arranque enseña el estado leído de su
  // fuente real del SO, que el bootstrap sirve.
  const [noticeShowText, setNoticeShowText] = useState<boolean>(boot.noticesShowText ?? true);
  const [noticeResident, setNoticeResident] = useState<boolean>(boot.noticesResident ?? false);
  const [noticeResidentUndecided] = useState<boolean>(boot.noticesResident === null || boot.noticesResident === undefined);
  const [noticeAutostart, setNoticeAutostart] = useState<boolean>(boot.noticesAutostart ?? false);
  const names: Record<string, string> = {
    security: P("security"),
    tone: lookup(s, "personalitySettings", "title"),
    models: P("models"),
    knowledge: P("packsTab"),
    appearance: P("appearance"),
    language: P("language"),
    voice: lookup(s, "voiceSettings", "title"),
    memory: P("navMemory"),
    notices: lookup(s, "noticesSettings", "title"),
    about: P("about"),
  };
  // T-UI-C (UI-13): el buscador busca ajustes, en la
  // forma del móvil. El índice se construye desde los
  // propios locales (settingsSearch.ts) y casa el
  // contenido de cada pestaña, no solo su título. Con
  // consulta, el cuerpo pinta la pestaña abierta si
  // casa y, si no casa, la primera que casa: la lista
  // y el cuerpo nunca enseñan dos verdades, y la
  // letra de vacío solo sale cuando el índice entero
  // no casa.
  const searchIndex = useMemo(
    () => buildSettingsSearchIndex(s as unknown as Record<string, unknown>),
    [s],
  );
  const visible = SETTINGS_TABS.filter(
    (t) =>
      query.trim() === "" ||
      foldSettingsSearchText(names[t]).includes(foldSettingsSearchText(query.trim())) ||
      settingsSearchMatches(searchIndex, t, query),
  );
  // Bucle B-2: si la abierta no casa, el cuerpo va a
  // la primera visible que contiene la consulta como
  // palabra completa, y solo si ninguna la contiene
  // entera cae a la primera que casa por subcadena:
  // la primitiva de subcadena ya no roba el cuerpo
  // hacia una pestaña que solo trae la palabra
  // dentro de otra. La lista lateral no cambia:
  // sigue enseñando toda pestaña que casa.
  // Espejo de H-10: el estado de los permisos del agente que la
  // foto sirve; sin estado en la foto, nada cuenta como leído.
  const permState = boot.disabledToolsState ?? "pending";
  const shownTab =
    query.trim() !== "" && !visible.includes(tab as (typeof SETTINGS_TABS)[number]) && visible.length > 0
      ? (visible.find((t) => settingsSearchWholeWordMatches(searchIndex, t, query)) ?? visible[0])
      : tab;
  // UI B · UI-10: el aterrizaje del buscador. Con la
  // consulta viva y la pestaña ya derivada, el
  // resolvedor por dueño nombra la tarjeta que
  // contiene lo buscado; el efecto, tras pintar, la
  // trae a la vista y la marca un instante (1,6 s).
  // El desplazamiento es suave salvo que la persona
  // pida movimiento reducido. Sin dueño (null), no
  // hay desplazamiento: la pestaña derivada es todo
  // lo que la búsqueda promete.
  useEffect(() => {
    if (query.trim() === "") return;
    const anchor = settingsSearchLanding(
      boot.strings as Record<string, unknown>,
      shownTab,
      query,
    );
    if (!anchor) return;
    const el = document.querySelector(`[data-search-anchor~="${anchor}"]`);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    el.classList.add("search-hit");
    const t = window.setTimeout(() => el.classList.remove("search-hit"), 1600);
    return () => {
      window.clearTimeout(t);
      el.classList.remove("search-hit");
    };
  }, [query, shownTab, boot]);
  return (
    <div className="settings-shell">
      <nav className="settings-nav">
        <div className="field">
          <input
            type="search"
            placeholder={P("settingsSearch")}
            aria-label={P("settingsSearch")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {visible.map((t) => (
          <button key={t} className={`nav-item${shownTab === t ? " active" : ""}`} onClick={() => setTab(t)}>
            {names[t]}
          </button>
        ))}
        {visible.length === 0 && <p style={{ color: "var(--muted)" }}>{P("settingsEmpty")}</p>}
        <button className="nav-item" onClick={goLibrary}>
          <Icon name="knowledge" size={20} /> {lookup(s, "aboutScreen", "guideLink")}
        </button>
      </nav>
      <div className="settings-body">
        <div className="view-column">
          {shownTab === "security" && (
            <div className="card" data-search-anchor="securityStatus pc:security pc:password pc:vault">
              <h3>{P("security")}</h3>
              <p>{P("securityBody")}</p>
              <p>{P("passwordFixedNote")}</p>
              {boot.vault.unlocked ? (
                <button className="btn" onClick={() => void window.nido.vaultLock()}>
                  {P("vaultLock")}
                </button>
              ) : null}
            </div>
          )}
          {shownTab === "security" && boot.vault.unlocked && (
            <>
              <VaultBackupCard
                P={P}
                rotationOutcome={boot.rotationOutcome ?? null}
                surgeryOutcome={
                  boot.surgeryOutcome?.gesture === "restore" ? boot.surgeryOutcome : null
                }
              />
              <VaultMemoryCard P={P} />
              <VaultWipeCard
                P={P}
                surgeryOutcome={boot.surgeryOutcome?.gesture === "wipe" ? boot.surgeryOutcome : null}
              />
            </>
          )}
          {shownTab === "security" && boot.vault.unlocked && (
            <div className="card" data-search-anchor="networkLog settingsMore">
              <h3>{lookup(s, "settingsMore", "checkSection")}</h3>
              <NetworkLogCard s={s} />
            </div>
          )}
          {shownTab === "tone" && (
            <div className="card" data-search-anchor="personalitySettings personalities pc:toneCustomLabel pc:toneCustomPlaceholder pc:toneCustomSave">
              <h3>{lookup(s, "personalitySettings", "title")}</h3>
              {PERSONALITY_IDS.map((id) => (
                <label key={id} className="row-line">
                  <span>
                    {lookup(s, "personalities", `${id}.label`)}
                    <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                      {lookup(s, "personalities", `${id}.description`)}
                    </span>
                  </span>
                  <input
                    type="radio"
                    name="personality"
                    checked={boot.personality === id}
                    onChange={() =>
                      void window.nido.settingsSet({ personality: id }).then(() => refresh())
                    }
                  />
                </label>
              ))}
              {boot.personality === "custom" && (
                <div className="field" style={{ marginTop: "var(--sp-3)" }}>
                  <label htmlFor="settings-tone-custom">{P("toneCustomLabel")}</label>
                  <textarea
                    id="settings-tone-custom"
                    rows={5}
                    value={customText ?? boot.customSystemPrompt ?? ""}
                    placeholder={P("toneCustomPlaceholder")}
                    onChange={(e) => setCustomText(e.target.value)}
                  />
                  <button
                    className="btn primary"
                    onClick={() =>
                      void window.nido
                        .settingsSet({ customSystemPrompt: customText ?? boot.customSystemPrompt ?? "" })
                        .then((r) => {
                          if (r.ok) setCustomText(null);
                          return refresh();
                        })
                    }
                  >
                    {P("toneCustomSave")}
                  </button>
                </div>
              )}
              {/* AJ-3: la fila de píldoras del tope de tokens,
                  la del móvil, en la misma tarjeta: el
                  encabezado y la nota de personalitySettings,
                  las opciones de MAX_TOKENS_OPTIONS, la
                  elegida marcada desde la foto y la escritura
                  por el canal con su refresco, como las
                  radios de arriba. */}
              <div className="row-line" style={{ marginTop: "var(--sp-3)" }}>
                <span>{lookup(s, "personalitySettings", "maxOutputTokens")}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  {MAX_TOKENS_OPTIONS.map((n) => (
                    <button
                      key={n}
                      className={`chip-toggle${boot.maxTokens === n ? " on" : ""}`}
                      aria-pressed={boot.maxTokens === n}
                      onClick={() =>
                        void window.nido.settingsSet({ maxTokens: n }).then(() => refresh())
                      }
                    >
                      {n.toLocaleString(boot.prefs.lang === "en" ? "en-US" : boot.prefs.lang === "pt" ? "pt-BR" : "es-ES")}
                    </button>
                  ))}
                </span>
              </div>
              <p style={{ color: "var(--muted)", fontSize: "0.85em" }}>
                {lookup(s, "personalitySettings", "maxOutputTokensNote")}
              </p>
            </div>
          )}
          {shownTab === "tone" && (
            <div className="card" data-search-anchor="agentPermissions">
              {/* La tarjeta del agente entera, como la del móvil:
                  la mitad de historial (O-12: el almacén guardado
                  y su deshacer, por los canales nido:action-log-*)
                  sobre la mitad de permisos (bloque de cableado,
                  pieza 1). La lista de permisos es la viva del
                  manifiesto (LOCAL_TOOLS) y el estado es la foto
                  del bootstrap, la misma que la marca de la guía
                  lee. El interruptor es controlado por esa foto:
                  al moverlo se escribe por el canal y se relee el
                  bootstrap; si la escritura vuelve ok: false, la
                  foto no cambia y el interruptor vuelve a su
                  estado anterior, sin fingir el cambio. */}
              <AgentHistory s={s} />
              <h3>{lookup(s, "agentPermissions", "toolsTitle")}</h3>
              <p>{lookup(s, "agentPermissions", "toolsBody")}</p>
              {/* Espejo de H-10 del móvil (PR #470 y #474): si la
                  lista no se leyó (pending) o no se pudo leer
                  (unreadable), los interruptores quedan bloqueados
                  — guardar una lista parcial pisaría la guardada —
                  y todas las herramientas cuentan como apagadas.
                  Con la lista ilegible, la salida: empezar con
                  todas apagadas guarda primero la lista completa
                  por el canal de ajustes (que la confirma y quita
                  la marca de «sin confirmar») y solo entonces la
                  foto nueva desbloquea los interruptores; si el
                  guardado falla, la foto sigue ilegible y todo
                  sigue apagado. */}
              {permState !== "loaded" && (
                <div>
                  <p>
                    {lookup(
                      s,
                      "agentPermissions",
                      permState === "unreadable" ? "permsUnreadable" : "permsPending",
                    )}
                  </p>
                  {permState === "unreadable" && (
                    <>
                      {/* Espejo de H-3 del móvil: con el bloqueo
                          por daño, el texto dice que bloquear y
                          desbloquear no lo arregla (se vuelve a
                          leer el mismo fichero) y apunta a la
                          salida; con el pasajero se conserva la
                          pista de siempre. */}
                      <p>
                        {lookup(
                          s,
                          "agentPermissions",
                          boot.disabledToolsUnreadableKind === "damaged"
                            ? "permsDamaged"
                            : "permsStartAllOffHint",
                        )}
                      </p>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          void window.nido
                            .settingsSet({ disabledTools: LOCAL_TOOLS.map((t) => t.name) })
                            .then(() => refresh());
                        }}
                      >
                        {lookup(s, "agentPermissions", "permsStartAllOff")}
                      </button>
                    </>
                  )}
                </div>
              )}
              {LOCAL_TOOLS.map((tool) => {
                const current = boot.disabledTools ?? [];
                const enabled = permState === "loaded" && !current.includes(tool.name);
                return (
                  <div key={tool.name} className="row-line">
                    <span>
                      {tool.name}
                      <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                        {tool.description}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={permState !== "loaded"}
                      aria-label={fill(lookup(s, "agentPermissions", "toggleLabel"), { tool: tool.name })}
                      onChange={() => {
                        const next = enabled
                          ? [...current, tool.name]
                          : current.filter((n) => n !== tool.name);
                        void window.nido.settingsSet({ disabledTools: next }).then(() => refresh());
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
          {shownTab === "models" && (
            <div className="card" data-search-anchor="modelLoadErrorCard catalogItemCard ramBudget pc:model pc:measured pc:load pc:recommendation pc:machine">
              <h3>{P("models")}</h3>
              <button className="btn primary" onClick={goModels}>
                {P("navModels")}
              </button>
            </div>
          )}
          {shownTab === "knowledge" && (
            <>
              <PacksTab boot={boot} refresh={refresh} />
              <DocumentsCard boot={boot} />
            </>
          )}
          {shownTab === "appearance" && (
            <div className="card" data-search-anchor="interfaceSettings themeSelector pc:font pc:appearance pc:sendWithEnter pc:sendWithEnterHint pc:themeDaylight pc:themeNight">
              <h3>{P("appearance")}</h3>
              <label className="row-line">
                <span>{P("themeDaylight")}</span>
                <input
                  type="radio"
                  name="theme"
                  checked={boot.prefs.theme === "daylight"}
                  onChange={() => void window.nido.prefsSet({ theme: "daylight" }).then(() => refresh())}
                />
              </label>
              <label className="row-line">
                <span>{P("themeNight")}</span>
                <input
                  type="radio"
                  name="theme"
                  checked={boot.prefs.theme === "night"}
                  onChange={() => void window.nido.prefsSet({ theme: "night" }).then(() => refresh())}
                />
              </label>
              <div className="row-line">
                <span>{P("fontSize")}</span>
                <span />
              </div>
              {FONT_SCALE_STEPS.map((step) => (
                <label key={step.id} className="row-line">
                  <span>{P(FONT_STEP_LABELS[step.id])}</span>
                  <input
                    type="radio"
                    name="font-scale"
                    checked={(boot.fontScaleStep ?? "standard") === step.id}
                    onChange={() =>
                      void window.nido
                        .settingsSet({ fontScaleStep: step.id })
                        .then(() => refresh())
                    }
                  />
                </label>
              ))}
              <label className="row-line">
                <span>{P("sendWithEnter")}</span>
                <input
                  type="checkbox"
                  checked={boot.sendOnEnter ?? true}
                  onChange={(e) =>
                    void window.nido.settingsSet({ sendOnEnter: e.target.checked }).then(() => refresh())
                  }
                />
              </label>
              <div className="muted">{P("sendWithEnterHint")}</div>
            </div>
          )}
          {shownTab === "language" && (
            <div className="card" data-search-anchor="multilingual pc:language">
              <h3>{P("language")}</h3>
              {(["es", "en", "pt"] as const).map((lang) => (
                <label key={lang} className="row-line">
                  <span>{lang === "es" ? "Español" : lang === "en" ? "English" : "Português"}</span>
                  <input
                    type="radio"
                    name="lang"
                    checked={boot.prefs.lang === lang}
                    onChange={() => void window.nido.prefsSet({ lang }).then(() => refresh())}
                  />
                </label>
              ))}
            </div>
          )}
          {shownTab === "voice" && <VoiceSection boot={boot} refresh={refresh} />}
          {shownTab === "memory" && <MemoryView boot={boot} />}
          {shownTab === "notices" && (
            <>
            <div className="card" data-search-anchor="noticesSettings noticesView noticesDispatch noticesResidentCard">
              <h3>{lookup(s, "noticesSettings", "title")}</h3>
              <div className="row-line">
                <span>{lookup(s, "noticesSettings", "permissionTitle")}</span>
                <span>
                  {boot.noticesOsChannel ? lookup(s, "noticesSettings", "stateChannelOn") : lookup(s, "noticesSettings", "stateChannelOff")}
                </span>
              </div>
              <p style={{ color: "var(--muted)" }}>{lookup(s, "noticesSettings", "permissionBody")}</p>
              <p style={{ color: "var(--muted)" }}>{lookup(s, "noticesSettings", "intervalNote")}</p>
              <label className="row-line">
                <span>{lookup(s, "noticesSettings", "showTextTitle")}</span>
                <input
                  type="checkbox"
                  checked={noticeShowText}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido.settingsSet({ noticesShowText: next }).then((r) => {
                      if (r.ok) setNoticeShowText(next);
                    });
                  }}
                />
              </label>
              <label className="row-line">
                <span>{lookup(s, "noticesSettings", "residentTitle")}</span>
                <input
                  type="checkbox"
                  checked={noticeResident}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido.settingsSet({ noticesResident: next }).then((r) => {
                      if (r.ok) setNoticeResident(next);
                    });
                  }}
                />
              </label>
              <p style={{ color: "var(--muted)" }}>{lookup(s, "noticesSettings", "residentBody")}</p>
              {noticeResidentUndecided && (
                <p style={{ color: "var(--muted)" }}>{lookup(s, "noticesSettings", "residentUndecided")}</p>
              )}
              <label className="row-line">
                <span>{lookup(s, "noticesSettings", "autostartTitle")}</span>
                <input
                  type="checkbox"
                  checked={noticeAutostart}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido.settingsSet({ noticesAutostart: next }).then((r) => {
                      if (r.ok) setNoticeAutostart(next);
                    });
                  }}
                />
              </label>
              <p style={{ color: "var(--muted)" }}>{lookup(s, "noticesSettings", "autostartBody")}</p>
              <p style={{ color: "var(--muted)" }}>{lookup(s, "noticesSettings", "residentCost")}</p>
              <div className="row-line">
                <span>{lookup(s, "noticesSettings", "custodyTitle")}</span>
                <span>
                  {boot.noticesCustody && boot.noticesCustody !== "unavailable"
                    ? lookup(s, "noticesSettings", "custodyBody").replace("{backend}", boot.noticesCustody)
                    : lookup(s, "noticesSettings", "custodyUnavailable")}
                </span>
              </div>
            </div>
            {/* E8 (paso 8, forma A): la tarjeta de tareas
                programadas, en esta misma zona del ejecutor,
                titulada por scheduledTasks.title. */}
            <ScheduledTasksCard strings={s} lang={boot.prefs.lang} />
            </>
          )}
          {shownTab === "about" && <AboutTab boot={boot} goLibrary={goLibrary} />}
        </div>
      </div>
    </div>
  );
}

// La tarjeta de documentos personales de «base de
// conocimiento y documentos» (E6, paso 7): el gesto de
// añadir — el selector es el input del renderizador y las
// rutas viajan por webUtils, como en los paquetes — y el
// resultado con su nombre. La gestión de lo importado (la
// Biblioteca con su presupuesto) es la superficie del paso 8;
// esta tarjeta promete solo lo que ya funciona: importar,
// preguntar y abrir la cita en su página.
function DocumentsCard({ boot }: { boot: Boot }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [warnLines, setWarnLines] = useState<string[]>([]);
  const [evictedLine, setEvictedLine] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const importFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const paths = Array.from(files).map((f) => window.nido.docFilePath(f)).filter((p) => p.length > 0);
    if (paths.length === 0) return;
    setBusy(true);
    setNotice(null);
    setWarnLines([]);
    setEvictedLine(null);
    const r = await window.nido.documentsImport(paths);
    setBusy(false);
    if (r.ok) {
      // A-U4 (pieza 3): si la importación entró degradada
      // por el modelo ausente, la letra nombra el hecho y
      // su remedio; manda sobre el aviso de lectura parcial
      // porque es la causa que la persona puede remediar,
      // y las líneas por fichero de B-2 siguen debajo con
      // su detalle.
      setNotice(
        r.searchPending
          ? fill(P("docsImportedNoSearch"), { name: r.name ?? "" })
          : r.warnings && r.warnings.length > 0
            ? fill(P("docsImportedWarn"), { name: r.name ?? "" })
            : fill(P("docsImported"), { name: r.name ?? "" }),
      );
      // B-2: bajo el titular, las líneas por fichero que la
      // misma respuesta ya trae (nombre y razón en letra).
      setWarnLines((r.warnings ?? []).map((w) => warningLine(P, w)));
      // Ronda 15 (H-2): si la pasada de presupuesto retiró
      // colecciones para hacer sitio a esta importación, la
      // tarjeta lo nombra en el momento del hecho — la
      // expulsión solo puede ocurrir dentro de este gesto.
      if (r.evictedNames && r.evictedNames.length > 0) {
        setEvictedLine(fill(P("docsEvicted"), { names: r.evictedNames.join(", ") }));
      }
    } else {
      setNotice(P("docsFailed"));
    }
  };

  return (
    <div className="card" data-search-anchor="personalDocumentsManager guideLibrary">
      <h3>{P("docsTitle")}</h3>
      <p>{P("docsRule")}</p>
      {notice && <p>{notice}</p>}
      {evictedLine && <p>{evictedLine}</p>}
      {warnLines.length > 0 && (
        <ul className="lib-docs-files">
          {warnLines.map((l, i) => (
            <li key={`${i}-${l}`}>{l}</li>
          ))}
        </ul>
      )}
      <div style={{ marginTop: "var(--sp-3)" }}>
        <button className="btn primary" disabled={busy} onClick={() => fileInputRef.current?.click()}>
          {busy ? P("docsImporting") : P("docsAdd")}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".txt,.md,.markdown,.csv,.json,.html,.htm,.xml,.log,.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp"
          style={{ display: "none" }}
          onChange={(e) => {
            void importFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

// La sección de paquetes de «base de conocimiento y
// documentos» (paso 8 de E5): cada fila con su nombre, su
// origen como la interfaz lo nombra, su edición y su estado
// derivado en el proceso principal; las acciones corren por la
// puerta real y la lista se re-deriva tras cada acto. La regla
// de superficie va en su letra: una firma prueba origen e
// integridad, nunca calidad. La nota de SALVORA es texto de la
// sección, servido de su fuente única: no es una fila, no es
// un botón de compra y no trae las direcciones de la tarjeta.
function PacksTab({ boot, refresh }: { boot: Boot; refresh: () => Promise<void> }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [data, setData] = useState<{ rows: PackRowView[]; note: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [packConfirm, setPackConfirm] = useState<ConfirmPayload | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const apply = (r: { rows?: PackRowView[]; note?: string }) => {
    if (r.rows) setData({ rows: r.rows, note: r.note ?? "" });
  };
  // E-EST-8 (pierna de carga): la bandera de fallo de la
  // lista. Sin ella, con data en null la pestaña enseñaba
  // título, regla y el botón de añadir, en carga y en
  // fallo para siempre. La bandera solo manda antes de
  // la primera carga buena.
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    void window.nido.packsList().then((r) => {
      if (r.ok) {
        apply(r);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    }).catch(() => {
      setLoadFailed(true);
    });
  }, []);

  // El diálogo de confirmación de la carcasa, en esta sede: la
  // petición de confirmación del proceso principal solo la
  // escucha la vista de chat (su tarjeta vive allí, acoplada a
  // la fase del turno), así que una importación pedida desde
  // esta sección quedaba sin tarjeta y colgada hasta el drenaje
  // (hallazgo de la pasada del paso 8 de E5). Esta sección
  // escucha la misma petición y pinta la misma tarjeta donde la
  // persona está: el origen que nombra es el que la puerta
  // verificó en la misma corrida que copia, y la respuesta va
  // por el mismo canal de la carcasa.
  useEffect(() => {
    const off = window.nido.onConfirmRequest((p) => {
      if (p.kind === "pack-import") setPackConfirm(p);
    });
    return off;
  }, []);

  const stateLabel = (row: PackRowView): string => {
    if (row.kind === "imported") return P("packsStateImported");
    switch (row.state) {
      case "current":
        return P("packsStateCurrent");
      case "outdated":
        return P("packsStateOutdated");
      case "unusable":
        return P("packsStateUnusable");
      default:
        return P("packsStateAvailable");
    }
  };
  const reasonLabel = (reason: string): string => {
    const map: Record<string, string> = {
      "missing-manifest": "packsReasonMissingManifest",
      "hash-mismatch": "packsReasonHashMismatch",
      "not-signed-by-us": "packsReasonNotSignedByUs",
      "not-a-pack": "packsReasonNotAPack",
      damaged: "packsReasonDamaged",
      "too-large": "packsReasonTooLarge",
    };
    return P(map[reason] ?? "packsReasonDamaged");
  };
  // H-2: el fallo de instalación se nombra por su razón,
  // en la forma de reasonLabel: el crudo ya no se incrusta
  // en la frase (la clave del hueco, packsInstallFailed,
  // se retira de los tres locales).
  const installFailText = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("packsInstallLocked");
      case "unknown-pack":
        return P("packsInstallUnknown");
      case "pack-busy":
        return P("packsBusy");
      case "install-failed":
      default:
        return P("packsInstallFailedGeneric");
    }
  };
  // H-3: el fallo al retirar, con su mismo mapa. El
  // manejador ya atrapa lo que removePackRow lance y
  // responde remove-failed: la cadena de Electron deja de
  // ser la vía normal del fallo.
  const removeFailText = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("packsRemoveLocked");
      case "not-imported":
        return P("packsRemoveNotImported");
      case "pack-busy":
        return P("packsBusy");
      case "remove-failed":
      default:
        return P("packsRemoveFailedGeneric");
    }
  };
  const install = async (row: PackRowView) => {
    // Ronda 14 (H-2): el gesto lee en su cabeza el busy
    // que sus botones ya leen por él: el doble clic se
    // cierra en su origen, y la guarda del principal es
    // la serialización que manda.
    if (busy != null) return;
    // §10.4: la forma de su hermana remove (B-7): el gesto
    // captura el rechazo, libera busy en finally y nombra
    // su frase de fallo.
    setBusy(row.key);
    setNotice(null);
    try {
      const r = await window.nido.packInstall(row.key);
      apply(r);
      if (!r.ok) setNotice(installFailText(r.reason));
      // La frescura de la foto (bloque 5 de la segunda
      // auditoría): instalar un paquete cambia los
      // hechos que otras vistas pintan desde la foto
      // del bootstrap (los países de Emergencia, la
      // tarjeta de Biblioteca), y esa foto solo se
      // re-deriva con el refresco de la raíz; sin esta
      // línea, la sesión en que NIDO Local se instala
      // enseñaba Emergencia sin selector hasta un
      // rearranque. Es la clase que B-4 curó para la
      // tarjeta de Biblioteca derivando al entrar;
      // aquí la cura va en el gesto que mueve el
      // hecho, que es donde la foto queda vieja.
      if (r.ok) await refresh();
    } catch {
      setNotice(installFailText(undefined));
    } finally {
      setBusy(null);
    }
  };
  // El fichero entra por esta vista (el input de fichero o el
  // arrastre sobre la sección) y su ruta viaja al proceso
  // principal, que la pasa por la puerta firmada: el paquete no
  // contiene ningún selector libre del proceso principal
  // (censo D-1 del endurecimiento de la carcasa).
  const importFromPath = async (path: string, ignoredNames: string[] = []) => {
    // Ronda 14 (H-2): la misma lectura de busy en la
    // cabeza; el arrastre la hereda por importFromFile,
    // sin camino propio.
    if (busy != null) return;
    if (!path) return;
    // §10.4: la misma forma que install y remove.
    setBusy("import");
    setNotice(null);
    // Gestos, commit B: si la caída traía más ficheros, el
    // aviso nombra los que no se importaron junto al veredicto
    // del primero, en los dos desenlaces de la puerta.
    const withIgnored = (text: string) =>
      ignoredNames.length > 0
        ? `${text}\n${fill(P("packsDropIgnored"), { names: ignoredNames.join(", ") })}`
        : text;
    try {
      const r = await window.nido.packImportPath(path);
      apply(r);
      const o = r.outcome;
      if (!o) return;
      if (o.status === "imported") {
        setNotice(withIgnored(P("packsOutcomeImported")));
        // La misma frescura que en install.
        await refresh();
      }
      else if (o.status === "already-imported") setNotice(withIgnored(P("packsOutcomeAlready")));
      else if (o.status === "cancelled") setNotice(withIgnored(P("packsOutcomeCancelled")));
      else if (o.status === "rejected")
        setNotice(withIgnored(fill(P("packsOutcomeRejected"), { reason: reasonLabel(o.reason ?? "") })));
    } catch {
      setNotice(withIgnored(installFailText(undefined)));
    } finally {
      setBusy(null);
    }
  };
  const importFromFile = (file: File | null | undefined, ignoredNames: string[] = []) => {
    if (!file) return;
    void importFromPath(window.nido.packFilePath(file), ignoredNames);
  };
  const remove = async (row: PackRowView) => {
    // Ronda 14 (H-2): la misma lectura de busy en la cabeza.
    if (busy != null) return;
    // B-7: el gesto captura el rechazo, libera busy en
    // finally y nombra su frase de fallo; con filas que
    // aplicar, el camino de respuesta es el de siempre.
    // H-3: el manejador ya atrapa lo que removePackRow
    // lance y responde remove-failed, y el gesto nombra
    // la razón con removeFailText: la frase ya no incrusta
    // ni la razón desnuda ni la cadena de Electron.
    setBusy(row.key);
    setNotice(null);
    try {
      const r = await window.nido.packRemove(row.key);
      if (r.rows) apply(r);
      if (!r.ok) setNotice(removeFailText(r.reason));
      // La misma frescura que en install: quitar un
      // paquete también mueve los hechos de la foto.
      if (r.ok) await refresh();
    } catch {
      setNotice(removeFailText(undefined));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="card"
      data-search-anchor="knowledgeBaseScreen packImport library pc:packs pc:pack pc:docs pc:lib"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        // Gestos, commit B: la caída se lee entera; entra el
        // primero y los demás se nombran en el aviso, no se
        // pierden en silencio.
        const files = e.dataTransfer.files;
        const ignored =
          files && files.length > 1 ? Array.from(files).slice(1).map((f) => f.name) : [];
        importFromFile(files?.[0], ignored);
      }}
    >
      <h3>{P("packsTitle")}</h3>
      <p>{P("packsRule")}</p>
      {data === null && (
        <p style={{ color: "var(--muted)" }}>{loadFailed ? P("packsLoadFailed") : P("packsLoading")}</p>
      )}
      {data?.rows.map((row) => (
        <div key={`${row.kind}:${row.key}`} className="row-line">
          <span>
            {row.name}
            <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
              {row.originLabel}
              {row.edition ? ` · ${row.edition}` : ""}
              {row.kind === "imported" && row.importedAt
                ? ` · ${fill(P("packsImportedOn"), { date: row.importedAt.slice(0, 10) })}`
                : ""}
              {` · ${stateLabel(row)}`}
            </span>
            {row.embeddingWarning && (
              <span style={{ color: "var(--muted)", display: "block", fontSize: "0.85em" }}>
                {P("packsEmbeddingWarning")}
              </span>
            )}
          </span>
          {row.canInstall && (
            <button className="btn" disabled={busy != null} onClick={() => void install(row)}>
              {busy === row.key ? P("packsInstalling") : row.state === "outdated" ? P("packsUpdate") : P("packsInstall")}
            </button>
          )}
          {row.canRemove && (
            <button className="btn" disabled={busy != null} onClick={() => void remove(row)}>
              {busy === row.key ? P("packsRemoving") : P("packsRemove")}
            </button>
          )}
        </div>
      ))}
      <div style={{ marginTop: "var(--sp-3)" }}>
        <button
          className="btn primary"
          disabled={busy != null}
          onClick={() => fileInputRef.current?.click()}
        >
          {busy === "import" ? P("packsImporting") : P("packsAddFile")}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".sqlite"
          style={{ display: "none" }}
          onChange={(e) => {
            importFromFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {packConfirm && (
        <div className="confirm-card">
          <div>{P("confirmTitle")}</div>
          {packConfirm.scope && <div className="scope">{packConfirm.scope}</div>}
          <div>{packConfirm.message}</div>
          <div className="confirm-actions">
            <button
              className="btn primary"
              onClick={() => {
                window.nido.confirmResponse(packConfirm.id, true);
                setPackConfirm(null);
              }}
            >
              {P("confirmApprove")}
            </button>
            <button
              className="btn"
              onClick={() => {
                window.nido.confirmResponse(packConfirm.id, false);
                setPackConfirm(null);
              }}
            >
              {P("confirmReject")}
            </button>
          </div>
        </div>
      )}
      {notice && <p>{notice}</p>}
      <div style={{ marginTop: "var(--sp-3)" }}>
        <span className="section-label">{P("packsNoteLabel")}</span>
        <p>{data?.note ?? ""}</p>
      </div>
    </div>
  );
}

// La sección Modelos de la barra: el gestor en la forma de esta
// tanda (la lista con sus estados reales y la carga por la vía
// única); el gestor entero con su cola de descargas es de E4.
function ModelsView({
  boot,
  refresh,
  onFirstModelReady,
  sending,
  benchRunning,
  openSettings,
  setSection,
  onBenchRunningChange,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  onFirstModelReady: () => void;
  /** #118-B: el turno en vuelo y las puertas de la casa Evaluation. */
  sending: boolean;
  /** E-1 (curas #118-B): el banco en curso frena el gestor. */
  benchRunning: boolean;
  openSettings: (tab: string) => void;
  setSection: (section: Section) => void;
  onBenchRunningChange: (v: boolean) => void;
}) {
  return (
    <div className="view-scroll">
      <div className="view-column models-column">
        <ModelsTab
          boot={boot}
          refresh={refresh}
          onFirstModelReady={onFirstModelReady}
          sending={sending}
          benchRunning={benchRunning}
          openSettings={openSettings}
          setSection={setSection}
          onBenchRunningChange={onBenchRunningChange}
        />
      </div>
    </div>
  );
}

/**
 * El gestor de modelos (E4 paso 6, DISENO-PC §4): cabecera de
 * la máquina, la lista con sus insignias honestas y sus
 * estados de descarga, y la ficha con la cuenta de memoria
 * desglosada. Los datos son los del gestor del proceso
 * principal (censo con huella y tarjetas derivadas); el
 * bootstrap solo cubre el primer instante.
 */
function ModelsTab({
  boot,
  refresh,
  onFirstModelReady,
  sending,
  benchRunning,
  openSettings,
  setSection,
  onBenchRunningChange,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  onFirstModelReady: () => void;
  /** #118-B: las puertas de la casa Evaluation. */
  sending: boolean;
  /** E-1 (curas #118-B): con el banco en curso, la tarjeta
   * de entrada y las cargas del gestor se deshabilitan. */
  benchRunning: boolean;
  openSettings: (tab: string) => void;
  setSection: (section: Section) => void;
  onBenchRunningChange: (v: boolean) => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  // #118-B: la sub-vista del gestor: el gestor de siempre o
  // la casa Evaluation, que se abre desde su tarjeta de
  // entrada y vuelve aquí.
  const [modelsSubView, setModelsSubView] = useState<"manager" | "evaluation">("manager");
  const [data, setData] = useState<{
    models: ModelInfo[];
    recommendation: Boot["recommendation"];
  } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // E-EST-9: la fila cuya carga está en vuelo, aparte del
  // busy compartido (que también cubre el descarte y la
  // descarga): solo la carga pinta su letra de carga.
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ id: string; note: string; message: string } | null>(null);
  // El sello de emisión de la guardia de secuencia (AU-2):
  // cada lectura y cada gesto toman el siguiente número al
  // emitir, y una respuesta solo escribe si su sello sigue
  // siendo el vigente al volver. Una foto generada antes de
  // una operación (la completa del montaje, cuyo refresh se
  // encola por delante de la activación del clic) no puede
  // así enterrar el resultado de la operación aterrizando
  // después: superada, se descarta en silencio.
  const applySeq = useRef(0);
  // La foto vigente en un espejo: la guarda de
  // conversaciones del aterrizaje de M-2 se cobra al
  // completarse la descarga, no al empezarla, y la
  // clausura del gesto conserva la foto de su render
  // durante los minutos que la transferencia dura.
  const bootRef = useRef(boot);
  bootRef.current = boot;
  const models = data?.models ?? boot.models;
  const recommendation = data?.recommendation ?? boot.recommendation;

  const pull = useCallback(
    async (light: boolean) => {
      const seq = ++applySeq.current;
      const apply = (r: { ok: boolean; models: ModelInfo[]; recommendation: Boot["recommendation"] }) => {
        if (r.ok && seq === applySeq.current)
          setData({ models: r.models, recommendation: r.recommendation });
      };
      try {
        apply(light ? await window.nido.modelsListLight() : await window.nido.modelsList());
      } catch {
        // La red de §5 del bloque del loop (H-LOOP-7): si la
        // invocación entera rechaza, la vista cae a la forma
        // ligera (que no paga el censo) antes de rendirse al
        // bootstrap, en vez de quedarse con él para siempre y
        // sin aviso con la promesa sin cazar. Si la ligera
        // también rechaza, la vista se queda con el bootstrap,
        // que ya trae su cuenta.
        if (light) return;
        try {
          apply(await window.nido.modelsListLight());
        } catch {
          /* sin red posible: manda el bootstrap */
        }
      }
    },
    [],
  );
  useEffect(() => {
    // Al montar llegan las dos formas (AU-1): la ligera
    // aterriza en milisegundos con las tarjetas vivas — si
    // hay una transferencia en curso empezada antes de
    // entrar, su fila entra en «downloading» y el sondeo se
    // arma — y la completa aterriza cuando la cola se
    // libera, con el censo fresco, que es su papel. Pedir
    // solo la completa dejaba a la vista recién montada con
    // la foto del arranque hasta que la transferencia
    // terminara, porque la completa espera tras la cola
    // serie que la descarga entera ocupa.
    void pull(true);
    void pull(false);
  }, [pull]);
  // El sondeo se arma también con el gesto en vuelo
  // (busy), no solo con la fila ya en «downloading»:
  // armarlo solo con la fila descubierta es el huevo y la
  // gallina de AU-1, porque la fila solo llega a decir
  // «downloading» si alguien lee el almacén vivo mientras
  // la transferencia corre, y el gesto es lo primero que
  // sabe que corre. La pierna cubre también la carga y el
  // descarte: son lecturas ligeras de solo lectura, sin
  // censo ni cola, inofensivas ahí y útiles en el
  // descarte, que sí espera tras la cola.
  const anyDownloading =
    busy !== null || models.some((m) => m.state === "downloading");
  useEffect(() => {
    if (!anyDownloading) return;
    const t = setInterval(() => void pull(true), 600);
    return () => clearInterval(t);
  }, [anyDownloading, pull]);

  // CM-4: la insignia se refresca al recuperar el
  // foco la ventana. Una vista quieta conservaba la
  // foto de su montaje aunque la memoria de la
  // máquina cambiara entera; el refresco es la
  // lectura ligera, la misma del sondeo, y su canal
  // es de los silenciosos (cura 1 de la caza): que
  // la ventana vuelva no rearma el bloqueo por
  // inactividad ni cuenta como actividad.
  useEffect(() => {
    const onFocus = () => void pull(true);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void pull(true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pull]);

  // UI-1: el registro de muestras de la tasa. Un efecto
  // lo alimenta en cada foto nueva (por cada modelo en
  // «downloading», la muestra de sus bytes contados,
  // podada a la ventana del módulo); el registro lee la
  // foto, no la altera, y la tasa se calcula al pintar
  // desde el módulo puro, nunca en el efecto.
  const rateSamples = useRef<Map<string, RateSample[]>>(new Map());
  useEffect(() => {
    const now = Date.now();
    for (const m of models) {
      if (m.state !== "downloading" || !m.transfer) continue;
      const series = rateSamples.current.get(m.id) ?? [];
      series.push({ t: now, bytes: m.transfer.downloadedBytes });
      rateSamples.current.set(
        m.id,
        series.filter((sm) => sm.t >= now - RATE_WINDOW_MS),
      );
    }
  }, [models]);

  const applyModels = (r: { models?: ModelInfo[] }, seq: number) => {
    // Con sello viejo, la vuelta es en silencio y entera
    // (AU-2): ni escribe los datos ni dispara el pull de la
    // rama sin modelos, porque una emisión más nueva ya
    // está en vuelo y traerá la verdad.
    if (seq !== applySeq.current) return;
    if (r.models) {
      setData((d) => ({
        models: r.models as ModelInfo[],
        recommendation: d?.recommendation ?? boot.recommendation,
      }));
    } else void pull(true);
  };
  const download = async (id: string) => {
    setBusy(id);
    const seq = ++applySeq.current;
    // La foto previa del gesto de M-2 (PV-puerta): si ya
    // había un LLM instalado o un modelo residente cuando
    // la descarga empieza, su terminación no es «la
    // primera» y no aterriza. Se toma sobre el mismo
    // estado que la vista pinta, y todos los gestos de
    // descarga de un LLM pasan por esta función, también
    // Continuar y Reintentar: una descarga reanudada que
    // completa también es la primera, si lo es.
    const hadLlm = models.some((m) => m.installed && m.kind === "llm");
    const hadResident = models.some((m) => m.resident);
    // La promesa se captura y la ligera se pide en el
    // acto, antes del await (AU-1): la llamada del canal
    // no responde hasta que la transferencia entera
    // termina, y esperar su asentamiento antes de leer
    // nada dejaba la fila en «sin descargar» durante
    // minutos, sin barra ni pausa. La semántica de
    // asentamiento no cambia: misma espera, mismo
    // applyModels al final. Es la forma del móvil
    // traducida a esta carcasa: allí el gesto pone la
    // fila en el almacén observable en síncrono; aquí,
    // la vista pide la foto viva del almacén del
    // principal en el mismo gesto.
    const pending = window.nido.modelDownload(id);
    void pull(true);
    const r = await pending;
    setBusy(null);
    applyModels(r, seq);
    // M-2 (PV-puerta): el aterrizaje al completar la
    // primera descarga. Vive en su propio camino dentro de
    // esta continuación, fuera de applyModels y de su
    // guardia de secuencia AU-2: una foto superada no
    // puede enterrar el aterrizaje, y el aterrizaje no
    // puede dispararse desde una foto. Dispara por
    // terminación, monte lo que monte: la clausura de la
    // promesa sobrevive al desmontaje de la vista, así que
    // la continuación corre aunque la persona haya salido
    // de Modelos durante la descarga, y la conjunción de
    // guardas manda — resultado en ok y
    // no pausado, el modelo instalado en la foto devuelta,
    // ni LLM ni residente en la foto previa, y
    // conversaciones en 0 al completarse (quien conversó
    // por Emergencia mientras descargaba no es
    // interrumpido). Solo entonces se carga el modelo por
    // la misma vía de hoy, y solo con la carga en ok se
    // llama a la prop del padre: si la carga responde que
    // no, no hay aterrizaje y el error se enseña donde hoy
    // se enseña, en el loadError de la vista.
    if (
      r.ok &&
      !r.paused &&
      !hadLlm &&
      !hadResident &&
      bootRef.current.conversations.length === 0 &&
      (r.models ?? []).some((m) => m.id === id && m.installed)
    ) {
      const loadReply = await window.nido.modelLoad(id);
      if (loadReply.ok) {
        setLoadError(null);
        applyModels(loadReply, ++applySeq.current);
        void refresh();
        onFirstModelReady();
      } else {
        setLoadError({ id, note: loadErrorText(loadReply.reason, loadReply.errorKind), message: loadReply.error ?? "" });
      }
    }
  };
  const discard = async (id: string) => {
    setBusy(id);
    const seq = ++applySeq.current;
    const r = await window.nido.modelDiscard(id);
    setBusy(null);
    applyModels(r, seq);
  };
  // UI-4: el estado del armado del borrado y su nota de
  // rechazo, propios de la pestaña (la forma de
  // confirmación en línea de la casa: la de borrar
  // conversaciones y la de las filas de Memoria).
  const [confirmDeleteModel, setConfirmDeleteModel] = useState<string | null>(null);
  const [deleteNote, setDeleteNote] = useState<{ id: string; note: string } | null>(null);
  const deleteInstalled = async (id: string) => {
    setBusy(id);
    const seq = ++applySeq.current;
    const r = await window.nido.modelDelete(id);
    setBusy(null);
    setConfirmDeleteModel(null);
    if (r.ok) {
      setDeleteNote(null);
      applyModels(r, seq);
      // El pie de la barra cobra el disco recuperado en
      // el bootstrap: el mismo refresco que la carga.
      void refresh();
    } else {
      // Las causas llegan clasificadas del canal; la
      // única alcanzable desde el gesto es la
      // transferencia en vuelo, y su letra la nombra
      // sin crudos.
      setDeleteNote({ id, note: P("deleteDiskFailed") });
    }
  };
  // UI-4: los tres estados con fichero completo en
  // disco. partial/paused conservan su descarte de hoy
  // y downloading su pausa: el borrado no se ofrece
  // sobre una transferencia a medias.
  const hasFileOnDisk = (m: ModelInfo) =>
    m.state === "on-disk" || m.state === "active" || m.state === "mismatch";
  // UI-1: la línea de la tasa bajo cada barra, desde un
  // solo ayudante para las dos. Sin tasa calculable, la
  // línea no existe: ni hueco ni cero inventado.
  const rateLine = (m: ModelInfo): string | null => {
    if (m.state !== "downloading" || !m.transfer) return null;
    const r = rateFromSamples(
      rateSamples.current.get(m.id) ?? [],
      m.transfer.totalBytes,
      Date.now(),
    );
    if (!r) return null;
    const base = fill(P("downloadRate"), { rate: formatRate(r.bytesPerSec) });
    if (r.etaSeconds == null) return base;
    return `${base} · ${
      r.etaSeconds >= 60
        ? fill(P("downloadEta"), { min: Math.ceil(r.etaSeconds / 60) })
        : P("downloadEtaShort")
    }`;
  };
  // El bloque del borrado, uno solo para las dos
  // superficies que lo ofrecen (la ficha y la fila del
  // modelo de búsqueda): sin armar, el botón; armado en
  // su sitio, la explicación con el GB exacto, la línea
  // del residente si lo es, y la confirmación.
  const deleteBlock = (m: ModelInfo) => (
    <>
      {confirmDeleteModel === m.id ? (
        <>
          <p>
            {fill(P("deleteDiskWarn"), { gb: gb(m.sizeBytes) })}
            {m.resident && <> {P("deleteDiskFreesResident")}</>}
          </p>
          <div className="confirm-actions">
            <button className="btn danger" disabled={busy === m.id} onClick={() => void deleteInstalled(m.id)}>
              {P("deleteDiskConfirm")}
            </button>
          </div>
        </>
      ) : (
        <button className="btn" disabled={busy === m.id} onClick={() => setConfirmDeleteModel(m.id)}>
          {P("actionDeleteDisk")}
        </button>
      )}
      {deleteNote?.id === m.id && <p className="model-row-error">{deleteNote.note}</p>}
    </>
  );
  const load = async (id: string, retryLess: boolean) => {
    setBusy(id);
    setLoadingId(id);
    const seq = ++applySeq.current;
    const r = retryLess ? await window.nido.modelLoadRetryLess(id) : await window.nido.modelLoad(id);
    setBusy(null);
    setLoadingId(null);
    if (r.ok) {
      setLoadError(null);
      applyModels(r, seq);
      void refresh();
    } else setLoadError({ id, note: loadErrorText(r.reason, r.errorKind), message: r.error ?? "" });
  };

  const roleText = (role?: string): string => {
    switch (role) {
      case "light":
        return P("roleLight");
      case "balanced":
        return P("roleBalanced");
      case "strong":
        return P("roleStrong");
      case "fast-moe":
        return P("roleFastMoe");
      case "alternative":
        return P("roleAlternative");
      case "search":
        return P("roleSearch");
      default:
        return "";
    }
  };
  const stateText = (m: ModelInfo): string => {
    // E-EST-9: durante la carga, la fila lo dice; la foto
    // anterior («en disco») era de antes de pulsar y mentía
    // durante toda la espera.
    if (loadingId === m.id) return P("modelLoading");
    switch (m.state) {
      case "active":
        return P("stateActive");
      case "downloading":
        return P("stateDownloading");
      case "paused":
        return P("statePaused");
      case "partial":
        return P("statePartial");
      case "checking":
        return P("stateChecking");
      case "on-disk":
        return P("stateOnDisk");
      case "mismatch":
        return P("stateMismatch");
      case "not-downloaded":
        return P("modelNotInstalled");
      default:
        return m.resident ? P("modelReady") : m.installed ? fitText(m.fit, m.redSource, P) : P("modelNotInstalled");
    }
  };
  // H-1: el mapa de la carga fallida, junto a errorText y
  // en su forma: las razones del manejador a su letra, y
  // load-failed a la clase que el gestor ya clasificó (el
  // errorKind que viaja en la respuesta, la misma que el
  // DTO de filas sirve) por las seis claves de errorText.
  // Lo desconocido cae en la genérica: el código desnudo
  // y la excepción cruda no se pintan en la cara — la
  // cara nombra por este mapa, y el crudo vive solo tras
  // el gesto de detalle de la tarjeta (UI-15), como
  // registro para soporte.
  const LOAD_ERROR_KINDS = ["network", "integrity", "footprint", "engine", "disk", "not-downloaded"];
  const loadErrorText = (reason?: string, errorKind?: string | null): string => {
    switch (reason) {
      case "locked":
        return P("loadErrorLocked");
      case "unknown-model":
        return P("loadErrorUnknown");
      case "load-in-flight":
      case "turn-in-flight":
      case "bench-in-flight":
        return P("loadErrorBusy");
      case "locked-during-load":
        return P("loadErrorLockedDuring");
      case "load-failed":
        return errorKind && LOAD_ERROR_KINDS.includes(errorKind)
          ? errorText(errorKind)
          : P("loadErrorGeneric");
      default:
        return P("loadErrorGeneric");
    }
  };
  const errorText = (kind: string): string => {
    switch (kind) {
      case "network":
        return P("errorNetwork");
      case "integrity":
        return P("errorIntegrity");
      case "footprint":
        return P("errorFootprint");
      case "engine":
        return P("errorEngine");
      case "disk":
        return P("errorDisk");
      case "not-downloaded":
        return P("errorNotDownloaded");
      default:
        return kind;
    }
  };

  const llms = models.filter((m) => m.kind === "llm");
  const search = models.filter((m) => m.kind === "embedding");
  const resident = models.find((m) => m.resident);
  const detail = models.find((m) => m.id === selected) ?? null;
  // Con los datos del gestor en la mano, el recomendado de la
  // cabecera es el suyo (el de la clase de la máquina, el mismo
  // que lleva la insignia en la lista): una sola noción en la
  // superficie. El bootstrap solo cubre el primer instante.
  const recCard = data?.models.find((m) => m.recommended);
  const recLabel = recCard?.plainLabel ?? recommendation.plainLabel;
  const recFit = recCard?.fit ?? recommendation.fit;

  // A-U4 (piezas 4 y M-1): la fila del modelo de búsqueda
  // trae su propio juego de gestos, reducido al de
  // transferencia (descargar, reintentar, volver a
  // descargar, continuar, descartar, pausar) con los
  // manejadores del gestor. Sin gesto de residencia: la
  // del motor de búsqueda la gobierna el proveedor
  // registrado, no esta fila; y sin elección de modelo de
  // búsqueda: el conmutador sigue dormido en su módulo,
  // sin llamador nuevo. El freno de M-1, con la fuente
  // de la 0.1.116: solo el rojo de aparato frena los
  // gestos que inician transferencia, que nacen
  // desactivados con el aviso en la propia letra del
  // veredicto en la insignia de la fila; en rojo de
  // momento el botón vive, porque reanudar es el
  // remedio. Descartar y pausar no se frenan (uno
  // libera espacio y el otro detiene una
  // transferencia ya en curso).
  const searchActionButton = (m: ModelInfo) => {
    if (m.kind !== "embedding") return null;
    const disabled = busy === m.id;
    // El freno (M-1, con la fuente de la 0.1.116):
    // solo el rojo de aparato frena el gesto que
    // inicia transferencia; en rojo de momento el
    // botón vive, porque reanudar es el remedio.
    const brake = disabled || (m.fit === "red" && m.redSource !== "moment");
    switch (m.state) {
      case "downloading":
        return (
          <button className="btn" onClick={() => void window.nido.modelDownloadPause(m.id).then(() => pull(true))}>
            {P("actionPause")}
          </button>
        );
      case "paused":
      case "partial":
        return (
          <>
            <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
              {P("actionContinue")}
            </button>
            <button className="btn" disabled={disabled} onClick={() => void discard(m.id)}>
              {P("actionDiscard")}
            </button>
          </>
        );
      case "checking":
        return null;
      case "mismatch":
        return (
          <>
            <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
              {P("actionRedownload")}
            </button>
            {deleteBlock(m)}
          </>
        );
      case "on-disk":
      case "active":
        // UI-4: la fila gana el borrado del disco, el
        // mismo bloque armado de la ficha y por el mismo
        // manejador: sin él, el segundo modelo instalado
        // de la app no podría salir nunca por la app.
        return deleteBlock(m);
      case "not-downloaded":
        return m.error ? (
          <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
            {P("actionRetry")}
          </button>
        ) : (
          <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
            {P("actionDownload")}
          </button>
        );
      default:
        return null;
    }
  };

  const actionButton = (m: ModelInfo) => {
    if (m.kind !== "llm") return null;
    // E-1 (curas #118-B): con el banco en curso, la fila no
    // ofrece cargar ni descartar: el banco mide el
    // residente y el gestor no lo mueve bajo la corrida.
    const disabled = busy === m.id || benchRunning;
    // El freno, el mismo de la fila de búsqueda: solo
    // el rojo de aparato frena el gesto que inicia
    // transferencia (Descargar, Continuar, Volver a
    // descargar, Reintentar). Pausar, Descartar y Usar
    // no se frenan: la activación ya rechaza el rojo
    // con su error de huella.
    const brake = disabled || (m.fit === "red" && m.redSource !== "moment");
    switch (m.state) {
      case "active":
        return <span className="source-chip">{P("stateActive")}</span>;
      case "downloading":
        return (
          <button className="btn" onClick={() => void window.nido.modelDownloadPause(m.id).then(() => pull(true))}>
            {P("actionPause")}
          </button>
        );
      case "paused":
      case "partial":
        return (
          <>
            <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
              {P("actionContinue")}
            </button>
            <button className="btn" disabled={disabled} onClick={() => void discard(m.id)}>
              {P("actionDiscard")}
            </button>
          </>
        );
      case "checking":
        return null;
      case "on-disk":
        return (
          <button className="btn primary" disabled={disabled} onClick={() => void load(m.id, false)}>
            {P("actionUse")}
          </button>
        );
      case "mismatch":
        return (
          <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
            {P("actionRedownload")}
          </button>
        );
      case "not-downloaded":
        return m.error ? (
          <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
            {P("actionRetry")}
          </button>
        ) : (
          <button className="btn" disabled={brake} onClick={() => void download(m.id)}>
            {P("actionDownload")}
          </button>
        );
      default:
        return m.installed && !m.resident ? (
          <button className="btn primary" disabled={disabled} onClick={() => void load(m.id, false)}>
            {P("actionUse")}
          </button>
        ) : null;
    }
  };

  if (modelsSubView === "evaluation") {
    return (
      <EvaluationView
        boot={boot}
        refresh={refresh}
        sending={sending}
        residentModel={models.find((m) => m.resident) ?? null}
        installedModels={llms.filter((m) => m.installed)}
        onBack={() => setModelsSubView("manager")}
        openSettings={openSettings}
        setSection={setSection}
        onBenchRunningChange={onBenchRunningChange}
      />
    );
  }

  return (
    <>
      <div className="card">
        <h3>{P("machineTitle")}</h3>
        <div className="row-line">
          <span>{P("machineTotal")}</span>
          <span>{gb(recommendation.totalRamBytes)} GiB</span>
        </div>
        <div className="row-line">
          <span>{P("machineUsable")}</span>
          <span>{gb(recommendation.budgetBytes)} GiB</span>
        </div>
        <div className="row-line">
          <span>{P("recommendationTitle")}</span>
          <span>
            {recLabel} · {fitText(recFit, recCard?.redSource ?? null, P)}
          </span>
        </div>
      </div>

      {/* #118-B: la tarjeta de entrada a la casa Evaluation,
          en el gestor, como manda su prep: toda oferta con
          su panel alcanzable. */}
      <div className="card">
        <h3>{P("evalEntryTitle")}</h3>
        <p>{P("evalEntryBody")}</p>
        <button className="btn primary" disabled={benchRunning} onClick={() => setModelsSubView("evaluation")}>
          {P("evalEntryOpen")}
        </button>
      </div>

      <div className="models-grid">
        <div className="card">
          <h3>{P("models")}</h3>
          {llms.map((m) => (
            <div key={m.id} className="model-row">
              <button className="model-row-main" onClick={() => setSelected(m.id === selected ? null : m.id)}>
                <span className="model-row-title">
                  {m.label}
                  {(m.recommended ?? m.id === recommendation.modelId) && (
                    <span className="source-chip">{P("recommendationTitle")}</span>
                  )}
                </span>
                <span className="model-row-meta">
                  {gb(m.sizeBytes)} GiB · {roleText(m.role)} · {m.license} · {stateText(m)}
                  {m.measured?.speedTokPerSec != null &&
                    ` · ${fill(P("measuredRowSpeed"), { rate: rate(m.measured.speedTokPerSec) })}`}
                </span>
                <span className={`fit-badge fit-${m.fit}`}>{fitText(m.fit, m.redSource, P)}</span>
                {m.state === "on-disk" && resident && !m.resident && (
                  <span className="model-row-note">{P("freesCurrent")}</span>
                )}
                {m.error && <span className="model-row-error">{errorText(m.error)}</span>}
              </button>
              {m.state === "downloading" && m.transfer && (
                <>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100)}%`,
                      }}
                    />
                    <span className="progress-text">
                      {gb(m.transfer.downloadedBytes)} / {gb(m.transfer.totalBytes)} GiB
                    </span>
                  </div>
                  {rateLine(m) && <span className="progress-rate">{rateLine(m)}</span>}
                </>
              )}
              <div className="confirm-actions">{actionButton(m)}</div>
            </div>
          ))}
          {search.length > 0 && (
            <>
              <p className="model-row-note">{P("searchNote")}</p>
              {search.map((m) => (
                <div key={m.id} className="row-line">
                  <span>
                    {m.label} · {gb(m.sizeBytes)} GiB · {roleText(m.role)}
                  </span>
                  <span className={`fit-badge fit-${m.fit}`}>{fitText(m.fit, m.redSource, P)}</span>
                  <span>{stateText(m)}</span>
                  {m.error && <span className="model-row-error">{errorText(m.error)}</span>}
                  {m.state === "downloading" && m.transfer && (
                    <>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100)}%`,
                          }}
                        />
                        <span className="progress-text">
                          {gb(m.transfer.downloadedBytes)} / {gb(m.transfer.totalBytes)} GiB
                        </span>
                      </div>
                      {rateLine(m) && <span className="progress-rate">{rateLine(m)}</span>}
                    </>
                  )}
                  <span className="row-actions">{searchActionButton(m)}</span>
                </div>
              ))}
            </>
          )}
        </div>

        {detail && (
          <div className="card model-detail">
            <h3>
              {P("detailTitle")} · {detail.label}
            </h3>
            {detail.description && <p>{detail.description}</p>}
            <div className="row-line">
              <span>{P("detailLicense")}</span>
              <span>{detail.license}</span>
            </div>
            {/* F-26: bajo la fila de la licencia, la nota de
                condiciones localizada y el texto oficial como
                texto para copiar (ningún enlace se abre desde
                la ficha), solo en las tarjetas con carga; y la
                atribución, solo desde el dato de la tarjeta. */}
            {detail.licenseNoteKey && (
              <>
                <p>{lookupPath(s, detail.licenseNoteKey)}</p>
                <p style={{ color: "var(--muted)" }}>
                  {lookup(s, "licenses", "licenseLink")}: {detail.licenseUrl}
                </p>
              </>
            )}
            {detail.licenseAttribution && <p>{detail.licenseAttribution}</p>}
            {detail.breakdown && (
              <>
                <p>
                  <strong>{P("detailMemory")}</strong>
                </p>
                <p style={{ color: "var(--muted)" }}>{P("detailEstimateNote")}</p>
                <div className="row-line">
                  <span>{P("detailWeights")}</span>
                  <span>{gb(detail.breakdown.weights)} GiB</span>
                </div>
                <div className="row-line">
                  <span>
                    {P("detailKv")} · {detail.contextSize}
                  </span>
                  <span>{gb(detail.breakdown.kv)} GiB</span>
                </div>
                {detail.kvCacheType != null && (
                  <div className="row-line">
                    <span>{P("detailKvCache")}</span>
                    <span>{detail.kvCacheType}</span>
                  </div>
                )}
                <div className="row-line">
                  <span>{P("detailCompute")}</span>
                  <span>{gb(detail.breakdown.compute)} GiB</span>
                </div>
                <div className="row-line">
                  <span>{P("detailLogits")}</span>
                  <span>{gb(detail.breakdown.logits)} GiB</span>
                </div>
                <div className="row-line">
                  <span>{P("detailTotal")}</span>
                  <span>{gb(detail.breakdown.total)} GiB</span>
                </div>
                {detail.budgetBytes != null && (
                  <div className="row-line">
                    <span>{P("detailBudget")}</span>
                    <span>{gb(detail.budgetBytes)} GiB</span>
                  </div>
                )}
              </>
            )}
            {detail.degradation === "step-down" && (
              <p>{fill(P("degradeStep"), { context: detail.contextSize ?? 0 })}</p>
            )}
            {detail.degradation === "floor-q8" && <p>{P("degradeFloor")}</p>}
            {detail.fit === "yellow" && detail.contextSize != null && (
              <p style={{ color: "var(--muted)" }}>
                {fill(P("fitYellowDetail"), { ctx: detail.contextSize })}
              </p>
            )}
            {detail.installed && (
              <>
                <p>
                  <strong>{P("measuredTitle")}</strong>
                </p>
                {!detail.measured ? (
                  <p>{P("measuredNone")}</p>
                ) : (
                  <>
                    {detail.measured.memoryBytes != null && (
                      <div className="row-line">
                        <span>
                          {fill(P("measuredMemory"), { gb: gb(detail.measured.memoryBytes) })}
                          {detail.measured.contextSize != null &&
                            ` · ${detail.measured.contextSize}`}
                        </span>
                      </div>
                    )}
                    {detail.measured.speedTokPerSec != null && (
                      <>
                        <p>
                          {fill(P("measuredSpeed"), {
                            rate: rate(detail.measured.speedTokPerSec),
                          })}
                        </p>
                        <p style={{ color: "var(--muted)" }}>
                          {fill(P("measuredBasis"), { count: detail.measured.generations })}
                        </p>
                      </>
                    )}
                    {detail.measured.gpuLayers != null &&
                      (detail.measured.gpuLayers === 0 ? (
                        <p>{P("measuredAccelCpu")}</p>
                      ) : (
                        <p>
                          {fill(P("measuredAccelGpu"), { layers: detail.measured.gpuLayers })}
                        </p>
                      ))}
                    {detail.provenContextSize != null &&
                      detail.provenContextSize !== detail.measured.contextSize && (
                        <p>
                          {fill(P("measuredProvenContext"), { ctx: detail.provenContextSize })}
                        </p>
                      )}
                  </>
                )}
              </>
            )}
            {hasFileOnDisk(detail) && deleteBlock(detail)}
          </div>
        )}
      </div>

      {loadError && (
        <div className="card">
          <p>
            <strong>{P("loadErrorTitle")}</strong>
          </p>
          <p>{P("loadErrorBody")}</p>
          <p>{loadError.note}</p>
          {loadError.message && (
            <details>
              <summary>{P("detailTitle")}</summary>
              <p className="mono-box">{loadError.message}</p>
            </details>
          )}
          <div className="confirm-actions">
            <button className="btn" onClick={() => void load(loadError.id, false)}>
              {P("loadErrorRetry")}
            </button>
            <button className="btn" onClick={() => void load(loadError.id, true)}>
              {P("loadErrorRetryLess")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * #118-B · La casa Evaluation (cola de adopciones de la casa): el
 * banco de velocidad sobre el modelo residente y las
 * perillas de constructor en sus cuatro grupos. La vista
 * no guarda ajustes en su estado: cada perilla se pinta
 * desde la foto del bootstrap y escribe por el canal de
 * ajustes de siempre, con su refresco. Las perillas que
 * ya tienen casa (el tope y el prompt en Tono, las de
 * memoria en su sección, la telemetría en el gestor y el
 * registro en su tarjeta) son puertas a esa casa, nunca
 * una segunda casa. Con un turno en vuelo, las perillas
 * se bloquean con la razón visible y el banco no
 * arranca: la forma de PC de la exclusión mutua.
 */
function EvaluationView({
  boot,
  refresh,
  sending,
  residentModel,
  installedModels,
  onBack,
  openSettings,
  setSection,
  onBenchRunningChange,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  sending: boolean;
  residentModel: ModelInfo | null;
  installedModels: ModelInfo[];
  onBack: () => void;
  openSettings: (tab: string) => void;
  setSection: (section: Section) => void;
  onBenchRunningChange: (v: boolean) => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [benchBusy, setBenchBusy] = useState(false);
  const [benchResult, setBenchResult] = useState<{
    runs: { tokPerSec: number; completionTokens: number }[];
    failures: number;
    mean: number | null;
    min: number | null;
    max: number | null;
    modelId: string;
    loadMs: number;
    alreadyLoaded: boolean;
  } | null>(null);
  const [benchFailed, setBenchFailed] = useState(false);
  const locked = sending;
  const rate = (n: number) =>
    n.toLocaleString(boot.prefs.lang === "en" ? "en-US" : boot.prefs.lang === "pt" ? "pt-BR" : "es-ES", {
      maximumFractionDigits: 1,
    });
  const runBench = async () => {
    // E-3 (curas de la auditoría de #118-B): la reentrada
    // no hace nada — ni invoca, ni pinta fallo, ni toca
    // las banderas: la primera corrida sigue siendo la
    // dueña del estado hasta que asienta.
    if (benchBusy) return;
    setBenchBusy(true);
    setBenchFailed(false);
    onBenchRunningChange(true);
    try {
      const r = await window.nido.speedBench();
      if (r.ok && r.result) setBenchResult(r.result);
      else setBenchFailed(true);
    } catch {
      setBenchFailed(true);
    } finally {
      setBenchBusy(false);
      onBenchRunningChange(false);
    }
  };
  const roles: { id: string; label: string }[] = [
    { id: "fast", label: "evalRoleFast" },
    { id: "general", label: "evalRoleGeneral" },
    { id: "reasoning", label: "evalRoleReasoning" },
    { id: "verifier", label: "evalRoleVerifier" },
    { id: "embedding", label: "evalRoleEmbedding" },
  ];
  const assignments = boot.modelRoleAssignments ?? {};
  return (
    <>
      <div className="card">
        <h3>{P("evalTitle")}</h3>
        <button className="btn" disabled={benchBusy} onClick={onBack}>
          {P("evalBack")}
        </button>
        {locked && <p style={{ color: "var(--muted)" }}>{P("evalLockedReason")}</p>}
      </div>

      <div className="card">
        <h3>{P("evalBenchTitle")}</h3>
        <p>{P("evalBenchBody")}</p>
        {residentModel ? (
          <>
            <div className="row-line">
              <span>{residentModel.label}</span>
              <span style={{ display: "flex", gap: 6 }}>
                <button className="btn primary" disabled={locked || benchBusy} onClick={() => void runBench()}>
                  {benchBusy ? P("evalBenchRunning") : P("evalBenchRun")}
                </button>
                {benchBusy && (
                  <button className="btn" onClick={() => void window.nido.speedBenchStop()}>
                    {P("evalBenchStop")}
                  </button>
                )}
              </span>
            </div>
            {benchResult && (
              <div>
                <div className="row-line">
                  <span>{P("evalBenchMean")}</span>
                  <span>{benchResult.mean !== null ? `${rate(benchResult.mean)} tok/s` : P("evalBenchNoMeasure")}</span>
                </div>
                {benchResult.mean !== null && (
                  <>
                    <div className="row-line">
                      <span>{P("evalBenchMin")}</span>
                      <span>{`${rate(benchResult.min ?? 0)} tok/s`}</span>
                    </div>
                    <div className="row-line">
                      <span>{P("evalBenchMax")}</span>
                      <span>{`${rate(benchResult.max ?? 0)} tok/s`}</span>
                    </div>
                    <div className="row-line">
                      <span>{P("evalBenchLoad")}</span>
                      <span>
                        {benchResult.alreadyLoaded
                          ? P("evalBenchLoadAlready")
                          : `${Math.round(benchResult.loadMs / 100) / 10} s`}
                      </span>
                    </div>
                  </>
                )}
                {benchResult.failures > 0 && (
                  <p style={{ color: "var(--muted)" }}>
                    {fill(P("evalBenchFailures"), { count: benchResult.failures })}
                  </p>
                )}
              </div>
            )}
            {benchFailed && <p style={{ color: "var(--muted)" }}>{P("evalBenchFailed")}</p>}
          </>
        ) : (
          <p>{P("evalBenchNoModel")}</p>
        )}
      </div>

      <div className="card">
        <h3>{P("evalGroupMotor")}</h3>
        <div className="row-line">
          <span>{P("evalPresetLabel")}</span>
          <span style={{ display: "flex", gap: 6 }}>
            {(["simple", "balanced", "research", "custom"] as const).map((preset) => (
              <button
                key={preset}
                className={`chip-toggle${(boot.routingPreset ?? "balanced") === preset ? " on" : ""}`}
                aria-pressed={(boot.routingPreset ?? "balanced") === preset}
                disabled={locked}
                onClick={() =>
                  void window.nido.settingsSet({ routingPreset: preset }).then(() => refresh())
                }
              >
                {P(`evalPreset_${preset}`)}
              </button>
            ))}
          </span>
        </div>
        <div className="row-line">
          <span>{P("evalRolesLabel")}</span>
        </div>
        {roles.map((role) => (
          <label key={role.id} className="row-line">
            <span>{P(role.label)}</span>
            <select
              value={assignments[role.id] ?? ""}
              disabled={locked}
              onChange={(e) => {
                const next = { ...assignments };
                if (e.target.value) next[role.id] = e.target.value;
                else delete next[role.id];
                void window.nido
                  .settingsSet({ modelRoleAssignments: next })
                  .then(() => refresh());
              }}
            >
              <option value="">{P("evalRoleAuto")}</option>
              {installedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="row-line">
          <span>{P("evalAdaptiveLabel")}</span>
          <input
            type="checkbox"
            checked={boot.adaptiveRoutingEnabled ?? false}
            disabled={locked}
            onChange={(e) =>
              void window.nido
                .settingsSet({ adaptiveRoutingEnabled: e.target.checked })
                .then(() => refresh())
            }
          />
        </label>
        <p style={{ color: "var(--muted)", fontSize: "0.85em" }}>{P("evalAdaptiveEffect")}</p>
      </div>

      <div className="card">
        <h3>{P("evalGroupAnswer")}</h3>
        <label className="row-line">
          <span>{P("evalResearchLabel")}</span>
          <input
            type="checkbox"
            checked={boot.deepResearchMode ?? false}
            disabled={locked}
            onChange={(e) =>
              void window.nido
                .settingsSet({ deepResearchMode: e.target.checked })
                .then(() => refresh())
            }
          />
        </label>
        <div className="row-line">
          <span>{P("evalDoorToneNote")}</span>
          <button className="btn" onClick={() => openSettings("tone")}>
            {P("evalDoorOpen")}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>{P("evalGroupMemory")}</h3>
        <div className="row-line">
          <span>{P("evalDoorMemoryNote")}</span>
          <button className="btn" onClick={() => setSection("memory")}>
            {P("evalDoorOpen")}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>{P("evalGroupDiag")}</h3>
        <div className="row-line">
          <span>{P("evalDoorTelemetryNote")}</span>
          <button className="btn" onClick={onBack}>
            {P("evalDoorOpen")}
          </button>
        </div>
        <div className="row-line">
          <span>{P("evalDoorActionLogNote")}</span>
          <button className="btn" onClick={() => openSettings("tone")}>
            {P("evalDoorOpen")}
          </button>
        </div>
      </div>
    </>
  );
}

function AboutTab({ boot, goLibrary }: { boot: Boot; goLibrary: () => void }) {
  const s = boot.strings as Strings;
  const A = (k: string) => lookup(s, "aboutScreen", k);
  const P = (k: string) => lookup(s, "pcSurface", k);
  const about = boot.about;
  // UI B · UI-5: el hecho cumplido (el copiado) avisa
  // por el toast de la raíz, con el texto de la tarjeta
  // que copió; la tarjeta ya no pinta nota propia.
  const notify = useContext(ToastContext);
  const copy = async (text: string, mark: string) => {
    await window.nido.copyText(text);
    if (mark === "report") notify(A("reportCopied"));
    else notify(A("developmentCopied"));
  };
  // T-UI-C (S-2): el botón de actualizaciones llama la
  // función ya expuesta por el preload y enseña su
  // resultado. §10.9 (cargo 4) completa la pintura con
  // los estados que la carcasa sí cobra (shell.ts):
  // «checked» trae su versión y se nombra con ella;
  // «check-failed» y la caída del canal pintan su
  // clave de fallo; sin fuente se sigue diciendo en
  // llano, como se midió en el paquete real.
  // F-13 (auditoría de Claude a PC): el botón solo se
  // pinta si hay fuente configurada. En el instalado sin
  // app-update.yml su única salida era la nota de «sin
  // fuente», y el rótulo prometía lo que esa salida
  // negaba; sin fuente (o mientras la pregunta no se ha
  // respondido, o si el canal cae: ninguna promesa se
  // pinta sin la fuente probada) la tarjeta deja la
  // línea fija de comprobación manual. La pregunta va
  // por su canal de solo lectura: no lanza comprobación
  // alguna ni cuenta como petición.
  const [updateSource, setUpdateSource] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    window.nido
      .updateSourceConfigured()
      .then((r) => {
        if (live) setUpdateSource(r?.configured === true);
      })
      .catch(() => {
        if (live) setUpdateSource(false);
      });
    return () => {
      live = false;
    };
  }, []);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const checkUpdates = async () => {
    const r = (await window.nido.checkForUpdates().catch(() => null)) as {
      state?: string;
      version?: string | null;
    } | null;
    if (r?.state === "no-update-source") setUpdateNote(P("updatesNoSource"));
    else if (r?.state === "update-available" && r.version)
      setUpdateNote(fill(P("updatesAvailable"), { version: r.version }));
    else if (r?.state === "checked" && r.version)
      setUpdateNote(fill(P("updatesChecked"), { version: r.version }));
    else setUpdateNote(P("updatesCheckFailed"));
  };
  return (
    <>
      <div className="card" style={{ alignItems: "center", textAlign: "center" }} data-search-anchor="pc:about">
        <img src="/mascot-nido.png" alt="" width={120} height={120} />
        <h2>NIDO</h2>
        <p>{A("heroSubtitle")}</p>
        <span className="source-chip">
          {fill(A("versionBadge"), { version: about.version, build: about.build })}
        </span>
        {updateSource === true ? (
          <>
            <div className="confirm-actions">
              <button className="btn" onClick={() => void checkUpdates()}>
                {P("updatesCheck")}
              </button>
            </div>
            {updateNote && <p>{updateNote}</p>}
          </>
        ) : (
          <p>{P("updatesManualLine")}</p>
        )}
      </div>
      <div className="card" data-search-anchor="aboutScreen licenses pc:licensesOpenNote">
        <h3>{A("repoTitle")}</h3>
        <p>{A("repoBody")}</p>
        <p>{about.copyrightLine}</p>
        <button className="mono-box" onClick={() => void window.nido.openExternal(about.repoOpenUrl)}>
          {about.repoUrl}
        </button>
        <h3>{A("licensesTitle")}</h3>
        <p>{A("licensesBody")}</p>
        {/* E14: la atribución ODbL de la familia de lugares,
            presente y legible en el Acerca de (el tercer sitio
            del sello de la capa). */}
        <p>{lookup(s, "licenses", "placesBody")}</p>
        <p style={{ color: "var(--muted)" }}>{P("licensesOpenNote")}</p>
        {/* E8 (paso 9, §9): el trato honesto de los avisos en
            un PC, también en el Acerca de. */}
        <h3>{A("noticesTitle")}</h3>
        <p>{A("noticesBody")}</p>
      </div>
      <div className="card">
        <h3>{A("developmentTitle")}</h3>
        <p>{A("developmentBody")}</p>
        <span className="section-label">{A("developmentSolanaLabel")}</span>
        <button className="mono-box" onClick={() => void copy(about.solanaAddress, "sol")}>
          {about.solanaAddress}
        </button>
        <span className="section-label">{A("developmentBaseLabel")}</span>
        <button className="mono-box" onClick={() => void copy(about.baseAddress, "base")}>
          {about.baseAddress}
        </button>
        <div className="confirm-actions">
          <button className="btn" onClick={() => void copy(about.solanaAddress, "sol")}>
            {A("developmentCopy")} · Solana
          </button>
          <button className="btn" onClick={() => void copy(about.baseAddress, "base")}>
            {A("developmentCopy")} · Base
          </button>
        </div>
      </div>
      <div className="card">
        <p>{about.salvoraNote}</p>
      </div>
      <div className="card">
        <h3>{A("reportTitle")}</h3>
        <p>{A("reportBody")}</p>
        <pre className="mono-box" style={{ whiteSpace: "pre-wrap" }}>
          {about.report}
        </pre>
        <div className="confirm-actions">
          <button className="btn" onClick={() => void copy(about.report, "report")}>
            {A("reportCopy")}
          </button>
          <button className="btn" onClick={() => void window.nido.openExternal(about.reportOpenUrl)}>
            {A("reportOpen")}
          </button>
        </div>
      </div>
      <div className="card">
        <h3>{A("mobileTitle")}</h3>
        <p>{A("mobileBody")}</p>
        {about.mobileCardUrl && (
          <button className="btn" onClick={() => void window.nido.openExternal(about.mobileCardUrl as string)}>
            {A("mobileOpen")}
          </button>
        )}
      </div>
      <button className="btn" onClick={goLibrary}>
        {A("guideLink")}
      </button>
    </>
  );
}

// ---------------------------------------------------------------------
// P-7 · La paleta
// ---------------------------------------------------------------------

function Palette({
  boot,
  close,
  go,
  openSettings,
  runAction,
  openGuide,
  openPack,
}: {
  boot: Boot;
  close: () => void;
  go: (sec: Section, convId?: string) => void;
  openSettings: (tab: string) => void;
  runAction: (id: string) => void;
  openGuide: (lessonId: string) => void;
  openPack: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // T-UI-B (UI-8): la hoja contiene y devuelve el
  // foco. Al montar se guarda quien lo tenía y al
  // desmontar (Esc, clic fuera o ejecución: todo
  // cierre desmonta la hoja) se le devuelve; mientras
  // vive, el tabulador circula dentro de ella.
  const paletteRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      opener?.focus();
    };
  }, []);
  const onPaletteKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Tab") {
      const focusables = paletteRef.current?.querySelectorAll<HTMLElement>("input, button");
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  // E11 (paleta M-2): el índice se compone en la pieza
  // (paleta.ts) desde las mismas fuentes de las demás
  // superficies: las acciones salen de la hoja de atajos
  // (con su pista en la posición vigente), las secciones
  // de la barra real, las pestañas sin gemela de sección
  // (con la de voz, que la semilla no listaba), las
  // lecciones del árbol de la guía y los paquetes de la
  // biblioteca. La búsqueda es la léxica de la pieza.
  const tabNames: Record<string, string> = {
    security: P("security"),
    tone: lookup(s, "personalitySettings", "title"),
    models: P("models"),
    knowledge: P("packsTab"),
    appearance: P("appearance"),
    language: P("language"),
    voice: lookup(s, "voiceSettings", "title"),
    memory: P("navMemory"),
    notices: lookup(s, "noticesSettings", "title"),
    about: P("about"),
  };
  const guideTree = (s as Record<string, unknown>).guide as GuideTree | undefined;
  const bootLibrary = (
    boot as Boot & {
      library?: { packs: { id: string; name: string; outdated: boolean }[]; factCount: number };
    }
  ).library;
  const composed = composePaletteItems({
    sections: NAV.map((n) => ({ id: n.id, label: P(n.key), icon: n.icon })),
    conversations: boot.conversations.map((c) => ({
      id: c.id,
      title: c.title || P("untitledChat"),
    })),
    settingsTabs: SETTINGS_TABS.map((t) => ({ id: t, label: tabNames[t] ?? t })),
    actions: shortcutSheetRows(boot.sendOnEnter ?? true)
      .filter((r) => r.inPalette)
      .map((r) => ({ id: r.id, label: P(r.labelKey), hint: r.keys })),
    lessons: (guideTree?.modules ?? []).flatMap((m) =>
      m.lessons.map((l) => ({ id: l.id, title: l.title })),
    ),
    packs: bootLibrary
      ? bootLibrary.packs.map((p) => ({ id: p.id, name: p.name }))
      : PACK_CATALOG.map((p) => ({ id: p.id, name: p.label })),
    vaultUnlocked: boot.vault.unlocked,
  });
  const found = searchPaletteItems(composed, query);
  const iconFor = (it: PaletteItem): string => {
    switch (it.cls) {
      case "section":
        return NAV.find((n) => n.id === it.target)?.icon ?? "menu";
      case "conversation":
        return "chat";
      case "settings":
        return "settings";
      case "guide":
        return "ideas";
      case "pack":
        return "knowledge";
      default:
        return "compass";
    }
  };
  const items = found.map((it) => ({
    key: it.key,
    label: it.label,
    hint: it.hint,
    icon: iconFor(it),
    run: () => {
      switch (it.cls) {
        case "action":
          runAction(it.target);
          close();
          break;
        case "section":
          go(it.target as Section);
          break;
        case "conversation":
          go("chat", it.target);
          break;
        case "settings":
          openSettings(it.target);
          close();
          break;
        case "guide":
          openGuide(it.target);
          break;
        case "pack":
          openPack();
          break;
      }
    },
  }));
  const idx = Math.min(active, Math.max(0, items.length - 1));
  return (
    <div className="palette-veil" onClick={close}>
      <div
        className="palette"
        ref={paletteRef}
        role="dialog"
        aria-modal="true"
        aria-label={P("palettePlaceholder")}
        onKeyDown={onPaletteKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          aria-label={P("palettePlaceholder")}
          placeholder={P("palettePlaceholder")}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            else if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(idx + 1, items.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(idx - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); items[idx]?.run(); }
          }}
        />
        {items.map((it, i) => (
          <button key={it.key} className={"palette-item" + (i === idx ? " active" : "")} onMouseEnter={() => setActive(i)} onClick={it.run}>
            <Icon name={it.icon} size={20} /> {it.label}
            {it.hint && <span className="palette-hint">{it.hint}</span>}
          </button>
        ))}
        {items.length === 0 && <p style={{ color: "var(--muted)" }}>{P("paletteEmpty")}</p>}
        {/* T-UI-B (C-10): el botón de ir a escribir se
            pinta siempre. Su antigua puerta (la prop
            que lo escondía tras un modelo instalado, un
            residente o alguna conversación) era un
            resto de la puerta cerrada; desde PV-puerta
            el chat y su composer existen siempre y
            escribir no exige ninguno de esos hechos. */}
        <button
          className="btn"
          onClick={() => {
            go("chat");
            setTimeout(() => {
              document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
            }, 50);
          }}
        >
          {P("goToWrite")}
        </button>
      </div>
    </div>
  );
}
