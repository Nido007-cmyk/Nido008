/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Servicios de producción del proceso principal (tanda 14, actos 5
 * y 6): la puerta de la bóveda con el registro §8.9, el turno
 * entero sobre el pipeline, las conversaciones selladas, los
 * modelos, los ajustes y los datos del Acerca de. La superficie
 * (el renderizador) no toca el núcleo: pide por estos canales
 * nombrados y el proceso principal valida al emisor como la
 * carcasa valida el suyo (ventana de la casa + URL de la app).
 *
 * §8.9 (condición de cierre): al tener éxito el desbloqueo de la
 * bóveda se registran, con la DEK de la sesión, el proveedor de la
 * base de conocimiento, el proveedor del almacén de la app y su
 * directorio; al bloquear se retiran y se cierran los handles que
 * los consumen (D-8), para que ningún turno lea por un handle
 * muerto en silencio.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, copyFile, mkdir, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import { freemem, hostname, release as osRelease, totalmem, type as osType } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from "electron";
import { isAppUrl } from "./shell.ts";
import {
  dispatchTextsFromStrings,
  noticeAgendaCustody,
  noticeVaultUnlocked,
  startNoticeRuntime,
} from "./noticeRuntime.ts";
import {
  applyAutostart,
  applyResidentSetting,
  autostartEnabledNow,
  installNoticeShell,
  osNotificationsSupported,
  refreshTrayMenu,
  trayTextsFromStrings,
} from "./noticeShell.ts";
import { osNotificationSinkRegistered } from "../../src/notify/notifications.js";
import { licenseInfo, LLAMA_ATTRIBUTION } from "../../src/legal/licenses.js";
import { pokeTaskRuntime, startTaskRuntime, taskRunStringsFromStrings } from "./taskRuntime.ts";
import { voiceHostFactory, VoiceProcessManager } from "./voiceProcess.ts";

import {
  CUSTODY_LADDER,
  initializeVault,
  MIN_PASSWORD_CHARS,
  PasswordCustodyProvider,
  readVaultBlob,
  unlockVaultWith,
  vaultBlobPath,
  VaultBlobError,
  type CustodyLevel,
} from "../../src/security/keyVault.js";
import {
  knowledgePacks,
  listPackGuides,
  readPackGuide,
  type PackGuideEntry,
} from "../../src/rag/packs.js";
import { packsDataPath, setPacksDataDir } from "../../src/models/dataDir.js";
import { VaultLockedError, VaultSession } from "../../src/security/vaultSession.js";
import { seal, setAppStoreDekProvider, setAppStoreDir, unseal } from "../../src/security/appStore.js";
import { renameDurable, writeFileDurable } from "../../src/security/durableFs.js";
import {
  deleteCustomCollection,
  deleteIncompleteCollections,
  listCustomCollections,
  resetDatabase,
  setCustomCollectionActive,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
} from "../../src/rag/db.js";
import { sourcePanelData } from "../../src/services/sourcePanel.js";
import {
  DocImportError,
  exportCollection,
  importDocuments,
  readTextFileCapped,
  setCollectionShareHandler,
  setImportCacheDirProvider,
  sweepOrphanedCollectionExports,
  type DocImportErrorCode,
  type ImportWarningReason,
  type PickedDocumentFile,
} from "../../src/services/documentImporter.js";
import { listLibraryCollections } from "../../src/services/libraryDocs.js";
import { setOcrDataDir } from "../../src/services/ocrEngine.js";
import { extractPdfPages } from "../../src/services/pdfText.js";
import { isOcrAvailable, recognizeImageText, type OcrLang } from "../../src/services/ocr.js";
import { MAX_IMPORT_PDF_PAGES } from "../../src/services/attachmentPolicy.js";
import { migrateNumericFontScale } from "../../src/desktop/zoom.js";
import {
  extractLinkFromArgv,
  parseLink,
  resolveLink,
  type LinkResolution,
} from "../../src/desktop/enlaces.js";
import {
  composePressDocument,
  type PressFace,
  type PressLang,
  type PressMessage,
} from "../../src/desktop/prensa.js";
import { lessons as GUIDE_LESSONS } from "../../src/guide/catalog.js";
import {
  openSecureDatabase,
  type SecureDb,
} from "../../src/security/secureDatabase.js";
import {
  conversationIndexCounts,
  dropConversationFromIndex,
  indexConversationMessages,
  searchConversationIndex,
} from "../../src/services/conversationSearch.js";
import { editAnswerText } from "../../src/services/answerEdit.js";
import {
  provenanceForStorage,
  validateSentenceProvenance,
} from "../../src/services/conversationProvenance.js";
import {
  buildAnswerReportMailto,
  markAnswerReported,
  questionBefore,
} from "../../src/services/answerReport.js";
import type { SentenceProvenance } from "../../src/rag/provenance.js";
import {
  exportVaultBackup,
  inspectVaultBackup,
  previewRestoreOrphans,
  recoverVaultWithBackup,
  restoreVaultBackup,
  rotateVaultKeys,
} from "../../src/security/backupCaller.js";
import {
  exportPortableMemory,
  importPortableMemory,
  previewPortableMemoryImport,
} from "../../src/security/memoryExportCaller.js";
import { MemoryImportError } from "../../src/security/memoryExport.js";
import {
  BackupError,
  BackupTooNewError,
  readBackupContainer,
  unwrapBackupKey,
  type BackupManifest,
} from "../../src/security/backup.js";
import { wipeAllState, wipeInterrupted } from "../../src/security/vaultWipe.js";
import { closeDatabase } from "../../src/security/databaseManager.js";
import { recoverPendingRotation } from "../../src/security/keyRotation.js";
import { recoverPendingRestore } from "../../src/security/backup.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../../src/rag/embed.js";
import { activeEmbeddingModel } from "../../src/rag/embeddingSwitch.js";
import { reembedMissing } from "../../src/rag/reembed.js";
import { llamaEngine, setLlamaModelsDir } from "../../src/inference/LlamaEngine.js";
import {
  listModelLoadMeasurements,
  modelSpeedSummaries,
  recordModelLoadMeasurement,
  type ModelSpeedSummary,
} from "../../src/inference/telemetry.js";
import { wireProductionEngines } from "../../src/inference/agentEngine.js";
import { buildToolHandlers } from "../../src/agent/tools/handlers.js";
import {
  deleteFact,
  deleteNote,
  deletePerson,
  deleteReminder,
  getFacts,
  getPeople,
  listNotes,
  listReminders,
} from "../../src/agent/memory/memoryStore.js";
import { startActionLogPersistence } from "../../src/agent/actionLogStore.js";
import { beginUserTurn, reminderWhen, resetConversationState } from "../../src/agent/loop/toolRouter.js";
import {
  buildPolicyConfirmText,
  planTurn,
  productionTurnDeps,
  runTurn,
  type TurnInput,
  type TurnResult,
} from "../../src/turn/turnPipeline.js";
import type { PolicyDecision } from "../../src/agent/policy/policyEngine.js";
import type { ResearchStyle } from "../../src/services/orchestrator.js";
import {
  deleteResearchSession,
  getResearchSession,
  listResearchSessions,
  saveResearchSessionStage,
} from "../../src/services/researchSessions.js";
import {
  currentRateForEstimate,
  estimatePlanCost,
  planCoverage,
  type ResearchPlan,
} from "../../src/services/researchPlan.js";
import { researchBudget, type ResearchBudget } from "../../src/services/researchBudgets.js";
import {
  deleteResearchReport,
  getResearchReport,
  saveResearchReport,
} from "../../src/services/researchReports.js";
import { decideContextNote } from "../../src/turn/contextNote.js";
import { loadAllPackFacts } from "../../src/rag/packs.js";
import {
  crisisCard,
  emergencyCard,
  emergencyRegions,
  type FactLang,
} from "../../src/rag/packFacts.js";

import { summarizeConversation } from "../../src/services/summarize.js";
import { ModelManager, ModelDeleteRefusal } from "./modelManager.ts";
import { runProductionSpeedBench } from "./speedBenchService.ts";
import { DownloadPaused, downloadAsset } from "./core/download.ts";
import { ASSET_CATALOG, SURFACE_VOICE_ASSET_IDS } from "./core/assetCatalog.ts";
import { censusAssets } from "./core/library.ts";
import type { ModelCard } from "../../src/core/modelCards.js";
import { DESKTOP_CATALOG, defaultModelForBudget } from "../../src/core/catalog.js";
import {
  availableBudgetBytes,
  planDesktopContext,
  redSourceForPlan,
  type MachineSnapshot,
} from "../../src/core/ram.js";
import { canonicalBudgetBytes } from "../../src/core/machine.js";
import { DEFAULT_SYSTEM_PROMPT } from "../../src/core/engine.js";

import {
  lockedEmergencyTable,
  unknownCountryText,
  EMERGENCY_NUMBERS,
} from "../../src/agent/loop/safetyAnswers.js";
import {
  DEFAULT_MAX_TOKENS,
  DEFAULT_MEMORY_SETTINGS,
  deviceRegion,
  getCustomSystemPrompt,
  getDisabledToolNames,
  getDeepResearchMode,
  getEmergencyRegion,
  getGuideVisited,
  getHidePromptIdeas,
  getMaxTokens,
  getPersonalityId,
  getMemorySettings,
  getRoutingPreset,
  getModelRoleAssignments,
  getAdaptiveRoutingEnabled,
  getNoticesResident,
  getNoticesShowText,
  getFontScale,
  getReadAloudEnabled,
  getSendOnEnter,
  getVoiceInputEnabled,
  getVoiceSystemReserveEnabled,
  markGuideVisited,
  takeSettingsRecoveryNotice,
  clearActiveModelId,
  setActiveModelId,
  setCustomSystemPrompt,
  setDeepResearchMode,
  setDisabledToolNames,
  setEmergencyRegion,
  setHidePromptIdeas,
  setLanguageId,
  setMaxTokens,
  setMemorySettings,
  setNoticesAutostart,
  setNoticesResident,
  setNoticesShowText,
  setPersonalityId,
  setRoutingPreset,
  setModelRoleAssignment,
  setAdaptiveRoutingEnabled,
  setFontScale,
  setReadAloudEnabled,
  setSendOnEnter,
  setVoiceInputEnabled,
  setVoiceSystemReserveEnabled,
} from "../../src/models/settings.js";
import {
  getDisabledTools,
  getToolPermissionsState,
  getToolPermissionsUnreadableKind,
  markToolPermissionsPending,
  markToolPermissionsUnreadable,
  setDisabledTools,
} from "../../src/agent/tools/toolPermissions.js";
import { loadDisabledToolsWithDiagnostic } from "../../src/services/toolPermissionsLoad.js";
import { PERSONALITIES } from "../../src/constants/personalities.js";
import en from "../../src/i18n/locales/en.json" with { type: "json" };
import es from "../../src/i18n/locales/es.json" with { type: "json" };
import pt from "../../src/i18n/locales/pt.json" with { type: "json" };
import { defaultLangForLocale } from "../../src/i18n/defaultLang.js";
import { BASE_ADDRESS, MOBILE_CARD_URL, SALVORA_NOTE, SOLANA_ADDRESS, modelDescription, type SupportLang } from "../../src/content/support.js";
import { PACK_CATALOG } from "../../src/models/packCatalog.js";
import { PACK_ORIGIN_LABEL } from "../../src/models/packImport.js";
import {
  derivePackSectionRows,
  importPackRow,
  installPackRow,
  packSectionNote,
  removePackRow,
} from "../../src/services/packSection.js";
import {
  pauseAllPackDownloads,
  resumeAllPackDownloads,
} from "../../src/services/packDownloader.js";
import { composeProblemReport } from "../../src/content/problemReport.js";

// ---------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------

type Lang = "es" | "en" | "pt";

interface Prefs {
  theme: "daylight" | "night";
  lang: Lang;
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  /** T-UI-B (UI-6): el ancho del panel de fuentes, recordado entre sesiones por este mismo canal, con su grampa sellada 320–480 y 360 por defecto. */
  sourcesPanelWidth: number;
  /** Press: la cara del documento (serif, sans o mono), recordada por la app entre sesiones; vive en el menú de exportar, no en Ajustes, porque es una decisión del documento. Se valida contra el trío con caída al defecto serif. */
  pressFace: PressFace;
  /** E11 (O-1·E11): la rotación pedida y confirmada, a ejecutar en el próximo desbloqueo antes de abrir ninguna base. */
  pendingRotation?: boolean;
  /**
   * Cargo 4 · P-B1/P-B2: el desenlace de la última cirugía
   * de bóveda que falló tras el desmontaje (restaurar o
   * borrar todo). Las notas de las tarjetas viven en el
   * renderizador y el desmontaje se lo lleva, así que el
   * desenlace se asienta aquí, en las prefs (fuera de la
   * bóveda), y la foto del arranque lo sirve una vez,
   * consumiéndolo, como el de la rotación. Solo viaja la
   * razón nombrada y los nombres, nunca el mensaje crudo
   * (la delimitación con H-6 del cargo 3).
   */
  surgeryOutcome?: {
    gesture: "restore" | "wipe";
    reason: string;
    names?: string[];
    custodyLevel?: CustodyLevel;
    custodyDropped?: boolean;
  };
  /**
   * H-3: el espejo público de la región de emergencias
   * gobernada. La elección vive sellada con la DEK en
   * `settings.json` y no se puede leer con la bóveda
   * cerrada; lo que se espeja aquí es solo su código ISO
   * de dos letras, el mismo que el locale del sistema ya
   * anuncia, para que la superficie de emergencias
   * bloqueada enseñe el número de la región de la
   * persona sin abrir la bóveda. La fuente de verdad con
   * sesión sigue siendo la elección sellada; el espejo
   * se escribe en el acto de elegirla y se re-sincroniza
   * en cada desbloqueo, y su único lector es la foto
   * bloqueada.
   */
  emergencyRegion?: string;
}

interface StoredTurn {
  role: "user" | "assistant";
  text: string;
  route?: string;
  judgeMode?: string;
  judgeStatus?: string;
  sources?: { title: string; body: string; truncated?: boolean; rawScore?: number }[];
  evidence?: unknown;
  warnings?: string[];
  timedOut?: boolean;
  researchPreempted?: boolean;
  /** E10 (paso 5): el informe de la investigación de este turno. */
  research?: unknown;
  researchReportId?: string;
  stopped?: boolean;
  /** N1: el turno de asistente que asienta un fallo de la
   * generación (texto vacío, la marca en su sitio): el
   * mensaje de la persona queda en la conversación con su
   * error al lado en vez de perderse con la respuesta. */
  failed?: boolean;
  contextNote?: "filling" | "dropping";
  at: string;
  /** Editar respuestas: la marca de la edición a mano
   * de esta respuesta (ISO). La tarjeta (sources y
   * evidence) no se toca al editar: la guarda #119. */
  editedAt?: string;
  /** CM-1 (espejo del móvil): la procedencia por frase de
   * esta respuesta, validada al guardar y al cargar; la
   * superficie pinta su línea al servir la conversación,
   * también tras reabrirla. */
  provenance?: SentenceProvenance[];
  /** La marca de «Reportar» de esta respuesta (ISO): vive
   * dentro del turno, como editedAt; borrar el turno o la
   * conversación la borra con ellos. */
  reportedAt?: string;
}

interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  summary: string | null;
  summarizedTurns: number;
  turns: StoredTurn[];
}

const LOCALES = { es, en, pt } as const;

let session: VaultSession | null = null;
/**
 * El hecho del paso 0 del canal D-1(a): el arranque
 * deshizo el diario de una restauración cortada. La foto
 * lo sirve en la puerta, sin sesión, porque es un hecho
 * del arranque y no de la bóveda: la persona que vuelve
 * olvidada de su contraseña tiene que saber que su
 * bóveda sigue siendo la de antes. Se recalcula en cada
 * instalación de los servicios.
 */
let restoreUndoneAtBoot = false;
let prefs: Prefs = {
  theme: "daylight",
  lang: "en",
  sidebarWidth: 280,
  sidebarCollapsed: false,
  sourcesPanelWidth: 360,
  pressFace: "serif",
};

/**
 * E11 (paso 6, D-3): el número de la escala retirada,
 * capturado tal cual del fichero de prefs al cargarlas
 * (sin grampa: la migración lo cobra entero como el
 * escalón más cercano). Se consume en el primer
 * desbloqueo de la etapa y el fichero queda sin él al
 * reescribirse las prefs, que ya no lo conocen.
 */
let legacyFontScale: number | null = null;
let conversations: Conversation[] = [];
/** La ventana de deshacer del borrado (UI B · UI-5): el
 * tiempo en que una conversación marcada se puede
 * recuperar. Es un valor de UI nuevo, no un umbral
 * sellado; la batería lo acorta por el interior de
 * tests, como la casa exporta sus interiores. */
export const DELETE_UNDO_WINDOW_MS = 8_000;
let deleteUndoWindowMs = DELETE_UNDO_WINDOW_MS;
export function setDeleteUndoWindowMsForTests(ms: number): void {
  deleteUndoWindowMs = ms;
}
/** El pendiente del borrado (UI-5): las conversaciones
 * marcadas para borrar cuando su ventana expire. La
 * conversación NO sale del arreglo (solo se marca): el
 * bootstrap y la búsqueda la excluyen por este
 * conjunto, deshacer es desmarcar, y al expirar el
 * principal ejecuta el borrado de siempre. Si la
 * bóveda se bloquea dentro de la ventana, el pendiente
 * se CANCELA, no se finaliza: guardar sin sesión es un
 * no-op sellado, así que finalizar al bloquear borraría
 * en memoria sin persistir, la peor de las formas. */
const pendingDeletes = new Map<string, ReturnType<typeof setTimeout>>();
let currentAbort: AbortController | null = null;
// #118-B: el banco de velocidad en curso. La exclusión
// mutua con el motor se cobra en las tres puertas: con un
// turno en vuelo el banco no arranca, y con el banco en
// curso la puerta de envío no abre turno. La ronda de
// curas de la auditoría de #118-B (E-1) la cruza entera:
// el banco cobra la carga en curso y las cargas cobran el
// banco en curso, y el borrado del residente también lo
// ve (su guarda vieja solo cobraba el turno).
let benchInFlight = false;
// E-2 (curas de la auditoría de #118-B): el controlador
// de la corrida del banco en curso, para que su puerta
// de parada (nido:speed-bench-stop) lo aborte. Es un
// hueco distinto del currentAbort del turno: el banco
// no comparte el aborto del turno, y eso es lo que hace
// su parada independiente.
let benchAbort: AbortController | null = null;
// Press: la construcción de un PDF en curso. Una sola
// cada vez, como mandaba la reserva: es la serialización
// que escondía el modal retirado en la sala limpia, reconstruida en
// el principal (su colisión del draft.pdf compartido no
// se repite: cada construcción escribe su propio
// borrador y la segunda llamada en vuelo se niega).
let pressBuildInFlight = false;
let lastError: { reason: string; at: string } | null = null;
// El turno en vuelo, para que el bloqueo lo drene antes de
// desmontar la sesión (P-2): el drenaje espera a que el turno
// se asiente, pero su sellado no ocurre en el acto: la DEK ya
// es ceros cuando el drenaje empieza, así que el guardado del
// par muere con VaultLockedError y el par queda retenido en
// el hueco de módulo (retainedPair) para sellarse por la vía
// normal al siguiente desbloqueo.
let inFlightTurn: Promise<unknown> | null = null;
// #116 (adopción de la cola, ciclo de vida): el ámbito del
// seguimiento del enrutador (conversación e idioma del
// último turno servido). Si el envío siguiente cambia de
// ámbito, el seguimiento pendiente se olvida entero
// antes de servirlo: lo pendiente es de su conversación
// y de su turno, no de la siguiente.
let lastRouterScope: string | null = null;
// El hueco de la forma (c) de la pieza del turno perdido al
// bloquear: un solo turno en vuelo existe (la puerta de
// F-UI-10 y la guarda L-4), así que un solo hueco basta, y se
// sobrescribe solo desde la captura del guardado muerto.
// Vive solo en memoria del proceso principal: jamás se
// escribe a disco en claro, y si el proceso muere con la
// bóveda bloqueada, el par retenido muere con él (la pérdida
// vuelve a ser la de antes de la pieza, declarada, no
// escondida).
interface RetainedPair {
  conversationId: string;
  /** Si la conversación nació con este turno: al reaplicarla
   * y no estar en la lista, se recrea con su identidad. */
  bornWithThisTurn: boolean;
  createdAt: string;
  title: string;
  updatedAt: string;
  /** El par empujado, tal cual quedó en memoria. */
  pair: [StoredTurn, StoredTurn];
}
let retainedPair: RetainedPair | null = null;
// El desmontaje del bloqueo es idempotente (P-3): el oyente de
// la sesión y el manejador manual no lo corren dos veces.
let tornDown = true;
// La carga de modelos: una cada vez y con época (P-4). La época
// sube al bloquear; una carga que cruza un bloqueo no asigna su
// modelo al final con la bóveda ya cerrada.
let loadInFlight = false;
let loadEpoch = 0;
// Ronda 14 (H-2): la guarda de vuelo de la familia de
// paquetes (instalar, importar, retirar): los tres actos
// se excluyen entre sí enteros — comparten el `.part` y
// los dos diarios leer-modificar-escribir —, en la forma
// de loadInFlight: una sola bandera de familia, rechazo
// nombrado (pack-busy) y limpieza en finally.
let packActInFlight = false;
// El bloqueo por inactividad que E2 diseñó (P-8): el mecanismo
// es de la sesión; el valor no lo selló ninguna etapa y lo fija
// esta tanda en 10 minutos, declarado en su asiento. Su ajuste
// desde Ajustes es pieza de una superficie posterior.
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
let lastGenRate: number | null = null;
/** E11 (paso 5): la fracción de contexto usada en el último turno medido, la fuente viva de la cifra de contexto del panel. */
let lastContextFraction: number | null = null;
const pendingConfirms = new Map<string, (approved: boolean) => void>();
let confirmSeq = 0;

// Puerta .ics/.vcf: la vista previa de una importación
// retiene el texto leído en un hueco por clase, con su
// testigo de un solo uso, hasta que la persona confirma
// o el hueco se sustituye por otra vista previa de la
// misma clase: el commit guarda exactamente lo que el
// resumen anunció, aunque el fichero cambie entre tanto.
const pendingAgendaImports = new Map<
  "ics" | "vcf",
  { token: string; text: string }
>();
export const ipcRejectedAttempts: { channel: string; at: string }[] = [];

function dirs() {
  const base = app.getPath("userData");
  return {
    base,
    vault: path.join(base, "vault"),
    store: path.join(base, "store"),
    knowledge: path.join(base, "knowledge"),
    models: path.join(base, "models"),
    assets: path.join(base, "assets"),
  };
}

function prefsPath(): string {
  return path.join(app.getPath("userData"), "nido-prefs.json");
}

async function loadPrefs(): Promise<void> {
  let raw: string;
  try {
    raw = await readFile(prefsPath(), "utf8");
  } catch {
    /* primera vez: no hay fichero; manda el idioma del
     * sistema, sembrado en la forma del móvil. No se escribe
     * ningún fichero: la siembra vive en memoria hasta que la
     * persona guarde una preferencia, y si elige otro idioma
     * en Ajustes, el fichero nace con su elección y manda él
     * desde entonces. */
    prefs = { ...prefs, lang: defaultLangForLocale(app.getLocale()) };
    return;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    // E11 (paso 6): la escala numérica se retira de las
    // prefs; su último valor se captura para la migración
    // del primer desbloqueo, y ningún camino lo reescribe.
    const legacy = (parsed as Record<string, unknown>).fontScale;
    legacyFontScale = typeof legacy === "number" ? legacy : null;
    prefs = {
      theme: parsed.theme === "night" ? "night" : "daylight",
      lang:
        parsed.lang === "es" || parsed.lang === "en" || parsed.lang === "pt"
          ? parsed.lang
          : defaultLangForLocale(app.getLocale()),
      pendingRotation: parsed.pendingRotation === true,
      sidebarWidth:
        typeof parsed.sidebarWidth === "number"
          ? Math.min(360, Math.max(240, parsed.sidebarWidth))
          : 280,
      sourcesPanelWidth:
        typeof parsed.sourcesPanelWidth === "number"
          ? Math.min(480, Math.max(320, parsed.sourcesPanelWidth))
          : 360,
      sidebarCollapsed: parsed.sidebarCollapsed === true,
      pressFace:
        parsed.pressFace === "sans" || parsed.pressFace === "mono"
          ? parsed.pressFace
          : "serif",
      emergencyRegion:
        typeof parsed.emergencyRegion === "string" && /^[A-Z]{2}$/.test(parsed.emergencyRegion)
          ? parsed.emergencyRegion
          : undefined,
      surgeryOutcome:
        parsed.surgeryOutcome &&
        (parsed.surgeryOutcome.gesture === "restore" || parsed.surgeryOutcome.gesture === "wipe") &&
        typeof parsed.surgeryOutcome.reason === "string"
          ? {
              gesture: parsed.surgeryOutcome.gesture,
              reason: parsed.surgeryOutcome.reason,
              ...(Array.isArray(parsed.surgeryOutcome.names)
                ? { names: parsed.surgeryOutcome.names.filter((n): n is string => typeof n === "string") }
                : {}),
              ...(parsed.surgeryOutcome.custodyLevel === "tpm" ||
              parsed.surgeryOutcome.custodyLevel === "dpapi" ||
              parsed.surgeryOutcome.custodyLevel === "contrasena"
                ? { custodyLevel: parsed.surgeryOutcome.custodyLevel }
                : {}),
              ...(typeof parsed.surgeryOutcome.custodyDropped === "boolean"
                ? { custodyDropped: parsed.surgeryOutcome.custodyDropped }
                : {}),
            }
          : undefined,
    };
  } catch {
    // A-5: existe pero no parsea — no es «primera vez». Se pone
    // en cuarentena con su nombre y el hecho queda registrado;
    // los defaults mandan solo sobre la copia viva.
    lastError = { reason: "prefs-corrupt-quarantined", at: new Date().toISOString() };
    try {
      renameDurable(prefsPath(), `${prefsPath()}.corrupt-${Date.now()}`);
    } catch {
      /* la cuarentena no pudo moverse; el registro queda */
    }
  }
}

async function savePrefs(): Promise<void> {
  // A-5: la vía durable también en el fichero propio; con
  // writeFile llano una escritura cortada dejaba las prefs
  // truncadas y la siguiente lectura caía a defaults enteros.
  writeFileDurable(prefsPath(), JSON.stringify(prefs));
}

/**
 * Cargo 4 · P-B1/P-B2: asienta el desenlace de una cirugía
 * fallida tras el desmontaje. El asiento se escribe DESPUÉS
 * de la operación (en el borrado, después de wipeAllState:
 * el fichero de prefs está en su censo y un asiento previo
 * caería con él) y persiste hasta que la foto lo sirva.
 */
async function seatSurgeryOutcome(outcome: {
  gesture: "restore" | "wipe";
  reason: string;
  names?: string[];
  custodyLevel?: CustodyLevel;
  custodyDropped?: boolean;
}): Promise<void> {
  pendingSurgeryOutcome = null;
  prefs = { ...prefs, surgeryOutcome: outcome };
  await savePrefs().catch(() => undefined);
}

/**
 * El piso de memoria del desenlace, para el fallo que NO
 * desmonta nada (el pre-vuelo de restaurar con la
 * contraseña de respaldo mala): su batería dueña cobra el
 * destino byte-idéntico, así que ese asiento no toca el
 * disco; vive en el proceso, como rotationOutcome, y la
 * foto lo sirve una vez si la persona bloquea y reabre
 * antes de leer la nota en vivo.
 */
let pendingSurgeryOutcome: {
  gesture: "restore" | "wipe";
  reason: string;
  names?: string[];
  custodyLevel?: CustodyLevel;
  custodyDropped?: boolean;
} | null = null;

function seatSurgeryOutcomeMemory(outcome: {
  gesture: "restore" | "wipe";
  reason: string;
  names?: string[];
  custodyLevel?: CustodyLevel;
  custodyDropped?: boolean;
}): void {
  pendingSurgeryOutcome = outcome;
}

/**
 * La foto lo sirve una vez: el persistido manda; si no
 * hay, el de memoria. Servirlo lo borra de su piso, el
 * espejo de takeSettingsRecoveryNotice. Sin sesión no
 * se sirve ni se consume.
 */
async function takeSurgeryOutcome(): Promise<{
  gesture: "restore" | "wipe";
  reason: string;
  names?: string[];
  custodyLevel?: CustodyLevel;
  custodyDropped?: boolean;
} | null> {
  const outcome = prefs.surgeryOutcome;
  if (outcome) {
    prefs = { ...prefs, surgeryOutcome: undefined };
    await savePrefs().catch(() => undefined);
    pendingSurgeryOutcome = null;
    return outcome;
  }
  const memory = pendingSurgeryOutcome;
  pendingSurgeryOutcome = null;
  return memory;
}

// El gestor del proceso de voz: nace al primer uso (el estado
// del motor o el primer dictado), nunca al arrancar, porque la
// escucha se carga al pulsar y no antes (E9 paso 1).
let voiceProcessManager: VoiceProcessManager | null = null;
function voiceManager(): VoiceProcessManager {
  if (!voiceProcessManager) {
    voiceProcessManager = new VoiceProcessManager({
      assetsDir: dirs().assets,
      hostFactory: voiceHostFactory(
        path.join(path.dirname(fileURLToPath(import.meta.url)), "voiceHost.js"),
      ),
    });
  }
  return voiceProcessManager;
}

function senderOk(event: Electron.IpcMainInvokeEvent, channel: string): boolean {
  const win = BrowserWindow.fromWebContents(event.sender);
  const ok =
    win != null &&
    !win.isDestroyed() &&
    event.senderFrame != null &&
    isAppUrl(event.senderFrame.url);
  if (!ok) ipcRejectedAttempts.push({ channel, at: new Date().toISOString() });
  return ok;
}

// Los canales que NO rearman el bloqueo por inactividad:
// lecturas y sondeos de la máquina, sin gesto de la persona
// detrás (la regla que sustituye a «toda petición es
// actividad»: actividad es el gesto y la mutación, no el
// sondeo). Sin esta clasificación, la vista de Agenda
// abierta — que sondea cada 30 s — rearmaba el temporizador
// de 10 minutos para siempre y la bóveda nunca se bloqueaba
// en reposo (cura 1 de la caza post-E12, ronda 1). El censo
// es cerrado y lo cobra idleActivityWiring.test.ts: todo
// canal registrado está aquí o en su lista de rearme.
export const QUIET_CHANNELS: ReadonlySet<string> = new Set([
  "nido:bootstrap",
  "nido:link-pending",
  "nido:research-sessions",
  "nido:models-list",
  "nido:memory-settings",
  "nido:guide-visited",
  "nido:packs-list",
  "nido:pack-guides",
  "nido:pack-guide-read",
  "nido:library-data",
  "nido:documents-list",
  "nido:memory-list",
  "nido:agenda-data",
  "nido:tasks-list",
  "nido:action-log-list",
  // D-8: la foto del registro de red es una lectura; su
  // refresco al recuperar el foco no rearma el bloqueo.
  "nido:network-log",
  "nido:voice-engine-state",
  "nido:voice-speak-state",
  "nido:voice-assets",
]);

function handle(
  channel: string,
  fn: (event: Electron.IpcMainInvokeEvent, args: never) => Promise<unknown> | unknown,
): void {
  ipcMain.handle(channel, async (event, args) => {
    if (!senderOk(event, channel)) return { ok: false, reason: "rejected-sender" };
    // La actividad de la persona rearma el temporizador de
    // inactividad (P-8): el gesto y la mutación, no el
    // sondeo de la máquina (QUIET_CHANNELS).
    if (!QUIET_CHANNELS.has(channel)) session?.touch();
    try {
      return await fn(event, args as never);
    } catch (err) {
      lastError = {
        reason: err instanceof Error ? err.message : String(err),
        at: new Date().toISOString(),
      };
      return { ok: false, reason: "error", error: lastError.reason };
    }
  });
}

// ---------------------------------------------------------------------
// La bóveda y el registro §8.9
// ---------------------------------------------------------------------

function vaultExists(): boolean {
  return existsSync(vaultBlobPath(dirs().vault));
}

/** El destino de la última exportación entregada (lo escribe
 * el entregador registrado en onUnlocked; el canal de
 * exportación lo lee para nombrar dónde quedó el fichero). */
let lastExportDest: string | null = null;
function takeLastExportDest(): string | null {
  const dest = lastExportDest;
  lastExportDest = null;
  return dest;
}

async function onUnlocked(sess: VaultSession): Promise<void> {
  session = sess;
  tornDown = false;
  const d = dirs();
  // §8.9: el registro, en la forma probada de las baterías (al
  // abrir, la DEK de la sesión; al cerrar, null).
  setKnowledgeDbDekProvider(() => sess.dek);
  setKnowledgeDbDir(d.knowledge);
  setAppStoreDekProvider(() => sess.dek);
  setAppStoreDir(d.store);
  setLlamaModelsDir(d.models);
  // Los permisos del agente (bloque de cableado, pieza 1): el
  // conjunto en memoria que la compuerta del despachador y el
  // bucle consultan se hidrata de la clave persistida en cada
  // desbloqueo, espejo de App.tsx:321-322 del móvil (allí al
  // arrancar; aquí la silla es el desbloqueo, el camino único
  // de la sesión). Espejo de H-10 del móvil (PR #470 y #474),
  // decisión del dueño: falla cerrado. La carga reintenta una
  // vez y, si la lista no se puede leer (incluida la marca de
  // «sin confirmar» que deja una degradación de ajustes), el
  // estado queda ilegible y TODAS las herramientas cuentan
  // como apagadas en esta sesión: no se sabe cuáles apagó la
  // persona, y encenderlas todas sería saltarse su decisión.
  // Antes este cable volvía con la lista vacía ante cualquier
  // fallo (`.catch(() => [])`): la dirección contraria.
  await loadDisabledToolsWithDiagnostic(
    getDisabledToolNames,
    setDisabledTools,
    markToolPermissionsUnreadable,
  );
  // H-3: la re-sincronía del espejo público de la región
  // de emergencias. Con la sesión viva la elección sellada
  // se puede leer, y el espejo se re-escribe si difiere:
  // es el escritor que mantiene el espejo verdadero tras
  // todo lo que cambia la bóveda por detrás del canal de
  // ajustes (una restauración por el canal D-1(a), una
  // rotación, un borrado y recreación). Si la lectura no
  // da un código, el espejo no se toca: un fallo de
  // lectura no borra un espejo bueno.
  const governedRegion = await getEmergencyRegion().catch(() => null);
  if (governedRegion) await mirrorEmergencyRegion(governedRegion);
  // E11 (paso 6, D-3): la migración de la escala numérica
  // retirada, una sola vez: el número capturado al cargar
  // las prefs se cobra como el escalón más cercano en el
  // almacén, la captura se consume y el fichero de prefs
  // se reescribe sin el número (las prefs ya no lo
  // conocen). Sin número capturado no hay nada que migrar
  // y el almacén manda con su standard por defecto.
  if (legacyFontScale != null) {
    const captured = legacyFontScale;
    legacyFontScale = null;
    await setFontScale(migrateNumericFontScale(captured)).catch(() => undefined);
    await savePrefs().catch(() => undefined);
  }
  // E3.7 (la fijación que la cabecera de dataDir.ts declaraba
  // pendiente de esta etapa): el directorio de paquetes y el de
  // embeddings también se fijan a los datos de la app. Sin estas
  // dos llamadas, los paquetes se resolvían contra el directorio
  // de trabajo del proceso y el e5 se buscaba en «<cwd>/models»:
  // la puerta podía importar sin que el turno leyera jamás lo
  // importado en el sitio de la app.
  setPacksDataDir(path.join(d.store, "packs"));
  setEmbeddingModelsDir(d.models);
  // E6: los datos de idioma del OCR viven bajo los datos de la
  // app, no en el temporal del sistema: son tres ficheros del
  // paquete copiados una vez, y su sitio es el de la app.
  setOcrDataDir(path.join(d.store, "ocr-data"));
  // E6 (paso 8): la caché de exportaciones de colecciones vive
  // bajo los datos de la app (el JSON en claro de una
  // exportación existe solo durante su entrega y se borra al
  // terminar; la barrida de apertura recoge los huérfanos de
  // un cierre a mitad de entrega), y el entregador de la
  // carcasa copia la exportación a las Descargas del usuario:
  // en un PC, entregar es dejar el fichero donde la persona
  // lo espera, no abrir la hoja de compartir del teléfono.
  setImportCacheDirProvider(() => `${path.join(d.store, "import-cache")}${path.sep}`);
  setCollectionShareHandler(async (filePath) => {
    const downloads = app.getPath("downloads");
    const base = path.basename(filePath);
    let dest = path.join(downloads, base);
    for (let i = 2; await stat(dest).catch(() => null); i++) {
      dest = path.join(downloads, base.replace(/\.json$/, `-${i}.json`));
    }
    await copyFile(filePath, dest);
    lastExportDest = dest;
  });
  void sweepOrphanedCollectionExports().catch(() => undefined);
  // Ronda 15 (H-1): el resolvedor de las importaciones
  // muertas, en su silla del desbloqueo — en vuelo olvidado
  // con catch, junto al resto del trabajo diferido. Al
  // desbloquear el conjunto en vuelo está vacío por
  // construcción (vive en memoria y la sesión nace aquí):
  // no lleva exclusión.
  void deleteIncompleteCollections().catch(() => undefined);
  // La barrida de apertura de los temporales en claro
  // (caza ronda 3): recoge, antes de que la sesión nueva
  // escriba nada, lo que el proceso anterior dejó en
  // export-tmp y en paste-tmp.
  void sweepShellTempDirs().catch(() => undefined);
  // Pieza 3 de la carcasa (H-EMB-A): el registro del proveedor de
  // residencia del e5, dentro del bloque del §8.9 y tras el
  // directorio — la carga que el proveedor habilita resuelve el
  // fichero contra ese directorio, y el proveedor resuelve el
  // modelo activo por el mismo resolvedor del conmutador
  // (activeEmbeddingModel), para que el registro y el conmutador
  // nunca nombren dos activos distintos. Sin este registro, la
  // garantía de residencia del pipeline resolvía siempre falso
  // en una sesión nueva y la pata semántica nacía muerta.
  embeddingEngine.setEnsureLoadedProvider(async () => {
    const model = await activeEmbeddingModel().catch(() => null);
    return model ? model.filename : null;
  });
  wireProductionEngines();
  // ARRANQUE-1a (repetición 2 del barrido pre-E12; ESTUDIO-
  // ARRANQUE-PC §4 opción A): el calentamiento del e5 al
  // completar el desbloqueo, en vuelo olvidado. Nunca await:
  // el desbloqueo no espera a la carga, que corre mientras la
  // persona lee su lista de conversaciones, por la misma
  // puerta de siempre (ensureLoaded no lanza: devuelve false
  // ante cualquier fallo, y loadNow verifica el fichero
  // entero). Si el e5 no está descargado o no cabe, la sesión
  // sigue exactamente como antes de esta tanda: degradación
  // a léxico con su aviso, cuya letra curó avisos §D.
  void embeddingEngine.ensureLoaded().catch(() => false);
  // A-1, el cobro del idioma, en su TERCERA FORMA (asentada en
  // TANDA14-ASIENTO): ni cobrar la lectura sellada tras el registro
  // ni retirar la doble escritura; el flujo se invierte y el almacén
  // sellado se sincroniza DESDE el fichero llano (prefs.lang, el que
  // la persona eligió y prefs-set persiste), para que los dos
  // almacenes nunca diverjan (la clase de A-7). La sincronía manda:
  // el importador de documentos lee getLanguageId para fijar el
  // idioma del OCR de cada importación (documentImporter.ts, camino
  // vivo por el canal de importación), así que las prefs se cobran
  // en el almacén ANTES de cualquier importación posible tras el
  // desbloqueo. Si la escritura falla, el hecho queda registrado,
  // no tragado. (Corrección de la cura V3 de la ronda 6: el
  // comentario anterior afirmaba que ningún llamador de producción
  // leía getLanguageId fuera de settings.ts, y era falso.)
  try {
    await setLanguageId(prefs.lang);
  } catch (err) {
    lastError = {
      reason: `language-sync: ${err instanceof Error ? err.message : String(err)}`,
      at: new Date().toISOString(),
    };
  }
  sess.onLock(() => {
    void onLocked();
  });
  await loadConversations();
  // E11 (paso 9): la base del índice se abre con la sesión
  // y su mantenimiento inicial cobra lo ya guardado (una
  // escritura por mensaje la primera vez; después, solo
  // los nuevos al guardar). Si la base no abre, la
  // búsqueda se niega con su razón y el hecho queda aquí.
  try {
    // El mango anterior (de una sesión previa, quizá con
    // la clave anterior a una rotación) se cierra aquí,
    // al renovarlo: nunca conviven dos sobre la misma base.
    try {
      searchDb?.close();
    } catch {
      /* ya cerrado */
    }
    searchDb = openSecureDatabase(path.join(d.store, "nido_search.db"), sess.dek);
    searchCounts = conversationIndexCounts(searchDb);
    maintainSearchIndex();
  } catch (err) {
    searchDb = null;
    console.error(
      `NIDO-BUSCADOR: la base del índice no abrió: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  // La aplicación del hueco (la forma (c) de la pieza del
  // turno perdido al bloquear): si un par quedó retenido por
  // un bloqueo en vuelo, se aplica sobre la lista recargada
  // (la conversación se busca por id; si no está, se recrea
  // con la identidad guardada) y se guarda por la vía normal,
  // con la DEK viva. Idempotente por identidad del par (sus
  // textos y sus marcas de tiempo): si ya estuviera, no se
  // duplica; y desde N1 el par puede venir medio sellado (el
  // empuje previo ya selló el turno de la persona), así que
  // la aplicación también completa el par al que solo le
  // falta el asistente, sin duplicar su primera mitad. Si el guardado de la aplicación falla, el hueco
  // se conserva y el hecho queda en lastError, como la
  // cuarentena de blobs: nunca se pierde en silencio. El
  // registro guarda el hecho, jamás el texto del par.
  if (retainedPair) {
    const slot = retainedPair;
    try {
      let target = conversations.find((c) => c.id === slot.conversationId);
      if (!target) {
        target = {
          id: slot.conversationId,
          title: slot.title,
          createdAt: slot.createdAt,
          updatedAt: slot.updatedAt,
          summary: null,
          summarizedTurns: 0,
          turns: [],
        };
        conversations.unshift(target);
      }
      const alreadyApplied = target.turns.some(
        (t, i) =>
          t.role === "user" &&
          target.turns[i + 1]?.role === "assistant" &&
          t.text === slot.pair[0].text &&
          target.turns[i + 1].text === slot.pair[1].text &&
          t.at === slot.pair[0].at &&
          target.turns[i + 1].at === slot.pair[1].at,
      );
      if (!alreadyApplied) {
        // N1: el empuje previo del turno sella el mensaje
        // de la persona ANTES de generar, así que si la
        // bóveda se bloqueó a mitad de ese turno, el blob
        // ya trae su mitad del par retenido: si el último
        // turno de la conversación ES ese turno, por la
        // misma identidad (texto y marca de tiempo), se
        // empuja solo el asistente que falta; empujar el
        // par entero duplicaría el mensaje. El par es
        // siempre la cola de su conversación: con la
        // bóveda bloqueada ningún otro turno pudo correr
        // entre el asentamiento y este desbloqueo.
        const last = target.turns[target.turns.length - 1];
        const userAlreadySealed =
          last !== undefined &&
          last.role === "user" &&
          last.text === slot.pair[0].text &&
          last.at === slot.pair[0].at;
        if (userAlreadySealed) {
          target.turns.push(slot.pair[1]);
        } else {
          target.turns.push(slot.pair[0], slot.pair[1]);
        }
        target.updatedAt = slot.updatedAt;
      }
      await saveConversations();
      retainedPair = null;
    } catch {
      lastError = {
        reason: "retained-pair-apply-failed",
        at: new Date().toISOString(),
      };
    }
  }
  // E8 (paso 3): con la base ya abierta, el ejecutor reconcilia
  // su agenda y corre la pasada de recuperación: lo que venció
  // con la bóveda bloqueada se presenta ahora, entero.
  void noticeVaultUnlocked();
  // E8 (paso 6): el menú de la bandeja relee su estado tras
  // el desbloqueo (el contador de sin atender ya es real).
  refreshTrayMenu();
  // E8 (paso 8, T-21): lo que venció con la bóveda bloqueada
  // corre una vez tras desbloquear, por la revisión de
  // apertura del disparo de tareas.
  pokeTaskRuntime();
}

async function onLocked(): Promise<void> {
  if (tornDown) return;
  tornDown = true;
  loadEpoch += 1;
  drainPendingConfirms();
  // UI-5: el bloqueo CANCELA el pendiente del borrado,
  // no lo finaliza (guardar sin sesión es un no-op
  // sellado: finalizar aquí borraría en memoria sin
  // persistir). Tras desbloquear, cada conversación
  // marcada está de vuelta.
  clearPendingDeletes();
  currentAbort?.abort();
  // Los permisos del agente: sin sesión, nada cuenta como
  // leído. El móvil no tiene bloqueo de bóveda y PC sí; el
  // estado vuelve a «pending» (conjunto vacío, ninguna lista
  // por válida) y el siguiente desbloqueo rehidrata desde la
  // clave persistida o falla cerrado. Sin sesión ningún turno
  // corre, así que no cambia conducta: deja el estado honesto,
  // el mismo con el que nace el proceso.
  markToolPermissionsPending();
  // La cura del bloqueo a mitad de descarga (la observación de la
  // sonda (b) de la auditoría de ataque de E4): el bloqueo también
  // detiene las transferencias de modelos en vuelo, por el mismo
  // mecanismo de la pausa, para que cada `.part` quede quieto y
  // contado y su tarjeta en pausa. Va aquí, síncrono con el aborto
  // del turno y antes de todo await. El gestor se toca solo si ya
  // nació: abrirlo en pleno bloqueo crearía el directorio y el
  // censo, y sin gestor no hay descarga viva que detener.
  modelManager?.pauseAllDownloads();
  // Ronda 13 (H-3): las otras dos descargas también se
  // detienen al bloquear, en forma de pausa y con la
  // misma disciplina (estado de módulo, sin abrir
  // gestores): las instalaciones de voz en vuelo se
  // abortan por su registro y las de paquetes por la
  // compuerta de su descargador. Cada canal traduce la
  // pausa a su razón locked, y el .part y el temporal
  // quedan quietos y contados para reanudar.
  for (const controller of [...voiceInstallAborts]) {
    try {
      controller.abort();
    } catch {
      /* ya abortado */
    }
  }
  pauseAllPackDownloads();
  // La gemela de la pausa (E9): la sesión de dictado vive
  // y muere con la sesión de bóveda que la autorizó (cura
  // 3 de la caza post-E12, ronda 1). El gestor se toca por
  // su variable anulable, nunca por voiceManager():
  // abrirlo en pleno bloqueo crearía el proceso de voz
  // sin nadie dictando.
  voiceProcessManager?.stopSession();
  // Y la lectura se suelta con la misma disciplina
  // (hallazgo 23 de la ronda 2): Kokoro se libera al
  // bloquear, y la vista detiene su bucle en su oyente de
  // bloqueo, para las dos voces.
  void voiceProcessManager?.releaseSpeech();
  // La barrida de los temporales en claro de la carcasa
  // (caza ronda 3): al bloquear, ningún fichero de
  // export-tmp ni de paste-tmp puede estar vivo (el
  // arrastre exige sesión y gesto; el temporal de pegado
  // solo vive dentro de un turno), y lo que la sesión
  // dejó en claro fuera de la bóveda se recoge aquí, en
  // el bloque síncrono y en vuelo olvidado, como la
  // pausa y las paradas de este mismo bloque.
  void sweepShellTempDirs().catch(() => undefined);
  // P-2 / C-4: el turno en vuelo se drena ANTES de desmontar la
  // sesión: la espera es en el acto; el sellado del par, no.
  // La DEK ya es ceros cuando el drenaje empieza, así que el
  // guardado del turno muere con VaultLockedError y el par
  // queda retenido en el hueco de módulo para sellarse por la
  // vía normal al siguiente desbloqueo (la forma (c) de la
  // pieza del turno perdido al bloquear). Desaparecer sin
  // sello era la conducta no declarada; prometer el sello en
  // el acto sería la misma promesa rota con otra letra.
  if (inFlightTurn) await inFlightTurn.catch(() => undefined);
  session = null;
  conversations = [];
  // #116: el seguimiento pendiente del enrutador muere
  // con la sesión, como las conversaciones: una pregunta
  // abierta antes del bloqueo no se entrega tras el
  // desbloqueo como si el turno siguiente fuera el suyo.
  resetConversationState();
  lastRouterScope = null;
  // E11 (paso 9): la base del índice sigue la forma de
  // las demás bases de la casa al bloquear: su mango no
  // se cierra aquí (los proveedores de clave se anulan y
  // la búsqueda se niega sin sesión, que es el corte);
  // cerrarla borraría sus ficheros laterales y el censo
  // del almacén durante el bloqueo cambiaría, que es lo
  // que la regresión del sello de la puerta cobra. El
  // mango se renueva en el siguiente desbloqueo.
  setKnowledgeDbDekProvider(null);
  setAppStoreDekProvider(null);
  // La forma de las baterías al cerrar: los directorios también se
  // desregistran, no solo los proveedores de clave (auditoría §8.9
  // en vuelo, diferencia de forma igualada en esta tanda). El de
  // paquetes ya no está en este bloque: es contenido público y su
  // registro vive desde la instalación (ver su asiento en
  // installServices, H-3).
  setKnowledgeDbDir(null);
  setAppStoreDir(null);
  // Pieza 3 de la carcasa (H-EMB-A): el desregistro del proveedor
  // de residencia del e5, en la simetría entera del bloque de
  // nulos — el registrador acepta null por su propia firma. El
  // directorio de embeddings no se toca: dice dónde se busca el
  // fichero; el registro era el qué.
  embeddingEngine.setEnsureLoadedProvider(null);
  // D-8: los handles que consumían la clave se cierran al bloquear;
  // ningún turno lee por un handle muerto en silencio.
  await resetDatabase().catch(() => undefined);
  // Cura §6: el residente se descarga primero por el gestor,
  // que anula su libro antes de descargar (deactivate sobre
  // unloadResident), para que libro y motor no diverjan tras
  // el bloqueo; la descarga directa de detrás queda intacta
  // como garantía de la fachada vacía para lo que un turno
  // cargó sin pasar por el gestor. El gestor se toca con la
  // misma cadena opcional de la pausa: si nunca nació, no hay
  // libro que limpiar y no se abre en pleno bloqueo. Esperar
  // aquí es seguro por la compuerta de arranque del gestor:
  // la cola por delante solo trae operaciones acotadas o
  // asentadas, y el drenaje del turno en vuelo ya ocurrió.
  await modelManager?.deactivate().catch(() => undefined);
  await llamaEngine.unload().catch(() => undefined);
  // La gemela de la línea anterior (repetición 2 del barrido
  // pre-E12): el motor de embeddings también se descarga al
  // bloquear. Su hueco era viejo y mudo — un turno lo dejaba
  // residente tras el bloqueo, con el proveedor ya en null —
  // y el calentamiento de ARRANQUE-1a lo hizo visible: la
  // batería de desregistro cobra que tras el ciclo ningún
  // motor reside, y la regla del bloqueo es esa, entera.
  await embeddingEngine.unload().catch(() => undefined);
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("nido:vault-locked");
  }
}

/**
 * Superficies de bóveda (S-1 + PAQ-2; la rotación se
 * suma como tercera cirugía con la cura H-2 de la
 * ronda 13): el desmontaje entero que precede a tocar
 * los ficheros de la bóveda (restaurar un respaldo,
 * borrar todo) o a salir para que una rotación pedida
 * se ejecute al reabrir. Es la secuencia
 * de onLocked() esperada entera — el turno en vuelo se
 * drena, los proveedores y directorios se desregistran,
 * la base de conocimiento se cierra y los motores se
 * descargan — y después la sesión se bloquea (su DEK se
 * destruye; el oyente vuelve a entrar en onLocked, que
 * ya no tiene nada que hacer). Dos mangos que onLocked
 * no cierra se cierran aquí expresamente, porque son
 * ficheros que la restauración sustituye y el borrado
 * elimina: el del índice de búsqueda (su cierre vive en
 * la apertura siguiente, y aquí no hay apertura
 * siguiente en este proceso) y el de la base de memoria
 * de databaseManager. Sin este desmontaje, en Windows
 * un fichero abierto no se puede mover y la app podría
 * seguir sirviendo el fichero viejo desde un mango
 * fantasma. La sesión no vuelve en este proceso: tras
 * la cirugía, la app se reinicia o queda bloqueada.
 */
async function dismantleVaultForSurgery(): Promise<void> {
  const sess = session;
  if (!sess) {
    await closeSurgeryHandles();
    return;
  }
  await onLocked();
  sess.lock();
  await closeSurgeryHandles();
}

/**
 * Los dos mangos que onLocked no cierra (el índice de búsqueda y la
 * base de memoria de databaseManager), cerrados expresamente. Se
 * llama también SIN sesión (auditoría n.º 3 de Claude a PC, medido
 * en la máquina Windows de la CI): tras un desbloqueo y un bloqueo
 * en el mismo proceso —el bloqueo por inactividad, por ejemplo—
 * esos dos mangos siguen abiertos, y en Windows la recuperación con
 * la clave del respaldo (nido:backup-recover, que corre sin sesión)
 * no podía mover los ficheros que sustituye. También se llama antes
 * de deshacer en el arranque una restauración cortada.
 */
async function closeSurgeryHandles(): Promise<void> {
  try {
    searchDb?.close();
  } catch {
    /* ya cerrado */
  }
  searchDb = null;
  await closeDatabase().catch(() => undefined);
}

// ---------------------------------------------------------------------
// E11 (paso 7) · Los enlaces nido:// que llegan de fuera
// ---------------------------------------------------------------------

/**
 * El enlace retenido: una sola ranura (el último manda) y
 * su número de llegada. La resolución se hace al
 * entregarlo, contra el mundo de ese momento: bloqueada
 * la bóveda, la resolución es la retención misma y el
 * enlace sigue retenido para tras el desbloqueo.
 */
let pendingLink: { raw: string; seq: number } | null = null;
let linkSeq = 0;

/** El mundo contra el que la pieza resuelve: la sesión, las conversaciones y la guía integrada (instalada con la app). */
function linkWorld() {
  const guideIds = GUIDE_LESSONS.map((l) => l.id);
  return {
    vaultUnlocked: session != null,
    conversationIds: conversations.map((c) => c.id),
    installedGuideIds: guideIds,
    guideCatalogIds: guideIds,
  };
}

function resolvePendingLink(): { seq: number; resolution: LinkResolution } | null {
  if (!pendingLink) return null;
  const resolution = resolveLink(parseLink(pendingLink.raw), linkWorld());
  // La ruta resuelta queda en el registro del principal:
  // es la línea que las sondas de la etapa leen para
  // cobrar que cada ruta cayó en su destino.
  console.log(
    `NIDO-ENLACE seq=${pendingLink.seq} resolucion=${resolution.kind}` +
      (resolution.kind !== "hold" ? `:${resolution.section}` : ""),
  );
  return { seq: pendingLink.seq, resolution };
}

/**
 * La anotación de un enlace que llega de fuera (los
 * argumentos de la segunda instancia, open-url, o el
 * arranque en frío): se retiene y se avisa a la ventana
 * para que lo recoja; la ventana también lo recoge al
 * arrancar y al desbloquear, por el mismo canal.
 */
export function noteExternalLink(raw: string): void {
  if (typeof raw !== "string" || raw.length === 0) return;
  linkSeq += 1;
  pendingLink = { raw, seq: linkSeq };
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("nido:link", { seq: linkSeq });
  }
}

/** La llegada por argumentos (arranque en frío y segunda instancia comparten la extracción). */
export function noteLinkFromArgv(argv: string[]): void {
  const raw = extractLinkFromArgv(argv);
  if (raw) noteExternalLink(raw);
}

// ---------------------------------------------------------------------
// E11 (paso 9) · El índice del buscador global
// ---------------------------------------------------------------------

/**
 * La base del índice (nido_search.db, con la DEK de la
 * sesión, dentro del almacén) y su estado de
 * mantenimiento: cuántos mensajes de cada conversación
 * ya están indexados, reconstruido de la propia base al
 * abrirla. Sin sesión no hay base: la búsqueda se niega
 * con su razón y ningún texto vive fuera de la bóveda.
 */
let searchDb: SecureDb | null = null;
let searchCounts = new Map<string, number>();

/**
 * El mantenimiento, llamado al guardar las
 * conversaciones: una escritura de índice por mensaje
 * nuevo (el coste declarado del paso), las conversaciones
 * desaparecidas salen del índice y las que encogieron se
 * rehacen dentro de la propia pieza. Un fallo del índice
 * no tumba el guardado (el blob sellado es la verdad; el
 * índice es derivado y se reconstruye), pero queda en el
 * registro, nunca tragado.
 */
/**
 * E11 (O-1·E11): las bases gestionadas que existen, con
 * su nombre relativo al directorio de la bóveda (la
 * pareja de E2 trabaja sobre un directorio y sus nombres;
 * las bases de la app viven en store/ y knowledge/, y su
 * nombre relativo es su dirección exacta desde la
 * bóveda). Una base que aún no existe no está gestionada
 * todavía: no se nombra (el pre-vuelo de la rotación y la
 * lectura del respaldo exigen que exista).
 */
function managedDbNames(): string[] {
  const d = dirs();
  const candidates = [
    path.join(d.store, "nido_memory.db"),
    path.join(d.store, "nido_search.db"),
    path.join(d.knowledge, "nido_knowledge.db"),
  ];
  return candidates
    .filter((p) => existsSync(p))
    .map((p) => path.relative(d.vault, p));
}

/**
 * Las mismas bases gestionadas, con su nombre relativo a
 * la BASE (userData): la forma que el canal de exportar
 * sirve desde la tanda breve de núcleo del respaldo
 * (Forma A), porque la pareja de respaldo resuelve los
 * nombres dentro de la base. La gemela relativa a la
 * bóveda (managedDbNames) queda intacta: es el contrato
 * de la rotación, que trabaja anclada en la bóveda.
 */
function managedDbNamesFromBase(): string[] {
  const d = dirs();
  const candidates = [
    path.join(d.store, "nido_memory.db"),
    path.join(d.store, "nido_search.db"),
    path.join(d.knowledge, "nido_knowledge.db"),
  ];
  return candidates
    .filter((p) => existsSync(p))
    .map((p) => path.relative(d.base, p));
}

/** El desenlace de la rotación del último desbloqueo, para la superficie: done | recovered | failed | null. */
let rotationOutcome: "done" | "recovered" | "failed" | "blocked" | null = null;

/**
 * Ronda 13 (H-3): el registro de abortos de las
 * instalaciones de voz en vuelo, a nivel de módulo (no
 * dentro de installServices, donde vive el conjunto de
 * ids en vuelo) para que el bloqueo lo alcance desde
 * onLocked sin abrir gestor alguno: al bloquear, cada
 * controlador se aborta y la instalación se asienta
 * como pausa (razón locked en su canal).
 */
const voiceInstallAborts = new Set<AbortController>();

/**
 * El asiento de la rotación en el desbloqueo, ANTES de
 * que onUnlocked abra ninguna base: primero la
 * recuperación de E2 (una rotación cortada se completa o
 * se revierte aquí, con la custodia mandando); después,
 * si hay una rotación pedida y confirmada, se ejecuta
 * por el llamante con la credencial recién introducida.
 * Las conversaciones se cargan con la clave vieja antes
 * de rotar y se re-sellan con la nueva al volver: el blob
 * sellado no es una base de la pareja y su re-sello es
 * deber de este asiento. Un fallo no encierra a la
 * persona fuera de sus datos: la bóveda sigue con su
 * clave de siempre, el hecho queda registrado y la
 * superficie lo enseña.
 */
async function settlePendingRotation(
  sess: VaultSession,
  provider: PasswordCustodyProvider,
): Promise<void> {
  const d = dirs();
  // Primero la restauración cortada (cura 2 de la ronda
  // 2, H-10): su diario vive en la bóveda y su rollback
  // devuelve bases y blob a su estado previo, así que
  // corre antes que la recuperación de la rotación y que
  // cualquier carga. Si se recuperó algo, el hecho se
  // asienta y el asiento sigue (una rotación pendiente
  // aún puede correr sobre la casa ya devuelta); si la
  // recuperación no puede validar, la casa se detiene
  // aquí, fail-closed, con la razón distinguida.
  try {
    const restoreOutcome = await recoverPendingRestore({ dir: d.base, vaultDir: d.vault });
    if (restoreOutcome === "recovered") {
      rotationOutcome = "recovered";
      lastError = {
        reason: "restore-recovery: una restauración cortada se deshizo al arranque",
        at: new Date().toISOString(),
      };
    }
  } catch (err) {
    rotationOutcome = "failed";
    lastError = {
      reason: `restore-recovery: ${err instanceof Error ? err.message : String(err)}`,
      at: new Date().toISOString(),
    };
    return;
  }
  try {
    const outcome = await recoverPendingRotation({
      dir: d.vault,
      providers: [provider],
      session: sess,
    });
    if (outcome !== "none") {
      rotationOutcome = "recovered";
      if (prefs.pendingRotation) {
        prefs.pendingRotation = false;
        await savePrefs().catch(() => undefined);
      }
      return;
    }
  } catch (err) {
    // Cura H-5 (ronda 13): esta captura es la rama
    // fail-closed de la recuperación (la bóveda no
    // desenvuelve ni la DEK vieja ni la nueva del
    // staging, o una base no abre con ninguna): no se
    // tocó nada y nadie fue rechazado, así que su
    // desenlace es «blocked», con su letra propia, y no
    // el «failed» de la rotación intentada y revertida
    // (la captura de rotateVaultKeys, abajo, lo
    // conserva). La captura gemela de la recuperación
    // de restauración, arriba, queda fuera de este
    // hallazgo y conserva su «failed».
    rotationOutcome = "blocked";
    lastError = {
      reason: `rotation-recovery: ${err instanceof Error ? err.message : String(err)}`,
      at: new Date().toISOString(),
    };
    return;
  }
  if (!prefs.pendingRotation) return;
  prefs.pendingRotation = false;
  await savePrefs().catch(() => undefined);
  session = sess;
  await loadConversations();
  try {
    await rotateVaultKeys({
      dir: d.vault,
      dbNames: managedDbNames(),
      session: sess,
      providers: [provider],
    });
    rotationOutcome = "done";
    await saveConversations().catch(() => undefined);
  } catch (err) {
    rotationOutcome = "failed";
    lastError = {
      reason: `rotation: ${err instanceof Error ? err.message : String(err)}`,
      at: new Date().toISOString(),
    };
  }
}

function maintainSearchIndex(): void {
  if (!searchDb) return;
  try {
    const alive = new Set(conversations.map((c) => c.id));
    for (const id of [...searchCounts.keys()]) {
      if (!alive.has(id)) {
        dropConversationFromIndex(searchDb, id);
        searchCounts.delete(id);
      }
    }
    for (const c of conversations) {
      const writes = indexConversationMessages(
        searchDb,
        c.id,
        c.turns,
        searchCounts.get(c.id) ?? 0,
      );
      if (writes > 0 || (searchCounts.get(c.id) ?? 0) > c.turns.length) {
        searchCounts.set(c.id, c.turns.length);
      }
    }
  } catch (err) {
    console.error(
      `NIDO-BUSCADOR: el mantenimiento del índice falló: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function loadConversations(): Promise<void> {
  if (!session) return;
  const file = path.join(dirs().store, "conversations.sealed");
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch {
    // No existe: primera apertura, lista vacía sin más.
    conversations = [];
    return;
  }
  try {
    const plain = unseal(session.dek, raw);
    conversations = JSON.parse(plain.toString("utf8")) as Conversation[];
    // CM-1: la procedencia guardada se valida al cargar, como
    // el móvil valida al leer: lo que no tiene la forma de
    // SentenceProvenance cae a «sin insignia» y la marca de
    // reporte solo vale como cadena; el resto del blob sellado
    // no se toca.
    if (Array.isArray(conversations)) {
      for (const conv of conversations) {
        if (!conv || !Array.isArray(conv.turns)) continue;
        for (const turn of conv.turns) {
          if (!turn) continue;
          if (turn.provenance !== undefined) {
            const valid = validateSentenceProvenance(turn.provenance);
            if (valid) turn.provenance = valid;
            else delete turn.provenance;
          }
          if (turn.reportedAt !== undefined && typeof turn.reportedAt !== "string") {
            delete turn.reportedAt;
          }
        }
      }
    }
  } catch {
    // Existe pero no abre (auditoría del ciclo de
    // conversaciones): no es lo mismo que «no existe». El blob
    // dañado se pone en cuarentena con su nombre, el hecho queda
    // registrado para el informe de problema, y la app abre con
    // la lista vacía SIN sobrescribir el dañado: el primer
    // guardado posterior escribe un blob nuevo y la pérdida no
    // se sella.
    conversations = [];
    lastError = { reason: "conversations-corrupt-quarantined", at: new Date().toISOString() };
    try {
      renameDurable(file, `${file}.corrupt-${Date.now()}`);
    } catch {
      // Si ni la cuarentena puede moverse, el blob queda donde
      // está y el registro queda hecho; no se borra en silencio.
    }
  }
}

/** La cascada del borrado de una conversación (ronda
 * 10, paso 3, hallazgo 5): sus informes de investigación
 * viven en su propia tabla y su único lector era el
 * turno que los parió; borrar la conversación los
 * dejaría sellados para siempre. Cada borrado va con
 * la tolerancia del vecino
 * (nido:research-session-delete): un fallo de limpieza
 * no tumba el acto de la persona. Vive a nivel de
 * módulo desde UI-5: el borrado inmediato y el
 * pendiente al expirar ejecutan el mismo cuerpo. */
async function borrarInformesDe(conv: Conversation): Promise<void> {
  const ids = [
    ...new Set(
      conv.turns
        .map((t) => t.researchReportId)
        .filter((x): x is string => typeof x === "string" && x.length > 0),
    ),
  ];
  await Promise.all(ids.map((id) => deleteResearchReport(id).catch(() => undefined)));
}

/** El borrado de verdad de una conversación: existencia,
 * guarda de turno en vuelo, cascada de informes, filtro
 * y guardado. Lo llaman el canal inmediato
 * (nido:conversation-delete, con sus guardas C-7/C-8
 * cobradas antes en el manejador) y la expiración del
 * pendiente de UI-5. Devuelve si borró. */
async function finalizeConversationDelete(id: string): Promise<boolean> {
  if (inFlightTurn) return false;
  const condemned = conversations.find((c) => c.id === id);
  if (!condemned) return false;
  await borrarInformesDe(condemned);
  conversations = conversations.filter((c) => c.id !== id);
  await saveConversations();
  return true;
}

/** Marcar una conversación para borrar al expirar su
 * ventana (UI-5). Pedir el pendiente dos veces del
 * mismo id es idempotente: ya está marcado y no se
 * duplica el temporizador. */
function schedulePendingDelete(id: string): void {
  if (pendingDeletes.has(id)) return;
  const timer = setTimeout(() => {
    void expirePendingDelete(id);
  }, deleteUndoWindowMs);
  pendingDeletes.set(id, timer);
}

/** La expiración del pendiente: si hay un turno en
 * vuelo, re-arma a +2 s (la finalización no pelea con
 * la guarda del turno: espera a que se asiente, con la
 * conversación ya invisible) y si no, finaliza y
 * desmarca. */
async function expirePendingDelete(id: string): Promise<void> {
  if (!pendingDeletes.has(id)) return;
  if (inFlightTurn) {
    pendingDeletes.set(
      id,
      setTimeout(() => {
        void expirePendingDelete(id);
      }, 2_000),
    );
    return;
  }
  pendingDeletes.delete(id);
  await finalizeConversationDelete(id);
}

/** Deshacer el pendiente: desarma y desmarca. Devuelve
 * si había pendiente. */
function cancelPendingDelete(id: string): boolean {
  const timer = pendingDeletes.get(id);
  if (!timer) return false;
  clearTimeout(timer);
  pendingDeletes.delete(id);
  return true;
}

/** El vaciado del pendiente al bloquear (UI-5): cada
 * temporizador se limpia y el conjunto se vacía.
 * Cancelar, no finalizar: la lectura fail-closed de la
 * pieza, y tras desbloquear cada conversación está
 * ahí, como si el borrado no se hubiera pedido. */
function clearPendingDeletes(): void {
  for (const timer of pendingDeletes.values()) clearTimeout(timer);
  pendingDeletes.clear();
}

async function saveConversations(): Promise<void> {
  if (!session) return;
  const d = dirs();
  await mkdir(d.store, { recursive: true });
  const sealed = seal(session.dek, Buffer.from(JSON.stringify(conversations), "utf8"));
  // P-7: la vía durable de la casa (temporal, fsync, rename,
  // fsync del directorio). Una escritura cortada deja el blob
  // anterior intacto; con writeFile llano dejaba el sellado
  // truncado y la siguiente apertura perdía el historial entero.
  writeFileDurable(path.join(d.store, "conversations.sealed"), sealed);
  // E11 (paso 9): el índice se mantiene en el mismo
  // guardado, con su coste declarado (una escritura por
  // mensaje nuevo).
  maintainSearchIndex();
}

/**
 * El guardado de un par asentado, compartido por el
 * asentamiento del éxito y por el del fallo (N1): los dos
 * sellan el mismo blob con la misma disciplina, y la
 * retención de la forma (c) es una sola implementación,
 * no dos copias que puedan divergir.
 *
 * La poda del campo corre aquí, en su sitio (cableado,
 * pieza 2): tras el asentamiento y antes del guardado,
 * para que el blob que se sella ya sea el podado. Solo el
 * VaultLockedError de ESTE guardado (el que sigue a
 * empujar el par) deja el par en el hueco de módulo, para
 * sellarlo al siguiente desbloqueo. El error sigue su
 * camino (la respuesta del turno no cambia) y cualquier
 * otro error sigue lanzando como hasta hoy, sin captura.
 */
async function saveSettledTurns(conv: Conversation, bornWithThisTurn: boolean): Promise<void> {
  await pruneSavedSessions(conv.id);
  try {
    await saveConversations();
  } catch (err) {
    if (err instanceof VaultLockedError) {
      retainedPair = {
        conversationId: conv.id,
        bornWithThisTurn,
        createdAt: conv.createdAt,
        title: conv.title,
        updatedAt: conv.updatedAt,
        pair: [
          conv.turns[conv.turns.length - 2],
          conv.turns[conv.turns.length - 1],
        ],
      };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------
// El turno
// ---------------------------------------------------------------------

function stringsFor(lang: Lang): Record<string, unknown> {
  return LOCALES[lang] as Record<string, unknown>;
}

function surfaceString(lang: Lang, key: string): string {
  const pc = (stringsFor(lang) as Record<string, unknown>).pcSurface as
    | Record<string, unknown>
    | undefined;
  const v = pc?.[key];
  return typeof v === "string" ? v : key;
}

/** El tope de materia por adjunto en un turno: lo que pasa de ahí se nombra recortado en el propio bloque, nunca se corta en silencio. */
const ATTACHMENT_MATERIAL_CAP = 24_000;

/**
 * La barrida de los temporales en claro de la carcasa
 * (caza ronda 3): los dos directorios que viven fuera
 * de la bóveda y que ninguna barrida recogía. El de
 * arrastre guarda el Markdown de la conversación que
 * el sistema está arrastrando (startDrag no tiene fin
 * observable: no hay borrado tras la entrega, y su
 * protección es esta barrida en los bordes de la
 * sesión); el de pegado guarda el adjunto en claro
 * mientras se extrae su texto (su camino normal borra
 * en su finally; aquí se recoge el huérfano de una
 * muerte del proceso a mitad de turno). Se invoca al
 * bloquear y al desbloquear: en los dos bordes ningún
 * fichero de estos directorios puede estar vivo (el
 * arrastre exige sesión abierta y gesto; el temporal
 * de pegado solo vive dentro de un turno, que exige
 * sesión), así que no hay registro de vivos ni lista
 * de conservación. Solo ficheros de nivel superior,
 * errores tragados por fichero, y devuelve cuántos
 * borró. Exportada para la batería, como la casa
 * exporta sus interiores.
 */
/**
 * Press: la construcción del PDF. Una ventana fuera de
 * pantalla con las preferencias seguras de la carcasa
 * (integración de Node apagada, aislamiento de contexto,
 * sin navegación ni apertura de ventanas) carga el HTML
 * compuesto — que no contiene ninguna referencia
 * externa: lo único que carga es el documento de la
 * persona — y lo imprime. La ventana se cierra al
 * terminar, en éxito y en fallo.
 */
async function buildPressPdf(
  html: string,
  printOptions: Parameters<Electron.WebContents["printToPDF"]>[0],
): Promise<Buffer> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
    );
    return await win.webContents.printToPDF(printOptions);
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

export async function sweepShellTempDirs(): Promise<number> {
  const base = app.getPath("userData");
  let deleted = 0;
  for (const name of ["export-tmp", "paste-tmp"]) {
    const dir = path.join(base, name);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const entry of names) {
      try {
        const info = await stat(path.join(dir, entry));
        if (info.isDirectory()) continue;
        await rm(path.join(dir, entry), { force: true });
        deleted++;
      } catch {
        // Por fichero: un resto que no se puede borrar
        // no bloquea el resto.
      }
    }
  }
  return deleted;
}

/**
 * E11 (pasos 2 y 3): la materia adjunta del composer se
 * compone en el texto del turno, en un bloque visible que
 * nombra cada fichero: lo que la persona ve en su mensaje
 * es lo que el modelo recibe. Nada se indexa en silencio
 * (la Biblioteca tiene su confirmación de E6) y nada se
 * esconde: la extracción es la de la casa (el texto se lee
 * con su tope, el PDF pasa por el lector del importador,
 * la imagen por el OCR si está disponible) y lo que no da
 * texto lo dice el propio bloque. El título de la
 * conversación y las consultas guardadas de las sesiones
 * quedan con las palabras de la persona; la materia vive
 * en el turno.
 */
async function composeTurnMaterial(
  text: string,
  attachments:
    | { name: string; kind: string; path?: string; dataBase64?: string }[]
    | undefined,
  lang: Lang,
): Promise<string> {
  if (!attachments || attachments.length === 0) return text;
  const blocks: string[] = [];
  for (const att of attachments) {
    let body = "";
    // Ronda 10, cura 7 (hallazgo 8): la causa del vacío,
    // fijada donde el vacío nace. Sin causa de fallo, el
    // vacío se nombra como hoy («sin texto extraíble»: la
    // imagen se leyó y no trae texto, el PDF trae páginas
    // sin texto — el PDF escaneado entre ellos, que es
    // verdad en esta vía, que nunca pasa OCR sobre páginas).
    let emptyNote: string | null = null;
    let tmpPath: string | null = null;
    try {
      let filePath =
        typeof att.path === "string" && att.path.length > 0 ? att.path : null;
      if (!filePath && typeof att.dataBase64 === "string" && att.dataBase64.length > 0) {
        const dir = path.join(app.getPath("userData"), "paste-tmp");
        await mkdir(dir, { recursive: true });
        tmpPath = path.join(
          dir,
          `pegado-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        );
        await writeFile(tmpPath, Buffer.from(att.dataBase64, "base64"));
        filePath = tmpPath;
      }
      if (filePath) {
        if (att.kind === "text") {
          const buf = await readFile(filePath);
          body = new TextDecoder().decode(buf.subarray(0, ATTACHMENT_MATERIAL_CAP * 4));
        } else if (att.kind === "pdf") {
          const pages = await extractPdfPages(
            filePath,
            MAX_IMPORT_PDF_PAGES,
            ATTACHMENT_MATERIAL_CAP,
          ).catch(() => {
            emptyNote = "attachedUnreadable";
            return [] as Awaited<ReturnType<typeof extractPdfPages>>;
          });
          body = pages.map((p) => p.texto).join("\n");
        } else if (att.kind === "image") {
          if (await isOcrAvailable().catch(() => false)) {
            body = await recognizeImageText(filePath, lang as OcrLang).catch(() => {
              emptyNote = "attachedOcrFailed";
              return "";
            });
          } else {
            emptyNote = "attachedImageNoOcr";
          }
        }
      }
    } catch {
      body = "";
      emptyNote = "attachedUnreadable";
    } finally {
      if (tmpPath) await unlink(tmpPath).catch(() => undefined);
    }
    let shown = body.trim();
    let truncatedNote = "";
    if (shown.length > ATTACHMENT_MATERIAL_CAP) {
      shown = shown.slice(0, ATTACHMENT_MATERIAL_CAP);
      truncatedNote = `\n[${surfaceString(lang, "attachedTruncated")}]`;
    }
    if (shown.length === 0) shown = surfaceString(lang, emptyNote ?? "attachedNoText");
    blocks.push(
      `[${surfaceString(lang, "attachedMaterial")}: ${att.name}]\n${shown}${truncatedNote}`,
    );
  }
  return `${text}\n\n${blocks.join("\n\n")}`;
}

async function askConfirm(
  event: Electron.IpcMainInvokeEvent,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const id = `c${++confirmSeq}`;
  return new Promise<boolean>((resolve) => {
    pendingConfirms.set(id, resolve);
    event.sender.send("nido:confirm-request", { id, ...payload });
  });
}

/**
 * El drenaje de las confirmaciones pendientes (auditoría del
 * loop de confirmación, H-1): una tarjeta sin responder no puede
 * dejar el turno colgado para siempre. Al bloquear la bóveda, al
 * parar el turno y al cerrar la ventana, todo lo pendiente se
 * resuelve en falso: la acción no se ejecuta y el mapa no
 * acumula entradas muertas.
 */
function drainPendingConfirms(): void {
  for (const resolve of pendingConfirms.values()) resolve(false);
  pendingConfirms.clear();
}

/**
 * CONF-1: la carga de la tarjeta de política. El texto lo
 * construye describePolicyConfirmation (vía
 * buildPolicyConfirmText) desde la decisión y los args
 * validados: la tarjeta nombra lo que se aprueba, en el
 * idioma del turno, con el aviso de procedencia cuando la
 * decisión lo trae. Antes de esta cura el cable mandaba el
 * decision.reason crudo del motor, en inglés y sin el dato.
 * El constructor nunca devuelve un título vacío: cada rama
 * del constructor de textos fija el suyo.
 */
export function policyConfirmPayload(
  decision: PolicyDecision,
  action: { tool: string; args: Record<string, unknown> } | undefined,
  lang: Lang,
): Record<string, unknown> {
  const dialog = buildPolicyConfirmText(decision, action, lang);
  return {
    kind: "policy",
    tool: action?.tool ?? "",
    scope: null,
    title: dialog.title,
    message: dialog.message,
  };
}

async function runOneTurn(
  event: Electron.IpcMainInvokeEvent,
  args: {
    conversationId: string;
    text: string;
    researchMode?: boolean;
    guideKey?: string;
    researchPlan?: ResearchPlan;
    /** E10 (paso 6): la sesión que este turno reanuda, si la trae. */
    researchSessionId?: string;
    /** E11 (pasos 2 y 3): la materia adjunta del composer (caída y pegado), por su ruta o por sus bytes si no la tiene. */
    attachments?: { name: string; kind: string; path?: string; dataBase64?: string }[];
  },
): Promise<unknown> {
  if (!session) return { ok: false, reason: "locked" };
  // Cableado, pieza 2: el campo `autoGenerateTitles` gobierna
  // las dos asignaciones de título del turno, la de la
  // creación (abajo) y la reafirmación del asentamiento. Se
  // lee una vez por turno, antes de crear, para que las dos
  // obedezcan al mismo valor; si el almacén no responde manda
  // el defecto del contrato (títulos encendidos), el mismo
  // espíritu que el resto de lecturas de esta carcasa.
  const memorySettings = await getMemorySettings().catch(() => DEFAULT_MEMORY_SETTINGS);
  const autoTitles = memorySettings.autoGenerateTitles;
  let bornWithThisTurn = false;
  const conv =
    conversations.find((c) => c.id === args.conversationId) ??
    (() => {
      bornWithThisTurn = true;
      const created: Conversation = {
        id: args.conversationId,
        // Con el campo apagado la conversación nace sin título
        // generado (la cadena vacía): la lista enseña su
        // respaldo, la cadena de pcSurface para «sin título»,
        // que sus dos sitios ya cobran cuando el título está
        // vacío.
        title: autoTitles ? args.text.slice(0, 60) : "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        summary: null,
        summarizedTurns: 0,
        turns: [],
      };
      conversations.unshift(created);
      return created;
    })();
  const lang = prefs.lang;
  // L-4: un solo turno en vuelo. Sin esta guarda, un segundo
  // envío pisaba el AbortController del primero y el stop caía
  // sobre el turno equivocado; el segundo envío se rechaza en
  // llano y el primero sigue siendo el dueño de la señal.
  // Cura 11 de la ronda 2 (H-5): la guarda y el controlador
  // nacen AQUÍ, antes de los dos await de apertura (la
  // composición del material y la construcción de los deps):
  // un nido:turn-stop pulsado en esa ventana abota este
  // controlador y, cuando el turno por fin corre, su señal
  // nace abortada y el pipeline cierra como parada sin
  // generar. Antes el controlador nacía tras la apertura y
  // el stop de la ventana caía sobre null, sin dejar marca.
  if (currentAbort) return { ok: false, reason: "turn-in-flight" };
  const abort = new AbortController();
  currentAbort = abort;
  // #116: la gobernanza de turno del enrutador, cableada
  // por fin en la puerta viva. La letra de 0.1.37 manda
  // que los estados de seguimiento valgan solo para el
  // turno SIGUIENTE y que la app llame a beginUserTurn()
  // al empezar cada envío; ningún llamador vivo lo hacía
  // (solo las baterías), así que en la app lo pendiente
  // caducaba solo por la ventana de tiempo y sobrevivía
  // a los cambios de conversación. Aquí, con el turno ya
  // comprometido: un cambio de conversación o de idioma
  // olvida el seguimiento entero, y cada envío servido
  // avanza el contador.
  const routerScope = `${conv.id}|${lang}`;
  if (lastRouterScope !== routerScope) {
    resetConversationState();
    lastRouterScope = routerScope;
  }
  beginUserTurn();
  // E11 (pasos 2 y 3): la materia adjunta se compone en el
  // texto del turno antes de servirlo: la consulta y el
  // turno guardado llevan el mismo texto compuesto.
  const turnText = await composeTurnMaterial(args.text, args.attachments, lang);
  // Ronda 10, cura 6 (hallazgo 7): el reenvío idéntico sobre
  // un turno no servido reutiliza su par. El gesto de
  // reintentar es una ausencia declarada (ninguna letra lo
  // promete, en PC ni en el móvil, y el móvil tampoco lo
  // tiene: su sede sería una tanda de UI), pero el reenvío
  // a mano del mismo texto sellaba el mensaje de la persona
  // dos veces en el historial y las dos copias alimentaban
  // el contexto. Como el móvil, que marca su borrador
  // interrumpido sobre el mismo mensaje sin segundo empuje:
  // si la cola de la conversación es un par no servido (las
  // tres formas selladas: el asistente marcado failed, o
  // vacío con el aviso de modelo no disponible, o vacío con
  // el aviso de sin paso de generación) y el mensaje de la
  // persona de ese par es idéntico al texto compuesto que
  // viaja ahora, el par sale antes de la historia y del
  // empuje, y el turno nuevo ocupa su sitio. El par cae
  // fuera de lo ya resumido por su índice, para que la
  // poda jamás toque lo resumido. Un texto distinto es un
  // mensaje nuevo, y un par servido jamás se reutiliza: la
  // persona puede preguntar lo mismo dos veces a propósito.
  if (conv.turns.length >= 2) {
    const lastIdx = conv.turns.length - 1;
    const last = conv.turns[lastIdx];
    const prev = conv.turns[lastIdx - 1];
    const noServido =
      last.role === "assistant" &&
      (last.failed === true ||
        (last.text.trim() === "" &&
          (last.warnings ?? []).some(
            (w) =>
              w.startsWith("model-unavailable") || w === "no-generate-step:no-model-available",
          )));
    if (
      noServido &&
      prev.role === "user" &&
      prev.text === turnText &&
      lastIdx - 1 >= conv.summarizedTurns
    ) {
      conv.turns.splice(lastIdx - 1, 2);
    }
  }
  // A-4, su otra mitad: el tono elegido GOBIERNA el turno. La
  // composición es la del móvil: el prompt de sistema es el de la
  // personalidad elegida y su recordatorio de estilo viaja junto a
  // la pregunta; con el tono «custom», el prompt es el que la
  // persona escribió (y sin texto propio, el de por defecto). Antes
  // de esta cura la personalidad persistía sin aplicarse a ninguna
  // respuesta y las instrucciones propias no tenían escritor.
  const personalityId = await getPersonalityId().catch(() => "succinct" as const);
  const personality = PERSONALITIES.find((p) => p.id === personalityId);
  const customPrompt = await getCustomSystemPrompt().catch(() => "");
  const systemPrompt =
    personalityId === "custom"
      ? customPrompt.trim().length > 0
        ? customPrompt
        : DEFAULT_SYSTEM_PROMPT
      : (personality?.systemPrompt ?? DEFAULT_SYSTEM_PROMPT);
  const styleReminder = personalityId === "custom" ? undefined : personality?.styleReminder;
  // Las dependencias se reconstruyen POR TURNO: el censo de
  // presencia de la fábrica (H-1) se mide al construirlas, y un
  // modelo descargado a mitad de sesión entra en el siguiente
  // turno sin reiniciar nada (obligación del llamador, §2.1 de la
  // preparación de la cura).
  const deps = await productionTurnDeps({
    handlers: buildToolHandlers({
      requestConfirm: (req) =>
        askConfirm(event, {
          kind: "tool",
          tool: req.tool,
          title: req.title,
          scope: req.scope ?? null,
          message: req.message,
        }),
    }),
    packFacts: async () => {
      const all = await loadAllPackFacts();
      return { regions: all.regions, facts: all.facts };
    },
    onConfirmTool: (decision, action) =>
      askConfirm(event, policyConfirmPayload(decision, action, lang)),
  });
  // E10 (paso 6): la sesión de la corrida profunda. Si el
  // turno reanuda una sesión guardada, su foto entra como
  // punto de partida y sus datos (pregunta, ámbito, estilo)
  // gobiernan; si es una corrida nueva con el modo activo,
  // nace una sesión nueva y el pipeline va guardando su foto
  // al cerrar cada etapa. Un fallo del almacén no tumba el
  // turno: la corrida sigue sin sesión, como antes del paso.
  let researchSession: TurnInput["researchSession"];
  let researchSessionId: string | null = null;
  if (args.researchSessionId) {
    const row = await getResearchSession(args.researchSessionId).catch(() => null);
    if (row && row.stage !== "done") {
      researchSessionId = row.id;
      researchSession = {
        resume: row.snapshot,
        scope: row.scope as "packs" | "documents" | "both",
        style: row.style as ResearchStyle,
        onStageClosed: (snapshot) =>
          saveResearchSessionStage({
            id: row.id,
            query: row.query,
            lang: row.lang,
            scope: row.scope,
            style: row.style,
            snapshot,
          }).catch(() => undefined),
      };
    }
  }
  if (!researchSession && args.researchMode === true) {
    researchSessionId = randomUUID();
    const newId = researchSessionId;
    researchSession = {
      onStageClosed: (snapshot) =>
        saveResearchSessionStage({
          id: newId,
          query: args.text,
          lang,
          scope: args.researchPlan?.scope ?? "both",
          style: args.researchPlan?.style ?? "completo",
          snapshot,
        }).catch(() => undefined),
    };
  }
  // N1 (la integridad del turno, en la forma del móvil):
  // el mensaje de la persona se empuja y se sella ANTES de
  // generar, como el `persistMessage` de su pantalla, para
  // que un fallo del motor no se lo lleve con la respuesta
  // que no llegó. El historial del turno se compone aquí,
  // con los turnos de antes del empuje (la pregunta entra
  // una vez, como consulta, no dos) y fuera los asistentes
  // marcados `failed` de turnos anteriores: el modelo oye
  // lo que la persona dijo, no una respuesta fantasma
  // vacía. Ronda 10 (cura 3): el filtro cobra la segunda
  // forma del silencio, el asistente parado antes de la
  // primera palabra (vacío con su marca `stopped`): su
  // turno guardado conserva la marca — el registro dice la
  // verdad, hubo una parada —, pero el silencio no entra
  // en el historial, como el `failed`. El parcial parado
  // con texto sí entra: es lo que la persona vio en vivo.
  // El guardado previo no es el del asentamiento:
  // un VaultLockedError no tumba el turno (la bóveda se
  // está bloqueando; el drenaje lo abortará y su
  // asentamiento retendrá el par por la forma (c), como
  // hoy) y cualquier otro error sigue lanzando, con el
  // turno ya en memoria.
  const history = conv.turns
    .slice(conv.summarizedTurns)
    .filter(
      (t) =>
        !(t.role === "assistant" && t.failed) &&
        !(t.role === "assistant" && t.stopped === true && t.text.trim() === ""),
    )
    .map((t) => ({
      role: t.role,
      content: t.text,
    }));
  const sentAt = new Date().toISOString();
  conv.turns.push({ role: "user", text: turnText, at: sentAt });
  conv.updatedAt = sentAt;
  try {
    await saveConversations();
  } catch (err) {
    if (!(err instanceof VaultLockedError)) throw err;
  }
  let firstTokenSeen = false;
  let result: TurnResult;
  const turnStartedAt = Date.now();
  try {
    result = await runTurn(
      {
        query: turnText,
        lang,
        systemPrompt,
        styleReminder,
        history,
        summary: conv.summary,
        researchMode: args.researchMode === true,
        researchPlan: args.researchPlan,
        researchSession,
        guideKey: args.guideKey,
        signal: abort.signal,
        onToken: (chunk) => {
          if (!firstTokenSeen) {
            firstTokenSeen = true;
            event.sender.send("nido:turn-phase", { phase: "writing" });
          }
          event.sender.send("nido:turn-token", { conversationId: conv.id, chunk });
        },
        // C-4 del cableado de chat: la fase de búsqueda del
        // turno viaja por el mismo canal firmado que la de
        // escritura, sin canal nuevo.
        onPhase: (phase) => {
          event.sender.send("nido:turn-phase", { phase });
        },
      },
      deps,
    );
  } catch (err) {
    // N1, el asentamiento del fallo: el turno de la
    // persona ya está empujado y sellado (el empuje
    // previo); al lado se asienta su asistente del fallo,
    // vacío y marcado `failed`, el borrador interrumpido
    // del móvil con los materiales de esta carcasa, y el
    // par se sella por la misma vía del asentamiento del
    // éxito. Un fallo de ESTE guardado no tapa el error
    // original (la retención de la forma (c) ya ocurrió
    // dentro si era de bóveda; si no lo era, el par queda
    // en memoria y lo sella cualquier guardado posterior
    // que viva, la conducta de hoy para los guardados que
    // no son de bóveda). El resumen no corre: es mejora
    // del éxito, no condición del turno. Y el error
    // original sigue su camino de siempre: la respuesta
    // del canal no cambia, y la conversación, al
    // refrescar o reabrir, enseña el mensaje con su marca
    // al lado en vez de no enseñar nada.
    const failedAt = new Date().toISOString();
    conv.turns.push({ role: "assistant", text: "", failed: true, at: failedAt });
    conv.updatedAt = failedAt;
    await saveSettledTurns(conv, bornWithThisTurn).catch(() => undefined);
    throw err;
  } finally {
    if (currentAbort === abort) currentAbort = null;
  }
  // E10 (paso 5): el informe de una investigación servida se
  // guarda como documento en la memoria cifrada, con sus dos
  // recibos; su id viaja con el turno para que la superficie
  // lo exporte solo por acción explícita. Un fallo al guardar
  // no tumba el turno: el informe ya se sirvió en el chat.
  let researchReportId: string | null = null;
  if (result.research) {
    researchReportId = await saveResearchReport({
      query: args.text,
      style: result.research.style,
      completoText: result.research.styles.completo,
      receipt: result.research.receipt,
      lang,
    })
      .then((r) => r.id)
      .catch(() => null);
  }
  // La última tasa real de la barra (S-1): tokens del texto
  // servido entre el tiempo del turno, medida en esta máquina;
  // sin generación no se toca (la barra enseña la anterior o
  // ninguna, nunca una inventada).
  if (result.text.trim().length > 0 && llamaEngine.isLoaded) {
    const seconds = Math.max(0.001, (Date.now() - turnStartedAt) / 1000);
    const tokens = llamaEngine.countTokens(result.text);
    if (tokens > 0) lastGenRate = Math.round((tokens / seconds) * 10) / 10;
  }
  // E11 (paso 5): la fracción de contexto del turno, medida
  // por el propio turno; sin dato no se toca (el panel
  // enseña la anterior o su hueco, nunca una inventada).
  if (result.contextNote) lastContextFraction = result.contextNote.fractionUsed;
  const now = new Date().toISOString();
  // E6 (paso 7): cada fuente guardada lleva su etiqueta desde
  // el metadato («Contrato · pág. 7») y, si es de un documento
  // personal paginado, el texto de su página y su cabecera
  // servidos desde la base cifrada para el panel (Tiempo 1 de
  // §7.3). Un fallo al servir el panel degrada a la forma de
  // antes (título y cuerpo del fragmento), nunca rompe el
  // guardado del turno.
  const panelSources = await Promise.all(
    result.sources.map(async (s) => {
      const panel = await sourcePanelData(s, lang).catch(() => null);
      return {
        title: s.title,
        label: panel?.label ?? s.title,
        body: s.body,
        truncated: s.truncated,
        // El porcentaje de relevancia de §1.5 viaja con la fuente:
        // es el rawScore absoluto (coseno acotado), nunca el score
        // fusionado relativo, como la letra de retrieve.types
        // manda («the UI renders rawScore, never score»). Las
        // fuentes solo léxicas no traen rawScore y no enseñan
        // porcentaje: no existe uno honesto para ellas.
        rawScore: typeof s.rawScore === "number" ? s.rawScore : undefined,
        pageHeader: panel?.pageHeader ?? undefined,
        pageText: panel?.pageText ?? undefined,
      };
    }),
  );
  // C-1 del cableado de chat: la nota de contexto se decide
  // aquí, en el principal, y desde los turnos guardados: el
  // estado de la decisión se deriva de las notas ya
  // persistidas (una de cualquier tipo ya enseñó la de
  // llenado; una de cesión ya enseñó la de cesión), no de un
  // estado de sesión que muere con la vista. El tipo
  // decidido se guarda con el turno, en la forma de L-7,
  // para que la superficie lo pinte de él al servir la
  // conversación, también tras reabrirla.
  const noteState = {
    fillingShown: conv.turns.some((t) => t.role === "assistant" && t.contextNote),
    droppingShown: conv.turns.some((t) => t.role === "assistant" && t.contextNote === "dropping"),
  };
  // Los turnos que vuelven antes del presupuesto (las rutas
  // fijas, la guía forzada, la bifurcación del agente) no
  // traen el dato: sin dato no hay decisión y no se guarda
  // nota, la misma tolerancia que la vista tenía.
  const decided: { note: "filling" | "dropping" | null } = result.contextNote
    ? decideContextNote(noteState, result.contextNote)
    : { note: null };
  // N1: el turno de la persona ya está empujado desde
  // antes de generar (el empuje previo); el asentamiento
  // empuja solo el asistente, y el par queda el mismo.
  conv.turns.push(
    {
      role: "assistant",
      text: result.text,
      route: result.route,
      judgeMode: result.judgeMode,
      judgeStatus: result.judgeStatus,
      provenance: provenanceForStorage(result.provenance),
      sources: panelSources,
      evidence: result.evidence,
      warnings: result.warnings,
      // L-7: las señales del resultado se guardan con el turno
      // para que la superficie las enseñe; no cruzan el puente
      // para morir sin lector.
      timedOut: result.timedOut,
      researchPreempted: result.researchPreempted,
      // E10 (paso 5): el informe de la investigación, con su
      // estilo, sus cuatro formas y sus recibos, y el id de su
      // documento guardado en la memoria cifrada.
      research: result.research,
      researchReportId: researchReportId ?? undefined,
      // G-1 en su variante A-2 (dirimen del asiento): la marca de
      // parada se persiste como sus hermanas, para que el turno
      // parado por el bloqueo o por el botón enseñe su estado al
      // reabrir la conversación, no solo en la sesión en que paró.
      stopped: result.stopped,
      contextNote: decided.note ?? undefined,
      at: now,
    },
  );
  conv.updatedAt = now;
  if (autoTitles && conv.turns.length === 2) conv.title = args.text.slice(0, 60);
  // El guardado del par asentado, con su poda y su
  // retención de la forma (c), vive en el ayudante que el
  // asentamiento del fallo comparte (saveSettledTurns).
  await saveSettledTurns(conv, bornWithThisTurn);
  // El resumen guardado: al crecer la conversación, los turnos
  // viejos se condensan con el productor de resúmenes (la misma
  // fachada, E-6) y quedan en el almacén cifrado.
  void maybeSummarize(conv, lang);
  return {
    ok: true,
    result: {
      text: result.text,
      route: result.route,
      judgeMode: result.judgeMode ?? null,
      judgeStatus: result.judgeStatus ?? null,
      sources: result.sources,
      evidence: result.evidence,
      warnings: result.warnings,
      stopped: result.stopped,
      timedOut: result.timedOut,
      contextNote: result.contextNote ?? null,
      researchPreempted: result.researchPreempted,
      research: result.research,
      researchReportId: researchReportId ?? undefined,
      researchSessionId: researchSessionId ?? undefined,
      generationModelResident: result.generationModelResident,
    },
    conversation: conv,
  };
}

/**
 * La poda de las sesiones guardadas, espejo del móvil
 * (MainActivity: podarSesionesGuardadas): si el campo
 * `maxSavedSessions` pone un tope y la lista lo excede, se
 * conservan las de `updatedAt` más reciente hasta el tope y
 * siempre la del turno en curso; con el campo en 0 no hay
 * tope y no sale ninguna. Corre en el asentamiento del
 * turno, antes del guardado que sigue, de modo que el blob
 * sellado ya es el podado; no corre al desbloquear ni en
 * ningún otro guardado, y la lista en memoria y el blob no
 * divergen jamás. Si el almacén no responde, manda el
 * compuesto por defecto (tope 10), el mismo espíritu que la
 * puerta del resumidor. Podar es orden de la casa, no
 * condición del turno: un fallo aquí deja la lista intacta
 * y el turno sigue.
 */
async function pruneSavedSessions(currentId: string): Promise<void> {
  try {
    const memory = await getMemorySettings().catch(() => DEFAULT_MEMORY_SETTINGS);
    const max = memory.maxSavedSessions;
    if (max <= 0 || conversations.length <= max) return;
    const keep = new Set(
      [...conversations]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, max)
        .map((c) => c.id),
    );
    keep.add(currentId);
    conversations = conversations.filter((c) => keep.has(c.id));
  } catch {
    /* la poda es orden de la casa, no condición del turno */
  }
}

async function maybeSummarize(conv: Conversation, lang: Lang): Promise<void> {
  // A-2: el ajuste de resumen automático GOBIERNA: apagado, no
  // se resume. Antes la casilla escribía y releía su valor en un
  // circuito cerrado y esta función resumía sin leerla jamás.
  // Cableado, pieza 2: la puerta cobra el campo
  // `historyTurnThreshold` del ajuste, en la forma del móvil
  // (ChatScreen.kt: tal vez resumir lee el umbral del ajuste y
  // la puerta es `<= umbral`). El literal 10 que corría aquí no
  // tenía fuente en el móvil. CAMBIO DE CONDUCTA DECLARADO:
  // sin ajuste escrito, la puerta pasa de 10 a 6 turnos sin
  // resumir, el espejo del defecto del móvil; la batería de la
  // pieza lo certifica con su caso del defecto. Si el almacén
  // no responde, manda el compuesto por defecto entero, el
  // mismo espíritu que el resto de lecturas de esta carcasa.
  const memory = await getMemorySettings().catch(() => DEFAULT_MEMORY_SETTINGS);
  if (memory.autoSummarize === false) return;
  const unsummarized = conv.turns.length - conv.summarizedTurns;
  if (unsummarized <= memory.historyTurnThreshold) return;
  const slice = conv.turns.slice(conv.summarizedTurns, conv.turns.length - 6);
  if (slice.length === 0) return;
  try {
    const summary = await summarizeConversation(
      slice.map((t) => ({ role: t.role, text: t.text })),
      conv.summary,
      lang,
      // #116: la vida del trabajo de fondo. Al volver de
      // la espera del motor, el resumen solo se escribe
      // si su conversación sigue siendo una conversación
      // viva de esta sesión: si se borró, si el borrado
      // total la barrió o si la bóveda se bloqueó a mitad,
      // el productor descarta y aquí no se escribe nada.
      { isCurrent: () => session !== null && conversations.includes(conv) },
    );
    // Diferido (el motor estaba ocupado) o descartado
    // (su conversación murió durante la espera): no se
    // escribe nada y el corte de turnos no avanza; el
    // próximo turno lo reintentará por la puerta de
    // siempre.
    if (summary === null) return;
    conv.summary = summary;
    conv.summarizedTurns += slice.length;
    await saveConversations();
  } catch {
    /* el resumen es una mejora, no una condición del turno */
  }
}

// ---------------------------------------------------------------------
// Modelos, ajustes y el Acerca de
// ---------------------------------------------------------------------

function machineSnapshot(): MachineSnapshot {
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
function licenseFields(entry: { license: string }): {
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

function modelList(): unknown {
  const d = dirs();
  const resident = llamaEngine.getModelInfo()?.filename ?? null;
  const residentBase = resident ? resident.split("/").pop() : null;
  return DESKTOP_CATALOG.map((entry) => {
    const installed = existsSync(path.join(d.models, `${entry.id}.gguf`));
    const snapshot = machineSnapshot();
    const plan = installed ? planDesktopContext(entry, snapshot) : null;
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

function recommendation(): unknown {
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

/**
 * El gestor de modelos de E4 (paso 6): singleton perezoso del
 * proceso principal. Su `loadEngine` se cablea a la fachada del
 * turno, para que el residente de la superficie sea el mismo
 * que conversa (un solo residente en la app, como manda
 * DISENO §4.1); el gestor planea y la fachada obedece (un
 * solo plan manda en la carga, H-3) y reporta de vuelta el
 * contexto real por `contextSize`. El gestor aporta lo
 * que la carcasa no tenía: censo con huella, descargas con
 * progreso y pausa, descarte, y las tarjetas derivadas.
 */
let modelManager: ModelManager | null = null;
async function manager(): Promise<ModelManager> {
  if (!modelManager) {
    modelManager = await ModelManager.open(dirs().models, {
      loadEngine: async (entry, contextSize, kvCacheType) => {
        // VEL-3B: el tipo de KV del plan del gestor manda en
        // la fachada. H-3 (ronda 9): también su contexto — el
        // aprobado llega verbatim y la fachada ya no planea
        // un segundo contexto para esta carga.
        await llamaEngine.load(`${entry.id}.gguf`, kvCacheType, { contextSize });
        return {
          unload: () => llamaEngine.unload(),
          countTokens: (text: string) => llamaEngine.countTokens(text),
          contextSize: llamaEngine.getModelInfo()?.nCtx,
          // VEL-4: la lectura de vuelta de la fachada, para
          // que la medición de G-1 enseñe la aceleración
          // que corrió de verdad.
          loadReadback: llamaEngine.getLoadReadback(),
        };
      },
      // H-1 (ronda 9): el factor del CrashGuard para el plan
      // de cada activación. La fachada es la dueña del
      // registro; el gestor solo pide el factor ya asentado
      // por esta costura, nunca abre el fichero.
      crashSafety: () => llamaEngine.settleCrashGuard(),
      // M-02-P: cada reciclado de la válvula deja su lectura
      // asentada en el registro local (una línea JSON por evento,
      // junto a los demás datos de la app), para que el dirimen de
      // M-02 tenga uso real acumulado que leer. Solo eventos: en
      // una sesión sin deriva el fichero ni nace. Un fallo del
      // apéndice no toca la activación que lo disparó.
      onRecycle: (info) => {
        const line = JSON.stringify({ at: new Date().toISOString(), ...info }) + "\n";
        void appendFile(path.join(dirs().base, "m02-registro.jsonl"), line, "utf8").catch(() => undefined);
      },
      // G-1: la medición de cada carga se asienta en la
      // telemetría local (la base cifrada: vive y muere con
      // los datos de la app, nunca sale del aparato) y el
      // mapa del gestor se hidrata de ella al abrir.
      recordLoadMeasurement: (mm) => {
        recordModelLoadMeasurement({
          modelId: mm.modelId,
          ts: mm.ts,
          rssDeltaBytes: mm.memoryBytes,
          contextSize: mm.contextSize,
          gpuLayers: mm.gpuLayers,
          flashAttention: mm.flashAttention,
        });
      },
      loadMeasurements: async () =>
        (await listModelLoadMeasurements()).map((r) => ({
          modelId: r.modelId,
          ts: r.ts,
          memoryBytes: r.rssDeltaBytes,
          contextSize: r.contextSize,
          gpuLayers: r.gpuLayers,
          flashAttention: r.flashAttention,
        })),
    });
  }
  return modelManager;
}

/**
 * G-1: el resumen de velocidades por nombre de fichero,
 * con su caché para la forma ligera: modelManagerData se
 * sondea cada 600 ms durante una descarga y la agregación
 * no se recompone en cada sondeo; la forma completa la
 * refresca y la ligera reutiliza la última compuesta.
 */
let speedSummaryCache: Map<string, ModelSpeedSummary> | null = null;

async function currentSpeedSummaries(light: boolean): Promise<Map<string, ModelSpeedSummary>> {
  if (light && speedSummaryCache) return speedSummaryCache;
  const list = await modelSpeedSummaries();
  const speeds = new Map(list.map((s) => [s.modelId, s]));
  speedSummaryCache = speeds;
  return speeds;
}

/** La tarjeta del gestor, serializada para la superficie. */
function serializeCard(
  m: ModelManager,
  card: ModelCard,
  speeds: Map<string, ModelSpeedSummary>,
  lang: Lang,
): unknown {
  const w = card.plan?.workingSet;
  // G-1: lo medido en esta computadora, cosido de sus dos
  // registros: la velocidad, que la fachada asienta con el
  // nombre de fichero, y la carga, que el gestor asienta
  // con el id del catálogo. Sin ninguno de los dos, el
  // campo es null entero: la superficie distingue «nada
  // medido» de «medido», nunca pinta un cero como medida.
  const load = m.measurementFor(card.entry.id);
  const provenContextSize = m.provenContextFor(card.entry.id);
  const speed = speeds.get(`${card.entry.id}.gguf`);
  const measured =
    load === null && !speed
      ? null
      : {
          speedTokPerSec: speed?.speedTokPerSec ?? null,
          generations: speed?.generations ?? 0,
          memoryBytes: load?.memoryBytes ?? null,
          contextSize: load?.contextSize ?? null,
          gpuLayers: load?.gpuLayers ?? null,
          flashAttention: load?.flashAttention ?? null,
          measuredAt: Math.max(speed?.lastTs ?? 0, load?.ts ?? 0),
        };
  return {
    id: card.entry.id,
    label: card.entry.label,
    plainLabel: plainModelLabel(card.entry.label),
    kind: card.entry.kind,
    role: card.entry.role,
    license: card.entry.license,
    ...licenseFields(card.entry),
    // F-22: la ficha enseña la descripción gobernada por
    // idioma de sesión (src/content/support.ts), nunca el
    // asiento interno del catálogo, que no sale del
    // principal. Para el bge, null: no se registra.
    description: modelDescription(card.entry.id, lang),
    sizeBytes: card.entry.fileBytes,
    installed: card.disk.kind === "installed",
    resident: card.resident,
    fit: card.plan?.fit ?? "unknown",
    redSource: card.redSource,
    contextSize: card.plan?.contextSize ?? null,
    // VEL-3B: el tipo de KV que el plan declara, para que la
    // superficie lo enseñe como hecho del plan.
    kvCacheType: card.plan?.kvCacheType ?? null,
    breakdown: w
      ? {
          weights: w.weightsBytes,
          kv: w.kvBytes,
          compute: w.computeBytes,
          logits: w.logitsBytes,
          total: w.totalBytes,
        }
      : null,
    budgetBytes: card.plan?.budgetBytes ?? null,
    degradation: card.degradation,
    recommended: card.recommended,
    state: card.state,
    action: card.action,
    transfer: card.transfer ?? null,
    error: m.errorFor(card.entry.id)?.kind ?? null,
    measured,
    // Paridad 0.1.121 p13: el mayor contexto probado aquí.
    provenContextSize,
  };
}

async function modelManagerData(light = false): Promise<Record<string, unknown>> {
  const m = await manager();
  if (!light) await m.refresh();
  const speeds = await currentSpeedSummaries(light);
  return {
    ok: true,
    models: m.cards().map((c) => serializeCard(m, c, speeds, prefs.lang)),
    recommendation: recommendation(),
  };
}

function systemName(): string {
  const t = osType();
  if (t === "Windows_NT") return `Windows ${osRelease()}`;
  if (t === "Darwin") return `macOS ${osRelease()}`;
  return `${t} ${osRelease()}`;
}

async function buildInfo(): Promise<string> {
  try {
    const raw = await readFile(path.join(app.getAppPath(), "build-info.json"), "utf8");
    const parsed = JSON.parse(raw) as { build?: string };
    return typeof parsed.build === "string" ? parsed.build : "dev";
  } catch {
    return "dev";
  }
}

async function aboutData(): Promise<unknown> {
  const lang = prefs.lang as SupportLang;
  const resident = llamaEngine.getModelInfo()?.filename ?? null;
  const residentBase = resident ? resident.split("/").pop() : null;
  const residentEntry = residentBase
    ? DESKTOP_CATALOG.find((e) => residentBase === `${e.id}.gguf`)
    : undefined;
  const report = composeProblemReport(lang, {
    version: app.getVersion(),
    system: systemName(),
    memoryClass: `${Math.max(1, Math.round(totalmem() / 1024 ** 3))} GB`,
    modelName: residentEntry?.label ?? null,
    lastError: lastError ? `${lastError.reason} · ${lastError.at}` : null,
  });
  return {
    version: app.getVersion(),
    build: await buildInfo(),
    repoUrl: "github.com/Nido007-cmyk/Nido008",
    repoOpenUrl: "https://github.com/Nido007-cmyk/Nido008",
    reportOpenUrl: "https://github.com/Nido007-cmyk/Nido008/issues/new",
    copyrightLine: "Copyright (c) 2026 NIDO contributors",
    solanaAddress: SOLANA_ADDRESS,
    baseAddress: BASE_ADDRESS,
    salvoraNote: SALVORA_NOTE[lang],
    report,
    // La tarjeta del móvil, con su enlace fijado contra la
    // release de Android vigente el día de esta cura (etiqueta
    // y fecha en la constante MOBILE_CARD_URL de
    // src/content/support.ts; ENCARGO-E13 §5.1, momento 1).
    mobileCardUrl: MOBILE_CARD_URL,
    machine: hostname(),
  };
}

/**
 * La vista de la sección de paquetes (paso 8 de E5): las filas
 * de la derivación del núcleo en su forma serializable, con la
 * nota de SALVORA servida de la fuente única en el idioma de la
 * interfaz (su segunda sede). El aviso de otro modelo de
 * embeddings viaja como bandera: es un aviso, no un estado.
 */
async function packsData(): Promise<{
  rows: {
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
  }[];
  note: string;
}> {
  const lang = prefs.lang as SupportLang;
  const rows = await derivePackSectionRows();
  return {
    rows: rows.map((r) => ({
      kind: r.kind,
      key: r.key,
      name: r.name,
      origin: r.origin,
      originLabel: r.originLabel,
      edition: r.edition,
      state: r.state,
      canInstall: r.canInstall,
      canRemove: r.canRemove,
      filename: r.filename,
      importedAt: r.importedAt,
      verified: r.verified,
      embeddingWarning: r.embeddingWarning != null,
    })),
    note: packSectionNote(lang),
  };
}

/**
 * Las secciones del lector de guías (B-1): por cada paquete
 * instalado con guías, su id, su etiqueta y sus guías desde
 * el núcleo, en su orden. Un paquete sin guías no abre
 * sección y un fallo de lectura de un paquete lo deja fuera,
 * nunca tumba el índice entero: la misma composición que la
 * pantalla del móvil hace sobre el mismo núcleo.
 */
async function packGuideSections(): Promise<
  { packId: string; name: string; guides: PackGuideEntry[] }[]
> {
  const known = await knowledgePacks();
  const sections: { packId: string; name: string; guides: PackGuideEntry[] }[] = [];
  for (const pack of known) {
    const guides = await listPackGuides(pack.id).catch(() => [] as PackGuideEntry[]);
    if (guides.length > 0) sections.push({ packId: pack.id, name: pack.label, guides });
  }
  return sections;
}

async function libraryData(): Promise<{
  packs: { id: string; name: string; outdated: boolean }[];
  factCount: number;
  places: {
    id: string;
    name: string;
    dataDate: string;
    totalPlaces: number;
    counts: Record<string, number>;
  }[];
}> {
  // El censo honesto de la Biblioteca (auditoría de la
  // Biblioteca): los paquetes que están en el dispositivo, por
  // su nombre para personas — los de catálogo que la puerta de
  // E5 descarga y los importados por fichero, que knowledgePacks
  // ya reúne con el nombre del registro de importación — y el
  // total de datos verificados una sola vez, no un contador
  // idéntico pintado en cada fila. Un paquete desactualizado se
  // enseña con su estado, no desaparece en silencio.
  try {
    const all = await loadAllPackFacts();
    const outdated = new Set(all.outdatedPacks);
    const known = await knowledgePacks();
    const rows: { id: string; name: string; outdated: boolean }[] = [];
    for (const pack of known) {
      let present = false;
      try {
        present = existsSync(packsDataPath(pack.filename));
      } catch {
        present = false;
      }
      if (!present) continue;
      rows.push({ id: pack.id, name: pack.label, outdated: outdated.has(pack.label) });
    }
    // E14 (superficie E-1, por este mismo canal: Δ 0 canales):
    // el resumen de cada paquete de lugares instalado — su
    // fecha de datos y sus conteos por categoría, con
    // asistencia e intemperie por separado — leído por el
    // lector de la capa, que solo abre lo que la puerta
    // instaló y la pareja resumió.
    const { installedPlacesSummaries } = await import("../../src/rag/places.js");
    const places = installedPlacesSummaries().map(({ entry, summary }) => ({
      id: entry.id,
      name: entry.label,
      dataDate: summary.dataDate,
      totalPlaces: summary.placeCount,
      counts: summary.countsByCategory as Record<string, number>,
    }));
    return { packs: rows, factCount: all.facts.length, places };
  } catch {
    return { packs: [], factCount: 0, places: [] };
  }
}

/**
 * AJ-1: la foto de la sección Emergencia — la región vigente
 * (la elección guardada o, sin elección, la del dispositivo),
 * los países que los packs instalados cubren y las tarjetas
 * de la región vigente, compuestas por la maquinaria pura de
 * packFacts: la carcasa no compone ni una letra. La carga va
 * por su propia vía (loadAllPackFacts cachea el contenido
 * por tamaño y fecha: la segunda carga comprueba los
 * ficheros, no los reparsea). Sin pack o sin hechos de la
 * región, la tarjeta es null y la vista enseña su estado
 * honesto; el bootstrap cobra el campo con su caída a null.
 */
/**
 * H-3: el escritor del espejo público de la región. Solo
 * un código bien formado entra; el espejo no se mueve si
 * ya dice lo mismo, y su persistencia es la de las prefs.
 */
async function mirrorEmergencyRegion(code: string): Promise<void> {
  if (!/^[A-Z]{2}$/.test(code)) return;
  if (prefs.emergencyRegion === code) return;
  prefs = { ...prefs, emergencyRegion: code };
  await savePrefs().catch(() => undefined);
}

/**
 * H-3: la foto de la superficie de emergencias con la
 * bóveda bloqueada. Se compone sin sesión y sin tocar
 * ningún fichero sellado: la región gobernada es el
 * espejo de las prefs y, sin espejo, la del dispositivo
 * (la misma cadena de gobierno que la sección viva, con
 * el espejo en el lugar de la elección que no se puede
 * leer); las caras fijas salen de la tabla sellada del
 * núcleo; y la tarjeta del número sigue la bifurcación
 * de siempre: el pack que cubre la región manda, sin
 * pack manda la tabla de código, y sin ninguna de las
 * dos el suelo honesto que no inventa números. Los
 * packs son contenido público: se leen por su pin, sin
 * clave.
 */
async function lockedEmergencyPhoto(lang: FactLang) {
  const region = prefs.emergencyRegion ?? deviceRegion();
  const { regions, facts } = await loadAllPackFacts();
  const table = lockedEmergencyTable(lang, region);
  const card = region ? emergencyCard(region, lang, regions, facts) : null;
  const crisis = region ? crisisCard(region, lang, regions, facts) : null;
  let numberText: string | null = null;
  if (!card) {
    if (table.number) {
      numberText = table.number;
    } else {
      const packNames = emergencyRegions(lang, regions, facts).map((r) => r.name);
      const names =
        packNames.length > 0
          ? packNames
          : EMERGENCY_NUMBERS.map((x) =>
              lang === "pt" ? x.label.pt.replace(/^(nos|no|na|em) /, "") : x.label[lang],
            );
      numberText = unknownCountryText(lang, false, names);
    }
  }
  return {
    region,
    selfHarm: table.selfHarm,
    coSymptoms: table.coSymptoms,
    coHazard: table.coHazard,
    numberText,
    card,
    crisis,
  };
}

async function emergencyPhoto(lang: FactLang) {
  // getEmergencyRegion ya cae a la región del dispositivo
  // cuando no hay elección guardada; su null es honesto
  // (ni elección ni región legible en la configuración).
  const region = await getEmergencyRegion().catch(() => null);
  const { regions, facts } = await loadAllPackFacts();
  return {
    region,
    countries: emergencyRegions(lang, regions, facts),
    card: region ? emergencyCard(region, lang, regions, facts) : null,
    crisis: region ? crisisCard(region, lang, regions, facts) : null,
  };
}

async function diskStats(): Promise<{ diskUsedBytes: number | null; diskTotalBytes: number | null }> {
  try {
    const { statfs } = await import("node:fs/promises");
    const st = await statfs(app.getPath("userData"));
    const total = Number(st.blocks) * Number(st.bsize);
    const free = Number(st.bfree) * Number(st.bsize);
    return { diskUsedBytes: total - free, diskTotalBytes: total };
  } catch {
    return { diskUsedBytes: null, diskTotalBytes: null };
  }
}

const EXTERNAL_ALLOWLIST = [
  "https://github.com/Nido007-cmyk/Nido008",
  "https://github.com/Nido007-cmyk/Nido/releases",
  "https://salvorapacks.com",
];

// ---------------------------------------------------------------------
// Instalación de los canales
// ---------------------------------------------------------------------

// Puerta .ics/.vcf: la forma común de los dos resúmenes
// del núcleo, para viajar al renderizador como DTO con
// códigos. El núcleo describe en español; la superficie
// compone en el idioma de la persona, así que cada
// descarte conocido se clasifica por su razón exacta y
// solo el desconocido viaja con el texto del núcleo
// como caída. Los conteos viajan como números y los
// grupos nombrados como cuenta entera con los primeros
// 50 nombres: el núcleo los trae como listas sin
// cortar, y el corte vive en este DTO.
interface AgendaImportRawSummary {
  rejected: string | null;
  total: number;
  enterCount: number;
  recurring: number;
  alreadyPresent: number;
  merged: number;
  discarded: Array<{ what: string; reason: string }>;
  named: {
    exdate: string[];
    valarm: string[];
    unboundedRrule: string[];
    tzid: string[];
    withoutUid: number;
    truncatedFields: number;
  } | null;
}

// H-8: los dos DTO de la importación se exportan para
// su batería (agendaImportDto.test.ts), en la forma de
// las exportaciones para batería que este fichero ya
// tiene: el vocabulario entero del núcleo queda cobrado
// código a código y una prosa nueva o cambiada rompe la
// batería en vez de llegar a la pantalla.
export function agendaDiscardedDto(what: string, reason: string): {
  code: string;
  label: string | null;
  prop: string | null;
  text: string;
} {
  const label = /«([^»]*)»/.exec(what)?.[1] ?? null;
  let code = "other";
  let prop: string | null = null;
  if (reason === "sin DTSTART") code = "event-no-start";
  else if (reason === "DTSTART fuera del subconjunto de v1") code = "event-start-out-of-subset";
  else if (reason.startsWith("su recurrencia pasa de 2.000")) code = "event-too-many-occurrences";
  else if (reason.startsWith("RRULE fuera del subconjunto")) code = "recurrence-out-of-subset";
  else if (reason === "pasa de 64 KB desplegada") {
    code = "property-too-large";
    prop = /^la propiedad (\S+) de/.exec(what)?.[1] ?? null;
  } else if (reason === "la ficha de NIDO no guarda fotos en v1") code = "photo-not-stored";
  else if (reason === "sin FN") code = "card-no-name";
  // Curas 5 y 9 de la ronda 5: las dos razones nuevas
  // de los importadores ganan su código en la misma
  // pasada en que nacen en el núcleo.
  else if (reason === "fecha imposible") code = "card-bad-birthday";
  else if (reason === "el fichero termina a mitad de bloque") code = "block-unclosed";
  return { code, label, prop, text: `${what} — ${reason}` };
}

export function agendaImportSummaryDto(raw: AgendaImportRawSummary): {
  rejectedCode: string | null;
  rejectedText: string | null;
  total: number;
  enter: number;
  alreadyPresent: number;
  recurring: number;
  merged: number;
  discarded: ReturnType<typeof agendaDiscardedDto>[];
  named: {
    exdate: { count: number; names: string[] };
    valarm: { count: number; names: string[] };
    unboundedRrule: { count: number; names: string[] };
    tzid: { count: number; names: string[] };
    withoutUid: number;
    truncatedFields: number;
  } | null;
} {
  let rejectedCode: string | null = null;
  let rejectedText: string | null = null;
  if (raw.rejected) {
    if (raw.rejected.includes("25 MB")) rejectedCode = "too-large";
    else if (raw.rejected.includes("línea física")) rejectedCode = "line-too-long";
    else if (raw.rejected.includes("20.000")) rejectedCode = "too-many";
    else rejectedText = raw.rejected;
  }
  const capGroup = (names: string[]) => ({ count: names.length, names: names.slice(0, 50) });
  return {
    rejectedCode,
    rejectedText,
    total: raw.total,
    enter: raw.enterCount,
    alreadyPresent: raw.alreadyPresent,
    recurring: raw.recurring,
    merged: raw.merged,
    discarded: raw.discarded.map((d) => agendaDiscardedDto(d.what, d.reason)),
    named: raw.named
      ? {
          exdate: capGroup(raw.named.exdate),
          valarm: capGroup(raw.named.valarm),
          unboundedRrule: capGroup(raw.named.unboundedRrule),
          tzid: capGroup(raw.named.tzid),
          withoutUid: raw.named.withoutUid,
          truncatedFields: raw.named.truncatedFields,
        }
      : null,
  };
}

// La vista previa y el commit comparten el motor: el
// núcleo con `confirmed: false` no escribe nada (su
// resumen R4), y con `confirmed: true` guarda y arma
// los avisos en la misma transacción de cada almacén.
async function runAgendaImport(
  kind: "ics" | "vcf",
  text: string,
  confirmed: boolean,
): Promise<{ raw: AgendaImportRawSummary; inserted: number }> {
  if (kind === "ics") {
    const { importIcs } = await import("../../src/agent/memory/calendarIcs.js");
    const { summary, inserted } = await importIcs(text, { confirmed });
    return {
      inserted,
      raw: {
        rejected: summary.rejected,
        total: summary.totalEvents,
        enterCount: summary.enter.length,
        recurring: summary.enter.filter((d) => d.rrule !== null).length,
        alreadyPresent: summary.alreadyPresent,
        merged: 0,
        discarded: summary.discarded,
        named: summary.named,
      },
    };
  }
  const { importVcf } = await import("../../src/agent/memory/contactVcf.js");
  const { summary, inserted } = await importVcf(text, { confirmed });
  return {
    inserted,
    raw: {
      rejected: summary.rejected,
      total: summary.totalCards,
      enterCount: summary.enter.length,
      recurring: 0,
      alreadyPresent: summary.alreadyPresent,
      // Cura 3 de la ronda 5: el conteo de fusionadas
      // viaja al renderizador, y con él los grupos de
      // la cura 10 (la .vcf solo trae el de campos
      // recortados; los demás viajan vacíos).
      merged: summary.merged,
      discarded: summary.discarded,
      named: {
        exdate: [],
        valarm: [],
        unboundedRrule: [],
        tzid: [],
        withoutUid: 0,
        truncatedFields: summary.truncatedFields,
      },
    },
  };
}

export async function installServices(): Promise<void> {
  // El cierre de la ventana drena las confirmaciones pendientes
  // (H-1): ninguna promesa del loop queda colgada sin proceso.
  app.on("before-quit", () => {
    drainPendingConfirms();
    // H-5 (ronda 9): la salida ordenada estampa la salida
    // limpia en el registro de sesión nativa, para que el
    // cruce del próximo arranque no la lea como una muerte.
    llamaEngine.stampNativeSessionCleanExit();
  });
  app.on("window-all-closed", () => drainPendingConfirms());
  // E11 (paso 7): la llegada en frío: si el arranque trae
  // un enlace en sus argumentos, queda retenido antes de
  // que exista ventana, para entregarlo tras el desbloqueo.
  noteLinkFromArgv(process.argv);
  // Superficies de bóveda (PAQ-2): si un borrado total
  // quedó a mitad, su marcador durable sigue en la base
  // y el borrado se completa AQUÍ, antes de crear
  // directorios, de leer las prefs y de que la app
  // enseñe nada (la recuperación de la forma del móvil,
  // R13). Si ni así se completa, el marcador queda
  // puesto y el siguiente arranque lo reintenta: un
  // estado a medio borrar nunca se sirve como si fuera
  // el primer día ni como si fuera el de antes.
  const wipeInterruptedAtBoot = wipeInterrupted(dirs().base);
  if (wipeInterruptedAtBoot) {
    try {
      wipeAllState(dirs().base);
    } catch {
      /* el marcador queda puesto: el siguiente arranque reintenta */
    }
  }
  await mkdir(dirs().vault, { recursive: true });
  await mkdir(dirs().store, { recursive: true });
  await mkdir(dirs().knowledge, { recursive: true });
  await mkdir(dirs().models, { recursive: true });
  await loadPrefs();
  // Cargo 4 · P-B2: si este arranque completó un borrado
  // marcado, un desenlace de borrado asentado no se sirve
  // a la bóveda nueva que nazca tras él: se descarta en
  // el mismo acto, tras cargar las prefs. El descarte es
  // solo en memoria: la compleción ya borró el fichero
  // de prefs con el censo, y guardarlo lo resucitaría.
  if (wipeInterruptedAtBoot && prefs.surgeryOutcome?.gesture === "wipe") {
    prefs = { ...prefs, surgeryOutcome: undefined };
  }
  if (wipeInterruptedAtBoot && pendingSurgeryOutcome?.gesture === "wipe") {
    pendingSurgeryOutcome = null;
  }
  // Canal D-1(a), paso 0 (decisión del dueño del 2026-11-26):
  // el diario de una restauración cortada se cobra TAMBIÉN
  // en el arranque, no solo al desbloquear. La cura 2 de la
  // ronda 2 lo consume en el asiento de desbloqueo
  // (`settlePendingRotation`), pero con la puerta nueva una
  // restauración puede cortarse sin que exista desbloqueo
  // que lo cobre — el proceso muere a mitad de sustitución
  // y la persona vuelve olvidada de su contraseña — y el
  // estado mixto no puede esperar a una contraseña que
  // quizá no llegue. Aquí el diario se deshace o, si algo
  // no cuadra, queda en su sitio para el asiento del
  // desbloqueo: fail-closed como la cura manda, nunca un
  // estado mixto servido como bueno. El hecho se enseña en
  // la puerta (`restoreUndoneAtBoot` en la foto).
  restoreUndoneAtBoot = false;
  try {
    await closeSurgeryHandles();
    if (
      (await recoverPendingRestore({ dir: dirs().base, vaultDir: dirs().vault })) ===
      "recovered"
    ) {
      restoreUndoneAtBoot = true;
    }
  } catch {
    /* el diario queda en su sitio: lo cobra el asiento del desbloqueo */
  }
  // O-12: el historial de acciones persiste desde el arranque
  // de los servicios: el sumidero del registro queda conectado
  // y cada entrada se guarda en la base cifrada cuando la
  // bóveda está abierta (sin base, queda solo en memoria).
  startActionLogPersistence();
  // E8 (paso 3): el ejecutor de avisos arranca con los servicios:
  // su reloj corre desde la agenda de disparo también con la
  // bóveda bloqueada, que es su razón de ser. El paso 4 le da
  // además los textos del despacho en el idioma de la persona
  // y el ajuste de enseñar texto de §5.3.
  startNoticeRuntime({
    isVaultOpen: () => session != null,
    texts: () => dispatchTextsFromStrings(stringsFor(prefs.lang)),
    showText: async () => {
      const { getNoticesShowText } = await import("../../src/models/settings.js");
      return getNoticesShowText();
    },
  });
  // E8 (paso 8): el disparo de tareas programadas — revisión
  // al desbloquear, cada 60 s y al volver la ventana a primer
  // plano, con las tres guardas del móvil en su módulo.
  startTaskRuntime({
    isVaultOpen: () => session != null,
    isTurnInFlight: () => inFlightTurn != null,
    isModelReady: () => llamaEngine.isLoaded,
    lang: () => prefs.lang,
    strings: () => stringsFor(prefs.lang),
    // Cura 4 de la ronda 4: la puerta del aviso de fin
    // de tarea se sirve de las mismas fuentes que la
    // del ejecutor de avisos (sesión y ajuste de
    // enseñar texto), con el título de familia y el
    // cuerpo genérico de la familia de tarea.
    noticeGate: async () => {
      const { getNoticesShowText } = await import("../../src/models/settings.js");
      const showText = await getNoticesShowText().catch(() => true);
      const texts = dispatchTextsFromStrings(stringsFor(prefs.lang));
      return {
        withText: session != null && showText,
        familyTitle: texts.kindTitle("task"),
        genericBody: texts.genericBody("task"),
      };
    },
  });
  app.on("browser-window-focus", () => pokeTaskRuntime());
  // E8 (paso 6): la carcasa de avisos — la bandeja del
  // residente y el canal del SO — se instala con los
  // servicios: registra el sumidero de las notificaciones y
  // obedece el residente ya decidido. El estado de su menú
  // sale de la agenda (horas y números, nunca contenido) y
  // del contador de avisos sin atender.
  {
    const { getNoticesResident, getNoticesAutostart } = await import("../../src/models/settings.js");
    const residentOn = (await getNoticesResident().catch(() => undefined)) === true;
    // El arranque con el sistema se reaplica desde su
    // interruptor: si su fuente real se borró por fuera, la
    // elección de la persona vuelve a escribirse.
    const autostartOn = await getNoticesAutostart().catch(() => false);
    try {
      if (autostartEnabledNow() !== autostartOn) applyAutostart(autostartOn);
    } catch { /* la fuente del SO manda; Ajustes enseña su estado real */ }
    installNoticeShell(
      {
        texts: () => trayTextsFromStrings(stringsFor(prefs.lang), stringsFor("en")),
        status: async () => {
          const { readNoticeAgenda } = await import("../../src/agent/memory/noticeAgenda.js");
          const agenda = await readNoticeAgenda().catch(() => ({ entries: [], pending: [], preFiredFor: {} }));
          const now = Date.now();
          const future = agenda.entries.filter((e) => e.nextFireAt > now).sort((a, b) => a.nextFireAt - b.nextFireAt);
          const timerEnd = future.find((e) => e.kind === "timer");
          let unattended = agenda.pending.length;
          if (session) {
            const { listNoticeView } = await import("../../src/agent/memory/noticeStore.js");
            const rows = await listNoticeView().catch(() => []);
            unattended = rows.filter((n) => n.state === "fired" || n.state === "missed").length;
          }
          return {
            nextFireAt: future[0]?.nextFireAt ?? null,
            nearestTimerEnd: timerEnd?.nextFireAt ?? null,
            unattended,
            now,
          };
        },
        onNotificationAction: async (noticeId, action) => {
          // Cura 16 de la ronda 2 (H-18): la guarda de la
          // familia de canales. Con la bóveda bloqueada la
          // acción no se intenta contra la base cerrada y
          // el descarte queda asentado con su razón, no en
          // el vacío (antes la promesa rechazaba sin que
          // nadie la recogiera y la acción se perdía).
          if (!session) {
            lastError = { reason: "notification-action-locked", at: new Date().toISOString() };
            return;
          }
          const store = await import("../../src/agent/memory/noticeStore.js");
          const now = Date.now();
          if (action === "done" || action === "discard") await store.markDone(noticeId);
          else if (action === "snooze") await store.snoozeNotice(noticeId, now + 10 * 60_000, now);
          else if (action === "pause") await store.pauseTimer(noticeId, now);
          else if (action === "resume") await store.resumeTimer(noticeId, now);
          refreshTrayMenu();
        },
      },
      residentOn,
    );
  }
  // El directorio de modelos se registra ya: el censo de presencia
  // y la recomendación de S-8 se miden antes de desbloquear.
  setLlamaModelsDir(dirs().models);
  // H-3: el directorio de paquetes se registra también ya, y
  // no se desregistra al bloquear (abajo): los paquetes son
  // contenido público, leído por su pin de integridad y no
  // descifrado, la misma clase que los modelos; la foto de
  // la Biblioteca del bootstrap ya los lee sin sesión, y la
  // superficie de emergencias bloqueada compone su tarjeta
  // con ellos. Sin este registro, la lectura sin sesión caía
  // al directorio de trabajo del proceso y la tarjeta del
  // pack no existía con la bóveda cerrada. Los directorios
  // de datos cifrados (conocimiento y almacén) conservan su
  // desregistro del §8.9 intacto.
  setPacksDataDir(path.join(dirs().store, "packs"));
  // A-1: aquí NO se lee el idioma sellado. Antes del registro
  // §8.9 la lectura cae al directorio por defecto y degrada al
  // idioma del dispositivo, que pisaba prefs.lang en cada
  // arranque: la app abría en el idioma del dispositivo desde la
  // puerta. El idioma se cobra al desbloquear (onUnlocked), con
  // los proveedores ya registrados.

  handle("nido:bootstrap", async () => ({
    ok: true,
    vault: { exists: vaultExists(), unlocked: session != null },
    prefs,
    strings: stringsFor(prefs.lang),
    models: modelList(),
    recommendation: recommendation(),
    conversations: session
      ? // C-3: «Recientes» ordena por actividad, no por creación.
        // UI-5: las marcadas para borrar no se sirven:
        // el pendiente esconde desde el principal.
        [...conversations]
          .filter((c) => !pendingDeletes.has(c.id))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((c) => ({
            id: c.id,
            title: c.title,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
            turns: c.turns,
            summary: c.summary,
            // Editar respuestas: la frontera del resumen
            // baja a la superficie, que solo ofrece la
            // edición en los turnos que aún viven como
            // texto (>= summarizedTurns).
            summarizedTurns: c.summarizedTurns,
          }))
      : [],
    about: await aboutData(),
    library: await libraryData(),
    // AJ-1: la foto de la sección Emergencia (la región
    // vigente, sus países y sus tarjetas); sin sesión, null:
    // la elección vive en los ajustes cifrados.
    emergency: session ? await emergencyPhoto(prefs.lang).catch(() => null) : null,
    // H-3: la foto de la superficie de emergencias con la
    // bóveda bloqueada (la tabla fija y el número de la
    // región gobernada, contenido público entero); con
    // sesión va null y manda la foto de la sección.
    emergencyLocked: session ? null : await lockedEmergencyPhoto(prefs.lang).catch(() => null),
    memorySettings: session ? await getMemorySettings().catch(() => null) : null,
    // Cargo 4 · P-A1: el canal del sistema, el dato que
    // gobierna el despacho real (el sumidero que la
    // carcasa registra al instalarse y el soporte de la
    // plataforma), no el permiso de la Web API del
    // renderizador. Se sirve siempre, como su fuente.
    noticesOsChannel: osNotificationSinkRegistered() && osNotificationsSupported(),
    noticesShowText: session ? await getNoticesShowText().catch(() => true) : true,
    // E8 (paso 6): el residente (null = aún no decidido), el
    // arranque leído de su fuente real del SO y la custodia
    // de las horas de la agenda.
    noticesResident: await getNoticesResident().catch(() => undefined) ?? null,
    noticesAutostart: autostartEnabledNow(),
    noticesCustody: noticeAgendaCustody(),
    // E9 (paso 5): los tres gobiernos de la sección Voz.
    voiceInputEnabled: session ? await getVoiceInputEnabled().catch(() => true) : true,
    readAloudEnabled: session ? await getReadAloudEnabled().catch(() => false) : false,
    voiceSystemReserveEnabled: session
      ? await getVoiceSystemReserveEnabled().catch(() => true)
      : true,
    // E10 (paso 1): el modo de investigación profunda, leído de
    // su ajuste (apagado por defecto, como en el móvil): la
    // superficie lo enseña en su chip y lo honra en cada turno.
    deepResearchMode: session ? await getDeepResearchMode().catch(() => false) : false,
    // #118-B: las tres perillas del grupo Motor de la casa
    // Evaluation viajan en la foto: sin superficie hasta
    // hoy, su única casa es esa vista y la pinta desde
    // aquí, como las demás.
    routingPreset: session ? await getRoutingPreset().catch(() => "balanced" as const) : "balanced",
    modelRoleAssignments: session ? await getModelRoleAssignments().catch(() => ({})) : {},
    adaptiveRoutingEnabled: session ? await getAdaptiveRoutingEnabled().catch(() => false) : false,
    // E11 (paso 1): la posición del ajuste de envío, leída
    // de su ajuste (Intro envía por defecto): el composer
    // y la hoja de atajos la honran en la posición vigente.
    sendOnEnter: session ? await getSendOnEnter().catch(() => true) : true,
    // E11 (paso 6): el escalón de tamaño del texto, leído
    // del almacén: la superficie aplica su factor a
    // --font-scale y el selector lo enseña en su sitio.
    fontScaleStep: session ? await getFontScale().catch(() => "standard" as const) : "standard",
    // E11 (O-1·E11): el desenlace de la rotación del
    // último desbloqueo, para que Seguridad lo enseñe.
    rotationOutcome,
    // Cargo 4 · P-B1/P-B2: el desenlace de la cirugía de
    // bóveda que falló tras el desmontaje, servido una
    // vez y consumido al servirlo, solo con sesión.
    surgeryOutcome: session ? await takeSurgeryOutcome().catch(() => null) : null,
    // Canal D-1(a), paso 0: el arranque deshizo el diario
    // de una restauración cortada. Se sirve también sin
    // sesión: la puerta lo enseña antes de desbloquear.
    restoreUndoneAtBoot,
    personality: session ? await getPersonalityId().catch(() => null) : null,
    guideVisited: session ? await getGuideVisited().catch(() => []) : [],
    // Espejo de H-10: la foto sirve el conjunto en memoria (el
    // que la compuerta obedece de verdad) y su estado: con la
    // lista ilegible la foto dice «unreadable» y la tarjeta de
    // permisos enseña su salida, no una lista vacía que se
    // leería como «todo encendido».
    disabledTools: session ? getDisabledTools() : [],
    disabledToolsState: session ? getToolPermissionsState() : "pending",
    // Espejo de H-3 del móvil: el tipo del bloqueo cuando la
    // lista es ilegible («damaged» / «transient»), para que la
    // tarjeta de permisos enseñe el texto que toca: con daño,
    // bloquear y desbloquear no lo arregla y el texto lo dice.
    disabledToolsUnreadableKind: session ? getToolPermissionsUnreadableKind() : null,
    customSystemPrompt: session ? await getCustomSystemPrompt().catch(() => "") : "",
    // AJ-breve (AJ-2/AJ-3/AJ-4): el aviso de ajustes
    // restablecidos, el tope de tokens y la bandera del
    // carrusel, leídos de sus ajustes bajo la misma guarda
    // de sesión. La foto CONSUME el marcador de la
    // recuperación (takeSettingsRecoveryNotice lo borra al
    // servirlo): la foto es el «al montar» de PC, así que
    // el aviso se sirve una sola vez, como en el móvil.
    settingsRecoveredAt: session ? await takeSettingsRecoveryNotice().catch(() => null) : null,
    maxTokens: session ? await getMaxTokens().catch(() => DEFAULT_MAX_TOKENS) : DEFAULT_MAX_TOKENS,
    hidePromptIdeas: session ? await getHidePromptIdeas().catch(() => false) : false,
    stats: {
      ramUsedBytes: totalmem() - freemem(),
      ramTotalBytes: totalmem(),
      ...(await diskStats()),
      lastGenRate,
      // E11 (paso 5): las dos fuentes que el panel suma a
      // las del pie: la fracción de contexto del último
      // turno medido y la memoria de la propia app, leída
      // en este principal al componer el bootstrap.
      contextUsedFraction: lastContextFraction,
      appMemoryBytes: process.memoryUsage().rss,
    },
  }));

  handle("nido:vault-create", async (_e, args: { password: string }) => {
    if (vaultExists()) return { ok: false, reason: "already-exists" };
    if (typeof args?.password !== "string" || [...args.password].length < 8) {
      return { ok: false, reason: "password-too-short" };
    }
    // Cargo 4 · P-B2 (hueco medido en la ejecución): una
    // cirugía de bóveda se lleva los directorios del censo
    // (vault/ entre ellos) y, sin reinicio de por medio,
    // crear caía con ENOENT al escribir el blob en un
    // directorio borrado. La puerta de creación restablece
    // los directorios que el arranque crea siempre, los
    // mismos cuatro de installServices.
    await mkdir(dirs().vault, { recursive: true });
    await mkdir(dirs().store, { recursive: true });
    await mkdir(dirs().knowledge, { recursive: true });
    await mkdir(dirs().models, { recursive: true });
    const provider = new PasswordCustodyProvider(args.password);
    await initializeVault(dirs().vault, provider);
    const sess = await VaultSession.unlock(dirs().vault, [provider], {
      idleTimeoutMs: IDLE_TIMEOUT_MS,
    });
    await onUnlocked(sess);
    return { ok: true };
  });

  handle("nido:vault-unlock", async (_e, args: { password: string }) => {
    if (!vaultExists()) return { ok: false, reason: "no-vault" };
    try {
      const provider = new PasswordCustodyProvider(args.password);
      const sess = await VaultSession.unlock(dirs().vault, [provider], {
        idleTimeoutMs: IDLE_TIMEOUT_MS,
      });
      // E11 (O-1·E11): la recuperación y la rotación
      // pedida se asientan aquí, antes de que onUnlocked
      // abra ninguna base con la sesión.
      await settlePendingRotation(sess, provider);
      await onUnlocked(sess);
      return { ok: true };
    } catch (err) {
      // Las causas no se funden (auditoría del arranque): un
      // blob dañado no es una contraseña equivocada, y decirlo
      // mal condena a la persona a reintentar para siempre.
      if (err instanceof VaultBlobError) return { ok: false, reason: "vault-corrupt" };
      return { ok: false, reason: "wrong-password" };
    }
  });

  handle("nido:vault-lock", async () => {
    session?.lock();
    if (session == null) await onLocked();
    return { ok: true };
  });

  handle("nido:prefs-set", async (_e, args: { patch: Partial<Prefs> }) => {
    const patch = args?.patch ?? {};
    if (patch.theme === "daylight" || patch.theme === "night") prefs.theme = patch.theme;
    if (patch.lang === "es" || patch.lang === "en" || patch.lang === "pt") {
      prefs.lang = patch.lang;
      if (session) await setLanguageId(patch.lang).catch(() => undefined);
    }
    if (typeof patch.sidebarWidth === "number") {
      prefs.sidebarWidth = Math.min(360, Math.max(240, patch.sidebarWidth));
    }
    if (typeof patch.sourcesPanelWidth === "number") {
      prefs.sourcesPanelWidth = Math.min(480, Math.max(320, patch.sourcesPanelWidth));
    }
    if (typeof patch.sidebarCollapsed === "boolean") {
      prefs.sidebarCollapsed = patch.sidebarCollapsed;
    }
    if (patch.pressFace === "serif" || patch.pressFace === "sans" || patch.pressFace === "mono") {
      prefs.pressFace = patch.pressFace;
    }
    await savePrefs();
    return { ok: true, prefs, strings: stringsFor(prefs.lang) };
  });

  handle("nido:turn-send", async (event, args: never) => {
    // #118-B: con el banco de velocidad en curso, esta
    // puerta no abre turno (la exclusión mutua del motor).
    if (benchInFlight) return { ok: false, reason: "bench-in-flight" };
    // F-UI-10 (a-i): la puerta cobra el vuelo como primera
    // línea, en la forma de la guarda del borrado (C-7/C-8):
    // el rechazo llega antes de crear conversación ni
    // construir dependencias, y ninguna conversación
    // fantasma nace de un envío condenado. La guarda tardía
    // de runOneTurn queda como red de la ventana entre el
    // asentamiento de runTurn y la liberación de
    // inFlightTurn.
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const p = runOneTurn(event, args);
    inFlightTurn = p;
    try {
      return await p;
    } finally {
      if (inFlightTurn === p) inFlightTurn = null;
    }
  });
  handle("nido:turn-stop", async () => {
    currentAbort?.abort();
    drainPendingConfirms();
    return { ok: true };
  });

  // #118-B: el banco de velocidad de la casa Evaluation.
  // La exclusión mutua se cobra aquí primero: con un
  // turno en vuelo (inFlightTurn) el banco no arranca, y
  // con el banco en curso la puerta de envío no abre
  // turno (su guarda vive en nido:turn-send). Sin modelo
  // residente el banco no corre: la superficie ni lo
  // ofrece, y este «no-resident» es su red.
  handle("nido:speed-bench", async () => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    if (benchInFlight) return { ok: false, reason: "bench-in-flight" };
    // E-1 (curas de la auditoría de #118-B): con una carga
    // en curso el banco tampoco arranca: mediría sobre un
    // residente a medio sustituir, y su media mezclaría
    // dos modelos bajo una sola etiqueta.
    if (loadInFlight) return { ok: false, reason: "load-in-flight" };
    benchInFlight = true;
    const abort = new AbortController();
    benchAbort = abort;
    try {
      const result = await runProductionSpeedBench(abort.signal);
      if (!result) return { ok: false, reason: "no-resident" };
      return { ok: true, result };
    } catch {
      return { ok: false, reason: "bench-failed" };
    } finally {
      benchInFlight = false;
      if (benchAbort === abort) benchAbort = null;
    }
  });

  // E-2 (curas de la auditoría de #118-B): la puerta de
  // parada del banco, en la forma exacta de
  // nido:turn-stop: sin guarda de sesión, porque parar es
  // siempre seguro. La corrida asienta por la invocación
  // original, que devuelve el resultado «sin medida».
  handle("nido:speed-bench-stop", async () => {
    benchAbort?.abort();
    return { ok: true };
  });

  // E10 (paso 4): el plan de investigación de un turno, antes
  // de enviarlo. La superficie lo pide con el modo activo: si
  // el turno se serviría por otra ruta o la segunda red
  // intercepta, el resultado lo dice y el envío corre normal;
  // si hay plan, la persona lo ve, lo edita y el envío lo trae
  // de vuelta en el payload de turn-send. Planear no crea
  // conversación ni toca el historial.
  handle("nido:research-plan", async (_event, args: { text: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const deps = await productionTurnDeps({
      handlers: buildToolHandlers({
        requestConfirm: async () => false,
      }),
      packFacts: async () => {
        const all = await loadAllPackFacts();
        return { regions: all.regions, facts: all.facts };
      },
    });
    const outcome = await planTurn(
      {
        query: args.text,
        lang: prefs.lang,
        systemPrompt: "",
        researchMode: true,
      },
      deps,
    );
    return { ok: true, outcome };
  });

  // Cura 1 de la ronda 8: la re-estimación del plan editado.
  // El panel llama tras cada gesto discreto de edición
  // (añadir o quitar una subpregunta) y pinta lo que el
  // núcleo devuelve: la cobertura y el coste los calcula
  // aquí, con las funciones puras de researchPlan y la tasa
  // vigente, porque la aritmética y la tasa son del núcleo
  // y el renderizador no las replica. Es aritmética pura:
  // no toca el motor ni el turno, así que no lleva la
  // comprobación de turno en vuelo del canal hermano; la
  // guarda de sesión es la misma. Nace fuera de
  // QUIET_CHANNELS: es un canal de gesto, como
  // nido:research-plan, y rearma la inactividad como él.
  // El presupuesto viaja en la foto que el propio plan
  // trajo; si la foto no trae sus campos numéricos, se usa
  // el de la clase vigente.
  handle("nido:research-plan-reestimate", async (_event, args: { query: string; subQuestions: string[]; budget?: Partial<ResearchBudget> }) => {
    if (!session) return { ok: false, reason: "locked" };
    const photo = args.budget;
    const numeric = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    const budget: ResearchBudget =
      photo &&
      numeric(photo.planMax) &&
      numeric(photo.subAnswerTokens) &&
      numeric(photo.contrastTokens) &&
      numeric(photo.synthesisTokens) &&
      numeric(photo.gapRounds) &&
      numeric(photo.gapSubQuestions)
        ? (photo as ResearchBudget)
        : researchBudget();
    const coverage = planCoverage(args.query, args.subQuestions);
    const est = estimatePlanCost(
      budget,
      args.subQuestions.length,
      currentRateForEstimate(budget, llamaEngine.getModelInfo()?.filename ?? null),
    );
    return { ok: true, coverage, estimatedTokens: est.tokens, estimatedSeconds: est.seconds };
  });

  // E10 (paso 5): la exportación del informe guardado, solo
  // por acción explícita de la persona sobre su turno: lee el
  // documento de la memoria cifrada y lo escribe como .md en
  // sus Descargas, con nombre desduplicado como el entregador
  // de colecciones. Nada se exporta solo.
  handle("nido:research-report-export", async (_event, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const report = await getResearchReport(args.id).catch(() => null);
    if (!report) return { ok: false, reason: "not-found" };
    const downloads = app.getPath("downloads");
    const stamp = report.createdAt.slice(0, 10);
    let filename = `nido-investigacion-${stamp}.md`;
    let n = 2;
    while (existsSync(path.join(downloads, filename))) {
      filename = `nido-investigacion-${stamp}-${n}.md`;
      n += 1;
    }
    await writeFile(path.join(downloads, filename), report.document, "utf8");
    return { ok: true, delivered: filename };
  });

  // E11 (paso 4): la exportación de la conversación, solo
  // por acción expresa de la persona (R6). Tres gestos con
  // su canal: el diálogo de guardar (la persona elige el
  // destino; cancelar no escribe nada), la escritura en el
  // destino elegido y el arrastre fuera (la carcasa
  // necesita el fichero real en disco y su icono para
  // empezar el arrastre del sistema). Nada se exporta
  // solo, ni por temporizador ni como efecto de otro gesto.
  // E11 (paso 7): la entrega del enlace retenido. La
  // ventana dice el último número que ya aplicó; si el
  // retenido es más nuevo, se resuelve contra el mundo de
  // ahora y se devuelve con su número. Con la bóveda
  // bloqueada la resolución es la retención misma: la
  // ventana no lo marca aplicado y lo vuelve a pedir tras
  // desbloquear, cuando el mundo ya puede dirimirlo.
  // E11 (paso 9): la búsqueda global en las
  // conversaciones, sobre el índice cifrado. Sin sesión
  // (o sin su base) se niega con su razón: la superficie
  // enseña el estado honesto, no una lista vacía fingida.
  // E11 (O-1·E11): el respaldo de la bóveda, por gesto
  // expreso en la sesión: el llamante de E2 cierra las
  // bases gestionadas en un .nidbackup con su contraseña
  // de respaldo (distinta de la de la bóveda; el destino
  // lo eligió la persona en el diálogo de guardar).
  handle("nido:backup-export", async (_e, args: { destPath: string; backupPassword: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.destPath !== "string" || args.destPath.length === 0) {
      return { ok: false, reason: "no-dest" };
    }
    // El conteo es el del proveedor (cura 6 de la ronda
    // 2, hallazgo 14): puntos de código contra la
    // constante que wrap() impone, no unidades UTF-16.
    // Lo que el canal deja pasar, la envoltura lo acepta.
    if (typeof args?.backupPassword !== "string" || [...args.backupPassword].length < MIN_PASSWORD_CHARS) {
      return { ok: false, reason: "backup-password-short" };
    }
    try {
      const manifest = await exportVaultBackup({
        dir: dirs().base,
        dbNames: managedDbNamesFromBase(),
        session,
        destPath: args.destPath,
        backupPassword: args.backupPassword,
      });
      return { ok: true, entries: manifest.entries.map((e) => e.path) };
    } catch (err) {
      return {
        ok: false,
        reason: "backup-failed",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  });

  // CPC-3: la memoria portable (nido-memory v1), por gesto
  // expreso en la sesión, al lado del respaldo entero y sin
  // tocarlo: su fichero es JSON legible dentro de age, cerrado
  // con una clave nueva por exportación, no un .nidbackup. El
  // destino lo eligió la persona en el diálogo de guardar, y
  // la identidad viaja solo en la respuesta de este gesto,
  // para enseñarla una vez: el principal no la guarda.
  handle("nido:memory-export", async (_e, args: { destPath: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.destPath !== "string" || args.destPath.length === 0) {
      return { ok: false, reason: "no-dest" };
    }
    try {
      const out = await exportPortableMemory({ destPath: args.destPath });
      return { ok: true, fileName: out.fileName, counts: out.counts, identity: out.identity };
    } catch (err) {
      return {
        ok: false,
        reason: "export-failed",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  });

  // CPC-3: la vista previa de importar la memoria portable:
  // lee, descifra y valida el fichero entero y enseña qué
  // trae, sin fusionar nada. Las razones son los códigos
  // tipados de la pieza (MemoryImportError), uno a uno; lo
  // que no es de la pieza es que el fichero no se pudo leer.
  handle("nido:memory-import-preview", async (_e, args: { srcPath: string; keyText: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.srcPath !== "string" || args.srcPath.length === 0 || typeof args?.keyText !== "string") {
      return { ok: false, reason: "bad-key" };
    }
    try {
      const preview = previewPortableMemoryImport({ srcPath: args.srcPath, keyText: args.keyText });
      return { ok: true, ...preview };
    } catch (err) {
      if (err instanceof MemoryImportError) return { ok: false, reason: err.code };
      return { ok: false, reason: "read-failed" };
    }
  });

  // CPC-3: importar la memoria portable, el gesto
  // confirmado: vuelve a leer, descifrar y validar el
  // fichero entero (entre la previa y el gesto pudo
  // cambiar) y lo fusiona. La fusión nunca borra ni
  // sustituye: es la de la pieza.
  handle("nido:memory-import", async (_e, args: { srcPath: string; keyText: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.srcPath !== "string" || args.srcPath.length === 0 || typeof args?.keyText !== "string") {
      return { ok: false, reason: "bad-key" };
    }
    try {
      const counts = await importPortableMemory({ srcPath: args.srcPath, keyText: args.keyText });
      return { ok: true, counts };
    } catch (err) {
      if (err instanceof MemoryImportError) return { ok: false, reason: err.code };
      return { ok: false, reason: "import-failed" };
    }
  });

  // E11 (O-1·E11): pedir la rotación de la clave. El
  // gesto re-autentica aquí mismo (la credencial debe
  // desenvolver la DEK de la sesión: si no, no se pide
  // nada), deja la intención guardada y reinicia la app:
  // la rotación se ejecuta en el próximo desbloqueo,
  // antes de que se abra ninguna base, que es la única
  // posición en la que ningún mango vivo guarda la clave
  // vieja. La respuesta no vuelve: el proceso sale.
  handle("nido:vault-rotate-request", async (_e, args: { password: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.password !== "string" || args.password.length === 0) {
      return { ok: false, reason: "no-password" };
    }
    try {
      const { dek } = await unlockVaultWith(dirs().vault, [
        new PasswordCustodyProvider(args.password),
      ]);
      if (!dek.equals(session.dek)) return { ok: false, reason: "reauth-failed" };
    } catch {
      return { ok: false, reason: "reauth-failed" };
    }
    // Cura H-1 (ronda 13): la intención se asienta antes
    // de salir, y su escritura manda: si no se confirma,
    // la petición no ha ocurrido (la bandera vuelve a
    // falsa en memoria, para que ningún guardado
    // posterior la resucite) y la razón nueva lo dice,
    // para que el gesto pinte la nota de la petición y
    // no la de la re-autenticación. Tragar el error y
    // salir igual dejaba a la persona ante un reinicio
    // sin rotación y sin explicación: un recibo por una
    // promesa que no quedó guardada.
    prefs.pendingRotation = true;
    try {
      await savePrefs();
    } catch {
      prefs.pendingRotation = false;
      return { ok: false, reason: "request-not-saved" };
    }
    // Cura H-2 (ronda 13): la salida va por el
    // desmontaje, como en sus dos cirugías hermanas: el
    // drenaje del turno en vuelo y el sellado del par
    // retenido terminan antes de que el proceso salga.
    // session.lock() a secas dejaba ese sellado
    // compitiendo con app.exit(0) en el mismo acto.
    await dismantleVaultForSurgery();
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });

  // Superficies de bóveda (S-1): la vuelta del respaldo.
  // La tarjeta ya exportaba y rotaba, y su letra prometía
  // restaurar; el motor de E2 estaba completo y probado
  // pero ningún canal lo alcanzaba. La forma es la del
  // móvil y la de la puerta .ics/.vcf: primero la vista
  // previa (elegir el fichero y enseñar qué trae, sin
  // escribir nada) y después el gesto confirmado.
  handle("nido:backup-restore-preview", async (_e, args: { srcPath: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.srcPath !== "string" || args.srcPath.length === 0 || !existsSync(args.srcPath)) {
      return { ok: false, reason: "unreadable" };
    }
    try {
      // No escribe nada ni retiene nada: el gesto de
      // restaurar vuelve a leer el fichero entero por la
      // vía del núcleo, que verifica las huellas antes de
      // tocar el destino; si el fichero cambia entre la
      // vista previa y el gesto, manda la verificación
      // del gesto.
      return { ok: true, ...inspectVaultBackup(args.srcPath) };
    } catch (err) {
      if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
      if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
      return { ok: false, reason: "unreadable" };
    }
  });

  handle("nido:backup-restore", async (_e, args: { srcPath: string; backupPassword?: string; vaultPassword: string; noticeAccepted: boolean }) => {
      if (!session) return { ok: false, reason: "locked" };
      // La aceptación la exige el principal, antes de leer
      // nada: no es un detalle de la interfaz.
      if (args?.noticeAccepted !== true) return { ok: false, reason: "notice-required" };
      if (typeof args?.srcPath !== "string" || args.srcPath.length === 0) {
        return { ok: false, reason: "unreadable" };
      }
      // Re-autenticación, en la forma de la rotación: la
      // credencial escrita debe desenvolver la DEK de la
      // sesión; si no, no se pide nada más.
      if (typeof args?.vaultPassword !== "string" || args.vaultPassword.length === 0) {
        return { ok: false, reason: "reauth-failed" };
      }
      try {
        const { dek } = await unlockVaultWith(dirs().vault, [
          new PasswordCustodyProvider(args.vaultPassword),
        ]);
        if (!dek.equals(session.dek)) return { ok: false, reason: "reauth-failed" };
      } catch {
        return { ok: false, reason: "reauth-failed" };
      }
      // Pre-vuelo sin tocar el destino: el contenedor se
      // lee y verifica entero (huellas incluidas), la
      // versión se dirime y, en un v2, la contraseña de
      // respaldo se prueba contra la envoltura AQUÍ, para
      // que una contraseña mala falle antes del
      // desmontaje y el destino quede intacto al byte; el
      // núcleo re-verifica todo en el gesto mismo, así
      // que lo que el pre-vuelo aprueba no se da por
      // hecho: se vuelve a comprobar al sustituir.
      try {
        const { manifest } = readBackupContainer(args.srcPath);
        if (manifest.version >= 2) {
          if (typeof args?.backupPassword !== "string" || args.backupPassword.length === 0) {
            return { ok: false, reason: "backup-password-required" };
          }
          try {
            const dek = await unwrapBackupKey(manifest as BackupManifest, args.backupPassword);
            dek.fill(0);
          } catch {
            // Cargo 4 · P-B1: la razón nombrada se asienta
            // también en esta salida (la escena gobernada
            // de la contraseña mala), en el piso de
            // memoria: el pre-vuelo no desmonta nada y su
            // batería cobra el destino byte-idéntico, así
            // que este asiento no toca el disco.
            seatSurgeryOutcomeMemory({ gesture: "restore", reason: "backup-password-wrong" });
            return { ok: false, reason: "backup-password-wrong" };
          }
        }
      } catch (err) {
        if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
        if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
        return { ok: false, reason: "unreadable" };
      }
      // El censo de huérfanas corre TAMBIÉN aquí, en el
      // pre-vuelo (cura 4 de la ronda 2, H-12): es el
      // mismo censo del núcleo, y un rechazo predecible
      // no puede costar la sesión. Con huérfanas se
      // responde con los nombres y el texto entero del
      // núcleo, el desenlace se asienta en el piso de
      // memoria (la sesión sigue viva, como en la
      // contraseña mala de arriba) y la sesión queda
      // intacta. El censo del núcleo no se retira: es la
      // red bajo este pre-vuelo.
      const orphanPreview = previewRestoreOrphans(args.srcPath, dirs().base);
      if (orphanPreview.orphans.length > 0) {
        seatSurgeryOutcomeMemory({
          gesture: "restore",
          reason: "orphans",
          names: orphanPreview.orphans,
        });
        return {
          ok: false,
          reason: "orphans",
          names: orphanPreview.orphans,
          message: orphanPreview.message,
        };
      }
      // Desmontaje entero: ningún mango vivo sobre los
      // ficheros que se van a sustituir. La sesión se
      // bloquea aquí y no vuelve en este proceso.
      await dismantleVaultForSurgery();
      try {
        const result = await restoreVaultBackup({
          dir: dirs().base,
          vaultDir: dirs().vault,
          srcPath: args.srcPath,
          providers: [new PasswordCustodyProvider(args.vaultPassword)],
          backupPassword: args.backupPassword,
        });
        // La salida de la rotación: la respuesta no
        // vuelve, el proceso sale. Al reabrir, todo abre
        // con la contraseña de siempre, porque la DEK
        // restaurada quedó envuelta con la custodia local.
        app.relaunch();
        app.exit(0);
        return { ok: true, legacy: result.legacyCleartextKey };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Cargo 4 · P-B1: el desmontaje ya se llevó la
        // sesión y las notas de la tarjeta; el desenlace
        // se asienta en las prefs para que la foto lo
        // sirva tras reabrir. Solo viajan la razón
        // nombrada y los nombres: el mensaje crudo se
        // queda en esta respuesta, nunca se persiste.
        if (message.startsWith("la contraseña de respaldo no abre este respaldo")) {
          await seatSurgeryOutcome({ gesture: "restore", reason: "backup-password-wrong" });
          return { ok: false, reason: "backup-password-wrong" };
        }
        const ORPHAN_PREFIX = "el destino guarda bases que no vienen en el respaldo: ";
        if (message.startsWith(ORPHAN_PREFIX)) {
          const names = message.slice(ORPHAN_PREFIX.length).split(". Si se restaura")[0].split(", ");
          await seatSurgeryOutcome({ gesture: "restore", reason: "orphans", names });
          return { ok: false, reason: "orphans", names };
        }
        await seatSurgeryOutcome({ gesture: "restore", reason: "restore-failed" });
        return { ok: false, reason: "restore-failed", message };
      }
  });

  // Canal D-1(a) (decisión del dueño del 2026-11-26, D-1
  // por la (a)): la vista previa de la vuelta con el
  // respaldo, desde la puerta bloqueada. La guarda es
  // contraria a la de la tarjeta: esta puerta solo existe
  // SIN sesión (con la bóveda abierta manda la tarjeta de
  // Ajustes) y sin bóveda no hay puerta que enseñar. El
  // pre-vuelo lee y verifica el contenedor entero sin
  // tocar un byte del destino y dirime el formato antes
  // de pedir contraseña alguna: por esta puerta solo
  // entra el formato 2, y el v1 muere aquí con su razón.
  handle("nido:backup-recover-preview", async (_e, args: { srcPath: string }) => {
      if (!vaultExists()) return { ok: false, reason: "no-vault" };
      if (session) return { ok: false, reason: "session-open" };
      if (typeof args?.srcPath !== "string" || args.srcPath.length === 0) {
        return { ok: false, reason: "unreadable" };
      }
      try {
        const { manifest } = readBackupContainer(args.srcPath);
        if (manifest.version === 1) {
          return {
            ok: false,
            reason: "legacy-not-admitted",
            legacy: true,
            version: 1,
            createdAt: manifest.createdAt,
            entries: manifest.entries.map((entry) => entry.path),
          };
        }
        return {
          ok: true,
          version: manifest.version,
          createdAt: manifest.createdAt,
          entries: manifest.entries.map((entry) => entry.path),
        };
      } catch (err) {
        if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
        if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
        return { ok: false, reason: "unreadable" };
      }
  });

  // El gesto de la vuelta (D-1(a)). El gobierno de la
  // puerta, sin rebajarlo (revisión de seguridad de la
  // tanda): la contraseña del respaldo es llave maestra
  // al portador — fichero y contraseña son la vuelta
  // total en cualquier máquina — y la puerta la gobierna
  // con el aviso exigido en el principal ANTES de leer un
  // byte, la verificación entera del pre-vuelo, y el
  // rastro persistido de vueltas e intentos; sin atarla a
  // la máquina y sin contador de intentos (el coste por
  // intento es el scrypt sellado del núcleo). La
  // contraseña NUEVA se dirime antes del pre-vuelo, en el
  // orden de la prep: primero la coincidencia con su
  // confirmación, después el mínimo B-7 contado en puntos
  // de código contra la constante sellada. Las guardas
  // (sin bóveda, con sesión, sin aviso, la nueva) no se
  // asientan: no son intentos contra la puerta. El
  // intento con la contraseña del respaldo mala SÍ se
  // asienta, y persistido — diferencia nombrada con la
  // vía de siempre, donde el pre-vuelo asienta solo en
  // memoria porque la sesión sigue viva y su tarjeta
  // enseña la nota en el acto; aquí el gesto corre ante
  // nadie, la app puede cerrarse en la puerta y el dueño
  // tiene que poder saberlo al desbloquear. En la puerta
  // bloqueada no hay mangos que desmontar: la sesión es
  // nula por la guarda, y el gesto no crea ninguna: la
  // DEK restaurada queda envuelta bajo la contraseña
  // nueva y el proceso se relanza bloqueado.
  handle("nido:backup-recover", async (_e, args: { srcPath: string; backupPassword?: string; newPassword: string; newPasswordConfirm: string; noticeAccepted: boolean }) => {
      if (!vaultExists()) return { ok: false, reason: "no-vault" };
      if (session) return { ok: false, reason: "session-open" };
      if (args?.noticeAccepted !== true) return { ok: false, reason: "notice-required" };
      if (typeof args?.srcPath !== "string" || args.srcPath.length === 0) {
        return { ok: false, reason: "unreadable" };
      }
      if (typeof args?.newPassword !== "string" || args.newPassword !== args.newPasswordConfirm) {
        return { ok: false, reason: "new-password-mismatch" };
      }
      if ([...args.newPassword].length < MIN_PASSWORD_CHARS) {
        return { ok: false, reason: "new-password-too-short" };
      }
      // Pre-vuelo sin tocar el destino, el espejo del de
      // la tarjeta: el contenedor entero se verifica, el
      // formato se dirime y la contraseña del respaldo se
      // prueba contra la envoltura en memoria; el núcleo
      // re-verifica todo en el gesto mismo.
      let manifest: BackupManifest;
      try {
        manifest = readBackupContainer(args.srcPath).manifest as BackupManifest;
      } catch (err) {
        if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
        if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
        return { ok: false, reason: "unreadable" };
      }
      if ((manifest as { version: number }).version === 1) {
        return { ok: false, reason: "legacy-not-admitted", legacy: true };
      }
      if (typeof args?.backupPassword !== "string" || args.backupPassword.length === 0) {
        return { ok: false, reason: "backup-password-required" };
      }
      try {
        const dek = await unwrapBackupKey(manifest, args.backupPassword);
        dek.fill(0);
      } catch {
        await seatSurgeryOutcome({ gesture: "restore", reason: "backup-password-wrong" });
        return { ok: false, reason: "backup-password-wrong" };
      }
      const orphanPreview = previewRestoreOrphans(args.srcPath, dirs().base);
      if (orphanPreview.orphans.length > 0) {
        await seatSurgeryOutcome({
          gesture: "restore",
          reason: "orphans",
          names: orphanPreview.orphans,
        });
        return {
          ok: false,
          reason: "orphans",
          names: orphanPreview.orphans,
          message: orphanPreview.message,
        };
      }
      // El nivel de custodia de la bóveda perdida, leído
      // antes de sustituir su blob: si la vuelta baja el
      // nivel (de hardware a contraseña), el desenlace lo
      // declara y la tarjeta lo enseña.
      let prevCustody: CustodyLevel | null = null;
      try {
        prevCustody = readVaultBlob(dirs().vault).provider;
      } catch {
        prevCustody = null;
      }
      // Ningún mango vivo sobre los ficheros que se sustituyen,
      // aunque no haya sesión (ver closeSurgeryHandles).
      await closeSurgeryHandles();
      try {
        const result = await recoverVaultWithBackup({
          dir: dirs().base,
          vaultDir: dirs().vault,
          srcPath: args.srcPath,
          backupPassword: args.backupPassword,
          newPassword: args.newPassword,
        });
        const custodyDropped =
          prevCustody !== null &&
          CUSTODY_LADDER.indexOf(result.custodyLevel) > CUSTODY_LADDER.indexOf(prevCustody);
        await seatSurgeryOutcome({
          gesture: "restore",
          reason: "recovered-password-reset",
          custodyLevel: result.custodyLevel,
          ...(custodyDropped ? { custodyDropped: true } : {}),
        });
        app.relaunch();
        app.exit(0);
        return { ok: true, custodyLevel: result.custodyLevel, custodyDropped };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.startsWith("la contraseña de respaldo no abre este respaldo")) {
          await seatSurgeryOutcome({ gesture: "restore", reason: "backup-password-wrong" });
          return { ok: false, reason: "backup-password-wrong" };
        }
        const ORPHAN_PREFIX = "el destino guarda bases que no vienen en el respaldo: ";
        if (message.startsWith(ORPHAN_PREFIX)) {
          const names = message.slice(ORPHAN_PREFIX.length).split(". Si se restaura")[0].split(", ");
          await seatSurgeryOutcome({ gesture: "restore", reason: "orphans", names });
          return { ok: false, reason: "orphans", names };
        }
        await seatSurgeryOutcome({ gesture: "restore", reason: "restore-failed" });
        return { ok: false, reason: "restore-failed", message };
      }
  });

  // Superficies de bóveda (PAQ-2): borrar todo. La
  // aceptación del alcance y la re-autenticación las
  // exige el principal; el desmontaje es el de
  // restaurar; la primitiva es la extendida
  // (vaultWipe.ts), nunca la de un solo fichero. Si
  // quedan restos, la app NO se reinicia fingiendo
  // éxito: el marcador queda puesto y el próximo
  // arranque completa el borrado antes de enseñar nada.
  handle("nido:vault-wipe", async (_e, args: { password: string; scopeAccepted: boolean }) => {
      if (!vaultExists()) return { ok: false, reason: "no-vault" };
      if (!session) return { ok: false, reason: "locked" };
      if (args?.scopeAccepted !== true) return { ok: false, reason: "scope-required" };
      if (typeof args?.password !== "string" || args.password.length === 0) {
        return { ok: false, reason: "reauth-failed" };
      }
      try {
        const { dek } = await unlockVaultWith(dirs().vault, [
          new PasswordCustodyProvider(args.password),
        ]);
        if (!dek.equals(session.dek)) return { ok: false, reason: "reauth-failed" };
      } catch {
        return { ok: false, reason: "reauth-failed" };
      }
      await dismantleVaultForSurgery();
      // #116: el borrado olvida también lo pendiente en
      // memoria (el gancho de la primitiva): una pregunta
      // del enrutador abierta antes del borrado no puede
      // consumirse en el turno siguiente al borrado,
      // dentro del mismo proceso.
      const leftovers = wipeAllState(dirs().base, undefined, {
        forgetInMemoryState: () => resetConversationState(),
      });
      // H-1 (ronda 9): el borrado se lleva los dos registros
      // (el del CrashGuard y el de sesión nativa) con models/;
      // las copias en proceso de la fachada se olvidan aquí,
      // inmediatamente tras el borrado, o resucitarían los
      // ficheros borrados en la siguiente carga (la forma del
      // móvil).
      llamaEngine.resetCrashGuardMemory();
      llamaEngine.resetNativeSessionMemory();
      if (leftovers.length > 0) {
        // Cargo 4 · P-B2: el asiento se escribe DESPUÉS
        // del borrado (el fichero de prefs está en su
        // censo: un asiento previo caería con él), para
        // que la foto lo sirva a la bóveda nueva.
        await seatSurgeryOutcome({ gesture: "wipe", reason: "wipe-incomplete", names: leftovers });
        return { ok: false, reason: "wipe-incomplete", names: leftovers };
      }
      // Al reabrir no hay bóveda: la app enseña su primer
      // día, el flujo de creación que ya existe.
      app.relaunch();
      app.exit(0);
      return { ok: true };
  });

  handle("nido:conversation-search", async (_e, args: { query: string }) => {
    if (!session || !searchDb) return { ok: false, reason: "locked" };
    const hits = searchConversationIndex(
      searchDb,
      typeof args?.query === "string" ? args.query : "",
    ).filter((h) => !pendingDeletes.has(h.conversationId));
    return { ok: true, hits };
  });

  handle("nido:link-pending", async (_e, args: { afterSeq?: number }) => {
    const after = typeof args?.afterSeq === "number" ? args.afterSeq : 0;
    if (!pendingLink || pendingLink.seq <= after) {
      return { ok: true, seq: linkSeq, resolution: null };
    }
    const r = resolvePendingLink();
    return { ok: true, seq: r?.seq ?? linkSeq, resolution: r?.resolution ?? null };
  });

  handle("nido:export-save-dialog", async (event, args: { defaultName: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const opts = {
      defaultPath: typeof args?.defaultName === "string" ? args.defaultName : "conversacion.md",
    };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    return { ok: true, path: r.canceled || !r.filePath ? null : r.filePath };
  });

  handle("nido:export-write", async (_e, args: { path: string; content: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.path !== "string" || args.path.length === 0) {
      return { ok: false, reason: "no-path" };
    }
    if (typeof args?.content !== "string") return { ok: false, reason: "no-content" };
    await writeFile(args.path, args.content, "utf8");
    return { ok: true };
  });

  handle("nido:export-drag-start", async (event, args: { fileName: string; content: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.fileName !== "string" || typeof args?.content !== "string") {
      return { ok: false, reason: "bad-payload" };
    }
    const safeName = path.basename(args.fileName);
    const dir = path.join(app.getPath("userData"), "export-tmp");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, safeName);
    await writeFile(file, args.content, "utf8");
    const iconCandidates = [
      path.join(app.getAppPath(), "public", "mascot-nido.png"),
      path.join(app.getAppPath(), "dist", "mascot-nido.png"),
    ];
    const iconPath = iconCandidates.find((p) => existsSync(p));
    if (!iconPath) return { ok: false, reason: "no-icon" };
    const icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) return { ok: false, reason: "no-icon" };
    event.sender.startDrag({ file, icon });
    return { ok: true };
  });

  // Press: «Guardar como PDF», la tercera salida del menú
  // de exportar. El compositor puro (src/desktop/prensa.ts)
  // pone la forma; aquí solo se renderiza, se dialoga y se
  // mueven ficheros. El flujo firmado: guardas (sesión,
  // argumentos, una sola construcción), componer y
  // construir, escribir el borrador propio en export-tmp,
  // y solo entonces abrir el diálogo de guardar; con
  // destino, el borrador se copia y se borra; al cancelar,
  // se borra y no se escribe nada en ningún sitio.
  handle("nido:export-pdf", async (event, args: {
    title?: unknown;
    messages?: unknown;
    face?: unknown;
    lang?: unknown;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    const title = typeof args?.title === "string" ? args.title : "";
    const face: PressFace | null =
      args?.face === "sans" || args?.face === "mono" || args?.face === "serif"
        ? args.face
        : null;
    const lang: PressLang | null =
      args?.lang === "en" || args?.lang === "pt" || args?.lang === "es"
        ? args.lang
        : null;
    const rawMessages = Array.isArray(args?.messages) ? args.messages : null;
    const messages: PressMessage[] = [];
    let badMessages = rawMessages === null;
    if (rawMessages) {
      for (const m of rawMessages) {
        const item = m as { role?: unknown; text?: unknown; sources?: unknown };
        if (typeof item?.role !== "string" || typeof item?.text !== "string") {
          badMessages = true;
          break;
        }
        const sources = Array.isArray(item.sources)
          ? item.sources.filter((s): s is string => typeof s === "string")
          : undefined;
        messages.push({ role: item.role, text: item.text, ...(sources ? { sources } : {}) });
      }
    }
    if (title.length === 0 || badMessages || face === null || lang === null) {
      return { ok: false, reason: "bad-args" };
    }
    if (pressBuildInFlight) return { ok: false, reason: "busy" };
    pressBuildInFlight = true;
    let draftPath: string | null = null;
    try {
      const doc = composePressDocument(
        { title, messages },
        {
          face,
          lang,
          labels: {
            user: surfaceString(lang, "exportYou"),
            assistant: "NIDO",
            sources: surfaceString(lang, "sourcesLabel"),
          },
        },
      );
      let pdf: Buffer;
      try {
        pdf = await buildPressPdf(doc.html, doc.printOptions);
      } catch {
        return { ok: false, reason: "build-failed" };
      }
      const dir = path.join(app.getPath("userData"), "export-tmp");
      await mkdir(dir, { recursive: true });
      draftPath = path.join(
        dir,
        `draft-${Date.now()}-${randomUUID().slice(0, 8)}.pdf`,
      );
      await writeFile(draftPath, pdf);
      const win = BrowserWindow.fromWebContents(event.sender) ?? undefined;
      const opts = { defaultPath: doc.defaultName };
      const r = win
        ? await dialog.showSaveDialog(win, opts)
        : await dialog.showSaveDialog(opts);
      if (r.canceled || !r.filePath) {
        await rm(draftPath, { force: true });
        draftPath = null;
        return { ok: true, path: null };
      }
      await copyFile(draftPath, r.filePath);
      await rm(draftPath, { force: true });
      draftPath = null;
      return { ok: true, path: r.filePath };
    } catch {
      // Cualquier otro fallo del camino (el borrador, el
      // diálogo, la copia) deja el mismo resto que el de
      // construcción: ninguno, y la misma nota en la vista.
      if (draftPath) await rm(draftPath, { force: true }).catch(() => undefined);
      return { ok: false, reason: "build-failed" };
    } finally {
      pressBuildInFlight = false;
    }
  });

  // E10 (paso 6): las sesiones de investigación guardadas:
  // la lista para la superficie (reanudar o borrar) y el
  // borrado, que la superficie confirma con la misma puerta
  // de doble toque del chat antes de llamar aquí.
  handle("nido:research-sessions", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const sessions = await listResearchSessions().catch(() => []);
    return { ok: true, sessions };
  });

  handle("nido:research-session-delete", async (_event, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    await deleteResearchSession(args.id).catch(() => undefined);
    return { ok: true };
  });

  ipcMain.on("nido:confirm-response", (event, args: { id: string; approved: boolean }) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || !isAppUrl(event.sender.getURL())) return;
    const resolve = pendingConfirms.get(args?.id);
    if (resolve) {
      pendingConfirms.delete(args.id);
      resolve(args.approved === true);
    }
  });

  // El borrado inmediato «nido:conversation-delete» se retiró
  // (2026-12-05, auditoría de cableado de la UI): la interfaz
  // borra solo por el pendiente con deshacer (los dos canales de
  // arriba), y aquel canal quedaba expuesto en el puente sin que
  // nada lo usara, como una puerta que saltaba el deshacer. Sus
  // guardas siguen en el camino real: el pendiente cobra sesión y
  // existencia, la expiración espera mientras haya un turno en
  // vuelo y finalizeConversationDelete lo vuelve a comprobar.
  // Editar respuestas: el canal de la edición a mano de
  // una respuesta guardada, en la forma exacta del de
  // borrado. La pieza pura valida el resto y compone el
  // array nuevo (solo cambian el texto y la marca del
  // turno tocado; la tarjeta queda byte a byte). Antes
  // de guardar, la conversación sale del índice y su
  // conteo se olvida: el mismo saveConversations la
  // re-indexa entera, porque el índice solo añade desde
  // el conteo y una edición en sitio dejaría el texto
  // viejo encontrable para siempre.
  handle("nido:conversation-edit-answer", async (_e, args: { conversationId: string; turnIndex: number; text: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const conv = conversations.find((c) => c.id === args?.conversationId);
    if (!conv || typeof args?.text !== "string") {
      return { ok: false, reason: "not-found" };
    }
    const edited = editAnswerText(conv, args.turnIndex, args.text, new Date().toISOString());
    if (!edited.ok) return { ok: false, reason: edited.reason };
    conv.turns = edited.turns;
    conv.updatedAt = new Date().toISOString();
    if (searchDb) {
      dropConversationFromIndex(searchDb, conv.id);
      searchCounts.delete(conv.id);
    }
    await saveConversations();
    return { ok: true };
  });

  // Reportar una respuesta (espejo del móvil, tanda 2 de su
  // cierre Play): la marca persistida y el borrador de correo.
  // La pieza pura valida y compone el array nuevo; el canal
  // guarda primero — como el móvil, que pone la marca antes
  // de intentar abrir el correo — y abre el borrador desde
  // el principal (el canal de enlaces externos del
  // renderizador tiene una lista cerrada https y un mailto:
  // no pasaría). La app no envía nada: la persona revisa el
  // borrador en su correo y decide.
  handle("nido:conversation-report-answer", async (_e, args: { conversationId: string; turnIndex: number }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const conv = conversations.find((c) => c.id === args?.conversationId);
    if (!conv) return { ok: false, reason: "not-found" };
    const marked = markAnswerReported(conv, args?.turnIndex, new Date().toISOString());
    if (!marked.ok) return { ok: false, reason: marked.reason };
    if (marked.alreadyReported) return { ok: true, alreadyReported: true };
    conv.turns = marked.turns;
    await saveConversations();
    const turn = conv.turns[args.turnIndex];
    const mailto = buildAnswerReportMailto({
      question: questionBefore(conv.turns, args.turnIndex),
      answer: turn.text,
      lang: prefs.lang,
      version: app.getVersion(),
    });
    try {
      await shell.openExternal(mailto);
    } catch {
      return { ok: false, reason: "no-mail", reported: true };
    }
    return { ok: true };
  });

  // UI B · UI-5: el borrado con deshacer. El pendiente
  // vive en el principal (la verdad única: el bootstrap
  // y la búsqueda lo excluyen por el conjunto) y al
  // expirar su ventana el principal ejecuta el borrado
  // de siempre. Deshacer es desmarcar.
  handle("nido:conversation-delete-pending", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (!conversations.some((c) => c.id === args.id)) {
      return { ok: false, reason: "not-found" };
    }
    schedulePendingDelete(args.id);
    return { ok: true, undoWindowMs: deleteUndoWindowMs };
  });

  handle("nido:conversation-delete-undo", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (!pendingDeletes.has(args.id)) return { ok: false, reason: "not-pending" };
    cancelPendingDelete(args.id);
    return { ok: true };
  });

  handle("nido:models-list", async (_e, args?: { light?: boolean }) =>
    modelManagerData(args?.light === true),
  );
  handle("nido:model-download", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    const m = await manager();
    try {
      await m.download(args.id);
      // A-U4 (pieza 5): si lo que acaba de llegar es un
      // modelo de búsqueda, los trozos que entraron sin
      // vector (la importación degradada de la pieza 1 y
      // cualquier paquete a medio incrustar) se completan
      // solos: el motor recibe la llamada de residencia y
      // el re-embedido corre en segundo plano, sin bloquear
      // la respuesta de la tarjeta. reembedMissing es de
      // vuelo único, respeta la época de la bóveda y es
      // seguro en vacío; si la bóveda se bloqueara entre la
      // descarga y el completado, el intento muere en
      // silencio y el completado queda para la siguiente
      // apertura, sin residuo.
      if (entry.kind === "embedding") {
        void (async () => {
          const loaded = await embeddingEngine.ensureLoaded().catch(() => false);
          if (loaded) await reembedMissing().catch(() => undefined);
        })();
      }
      return await modelManagerData(true);
    } catch (err) {
      // Pausar no es fallar: la tarjeta queda en su estado.
      if (err instanceof DownloadPaused) {
        return { ...(await modelManagerData(true)), paused: true };
      }
      return {
        ok: false,
        reason: "download-failed",
        error: err instanceof Error ? err.message : String(err),
        ...(await modelManagerData(true)),
      };
    }
  });
  handle("nido:model-download-pause", async (_e, args: { id: string }) => {
    // La guarda de sesión de su familia (cura 5 de la
    // caza post-E12, ronda 1): sin ella, pausar sin
    // sesión abría el gestor en pleno bloqueo.
    if (!session) return { ok: false, reason: "locked" };
    const m = await manager();
    m.pauseDownload(args.id);
    return { ok: true };
  });
  handle("nido:model-discard", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const m = await manager();
    await m.discard(args.id);
    return await modelManagerData(true);
  });
  handle("nido:model-delete", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    // Borrar el residente en plena generación lo
    // descargaría bajo el turno: la misma puerta que
    // la carga (model-load) ya cobra.
    const m = await manager();
    const card = m.cards().find((c) => c.entry.id === args.id);
    if (card?.resident && currentAbort) {
      return { ok: false, reason: "turn-in-flight" };
    }
    // E-1 (curas de la auditoría de #118-B, barrido del
    // acto 0): con el banco en curso, el residente es el
    // modelo medido: borrarlo lo descargaría bajo la
    // generación del banco y se llevaría sus ficheros.
    if (card?.resident && benchInFlight) {
      return { ok: false, reason: "bench-in-flight" };
    }
    if (entry.kind === "embedding") {
      await embeddingEngine.unload().catch(() => undefined);
    }
    try {
      await m.deleteInstalled(args.id);
    } catch (err) {
      if (err instanceof ModelDeleteRefusal) {
        return { ok: false, reason: err.reason };
      }
      throw err;
    }
    await clearActiveModelId(entry.kind === "llm" ? "llm" : "embedding", args.id);
    return await modelManagerData(true);
  });
  handle("nido:model-load", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    // P-4: una carga cada vez, y con época de bloqueo. Con un
    // turno generando, la activación descargaría el contexto
    // bajo la generación en curso: se rechaza como el reintento.
    if (loadInFlight) return { ok: false, reason: "load-in-flight" };
    if (currentAbort) return { ok: false, reason: "turn-in-flight" };
    // E-1 (curas de la auditoría de #118-B): con el banco
    // en curso la carga no dispone el contexto bajo su
    // generación: el banco es invisible para esta puerta
    // sin esta guarda, y su media saldría mezclada.
    if (benchInFlight) return { ok: false, reason: "bench-in-flight" };
    loadInFlight = true;
    const epoch = loadEpoch;
    let mgr: ModelManager | null = null;
    try {
      mgr = await manager();
      await mgr.activate(args.id);
      if (epoch !== loadEpoch) {
        await llamaEngine.unload().catch(() => undefined);
        return { ok: false, reason: "locked-during-load" };
      }
      // A-20: la carga escribe el ajuste de modelo activo. Sin
      // esta escritura el gestor activaba y el turno, que lee
      // el activo de los ajustes en cada turno, volvía al
      // modelo por defecto tras un reinicio: la elección de la
      // persona se perdía. El fallo de la escritura no se
      // traga: la carga se reporta fallida y se reintenta.
      if (entry.kind === "llm") await setActiveModelId("llm", args.id);
      return await modelManagerData(true);
    } catch (err) {
      lastError = {
        reason: err instanceof Error ? err.message : String(err),
        at: new Date().toISOString(),
      };
      return {
        ok: false,
        reason: "load-failed",
        error: lastError.reason,
        // H-1: la clase que el gestor ya clasificó para este
        // modelo (la misma que el DTO de filas sirve como
        // .kind) viaja en la respuesta: el renderizador la
        // nombra con su letra localizada, nunca con el
        // mensaje crudo.
        errorKind: mgr?.errorFor(args.id)?.kind ?? null,
      };
    } finally {
      loadInFlight = false;
    }
  });
  handle("nido:model-load-retry-less", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    // Reintento con menos memoria: se libera lo residente que no
    // es el modelo pedido (la residencia del e5 y cualquier otro
    // modelo) y se vuelve a intentar la carga por la vía única.
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    if (loadInFlight) return { ok: false, reason: "load-in-flight" };
    // P-4: con un turno generando, el unload del reintento
    // dispondría el contexto bajo la generación en curso.
    if (currentAbort) return { ok: false, reason: "turn-in-flight" };
    // E-1 (curas de la auditoría de #118-B): el reintento
    // descarga lo residente antes de cargar: con el banco
    // en curso dispondría el modelo medido a mitad de
    // corrida, la misma clase que en la carga normal.
    if (benchInFlight) return { ok: false, reason: "bench-in-flight" };
    loadInFlight = true;
    const epoch = loadEpoch;
    let mgr: ModelManager | null = null;
    try {
      await llamaEngine.unload().catch(() => undefined);
      await embeddingEngine.unload().catch(() => undefined);
      mgr = await manager();
      await mgr.activate(args.id);
      if (epoch !== loadEpoch) {
        await llamaEngine.unload().catch(() => undefined);
        return { ok: false, reason: "locked-during-load" };
      }
      // A-20: el reintento escribe el mismo ajuste que la
      // carga normal (ver nido:model-load).
      if (entry.kind === "llm") await setActiveModelId("llm", args.id);
      return await modelManagerData(true);
    } catch (err) {
      return {
        ok: false,
        reason: "load-failed",
        error: err instanceof Error ? err.message : String(err),
        // H-1: la clase del gestor viaja también en el
        // reintento (ver nido:model-load).
        errorKind: mgr?.errorFor(args.id)?.kind ?? null,
      };
    } finally {
      loadInFlight = false;
    }
  });

  // A-U5: el espejo de lectura de los ajustes de memoria,
  // junto al de escritura: la tarjeta siembra de la foto del
  // arranque y adopta esta lectura al montar, para que lo
  // escrito en la sesión no se reenseñe con los valores del
  // arranque al salir y volver. Sin sesión, el mismo
  // desenlace que el de escritura: los campos viven en los
  // ajustes cifrados y no se sirve ninguno.
  handle("nido:memory-settings", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, memorySettings: await getMemorySettings().catch(() => null) };
  });

  handle("nido:settings-set", async (_e, args: { personality?: string; memoryAutoSummarize?: boolean; memoryHistoryTurnThreshold?: number; memoryMaxSavedSessions?: number; memoryAutoGenerateTitles?: boolean; customSystemPrompt?: string; disabledTools?: unknown; noticesShowText?: boolean; noticesResident?: boolean; noticesAutostart?: boolean; voiceInputEnabled?: boolean; readAloudEnabled?: boolean; voiceSystemReserveEnabled?: boolean; deepResearchMode?: boolean; sendOnEnter?: boolean; fontScaleStep?: string; emergencyRegion?: string; maxTokens?: number; hidePromptIdeas?: boolean; routingPreset?: string; modelRoleAssignments?: unknown; adaptiveRoutingEnabled?: boolean }) => {
    // A-3 y A-7: las escrituras selladas exigen la sesión viva
    // (una escritura desde una lectura degradada reescribiría el
    // fichero sellado desde defaults) y su resultado se cobra:
    // un fallo vuelve como fallo, no como un ok tragado.
    if (!session) return { ok: false, reason: "locked" };
    try {
      if (typeof args?.emergencyRegion === "string") {
        // AJ-1: la elección de país de la sección Emergencia,
        // por el canal que ya existe (sin canal nuevo: el
        // censo no se mueve). La validación de la forma del
        // código vive en el escritor de ajustes: un código
        // mal formado se ignora y la persistencia se cobra
        // por la foto del bootstrap, no por el ok del canal.
        await setEmergencyRegion(args.emergencyRegion);
        // H-3: el espejo público de la elección, escrito
        // en el mismo acto (el escritor (a) de su prep):
        // la superficie bloqueada enseñará este número
        // sin abrir la bóveda. Lo mal formado no espeja
        // nada, como no persiste nada en el sellado.
        await mirrorEmergencyRegion(args.emergencyRegion);
      }
      if (
        typeof args?.maxTokens === "number" &&
        [256, 512, 1024, 2048].includes(args.maxTokens)
      ) {
        // AJ-3: el tope de tokens de salida de la tarjeta de
        // Tono, por el canal que ya existe. Fuera del
        // conjunto de las píldoras el campo se salta y el
        // resto de la escritura aplica (el espíritu de la
        // guarda de los campos de memoria); el accesor
        // además repinza a su rango [256, 2048] al guardar.
        await setMaxTokens(args.maxTokens);
      }
      if (typeof args?.hidePromptIdeas === "boolean") {
        // AJ-4: la bandera del carrusel de ideas (el gesto
        // de no mostrar de nuevo de la bienvenida), por el
        // mismo canal.
        await setHidePromptIdeas(args.hidePromptIdeas);
      }
      if (typeof args?.personality === "string") {
        await setPersonalityId(args.personality as never);
      }
      if (typeof args?.customSystemPrompt === "string") {
        // El escritor de las instrucciones propias (A-4): sin él,
        // el tono «custom» no tenía forma de existir en la app.
        await setCustomSystemPrompt(args.customSystemPrompt);
      }
      if (typeof args?.memoryAutoSummarize === "boolean") {
        await setMemorySettings({ autoSummarize: args.memoryAutoSummarize });
      }
      // Cableado, pieza 2: los tres campos de memoria restantes
      // entran como argumentos hermanos por el mismo canal (sin
      // canal nuevo: el censo queda en 39). Los dos numéricos se
      // validan contra su conjunto, el de sus píldoras en la
      // vista: un valor fuera de conjunto no persiste (ese campo
      // se salta y el resto de la escritura aplica), el espíritu
      // de la guarda m-32 llevado al canal: lo no válido se
      // ignora, no se guarda.
      if (
        typeof args?.memoryHistoryTurnThreshold === "number" &&
        [4, 6, 8, 10].includes(args.memoryHistoryTurnThreshold)
      ) {
        await setMemorySettings({ historyTurnThreshold: args.memoryHistoryTurnThreshold });
      }
      if (
        typeof args?.memoryMaxSavedSessions === "number" &&
        [10, 25, 50, 0].includes(args.memoryMaxSavedSessions)
      ) {
        await setMemorySettings({ maxSavedSessions: args.memoryMaxSavedSessions });
      }
      if (typeof args?.memoryAutoGenerateTitles === "boolean") {
        await setMemorySettings({ autoGenerateTitles: args.memoryAutoGenerateTitles });
      }
      if (typeof args?.noticesShowText === "boolean") {
        // E8 (§5.3): el ajuste de enseñar el texto en las
        // notificaciones, por el mismo canal existente.
        await setNoticesShowText(args.noticesShowText);
      }
      if (typeof args?.noticesResident === "boolean") {
        // E8 (paso 6): el residente, por el mismo canal: se
        // guarda la decisión y la carcasa la obedece en el
        // acto (la bandeja nace o se retira sin reiniciar).
        await setNoticesResident(args.noticesResident);
        applyResidentSetting(args.noticesResident);
      }
      if (typeof args?.noticesAutostart === "boolean") {
        // E8 (paso 6): el arranque con el sistema se escribe
        // en su fuente real del SO; el ajuste guarda la
        // elección y el bootstrap lee el estado de la fuente.
        await setNoticesAutostart(args.noticesAutostart);
        try {
          applyAutostart(args.noticesAutostart);
        } catch { /* la fuente manda: el bootstrap enseña su estado real */ }
      }
      // E9 (paso 5): los tres gobiernos de la sección Voz, por
      // el canal que ya existe (sin canal nuevo).
      if (typeof args?.voiceInputEnabled === "boolean") {
        await setVoiceInputEnabled(args.voiceInputEnabled);
      }
      if (typeof args?.readAloudEnabled === "boolean") {
        await setReadAloudEnabled(args.readAloudEnabled);
      }
      if (typeof args?.voiceSystemReserveEnabled === "boolean") {
        await setVoiceSystemReserveEnabled(args.voiceSystemReserveEnabled);
      }
      // E10 (paso 1): el chip de investigación profunda persiste
      // su estado en el ajuste, por el canal que ya existe (sin
      // canal nuevo): la superficie lo lee al arrancar y el
      // turno lo honra en el mismo gesto, como en el móvil.
      if (typeof args?.deepResearchMode === "boolean") {
        await setDeepResearchMode(args.deepResearchMode);
      }
      // #118-B: las perillas del grupo Motor de la casa
      // Evaluation escriben por este canal, el de siempre
      // (sin canal nuevo: el censo crece solo con el del
      // banco). La forma se valida aquí como en los demás
      // campos: lo mal formado se salta y el resto aplica.
      if (
        typeof args?.routingPreset === "string" &&
        ["simple", "balanced", "research", "custom"].includes(args.routingPreset)
      ) {
        await setRoutingPreset(args.routingPreset as "simple" | "balanced" | "research" | "custom");
      }
      if (args?.modelRoleAssignments && typeof args.modelRoleAssignments === "object") {
        // El escritor de ajustes es por rol: la foto que
        // la superficie manda se aplica rol a rol, y un
        // rol ausente o mal formado vuelve a «automático»
        // (el escritor borra con undefined).
        const incoming = args.modelRoleAssignments as Record<string, unknown>;
        for (const role of ["fast", "general", "reasoning", "verifier", "embedding"] as const) {
          const v = incoming[role];
          await setModelRoleAssignment(role, typeof v === "string" && v.length > 0 ? v : undefined);
        }
      }
      if (typeof args?.adaptiveRoutingEnabled === "boolean") {
        await setAdaptiveRoutingEnabled(args.adaptiveRoutingEnabled);
      }
      // E11 (paso 1): el ajuste de envío persiste por el
      // canal que ya existe (sin canal nuevo), en la forma
      // del modo de investigación: la superficie lo lee al
      // arrancar y el composer lo honra en el mismo gesto.
      if (typeof args?.sendOnEnter === "boolean") {
        await setSendOnEnter(args.sendOnEnter);
      }
      // E11 (paso 6): el escalón de tamaño persiste por el
      // canal que ya existe (sin canal nuevo), validado
      // contra los cinco valores del contrato.
      if (
        args?.fontScaleStep === "small" ||
        args?.fontScaleStep === "compact" ||
        args?.fontScaleStep === "standard" ||
        args?.fontScaleStep === "large" ||
        args?.fontScaleStep === "extra-large"
      ) {
        await setFontScale(args.fontScaleStep);
      }
      if (Array.isArray(args?.disabledTools)) {
        // Los permisos del agente: el cuarto campo del canal que
        // ya existe (sin canal nuevo, el censo no se mueve). Se
        // persiste primero y el conjunto en memoria se alimenta
        // desde lo persistido: una sola verdad, la del almacén,
        // y el turno siguiente obedece sin reiniciar la app,
        // como en el móvil el toggle actualiza memoria y disco
        // en el mismo gesto. La validación espeja la del lector
        // y la ordenación la pone el propio setDisabledToolNames.
        const names = args.disabledTools.filter(
          (n): n is string => typeof n === "string" && n.length > 0,
        );
        await setDisabledToolNames(names);
        setDisabledTools(await getDisabledToolNames());
      }
    } catch (err) {
      lastError = {
        reason: err instanceof Error ? err.message : String(err),
        at: new Date().toISOString(),
      };
      return { ok: false, reason: "settings-write-failed", error: lastError.reason };
    }
    return { ok: true };
  });

  // Las marcas de visto de la guía (pasada de la guía): viven en
  // los ajustes cifrados, cosméticas si se pierden; la escritura
  // exige la sesión viva, como las demás escrituras selladas.
  handle("nido:guide-mark", async (_e, args: { key?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.key !== "string" || args.key.length === 0) {
      return { ok: false, reason: "bad-key" };
    }
    await markGuideVisited(args.key);
    return { ok: true, guideVisited: await getGuideVisited().catch(() => []) };
  });

  // El espejo de lectura de la marca (A-U3): la foto del
  // bootstrap se compone una vez por arranque y envejece
  // dentro de la sesión; la sección de Aprende lee la
  // verdad al montar por este canal, como el móvil lee su
  // almacén al montar su pantalla de la guía.
  handle("nido:guide-visited", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, guideVisited: await getGuideVisited().catch(() => []) };
  });

  // La sección de paquetes de Ajustes (paso 8 de E5): la lista
  // se deriva en cada gesto desde las tres fuentes por la
  // derivación del núcleo, y las acciones corren por la puerta
  // real (descarga verificada, importación con confirmación que
  // nombra el origen verificado, retirada con sus tres
  // borrados). La carcasa no implementa descarga ni verifica
  // nada por su cuenta.
  handle("nido:packs-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, ...(await packsData()) };
  });

  // El lector de guías de la Biblioteca (B-1 del bloque de
  // cableado): el índice y el documento se componen desde el
  // núcleo (listPackGuides / readPackGuide), que nunca carga
  // un motor; un paquete sin guías no abre sección, como en
  // la pantalla del móvil. Y el canal de B-4 en su rama β
  // dirimida: la tarjeta de paquetes deriva su foto al
  // entrar desde el mismo libraryData() que el bootstrap
  // compone, con boot.library como foto inicial.
  handle("nido:pack-guides", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, sections: await packGuideSections() };
  });

  handle("nido:pack-guide-read", async (_e, args: { packId?: string; guideId?: number }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.packId !== "string" || typeof args?.guideId !== "number") {
      return { ok: true, doc: null };
    }
    return { ok: true, doc: await readPackGuide(args.packId, args.guideId) };
  });

  handle("nido:library-data", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, ...(await libraryData()) };
  });

  handle("nido:pack-install", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    // Ronda 14 (H-2): la guarda de vuelo de la familia,
    // tras la guarda de sesión y antes del primer await
    // del acto; la bandera se pone en el mismo tramo
    // síncrono que la comprobación y se retira en el
    // finally que envuelve el acto entero, incluida la
    // derivación de filas (lee los dos diarios: es parte
    // del acto a efectos de la exclusión).
    if (packActInFlight) return { ok: false, reason: "pack-busy", ...(await packsData()) };
    packActInFlight = true;
    try {
    // Ronda 13 (H-3): la entrada del canal con la sesión
    // viva desarma la compuerta que el bloqueo armó en
    // el descargador: una instalación nueva nunca hereda
    // la pausa de un bloqueo anterior.
    resumeAllPackDownloads();
    const entry = PACK_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-pack" };
    const rows = await derivePackSectionRows();
    const row = rows.find((r) => r.kind === "catalog" && r.key === entry.id);
    if (!row) return { ok: false, reason: "unknown-pack" };
    try {
      await installPackRow(row);
    } catch (err) {
      // Ronda 13 (H-3): la pausa por bloqueo se asienta
      // sin la foto: la descarga quedó detenida a mitad,
      // con su .part para reanudar, y la foto de paquetes
      // no es su desenlace. La identidad de la pausa se
      // cobra por instancia o por nombre: la clase viaja
      // en las dos sedes del núcleo (la raíz, donde nace
      // el error, y la copia de la carcasa, la que esta
      // sede importa) y el nombre es la identidad que
      // cruza entre copias.
      if (
        err instanceof DownloadPaused ||
        (err instanceof Error && err.name === "DownloadPaused")
      ) {
        return { ok: false, reason: "locked" };
      }
      return {
        ok: false,
        reason: "install-failed",
        error: err instanceof Error ? err.message : String(err),
        ...(await packsData()),
      };
    }
    return { ok: true, ...(await packsData()) };
    } finally {
      packActInFlight = false;
    }
  });

  // La ruta del fichero llega del renderizador (su input de
  // fichero o el arrastre sobre la sección, resueltos por
  // webUtils en el preload): el paquete no contiene ningún
  // selector libre del proceso principal (censo D-1 del
  // endurecimiento de la carcasa). La puerta firmada juzga el
  // fichero igual: la confirmación nombra el origen verificado
  // antes de copiar.
  handle("nido:pack-import-path", async (event, args: { path: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    // Ronda 14 (H-2): la guarda de vuelo de la familia,
    // como en pack-install; la respuesta sin outcome hace
    // que el gesto vuelva en silencio, que es el desenlace
    // honesto cuando la guarda detiene la importación (el
    // acto que sí corre pintará su propio resultado).
    if (packActInFlight) return { ok: false, reason: "pack-busy", ...(await packsData()) };
    const chosen = typeof args?.path === "string" ? args.path : "";
    if (chosen === "") return { ok: false, reason: "no-path", ...(await packsData()) };
    packActInFlight = true;
    // Cura 20 de la ronda 2 (H-22): el try/catch de su
    // familia (pack-install, pack-remove). Una caída del
    // importador cruzaba la invocación como error genérico
    // y la tarjeta no podía nombrar qué pasó; ahora
    // responde import-failed con su error y la foto de la
    // sección, y la superficie sigue en pie.
    try {
      const outcome = await importPackRow(chosen, (origin) =>
        askConfirm(event, {
          kind: "pack-import",
          scope: PACK_ORIGIN_LABEL[origin],
          message: `${chosen.split(/[\\/]/).pop() ?? chosen} · ${PACK_ORIGIN_LABEL[origin]}`,
        }),
      );
      return { ok: true, outcome, ...(await packsData()) };
    } catch (err) {
      return {
        ok: false,
        reason: "import-failed",
        error: err instanceof Error ? err.message : String(err),
        ...(await packsData()),
      };
    } finally {
      packActInFlight = false;
    }
  });

  // E6 (paso 7): la importación de documentos personales. Las
  // rutas llegan del renderizador (su input de fichero,
  // resuelto por webUtils en el preload), como las de los
  // paquetes: el proceso principal no abre ningún selector
  // libre. El lote entra como UNA colección con el nombre del
  // primer fichero (o el que la superficie pase), y el
  // resultado lleva sus avisos por fichero en su vocabulario.
  // Segunda auditoría (F-21, mapeo dirimido en §B-296): el código
  // de error de una llamada que no entró viaja en los avisos de la
  // tanda con la razón de su mismo nombre. Seis códigos ya tenían
  // su razón gemela en ImportWarningReason; tooLarge,
  // tooManyChunks y scannedNoOcr la estrenan ahí y solo nacen en
  // la respuesta de este canal: ninguna llamada los persiste como
  // aviso. tooLarge nunca se mapea a imageTooManyPixels (esa razón
  // es del tope de píxeles, no del de tamaño).
  const warningReasonForCode = (code: DocImportErrorCode): ImportWarningReason => code;

  handle("nido:documents-import", async (_e, args: { paths: string[]; name?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const paths = Array.isArray(args?.paths)
      ? args.paths.filter((p): p is string => typeof p === "string" && p.length > 0)
      : [];
    if (paths.length === 0) return { ok: false, reason: "no-paths" };
    const files: PickedDocumentFile[] = [];
    for (const p of paths) {
      const st = await stat(p).catch(() => null);
      files.push({ uri: p, name: p.split(/[\\/]/).pop() ?? p, size: st ? st.size : null });
    }
    const fallback = files[0].name.replace(/\.[^.]+$/, "");
    const explicit = typeof args?.name === "string" && args.name.trim().length > 0 ? args.name.trim() : null;
    try {
      // Auditoría final (F-14): sin nombre explícito y con
      // varios ficheros, cada fichero es su propia colección
      // con su nombre. Antes la tanda entera entraba como
      // una sola colección llamada como el primer fichero y
      // los demás quedaban dentro sin nombre propio (la
      // lista enseñaba dos colecciones con el mismo nombre
      // y el segundo fichero, ofrecido solo después, salía
      // «ya está en tu biblioteca» sin estarlo a su nombre).
      // Con nombre explícito o un solo fichero manda la
      // forma de siempre: una colección con ese nombre.
      if (!explicit && files.length > 1) {
        const createdAll = [];
        // Segunda auditoría (F-21): cada fichero se captura por
        // separado, en la forma de las dos hermanas de la casa
        // (los adjuntos del chat en composeTurnMaterial y la cola
        // de descargas de modelos). Antes el bucle no capturaba:
        // si un fichero tardío lanzaba, lo ya importado se
        // descartaba de la respuesta y la tarjeta servía «No
        // entró ningún documento» mintiendo: los anteriores sí
        // entraron y los posteriores nunca se intentaron. Ahora
        // el fracaso de un fichero viaja en los avisos con su
        // nombre y su razón, y la tanda solo fracasa entera
        // cuando nada entró (un duplicado cuenta como entrada:
        // su aviso alreadyImported viaja en la respuesta).
        const failedWarnings: { name: string; reason: ImportWarningReason }[] = [];
        let firstError: unknown = null;
        for (const f of files) {
          try {
            createdAll.push(await importDocuments([f], f.name.replace(/\.[^.]+$/, "")));
          } catch (e) {
            // Solo los errores con código del importador se
            // capturan por fichero; un lanzamiento sin código se
            // relanza a la captura de fuera, como hasta hoy.
            if (!(e instanceof DocImportError)) throw e;
            if (firstError === null) firstError = e;
            failedWarnings.push({ name: f.name, reason: warningReasonForCode(e.code) });
          }
        }
        // Nada entró: el fracaso es verdadero y lleva el código
        // de la escalera del primer error, por la captura de
        // fuera de siempre.
        if (createdAll.length === 0 && firstError !== null) throw firstError;
        return {
          ok: true,
          name: createdAll.map((c) => c.name).join(", "),
          chunkCount: createdAll.reduce((n, c) => n + c.chunkCount, 0),
          warnings: [...createdAll.flatMap((c) => c.importWarnings ?? []), ...failedWarnings],
          searchPending: createdAll.some((c) => c.searchPending),
          evictedNames: createdAll.flatMap((c) => c.evictedNames ?? []),
        };
      }
      const name = explicit ?? fallback;
      const created = await importDocuments(files, name);
      return {
        ok: true,
        name: created.name,
        chunkCount: created.chunkCount,
        warnings: created.importWarnings ?? [],
        // A-U4 (pieza 2): el hecho de la degradación por el
        // modelo ausente cruza en la respuesta, para que la
        // tarjeta nombre el hecho y su remedio en vez de
        // culpar al archivo (la letra es docsImportedNoSearch).
        searchPending: created.searchPending,
        // Ronda 15 (H-2): las colecciones que la pasada de
        // presupuesto expulsó para hacer sitio a esta
        // importación, nombradas en la misma respuesta.
        evictedNames: created.evictedNames ?? [],
      };
    } catch (e) {
      const code = (e as { code?: unknown })?.code;
      return {
        ok: false,
        reason: typeof code === "string" ? code : "import-failed",
        message: e instanceof Error ? e.message : String(e),
      };
    }
  });

  // E6 (paso 8): la Biblioteca de documentos personales. La
  // lista lleva la medida real de cada colección (la suma
  // viva de M-32, nunca la estimación del selector), sus
  // documentos desde el registro y sus vectores pendientes
  // de reindexado; activar, borrar y exportar devuelven la
  // lista fresca para que la superficie enseñe el estado
  // nuevo sin otra vuelta.
  handle("nido:documents-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, ...(await listLibraryCollections()) };
  });

  handle("nido:documents-set-active", async (_e, args: { id: string; active: boolean }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || typeof args?.active !== "boolean") {
      return { ok: false, reason: "bad-args" };
    }
    await setCustomCollectionActive(args.id, args.active);
    return { ok: true, ...(await listLibraryCollections()) };
  });

  handle("nido:documents-delete", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string") return { ok: false, reason: "bad-args" };
    await deleteCustomCollection(args.id);
    return { ok: true, ...(await listLibraryCollections()) };
  });

  handle("nido:documents-export", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string") return { ok: false, reason: "bad-args" };
    const collections = await listCustomCollections();
    const collection = collections.find((c) => c.id === args.id);
    if (!collection) return { ok: false, reason: "not-found" };
    lastExportDest = null;
    await exportCollection(collection);
    const dest = takeLastExportDest();
    return { ok: true, delivered: dest ? dest.split(/[\\/]/).pop() : null };
  });

  // §2 del bloque del loop (H-LOOP-5): la lista de la memoria.
  // Lo guardado por el chat vive en el almacén que los handlers
  // de herramientas ya despachan; estos dos canales son su
  // puente a la sección Memoria, con las filas en la forma del
  // almacén (los hechos enteros desde la cura 14 de la ronda
  // 2; notas 50 y recordatorios 50 como en el móvil, personas
  // todas). La
  // fecha del recordatorio se compone AQUÍ, con la misma
  // `reminderWhen` del chat y el idioma de la sesión, porque el
  // renderizador es un paquete aparte y no debe arrastrar el
  // enrutador entero: la fila trae su `dueLabel` lista para
  // pintar (recortada y con la primera letra en mayúscula,
  // como la pinta el móvil).
  handle("nido:memory-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    // Cura 14 de la ronda 2 (H-16): los hechos se sirven
    // ENTEROS. El 100 del móvil es el tamaño de SU
    // pantalla, no un tope de datos; la sección Memoria
    // de PC es la superficie de gestión (ver y borrar) y
    // un hecho que existe y no aparece en ella es el
    // defecto. Ronda 16 (H-2 de la caza post-E12 16): la
    // misma regla gobierna la superficie ENTERA — notas
    // y recordatorios también se sirven enteros, porque
    // una nota que existe y no aparece no tiene ningún
    // otro camino de lectura ni de borrado. Los topes
    // que quedan son de presupuesto y viven declarados
    // en cada llamador (el turno y las tareas
    // programadas piden 50; la herramienta list_notes,
    // 20; las búsquedas por id, 200). Cambio de contrato
    // de superficie, deliberado y nombrado.
    const [facts, notes, people, reminders] = await Promise.all([
      getFacts(),
      listNotes(),
      getPeople(),
      listReminders(),
    ]);
    return {
      ok: true,
      facts,
      notes,
      people,
      reminders: reminders.map((r) => {
        const when = r.due_at ? reminderWhen(r.due_at, prefs.lang).trim() : "";
        return {
          ...r,
          dueLabel: when ? when.charAt(0).toUpperCase() + when.slice(1) : null,
        };
      }),
    };
  });

  handle("nido:memory-delete", async (_e, args: { kind?: string; id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") {
      return { ok: false, reason: "bad-args" };
    }
    switch (args?.kind) {
      case "fact":
        await deleteFact(args.id);
        break;
      case "note":
        await deleteNote(args.id);
        break;
      case "person": {
        // E7 paso 4: la fila de la costura puede tener su ficha
        // en la agenda; borrar a la persona borra también la
        // ficha y desarma su aviso de cumpleaños, para que las
        // dos vistas no diverjan.
        const personRow = (await getPeople()).find((p) => p.id === args.id);
        await deletePerson(args.id);
        if (personRow) {
          const { findContactsByName, deleteContact } = await import(
            "../../src/agent/memory/contactStore.js"
          );
          // Cura 8 de la ronda 5: con varias fichas
          // homónimas no se borra ninguna. La fila de la
          // persona sí se borra (es la que la persona
          // señaló); adivinar cuál ficha es dejaría el
          // aviso de cumpleaños de otra persona desarmado
          // o la ficha de otra persona borrada. La ficha
          // que sobrevive es el residuo nombrado de la
          // cura: se recoge a mano desde Contactos.
          const fichas = await findContactsByName(personRow.name).catch(() => []);
          if (fichas.length === 1) {
            await deleteContact(fichas[0].id).catch(() => undefined);
          }
        }
        break;
      }
      case "reminder": {
        // Cargo 4 · P-M1: borrar el recordatorio desarma su
        // aviso en la misma operación, el espejo exacto de
        // la vía del agente (handlers.ts, deleteReminder-
        // Handler): primero se cobra la fila, se cancela el
        // aviso del sistema por su enlace y se desarma el
        // de la cola por texto y hora, y después se borra.
        // Sin la fila no hay texto ni hora que desarmar:
        // el borrado sigue como hoy.
        const reminderRow = (await listReminders(200)).find((r) => r.id === args.id);
        if (reminderRow) {
          // La forma de borrado de la capa compartida
          // (cura 6b de la ronda 4): si el recordatorio
          // tiene un gemelo vivo, el aviso compartido
          // pasa a él en vez de desarmarse.
          try {
            const { cancelReminderNotificationForDelete } = await import(
              "../../src/notify/notifications.js"
            );
            const { toBaseLocal } = await import("../../src/agent/memory/noticeStore.js");
            await cancelReminderNotificationForDelete(
              args.id,
              reminderRow.text,
              reminderRow.due_at ? toBaseLocal(new Date(reminderRow.due_at)) : null,
            );
          } catch {
            // Sin módulo de notificaciones disponible: el borrado sigue.
          }
        }
        await deleteReminder(args.id);
        break;
      }
      default:
        return { ok: false, reason: "unknown-kind" };
    }
    return { ok: true };
  });

  // E7 (paso 6): los canales de la sección Agenda, sobre los
  // mismos almacenes que el chat usa (calendarStore,
  // contactStore y la cola de noticeStore): guardar por la
  // superficie es guardar por el almacén, con su aviso armado
  // o desarmado en la misma operación. La ventana de eventos
  // que se sirve es la de la agenda personal (un año vista,
  // un mes atrás); la ficha viaja con el instante de su
  // próximo aviso armado, para enseñarlo en su fila.
  handle("nido:agenda-data", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { listEvents } = await import("../../src/agent/memory/calendarStore.js");
    const { listContacts } = await import("../../src/agent/memory/contactStore.js");
    const { listArmed, listNoticeView } = await import("../../src/agent/memory/noticeStore.js");
    const { readNoticeAgenda } = await import("../../src/agent/memory/noticeAgenda.js");
    const { noticeOwnText } = await import("../../src/agent/memory/noticeDispatcher.js");
    const now = Date.now();
    const fromMs = now - 31 * 86400_000;
    const toMs = now + 366 * 86400_000;
    // CARGO-2: la ventana enseñada es la de siempre; lo
    // que cambia es que las series se expanden dentro de
    // ella (el motor único de eventSeries) y cada fila
    // declara la clave de su repetición, para que la
    // vista la pinte sin interpretar la RRULE.
    // Cura 2 de la caza post-E12 (ronda 1): las filas se
    // traen desde el origen, no desde el borde de la
    // ventana: el SQL filtra por starts_at, que en una
    // serie es su ANCLA, y una serie anclada hace más de
    // 31 días nunca llegaba a la expansión (sus avisos
    // sonaban y su fila no existía). La ventana enseñada
    // no cambia; la expansión decide dentro de ella, en
    // la forma que el chat y la exportación ya usan.
    const { expandEvents, parseStoredRule } = await import("../../src/agent/memory/eventSeries.js");
    const repeatKeyByRepeat = { day: "repeatDay", week: "repeatWeek", month: "repeatMonth", year: "repeatYear" } as const;
    const events = expandEvents(await listEvents(0, toMs), fromMs, toMs).events.map((e) => {
      const rule = parseStoredRule(e.rrule);
      return { ...e, repeatKey: rule ? repeatKeyByRepeat[rule.repeat] : null };
    });
    const armed = await listArmed();
    const nextByRef = new Map<string, number>();
    for (const n of armed) {
      if (n.refId && !nextByRef.has(n.refId)) nextByRef.set(n.refId, n.nextFireAt);
    }
    const contacts = (await listContacts()).map((c) => ({
      ...c,
      nextNoticeAt: nextByRef.get(c.id) ?? null,
    }));
    // E8 (paso 4): el canal interno de los avisos. La lista
    // entera que no está cerrada, con lo que la vista necesita
    // para enseñarla y actuar sobre ella; `pending` marca los
    // que sonaron con la bóveda bloqueada (la lista pending de
    // la agenda), que la pasada de desbloqueo ya presentó.
    const pending = new Set((await readNoticeAgenda().catch(() => ({ pending: [] as string[] }))).pending);
    const notices = (await listNoticeView()).map((n) => ({
      id: n.id,
      kind: n.kind,
      refId: n.refId,
      text: noticeOwnText(n),
      state: n.state,
      baseLocal: n.baseLocal,
      repeat: n.repeat,
      nextFireAt: n.nextFireAt,
      snoozeUntil: n.snoozeUntil,
      lastFiredAt: n.lastFiredAt,
      missedCount: n.missedCount,
      snoozeCount:
        n.body && typeof n.body === "object" && typeof (n.body as { snoozeCount?: unknown }).snoozeCount === "number"
          ? ((n.body as { snoozeCount: number }).snoozeCount as number)
          : 0,
      seriesId:
        n.body && typeof n.body === "object" && typeof (n.body as { seriesId?: unknown }).seriesId === "string"
          ? ((n.body as { seriesId: string }).seriesId as string)
          : null,
      // E8 (paso 5): el fin absoluto y el restante en pausa
      // del temporizador, para su línea y sus botones.
      endsAt: n.endsAt,
      remainingMs:
        n.body && typeof n.body === "object" && typeof (n.body as { remainingMs?: unknown }).remainingMs === "number"
          ? ((n.body as { remainingMs: number }).remainingMs as number)
          : null,
      pending: pending.has(n.id),
    }));
    return { ok: true, events, contacts, notices };
  });

  handle("nido:notice-act", async (_e, args: {
    id?: string;
    action?: string;
    snoozeMinutes?: number;
    at?: number;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const store = await import("../../src/agent/memory/noticeStore.js");
    const now = Date.now();
    let done = false;
    if (args.action === "done" || args.action === "discard") {
      done = await store.markDone(args.id);
    } else if (args.action === "snooze") {
      const target =
        typeof args.at === "number"
          ? args.at
          : now + (typeof args.snoozeMinutes === "number" ? args.snoozeMinutes : 10) * 60_000;
      done = (await store.snoozeNotice(args.id, target, now)) !== null;
    } else if (args.action === "reschedule" && typeof args.at === "number") {
      done = await store.rescheduleNotice(args.id, store.toBaseLocal(new Date(args.at)), now);
    } else if (args.action === "timer-pause") {
      done = (await store.pauseTimer(args.id, now)) !== null;
    } else if (args.action === "timer-resume") {
      done = (await store.resumeTimer(args.id, now)) !== null;
    } else {
      return { ok: false, reason: "bad-args" };
    }
    if (!done) return { ok: false, reason: "not-actionable" };
    // La vista relee por nido:agenda-data tras cada acción.
    return { ok: true };
  });

  // E8 (paso 8): las tareas programadas, con la misma forma
  // que los canales de agenda (sesión primero, fallo cerrado).
  handle("nido:tasks-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { listTasks, getTaskRuns } = await import("../../src/agent/scheduled/taskStore.js");
    // E-EST-13 (el dato): la tarea en curso viaja en la
    // fila. El accesor es el del mismo ejecutor que corre
    // las pasadas en este proceso (la misma instancia de
    // módulo), así que el dato es el vivo, no una copia.
    const { currentRunningTaskId } = await import("../../src/agent/scheduled/runner.js");
    const tasks = await listTasks();
    const rows = [];
    for (const task of tasks) {
      const runs = await getTaskRuns(task.id, 1).catch(() => []);
      const last = runs[0];
      rows.push({
        ...task,
        running: currentRunningTaskId() === task.id,
        lastRun: last
          ? { success: last.success, completedAt: last.completedAt, summary: last.summary, error: last.error ?? null }
          : null,
      });
    }
    // Cargo 4 · P-T3: la lista sirve también si hay un
    // modelo cargado y listo, cobrado del mismo motor
    // que el ejecutor consulta (llamaEngine.isLoaded):
    // la tarjeta lo necesita para decir la verdad cuando
    // una tarea activa ya pasó su hora sin modelo.
    return { ok: true, tasks: rows, modelReady: llamaEngine.isLoaded };
  });

  handle("nido:tasks-save", async (_e, args: {
    id?: string; name?: string; schedule?: string; instruction?: string;
    enabled?: boolean; allowedTools?: string[]; notifyOnComplete?: boolean;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (
      typeof args?.name !== "string" || typeof args?.schedule !== "string" ||
      typeof args?.instruction !== "string"
    ) {
      return { ok: false, reason: "bad-args" };
    }
    const store = await import("../../src/agent/scheduled/taskStore.js");
    const pure = await import("../../src/agent/scheduled/scheduledTasks.js");
    const enabled = args.enabled ?? true;
    const fields = {
      name: args.name,
      schedule: args.schedule,
      instruction: args.instruction,
      enabled,
      allowedTools: Array.isArray(args.allowedTools) && args.allowedTools.length > 0
        ? args.allowedTools
        : [...pure.DEFAULT_TASK_TOOLS],
      notifyOnComplete: args.notifyOnComplete ?? true,
    };
    let task: import("../../src/agent/scheduled/scheduledTasks.js").ScheduledTask | null = null;
    if (typeof args.id === "string" && args.id !== "") {
      const existing = await store.getTask(args.id);
      if (!existing) return { ok: false, reason: "not-found" };
      const check = pure.validateTask(fields);
      if (!check.valid) return { ok: false, reason: "invalid", errors: check.errors };
      task = {
        ...existing,
        ...fields,
        nextRunAt: enabled ? pure.getNextRunTime(fields.schedule, Date.now()) : null,
      };
    } else {
      const existing = await store.listTasks();
      if (existing.length >= 10) return { ok: false, reason: "limit" };
      const made = pure.createTask(fields);
      if (!made.task) return { ok: false, reason: "invalid", errors: made.errors };
      task = made.task;
    }
    await store.saveTask(task);
    // El aviso de la próxima ejecución se (re)arma o se
    // desarma con la tarea, por la misma costura de siempre.
    const { scheduleTaskReminder } = await import("../../src/agent/scheduled/runScheduled.js");
    await scheduleTaskReminder(task, task.nextRunAt, taskRunStringsFromStrings(stringsFor(prefs.lang))).catch(() => undefined);
    return { ok: true, task };
  });

  handle("nido:tasks-delete", async (_e, args: { id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const { deleteTask } = await import("../../src/agent/scheduled/taskStore.js");
    await deleteTask(args.id);
    const { cancelTaskNotification } = await import("../../src/notify/notifications.js");
    await cancelTaskNotification(args.id).catch(() => undefined);
    return { ok: true };
  });

  // O-12: el historial de acciones del agente, con la misma
  // forma que los canales de memoria y tareas (sesión primero,
  // fallo cerrado). La lista es la guardada en la base cifrada;
  // el deshacer cobra sobre la entrada guardada; el borrado
  // vacía el historial y no toca notas ni recordatorios.
  handle("nido:action-log-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { listActions } = await import("../../src/agent/actionLogStore.js");
    return { ok: true, actions: await listActions() };
  });

  // D-8: la foto del registro de red para su tarjeta, con
  // la guarda de sesión de su familia. Devuelve el total
  // entero y las 30 entradas que la tarjeta pinta, la más
  // reciente primero y ya serializadas (el error solo
  // viaja en las fallidas: la forma del almacén lo trae
  // solo ahí). El canal nace en QUIET_CHANNELS: refrescar
  // la tarjeta al recuperar el foco no es actividad de la
  // persona y no puede rearmar el bloqueo.
  handle("nido:network-log", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { networkAudit } = await import("../../src/privacy/networkAudit.js");
    await networkAudit.hydrate();
    const all = networkAudit.list();
    return {
      ok: true,
      total: all.length,
      entries: all.slice(0, 30).map((e) => ({ ...e })),
    };
  });

  handle("nido:action-log-undo", async (_e, args: { id?: number }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "number") return { ok: false, reason: "bad-args" };
    const { listActions, undoAction } = await import("../../src/agent/actionLogStore.js");
    const entry = (await listActions(500)).find((a) => a.id === args.id);
    if (!entry) return { ok: false, reason: "not-found" };
    const done = await undoAction(entry);
    return done ? { ok: true } : { ok: false, reason: "not-actionable" };
  });

  handle("nido:action-log-clear", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { clearActions } = await import("../../src/agent/actionLogStore.js");
    await clearActions();
    // Como en el móvil: el registro en memoria se vacía con el
    // guardado, para que las dos vistas del historial coincidan.
    const { actionLog } = await import("../../src/agent/actionLog.js");
    actionLog.clear();
    return { ok: true };
  });

  handle("nido:agenda-event-save", async (_e, args: {
    id?: string; title?: string; notes?: string; location?: string;
    startsAt?: number; endsAt?: number; allDay?: boolean;
    alertOffsetMin?: number | null;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.title !== "string" || typeof args?.startsAt !== "number" || typeof args?.endsAt !== "number") {
      return { ok: false, reason: "bad-args" };
    }
    // Los rangos tras los tipos (cura 6 de la caza
    // post-E12, ronda 1): el typeof dejaba pasar NaN, un
    // fin anterior al inicio y un aviso «antes» negativo
    // que sonaría después del evento en silencio. El fin
    // igual al inicio sigue legal. alertOffsetMin se
    // acota por abajo y no por arriba: no existe tope
    // gobernado en la casa y poner uno sería inventar
    // un umbral.
    if (!Number.isFinite(args.startsAt) || !Number.isFinite(args.endsAt)
      || args.endsAt < args.startsAt) {
      return { ok: false, reason: "bad-args" };
    }
    if (args.alertOffsetMin != null
      && (!Number.isInteger(args.alertOffsetMin) || args.alertOffsetMin < 0)) {
      return { ok: false, reason: "bad-args" };
    }
    const store = await import("../../src/agent/memory/calendarStore.js");
    const input = {
      title: args.title,
      notes: args.notes ?? "",
      location: args.location ?? "",
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      allDay: args.allDay ?? false,
      alertOffsetMin: args.alertOffsetMin ?? null,
    };
    const event = typeof args.id === "string" && args.id
      ? await store.updateEvent(args.id, input)
      : await store.createEvent({ ...input, origin: "ui" });
    if (!event) return { ok: false, reason: "not-found" };
    return { ok: true, event };
  });

  handle("nido:agenda-event-delete", async (_e, args: { id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const { deleteEvent } = await import("../../src/agent/memory/calendarStore.js");
    await deleteEvent(args.id);
    return { ok: true };
  });

  handle("nido:agenda-contact-save", async (_e, args: {
    id?: string; name?: string; relation?: string;
    birthdayMonth?: number | null; birthdayDay?: number | null; birthdayYear?: number | null;
    phones?: Array<{ label: string; number: string }>;
    emails?: Array<{ label: string; address: string }>;
    notes?: string; alertLeadDays?: number;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.name !== "string" || args.name.trim() === "") {
      return { ok: false, reason: "bad-args" };
    }
    // El cumpleaños en rango (cura 6 de la caza post-E12,
    // ronda 1): mes y día van juntos o no van (el almacén
    // solo arma el aviso con los dos, y la mitad suelta
    // era un dato muerto en silencio), y cada uno dentro
    // de su mes. Febrero cuenta 29: el 29 de febrero es
    // un cumpleaños real que la casa honra. El año queda
    // fuera deliberadamente: se guarda literal y ninguna
    // construcción Date lo rueda.
    const bm = args.birthdayMonth ?? null;
    const bd = args.birthdayDay ?? null;
    if ((bm == null) !== (bd == null)) {
      return { ok: false, reason: "bad-args" };
    }
    if (bm != null && bd != null) {
      if (!Number.isInteger(bm) || bm < 1 || bm > 12) {
        return { ok: false, reason: "bad-args" };
      }
      const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][bm - 1];
      if (!Number.isInteger(bd) || bd < 1 || bd > daysInMonth) {
        return { ok: false, reason: "bad-args" };
      }
    }
    const store = await import("../../src/agent/memory/contactStore.js");
    const input = {
      name: args.name,
      relation: args.relation ?? "",
      birthdayMonth: args.birthdayMonth ?? null,
      birthdayDay: args.birthdayDay ?? null,
      birthdayYear: args.birthdayYear ?? null,
      phones: Array.isArray(args.phones) ? args.phones : [],
      emails: Array.isArray(args.emails) ? args.emails : [],
      notes: args.notes ?? "",
      alertLeadDays: typeof args.alertLeadDays === "number" ? args.alertLeadDays : 0,
    };
    const contact = typeof args.id === "string" && args.id
      ? await store.updateContact(args.id, input)
      : await store.createContact({ ...input, origin: "ui" });
    if (!contact) return { ok: false, reason: "not-found" };
    return { ok: true, contact };
  });

  handle("nido:agenda-contact-delete", async (_e, args: { id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const { deleteContact } = await import("../../src/agent/memory/contactStore.js");
    await deleteContact(args.id);
    return { ok: true };
  });

  // Puerta .ics/.vcf: la importación por fichero de la
  // Agenda (el CARGO 1 de AUDIT-CABLEADO-E7E8: los
  // motores existían sin ningún llamante). La persona
  // elige el fichero en el renderizador y su ruta llega
  // por el argumento, como en documentos y paquetes;
  // el principal lo lee él mismo, con el tope aplicado
  // durante la lectura (el tamaño se mira antes de
  // leer), y retiene el texto en el hueco de su clase
  // con un testigo de un solo uso: el commit guarda
  // exactamente lo que el resumen anunció.
  handle("nido:agenda-import-preview", async (_e, args: { kind?: string; path?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const kind = args?.kind === "ics" || args?.kind === "vcf" ? args.kind : null;
    if (!kind || typeof args?.path !== "string" || args.path.length === 0) {
      return { ok: false, reason: "bad-args" };
    }
    const { ICS_LIMITS } = await import("../../src/agent/memory/calendarIcs.js");
    const st = await stat(args.path).catch(() => null);
    if (!st || !st.isFile()) return { ok: false, reason: "unreadable" };
    if (st.size > ICS_LIMITS.maxBytes) {
      // El mismo veredicto que el núcleo da sobre el
      // texto, sin leer un solo byte del fichero.
      pendingAgendaImports.delete(kind);
      return {
        ok: true,
        token: null,
        summary: agendaImportSummaryDto({
          rejected: "El fichero pasa de 25 MB: no se importó nada.",
          total: 0,
          enterCount: 0,
          recurring: 0,
          alreadyPresent: 0,
          merged: 0,
          discarded: [],
          named: null,
        }),
      };
    }
    // Cura 1 de la ronda 5: la puerta lee con el lector
    // estricto de la casa (el de importar documentos),
    // no con readFile en utf8 con pérdida: la BOM se
    // retira antes de decodificar y lo que no es UTF-8
    // estricto se nombra como no decodificable en vez
    // de entrar con caracteres de sustitución comiéndose
    // la primera ficha o el primer evento.
    const read = await readTextFileCapped(args.path, ICS_LIMITS.maxBytes).catch(() => null);
    if (read === null) return { ok: false, reason: "unreadable" };
    if (read.kind === "tooLarge") {
      // El fichero creció entre el stat y la lectura:
      // el mismo veredicto de tamaño, construido a mano
      // como el de la rama del stat.
      pendingAgendaImports.delete(kind);
      return {
        ok: true,
        token: null,
        summary: agendaImportSummaryDto({
          rejected: "El fichero pasa de 25 MB: no se importó nada.",
          total: 0,
          enterCount: 0,
          recurring: 0,
          alreadyPresent: 0,
          merged: 0,
          discarded: [],
          named: null,
        }),
      };
    }
    if (read.kind === "undecodable") {
      // El DTO se construye a mano en la misma forma:
      // ningún núcleo vio el fichero, así que ningún
      // resumen del núcleo puede describirlo. No se
      // retiene testigo ninguno.
      pendingAgendaImports.delete(kind);
      return {
        ok: true,
        token: null,
        summary: {
          rejectedCode: "undecodable",
          rejectedText: null,
          total: 0,
          enter: 0,
          alreadyPresent: 0,
          recurring: 0,
          merged: 0,
          discarded: [],
          named: null,
        },
      };
    }
    const text = read.text;
    const { raw } = await runAgendaImport(kind, text, false);
    const summary = agendaImportSummaryDto(raw);
    if (summary.rejectedCode || summary.rejectedText) {
      pendingAgendaImports.delete(kind);
      return { ok: true, token: null, summary };
    }
    const token = randomUUID();
    pendingAgendaImports.set(kind, { token, text });
    return { ok: true, token, summary };
  });

  handle("nido:agenda-import-commit", async (_e, args: { kind?: string; token?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const kind = args?.kind === "ics" || args?.kind === "vcf" ? args.kind : null;
    if (!kind || typeof args?.token !== "string") return { ok: false, reason: "bad-token" };
    const pending = pendingAgendaImports.get(kind);
    if (!pending || pending.token !== args.token) return { ok: false, reason: "bad-token" };
    pendingAgendaImports.delete(kind);
    const { raw, inserted } = await runAgendaImport(kind, pending.text, true);
    return { ok: true, inserted, summary: agendaImportSummaryDto(raw) };
  });

  // La exportación simétrica: el fichero entero de la
  // clase, compuesto por el núcleo, para guardarlo por
  // los canales de guardado ya expuestos.
  handle("nido:agenda-export", async (_e, args: { kind?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const kind = args?.kind === "ics" || args?.kind === "vcf" ? args.kind : null;
    if (!kind) return { ok: false, reason: "bad-args" };
    if (kind === "ics") {
      const { listEvents } = await import("../../src/agent/memory/calendarStore.js");
      const { exportIcs } = await import("../../src/agent/memory/calendarIcs.js");
      const events = await listEvents(0, Date.UTC(2100, 0, 1));
      return { ok: true, content: exportIcs(events), defaultName: "nido-calendario.ics" };
    }
    const { listContacts } = await import("../../src/agent/memory/contactStore.js");
    const { exportVcf } = await import("../../src/agent/memory/contactVcf.js");
    const contacts = await listContacts();
    return { ok: true, content: exportVcf(contacts), defaultName: "nido-contactos.vcf" };
  });

  handle("nido:pack-remove", async (_e, args: { filename: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    // Ronda 14 (H-2): la guarda de vuelo de la familia,
    // como en pack-install; el finally envuelve también
    // la derivación de filas, que lee los dos diarios.
    if (packActInFlight) return { ok: false, reason: "pack-busy", ...(await packsData()) };
    packActInFlight = true;
    try {
    const rows = await derivePackSectionRows();
    // Cargo 4 · P-L1: la búsqueda ya no filtra por clase:
    // la clave de una fila de catálogo es su id de
    // catálogo y quitarla alcanza también a su fichero.
    // Sin fila sigue «not-imported», la razón de siempre.
    const row = rows.find((r) => r.key === args.filename);
    if (!row) return { ok: false, reason: "not-imported", ...(await packsData()) };
    try {
      await removePackRow(row);
    } catch {
      // H-3: lo que removePackRow lance vuelve como razón
      // nombrada, en la forma gemela de pack-install: el
      // rechazo de la invocación deja de ser la vía normal
      // del fallo y la cadena de Electron no llega a la
      // vista, que la nombra con su mapa.
      return { ok: false, reason: "remove-failed", ...(await packsData()) };
    }
    return { ok: true, ...(await packsData()) };
    } finally {
      packActInFlight = false;
    }
  });

  handle("nido:copy", async (_e, args: { text: string }) => {
    // La guarda de sesión de su familia (cura 5 de la
    // caza post-E12, ronda 1): sin sesión no se escribe
    // en el portapapeles del sistema. Su único llamador
    // vive en la pestaña «Acerca de», dentro de la
    // carcasa desbloqueada.
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.text === "string") clipboard.writeText(args.text);
    return { ok: true };
  });

  handle("nido:open-external", async (_e, args: { url: string }) => {
    // La guarda de sesión de su familia (ronda 17,
    // cura H-5 de la caza post-E12): sin sesión no se
    // abre nada fuera de la app, como su hermano de
    // pestaña nido:copy desde la cura 5 de la ronda 1.
    // Sus llamadores viven en la pestaña «Acerca de»,
    // dentro de la carcasa desbloqueada.
    if (!session) return { ok: false, reason: "locked" };
    const url = typeof args?.url === "string" ? args.url : "";
    if (!EXTERNAL_ALLOWLIST.some((p) => url === p || url.startsWith(p + "/") || url.startsWith(p + "?"))) {
      return { ok: false, reason: "not-allowed" };
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  // -------------------------------------------------------------------
  // La voz (E9 paso 1): el dictado vive en su proceso propio
  // (voiceProcess.ts); estos canales son su única puerta. El
  // audio viaja del renderizador al gestor en muestras Float32
  // a 16 kHz por el canal de envío (sin respuesta, como
  // confirm-response), y los eventos de la sesión vuelven por
  // nido:voice-event al remitente que abrió la sesión. Nada de
  // esto toca el cauce del turno: el texto dictado aterriza en
  // el borrador del composer y entra, si la persona lo envía,
  // por la puerta del turno como cualquier texto tecleado.
  // -------------------------------------------------------------------
  handle("nido:voice-engine-state", async () => {
    // Cura V11 (ronda 7): la guarda de sesión de su familia,
    // como sus hermanos de arranque, síntesis e instalación.
    if (!session) return { ok: false, reason: "locked" };
    return {
      ok: true,
      state: await voiceManager().engineState(),
    };
  });

  handle("nido:voice-dictation-start", async (event) => {
    if (!session) return { ok: false, reason: "locked" };
    // Cura V1 (ronda 6): el gobierno del dictado se impone
    // también en el principal, no solo en el renderizador:
    // la relectura junto a la guarda de sesión, la forma de
    // la compuerta de herramientas.
    if (!(await getVoiceInputEnabled())) {
      return { ok: false, reason: "voice-input-disabled" };
    }
    const sender = event.sender;
    await voiceManager().startSession((voiceEvent) => {
      if (!sender.isDestroyed()) sender.send("nido:voice-event", voiceEvent);
    });
    return { ok: true };
  });

  handle("nido:voice-dictation-stop", async () => {
    voiceManager().stopSession();
    return { ok: true };
  });

  ipcMain.on("nido:voice-dictation-audio", (event, chunk: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || !isAppUrl(event.sender.getURL())) return;
    // La sesión manda (cura 3): con la bóveda bloqueada el
    // audio se descarta en la puerta.
    if (!session) return;
    // Solo muestras Float32 enteras: una longitud que no es
    // múltiplo de 4 haría lanzar al constructor de la vista
    // dentro del proceso principal (cura 4).
    if (chunk instanceof ArrayBuffer && chunk.byteLength % 4 === 0) {
      voiceManager().pushAudio(new Float32Array(chunk));
    }
  });

  // -------------------------------------------------------------------
  // La lectura (E9 paso 2): Kokoro vive en el mismo proceso de
  // voz. La síntesis es por frases y vuelve en muestras por la
  // invocación (la orquestación y la reproducción son del
  // renderizador: src/voice/tts.ts y su adaptador); la suelta
  // la pide la superficie al terminar o detener la lectura.
  // -------------------------------------------------------------------
  handle("nido:voice-speak-state", async () => {
    // Cura V11 (ronda 7): la guarda de sesión de su familia.
    if (!session) return { ok: false, reason: "locked" };
    return {
      ok: true,
      state: await voiceManager().speechState(),
    };
  });

  handle("nido:voice-synth", async (_event, args: unknown) => {
    if (!session) return { ok: false, reason: "locked" };
    const a = (args ?? {}) as { text?: unknown; lang?: unknown; auto?: unknown };
    if (typeof a.text !== "string" || a.text.trim() === "") {
      return { ok: false, reason: "bad-request" };
    }
    // Cura V1 (ronda 6): el gobierno de la lectura automática
    // se impone también en el principal. El canal sirve a la
    // vez la lectura manual (el altavoz, ofrecido con la
    // automática apagada) y la automática, así que la
    // relectura solo cobra bajo el origen declarado: con
    // auto === true y el ajuste apagado, la frase se salta
    // (el adaptador devuelve null ante esta razón) y una
    // lectura automática en curso se calla sin gesto feo si
    // el ajuste se apagó a mitad.
    if (a.auto === true && !(await getReadAloudEnabled())) {
      return { ok: false, reason: "read-aloud-disabled" };
    }
    const audio = await voiceManager().synthesize(
      a.text,
      typeof a.lang === "string" ? a.lang : "",
    );
    if (!audio) {
      // Cura V4 (ronda 7): la razón distingue la causa que
      // la letra de la reserva anuncia. La presencia es la
      // ligera (existencia y tamaños, la misma que alimenta
      // el estado de la sección) y se cobra solo en el
      // fallo, una vez por frase fallida: Kokoro ausente es
      // "not-installed" (el único caso en el que la reserva
      // del sistema puede sonar); Kokoro presente con otro
      // fallo es "unavailable" y la frase se salta.
      const state = await voiceManager().speechState();
      return {
        ok: false,
        reason: state === "onDevice" ? "unavailable" : "not-installed",
      };
    }
    return {
      ok: true,
      samples: audio.samples.buffer as ArrayBuffer,
      sampleRate: audio.sampleRate,
    };
  });

  handle("nido:voice-speak-release", async () => {
    await voiceManager().releaseSpeech();
    return { ok: true };
  });

  // -------------------------------------------------------------------
  // La tarjeta de activos de voz (E9 paso 5, firma 3): vive
  // en la sección Voz de Ajustes, no en el gestor de
  // modelos. Enseña cada activo con su tamaño ANTES de
  // descargar (la cuenta de H-7) y su estado del censo; la
  // instalación baja por la puerta del paso 0
  // (downloadAsset) al directorio de activos, con su
  // progreso empujado al remitente.
  // -------------------------------------------------------------------
  handle("nido:voice-assets", async () => {
    // Cura V11 (ronda 7): la guarda de sesión de su familia.
    if (!session) return { ok: false, reason: "locked" };
    const census = await censusAssets(dirs().assets).catch(() => null);
    // Cura V5 (ronda 7): la tarjeta sirve solo el conjunto
    // de superficie (los activos con función); el catálogo
    // entero queda para el banco y el gestor.
    const rows = ASSET_CATALOG.filter((entry) =>
      SURFACE_VOICE_ASSET_IDS.includes(entry.id),
    ).map((entry) => {
      const state = census?.get(entry.id)?.state;
      return {
        id: entry.id,
        label: entry.label,
        kind: entry.kind,
        license: entry.license,
        archiveBytes: entry.archiveBytes,
        state: state?.kind ?? "absent",
        verified: state?.kind === "installed" ? state.verified : false,
      };
    });
    return { ok: true, rows };
  });

  const voiceInstallsInFlight = new Set<string>();
  handle("nido:voice-asset-install", async (event, args: unknown) => {
    if (!session) return { ok: false, reason: "locked" };
    const id = (args as { id?: unknown })?.id;
    // Cura V5 (ronda 7): la admisión busca solo dentro del
    // conjunto de superficie; un id fuera de él contesta la
    // razón de siempre, unknown-asset, antes de tocar la
    // descarga (la superficie ya pinta esa razón con su
    // letra: ya no está en el catálogo de esta versión).
    const entry = ASSET_CATALOG.find(
      (e) => e.id === id && SURFACE_VOICE_ASSET_IDS.includes(e.id),
    );
    if (!entry) return { ok: false, reason: "unknown-asset" };
    if (voiceInstallsInFlight.has(entry.id)) {
      return { ok: false, reason: "already-installing" };
    }
    voiceInstallsInFlight.add(entry.id);
    // Ronda 13 (H-3): el controlador nace en el mismo
    // tramo síncrono que el alta en el conjunto y entra
    // en el registro de módulo que el bloqueo aborta:
    // sin ventana en la que una instalación quede fuera
    // del alcance de la pausa.
    const controller = new AbortController();
    voiceInstallAborts.add(controller);
    const sender = event.sender;
    // D-8: el tercer productor del registro de red. El
    // start se asienta al aceptar la instalación; el
    // complete, al volver la descarga; el failed, con la
    // razón del propio manejador. La pausa por bloqueo no
    // asienta failed: no es un resultado de red, como en
    // los otros dos productores.
    const { networkAudit, sanitizeEndpoint } = await import(
      "../../src/privacy/networkAudit.js"
    );
    let voiceBytesReceived = 0;
    networkAudit.log({
      kind: "download_start",
      endpoint: sanitizeEndpoint(entry.sourceUrl),
      assetId: entry.id,
      bytesExpected: entry.archiveBytes,
      bytesReceived: 0,
    });
    try {
      await downloadAsset(entry, dirs().assets, {
        signal: controller.signal,
        onProgress: (done, total) => {
          voiceBytesReceived = done;
          if (!sender.isDestroyed()) {
            sender.send("nido:voice-asset-progress", { id: entry.id, done, total });
          }
        },
      });
      networkAudit.log({
        kind: "download_complete",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.archiveBytes,
        bytesReceived: entry.archiveBytes,
      });
      return { ok: true };
    } catch (err) {
      // La pausa por bloqueo se nombra locked, no
      // install-failed: el temporal quedó para reanudar
      // y la superficie ya pinta esa razón con su letra.
      // (La clase es la de esta sede: downloadAsset es el
      // de la copia de la carcasa, el mismo que services
      // importa.)
      if (err instanceof DownloadPaused) {
        return { ok: false, reason: "locked" };
      }
      networkAudit.log({
        kind: "download_failed",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.archiveBytes,
        bytesReceived: voiceBytesReceived,
        error: "install-failed",
      });
      return {
        ok: false,
        reason: "install-failed",
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      voiceInstallsInFlight.delete(entry.id);
      voiceInstallAborts.delete(controller);
    }
  });
}
