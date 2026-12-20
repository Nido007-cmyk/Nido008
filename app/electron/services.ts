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
import { pushCapped } from "./shellLog.ts";
import { appendRecycleLogLine } from "./recycleLog.ts";
import { loadResidentLocalesFor } from "./localeBundles.ts";
import { clearSavePaths } from "./savePathGrant.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { isAppUrl } from "./shell.ts";
import { dispatchTextsFromStrings, noticeVaultUnlocked, startNoticeRuntime } from "./noticeRuntime.ts";
import { applyAutostart, applyResidentSetting, autostartEnabledNow, installNoticeShell, refreshTrayMenu, trayTextsFromStrings } from "./noticeShell.ts";
import { notifyNow } from "../../src/notify/notifications.js";
import { getSharedNidoMessenger, setNidoBackgroundNotifier, shutdownSharedNidoMessenger } from "../../src/services/nidoMessenger.js";
import { getConversation, getKnownMacs, hasPeerReport, savePeerReport, setContactBlocked } from "../../src/p2p/store.js";
import { reconnectKnownContactsOnce } from "../../src/p2p/startupReconnect.js";
import { getActiveModelId, getP2pTermsAccepted, setP2pTermsAccepted } from "../../src/models/settings.js";
import { getSpeculativeEnabled, setSpeculativeEnabled } from "../../src/models/settings.js";
import { loadFeatureFlags } from "../../src/config/featureFlags.js";
import { createNidoMessaging, NIDO_P2P_QUIET_CHANNELS } from "./nidoMessaging.ts";
import { createLocalApi, NIDO_LOCAL_API_QUIET_CHANNELS } from "./localApi.ts";
import type { ParsedChatRequest } from "../../src/localApi/chatRequest.js";
import type { LocalApiChatOutcome } from "../../src/localApi/server.js";
import { guardLocalApiHandlers } from "../../src/localApi/writeGuard.js";
import type { ConfirmRequest } from "../../src/agent/tools/confirm.js";
import { getLocalApiSettings, setLocalApiSettings } from "../../src/models/settings.js";
import { networkAudit } from "../../src/privacy/networkAudit.js";
import { createMcpManager, NIDO_MCP_QUIET_CHANNELS } from "./mcp.ts";
import { getMcpServers, setMcpServers } from "../../src/models/settings.js";
import { pokeTaskRuntime, startTaskRuntime } from "./taskRuntime.ts";
import { voiceHostFactory, VoiceProcessManager } from "./voiceProcess.ts";
import { visionHostFactory, VisionProcessManager } from "./visionProcess.ts";
import {
  photoAskerFor,
  photoAttachmentOf,
  photoQuestionOf,
  photoRouteAvailable,
  photoTurnText,
  type PhotoSource,
  type PhotoTurnDeps,
} from "./photoTurn.ts";
import { deletePhotoCopy, PHOTO_TMP_DIR, preparePhotoCopy } from "../../src/vision/photoPrep.js";
import { verifiedModelPath } from "../../src/core/loadPath.js";
import { machineSnapshot as coreMachineSnapshot } from "../../src/core/machine.js";
import { PasswordCustodyProvider, vaultBlobPath, type CustodyLevel } from "../../src/security/keyVault.js";
import { setPacksDataDir } from "../../src/models/dataDir.js";
import { VaultLockedError, VaultSession } from "../../src/security/vaultSession.js";
import { seal, setAppStoreDekProvider, setAppStoreDir, unseal } from "../../src/security/appStore.js";
import { renameDurable, writeFileDurable } from "../../src/security/durableFs.js";
import {
  CONVERSATIONS_INDEX_FORMAT,
  asIndex,
  asPartitionConversation,
  censusOf,
  censusStore,
  conversationsDir,
  deleteStoreFile,
  indexPath,
  monolithPath,
  partFileFor,
  quarantineFile,
  unsealJson,
  writeIndex,
  writePart,
  type ConversationsIndex,
} from "./conversationsStore.ts";
import { deleteIncompleteCollections, listCustomCollections, resetDatabase, setKnowledgeDbDekProvider, setKnowledgeDbDir } from "../../src/rag/db.js";
import { sourcePanelData } from "../../src/services/sourcePanel.js";
import { exportCollection, setCollectionShareHandler, setImportCacheDirProvider, sweepOrphanedCollectionExports } from "../../src/services/documentImporter.js";
import { setOcrDataDir } from "../../src/services/ocrEngine.js";
import { migrateNumericFontScale } from "../../src/desktop/zoom.js";
import type { FontScale } from "../../src/models/settings.js";
import { extractLinkFromArgv, parseLink, resolveLink, type LinkResolution } from "../../src/desktop/enlaces.js";
import { composePressDocument, type PressFace, type PressLang, type PressMessage } from "../../src/desktop/prensa.js";
import { lessons as GUIDE_LESSONS } from "../../src/guide/catalog.js";
import { openSecureDatabase, type SecureDb } from "../../src/security/secureDatabase.js";
import { conversationIndexCounts, dropConversationFromIndex, indexConversationMessages } from "../../src/services/conversationSearch.js";
import { provenanceForStorage, validateSentenceProvenance } from "../../src/services/conversationProvenance.js";
import type { SentenceProvenance } from "../../src/rag/provenance.js";
import { rotateVaultKeys } from "../../src/security/backupCaller.js";
import { wipeAllState, wipeInterrupted } from "../../src/security/vaultWipe.js";
import { closeDatabase } from "../../src/security/databaseManager.js";
import { recoverPendingRotation } from "../../src/security/keyRotation.js";
import { recoverPendingRestore } from "../../src/security/backup.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../../src/rag/embed.js";
import { activeEmbeddingModel } from "../../src/rag/embeddingSwitch.js";
import { llamaEngine, setLlamaModelsDir, setSpeculativeSettingReader } from "../../src/inference/LlamaEngine.js";
import { listModelLoadMeasurements, modelSpeedSummaries, recordInferenceEvent, recordModelLoadMeasurement, type ModelSpeedSummary } from "../../src/inference/telemetry.js";
import { wireProductionEngines } from "../../src/inference/agentEngine.js";
import { buildToolHandlers } from "../../src/agent/tools/handlers.js";
import { startActionLogPersistence } from "../../src/agent/actionLogStore.js";
import { beginUserTurn, resetConversationState } from "../../src/agent/loop/toolRouter.js";
import { buildPolicyConfirmText, productionTurnDeps, runTurn, type TurnInput, type TurnResult } from "../../src/turn/turnPipeline.js";
import type { PolicyDecision } from "../../src/agent/policy/policyEngine.js";
import type { ResearchStyle } from "../../src/services/orchestrator.js";
import { getResearchSession, saveResearchSessionStage } from "../../src/services/researchSessions.js";
import { type ResearchPlan } from "../../src/services/researchPlan.js";
import { deleteResearchReport, saveResearchReport } from "../../src/services/researchReports.js";
import { decideContextNote } from "../../src/turn/contextNote.js";
import { loadAllPackFacts } from "../../src/rag/packs.js";
import { summarizeConversation } from "../../src/services/summarize.js";
import { ModelManager } from "./modelManager.ts";
import { runProductionSpeedBench } from "./speedBenchService.ts";
import { DownloadPaused } from "./core/download.ts";
import { DESKTOP_CATALOG } from "../../src/core/catalog.js";
import { DEFAULT_SYSTEM_PROMPT } from "../../src/core/engine.js";
import { DEFAULT_MEMORY_SETTINGS, getCustomSystemPrompt, getDisabledToolNames, getEmergencyRegion, getPersonalityId, getMemorySettings, setActiveModelId, setCustomSystemPrompt, setDeepResearchMode, setDisabledToolNames, setEmergencyRegion, setHidePromptIdeas, setLanguageId, setMaxTokens, setMemorySettings, setNoticesAutostart, setNoticesResident, setNoticesShowText, setPersonalityId, setRoutingPreset, setModelRoleAssignment, setAdaptiveRoutingEnabled, getFontScale, setFontScale, setReadAloudEnabled, setSendOnEnter, setVoiceInputEnabled, setVoiceSystemReserveEnabled } from "../../src/models/settings.js";
import { markToolPermissionsPending, markToolPermissionsUnreadable, setDisabledTools } from "../../src/agent/tools/toolPermissions.js";
import { loadDisabledToolsWithDiagnostic } from "../../src/services/toolPermissionsLoad.js";
import { PERSONALITIES } from "../../src/constants/personalities.js";
import { defaultLangForLocale } from "../../src/i18n/defaultLang.js";
import { PACK_CATALOG } from "../../src/models/packCatalog.js";
import { PACK_ORIGIN_LABEL } from "../../src/models/packImport.js";
import { derivePackSectionRows, importPackRow, installPackRow, removePackRow } from "../../src/services/packSection.js";
import { pauseAllPackDownloads, resumeAllPackDownloads } from "../../src/services/packDownloader.js";
import { registerVaultIpc } from "./ipcVault.ts";
import { registerResearchIpc } from "./ipcResearch.ts";
import { registerBackupIpc } from "./ipcBackup.ts";
import { registerExportIpc } from "./ipcExport.ts";
import { registerConversationIpc } from "./ipcConversations.ts";
import { registerModelIpc } from "./ipcModels.ts";
import { registerLibraryIpc } from "./ipcLibrary.ts";
import { registerDocumentIpc } from "./ipcDocuments.ts";
import { registerMemoryIpc } from "./ipcMemory.ts";
import { registerAgendaIpc } from "./ipcAgenda.ts";
import { registerVoiceIpc } from "./ipcVoice.ts";
import { buildPressPdf, composeTurnMaterial, stringsFor, surfaceString, sweepShellTempDirs } from "./turnMaterial.ts";
import { modelManagerData, packsData } from "./surfaceData.ts";
import { runInBackground } from "./background.ts";
export { stringsFor, sweepShellTempDirs } from "./turnMaterial.ts";
// MIG-02: el consumo del aviso de migración de la base de
// memoria, re-exportado para la foto del bootstrap (su sede
// es databaseManager, que ya es dependencia de este módulo).
export { takeMemoryMigrationNotice } from "../../src/security/databaseManager.js";
export { plainModelLabel, modelList, recommendation } from "./modelListData.ts";
export { modelManagerData, aboutData, packsData, packGuideSections, libraryData } from "./surfaceData.ts";
export { lockedEmergencyPhoto, emergencyPhoto, diskStats, EXTERNAL_ALLOWLIST, agendaDiscardedDto, agendaImportSummaryDto, runAgendaImport } from "./emergencyAgendaData.ts";

// ---------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------

export type Lang = "es" | "en" | "pt";

export interface Prefs {
  /** UI común (2026-12-12): «system» sigue al tema del sistema operativo. */
  theme: "daylight" | "night" | "system";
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
  /**
   * PF2 (auditoría 2026-12-15): el espejo público del escalón de
   * tamaño del texto. La elección vive sellada en el almacén; sin
   * espejo, la pantalla de desbloqueo y la vuelta tras el
   * autobloqueo pintaban siempre el tamaño estándar, aunque la
   * persona hubiera elegido el grande. Se escribe al elegirlo y se
   * re-sincroniza en cada desbloqueo, como la región; su único
   * lector es la foto bloqueada.
   */
  fontScaleStep?: FontScale;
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
  /** Auditoría 2026-12-15 (espejo del móvil): las notas de la
   * caja de comprobación de fuentes de esta respuesta, validadas
   * al cargar como la procedencia. */
  numberConflicts?: Array<{ unit: string; sourceSentence: string; omission?: boolean }>;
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

/** Auditoría 2026-12-15: la forma guardada de las notas de la
 * caja de comprobación de fuentes; lo que no la tiene cae a
 * «sin nota», nunca a una nota inventada. Como mucho dos. */
export function validNumberConflicts(
  raw: unknown,
): Array<{ unit: string; sourceSentence: string; omission?: boolean }> | null {
  if (!Array.isArray(raw)) return null;
  const out: Array<{ unit: string; sourceSentence: string; omission?: boolean }> = [];
  for (const c of raw.slice(0, 2)) {
    if (!c || typeof c !== "object") return null;
    const { unit, sourceSentence, omission } = c as Record<string, unknown>;
    if (typeof unit !== "string" || typeof sourceSentence !== "string" || sourceSentence.trim() === "") return null;
    if (omission !== undefined && typeof omission !== "boolean") return null;
    out.push(omission === undefined ? { unit, sourceSentence } : { unit, sourceSentence, omission });
  }
  return out.length > 0 ? out : null;
}

/**
 * ARR-P4: los paquetes de idioma del principal ya no se
 * importan enteros al cargar el módulo; viven en el
 * registro perezoso de localeBundles.ts (residentes: el de
 * las prefs y el inglés; el tercero, al primer cambio a
 * él). `installServices` espera su carga tras `loadPrefs`.
 */

export let session: VaultSession | null = null;
/**
 * El hecho del paso 0 del canal D-1(a): el arranque
 * deshizo el diario de una restauración cortada. La foto
 * lo sirve en la puerta, sin sesión, porque es un hecho
 * del arranque y no de la bóveda: la persona que vuelve
 * olvidada de su contraseña tiene que saber que su
 * bóveda sigue siendo la de antes. Se recalcula en cada
 * instalación de los servicios.
 */
export let restoreUndoneAtBoot = false;
export let prefs: Prefs = {
  theme: "system",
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
export let conversations: Conversation[] = [];
/** La ventana de deshacer del borrado (UI B · UI-5): el
 * tiempo en que una conversación marcada se puede
 * recuperar. Es un valor de UI nuevo, no un umbral
 * sellado; la batería lo acorta por el interior de
 * tests, como la casa exporta sus interiores. */
export const DELETE_UNDO_WINDOW_MS = 8_000;
export let deleteUndoWindowMs = DELETE_UNDO_WINDOW_MS;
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
export const pendingDeletes = new Map<string, ReturnType<typeof setTimeout> | null>();
/** Auditoría 2026-12-15 (PF10): el plazo de cada pendiente y, mientras
 * la persona tiene el aviso bajo el ratón o el foco, lo que le quedaba.
 * Un pendiente retenido vive en pendingDeletes con valor null. */
const pendingDeleteDeadline = new Map<string, number>();
const pendingDeleteRemaining = new Map<string, number>();
/** Al soltar un aviso retenido, la ventana nunca vuelve con menos de esto. */
export const DELETE_RESUME_MIN_MS = 2_000;
export let currentAbort: AbortController | null = null;
// #118-B: el banco de velocidad en curso. La exclusión
// mutua con el motor se cobra en las tres puertas: con un
// turno en vuelo el banco no arranca, y con el banco en
// curso la puerta de envío no abre turno. La ronda de
// curas de la auditoría de #118-B (E-1) la cruza entera:
// el banco cobra la carga en curso y las cargas cobran el
// banco en curso, y el borrado del residente también lo
// ve (su guarda vieja solo cobraba el turno).
export let benchInFlight = false;
// E-2 (curas de la auditoría de #118-B): el controlador
// de la corrida del banco en curso, para que su puerta
// de parada (nido:speed-bench-stop) lo aborte. Es un
// hueco distinto del currentAbort del turno: el banco
// no comparte el aborto del turno, y eso es lo que hace
// su parada independiente.
export let benchAbort: AbortController | null = null;
// Press: la construcción de un PDF en curso. Una sola
// cada vez, como mandaba la reserva: es la serialización
// que escondía el modal retirado en la sala limpia, reconstruida en
// el principal (su colisión del draft.pdf compartido no
// se repite: cada construcción escribe su propio
// borrador y la segunda llamada en vuelo se niega).
let pressBuildInFlight = false;
export let lastError: { reason: string; at: string } | null = null;
// El turno en vuelo, para que el bloqueo lo drene antes de
// desmontar la sesión (P-2): el drenaje espera a que el turno
// se asiente, pero su sellado no ocurre en el acto: la DEK ya
// es ceros cuando el drenaje empieza, así que el guardado del
// par muere con VaultLockedError y el par queda retenido en
// el hueco de módulo (retainedPair) para sellarse por la vía
// normal al siguiente desbloqueo.
export let inFlightTurn: Promise<unknown> | null = null;
/** El controlador del turno en vuelo cuando es de la API local (otra app); null si no. */
let apiTurnAbort: AbortController | null = null;
/** Se cumple cuando el turno de la API ha soltado del todo la guarda (su finally ya corrió). */
let apiTurnSettled: Promise<void> | null = null;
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
export const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
export let lastGenRate: number | null = null;
/** E11 (paso 5): la fracción de contexto usada en el último turno medido, la fuente viva de la cifra de contexto del panel. */
export let lastContextFraction: number | null = null;
export const pendingConfirms = new Map<string, (approved: boolean) => void>();
let confirmSeq = 0;

// Puerta .ics/.vcf: la vista previa de una importación
// retiene el texto leído en un hueco por clase, con su
// testigo de un solo uso, hasta que la persona confirma
// o el hueco se sustituye por otra vista previa de la
// misma clase: el commit guarda exactamente lo que el
// resumen anunció, aunque el fichero cambie entre tanto.
export const pendingAgendaImports = new Map<
  "ics" | "vcf",
  { token: string; text: string }
>();
export const ipcRejectedAttempts: { channel: string; at: string }[] = [];

export function dirs() {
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

/** Auditoría 2026-12-15 (PF16): el idioma elegido, solo cuando las
 * preferencias ya se leyeron. Antes de leerlas, prefs.lang vale el
 * «en» de siembra y no es la elección de nadie. */
let prefsLoaded = false;
export function chosenLangIfLoaded(): Lang | null {
  return prefsLoaded ? prefs.lang : null;
}

async function loadPrefs(): Promise<void> {
  try {
    await loadPrefsInner();
  } finally {
    prefsLoaded = true;
  }
}

async function loadPrefsInner(): Promise<void> {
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
      // UI común (aprobada por Aldo el 2026-12-11): un fichero sin
      // tema, o con uno que no se entiende, sigue al sistema; quien ya
      // tiene día o noche guardado lo conserva.
      theme: parsed.theme === "night" || parsed.theme === "daylight" ? parsed.theme : "system",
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
      fontScaleStep: isFontScale(parsed.fontScaleStep) ? parsed.fontScaleStep : undefined,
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

export async function savePrefs(): Promise<void> {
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
export async function seatSurgeryOutcome(outcome: {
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

export function seatSurgeryOutcomeMemory(outcome: {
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
export async function takeSurgeryOutcome(): Promise<{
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
export function voiceManager(): VoiceProcessManager {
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

// El gestor del proceso de visión (preguntar sobre una foto):
// nace a la primera pregunta. Cada pregunta bifurca su anfitrión
// y lo mata al terminar; entre preguntas no vive ningún proceso.
let visionProcessManager: VisionProcessManager | null = null;
export function visionManager(): VisionProcessManager {
  if (!visionProcessManager) {
    visionProcessManager = new VisionProcessManager({
      hostFactory: visionHostFactory(
        path.join(path.dirname(fileURLToPath(import.meta.url)), "visionHost.js"),
      ),
    });
  }
  return visionProcessManager;
}

/** El modelo de chat que la foto mira primero: el residente, o el activo. */
async function activeChatEntry(): Promise<(typeof DESKTOP_CATALOG)[number] | undefined> {
  const info = llamaEngine.getModelInfo();
  if (info) {
    const base = path.basename(info.filename);
    const resident = DESKTOP_CATALOG.find((e) => e.kind === "llm" && `${e.id}.gguf` === base);
    if (resident) return resident;
  }
  const id = await getActiveModelId("llm").catch(() => null); // silencio-justificado: sin ajuste legible no hay modelo de chat activo para la foto
  return id ? DESKTOP_CATALOG.find((e) => e.kind === "llm" && e.id === id) : undefined;
}

/** Las piezas reales de la pregunta sobre una foto. */
function photoTurnDeps(): PhotoTurnDeps {
  const models = dirs().models;
  return {
    activeLlm: activeChatEntry,
    present: async (entry) => {
      const info = await stat(path.join(models, `${entry.id}.gguf`)).catch(() => null); // silencio-justificado: fichero ausente es «no descargado»
      return info !== null && info.isFile() && info.size === entry.fileBytes;
    },
    verify: (entry) => verifiedModelPath(models, entry),
    machine: () => coreMachineSnapshot(),
    vision: visionManager,
    chat: {
      isGenerating: () => llamaEngine.isGenerating,
      resident: () => {
        const info = llamaEngine.getModelInfo();
        if (!info) return null;
        const base = path.basename(info.filename);
        const entry = DESKTOP_CATALOG.find((e) => `${e.id}.gguf` === base);
        return entry ? { entry, nCtx: info.nCtx } : null;
      },
      // La descarga del chat pasa por el gestor de modelos si él
      // lo cargó (su residente queda al día), y por la fachada
      // si no; el siguiente turno de texto lo vuelve a cargar.
      unload: async () => {
        if (modelManager?.residentId()) await modelManager.deactivate();
        if (llamaEngine.isLoaded) await llamaEngine.unload();
      },
    },
    prepare: (source) => preparePhotoCopy(source, path.join(dirs().base, PHOTO_TMP_DIR)),
    deletePhoto: (p) => deletePhotoCopy(p).catch(() => undefined), // silencio-justificado: la barrida de photo-tmp al arrancar recoge la copia
    catalog: DESKTOP_CATALOG,
  };
}

function senderOk(event: Electron.IpcMainInvokeEvent, channel: string): boolean {
  const win = BrowserWindow.fromWebContents(event.sender);
  const ok =
    win != null &&
    !win.isDestroyed() &&
    event.senderFrame != null &&
    isAppUrl(event.senderFrame.url);
  // Auditoría 2026-12-15 (PS7): con tope, como el registro del shell.
  if (!ok) pushCapped(ipcRejectedAttempts, { channel, at: new Date().toISOString() });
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
  // Mensajes NIDO: la foto del panel y la lectura de una conversación.
  ...NIDO_P2P_QUIET_CHANNELS,
  ...NIDO_MCP_QUIET_CHANNELS,
  // La API local: la foto de su tarjeta es una lectura.
  ...NIDO_LOCAL_API_QUIET_CHANNELS,
]);

export function handle(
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
// Mensajes NIDO (el mensajero del móvil, por la Wi-Fi local)
// ---------------------------------------------------------------------

// F1 B-9 (como el móvil): los interruptores se hidratan una vez y el
// primer enlace los espera. Se cargan con la bóveda abierta, que es
// cuando el directorio de datos se lee.
let featureFlagsReady: Promise<void> | null = null;

const nidoMessaging = createNidoMessaging({
  handle,
  beforeStart: () => (featureFlagsReady ??= loadFeatureFlags()),
  unlocked: () => session != null,
  messenger: () => getSharedNidoMessenger(),
  shutdownMessenger: () => shutdownSharedNidoMessenger(),
  // La aceptación guardada, la que la persona dio en el panel (no la
  // puerta del núcleo, que las baterías del mensajero fijan a «sí»).
  termsAccepted: () => getP2pTermsAccepted(),
  acceptTerms: () => setP2pTermsAccepted(true),
  conversation: (pkHex) => getConversation(pkHex),
  knownAddresses: () => getKnownMacs(),
  reconnectKnownOnce: (d) => reconnectKnownContactsOnce(d),
  emit: (event) => {
    for (const win of BrowserWindow.getAllWindows()) {
      // Literal, como los demás eventos: el censo de canales
      // (src/desktop/channelContract.test.ts) lee el envío del
      // código; vale lo mismo que NIDO_P2P_EVENT.
      if (!win.isDestroyed()) win.webContents.send("nido:p2p-event", event);
    }
  },
  notifyIfBackground: () => {
    // Como el móvil: aviso genérico, sin remitente ni texto, y solo si
    // ninguna ventana de NIDO está a la vista con el foco.
    const focused = BrowserWindow.getAllWindows().some(
      (w) => !w.isDestroyed() && w.isVisible() && w.isFocused(),
    );
    if (focused) return;
    const nido = (stringsFor(prefs.lang) as Record<string, unknown>).pcNido as
      | Record<string, unknown>
      | undefined;
    const title = typeof nido?.notifyTitle === "string" ? nido.notifyTitle : "NIDO";
    const body = typeof nido?.notifyBody === "string" ? nido.notifyBody : "New NIDO message";
    runInBackground("aviso del sistema", notifyNow({ title, body }));
  },
  setBackgroundNotifier: (fn) => setNidoBackgroundNotifier(fn),
  setBlocked: (pkHex, blocked) => setContactBlocked(pkHex, blocked),
  openReportMail: (url) => shell.openExternal(url),
  markPeerReported: (pkHex) => savePeerReport(pkHex),
  peerReported: (pkHex) => hasPeerReport(pkHex),
  reportLang: () => prefs.lang,
  appVersion: () => app.getVersion(),
  t: (key, vars) => {
    let value: unknown = stringsFor(prefs.lang);
    for (const part of key.split(".")) value = (value as Record<string, unknown> | undefined)?.[part];
    const template = typeof value === "string" ? value : key;
    return template.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => vars?.[k] ?? "");
  },
});

// Herramientas MCP (pieza 7): los servidores que la persona añade en
// Ajustes. Viven con la bóveda abierta y sus herramientas solo entran
// en los turnos del chat, cada llamada con su confirmación.
export function mcpString(key: string, vars?: Record<string, string>): string {
  const sec = (stringsFor(prefs.lang) as Record<string, unknown>).pcMcpConfirm as Record<string, unknown> | undefined;
  const v = sec?.[key];
  const text = typeof v === "string" ? v : key;
  return vars ? text.replace(/\{\{(\w+)\}\}/g, (m, name: string) => vars[name] ?? m) : text;
}

export const mcp = createMcpManager({
  handle,
  unlocked: () => session != null,
  readServers: () => getMcpServers(),
  writeServers: (servers) => setMcpServers(servers),
  clientVersion: app.getVersion(),
});

// ---------------------------------------------------------------------
// API local compatible con OpenAI (solo 127.0.0.1, apagada por defecto)
// ---------------------------------------------------------------------

function localApiString(key: string, vars?: Record<string, string>): string {
  const sec = (stringsFor(prefs.lang) as Record<string, unknown>).pcLocalApiConfirm as Record<string, unknown> | undefined;
  const v = sec?.[key];
  const text = typeof v === "string" ? v : key;
  return vars ? text.replace(/\{\{(\w+)\}\}/g, (m, name: string) => vars[name] ?? m) : text;
}

const localApi = createLocalApi({
  handle,
  unlocked: () => session != null,
  readSettings: () => getLocalApiSettings(),
  writeSettings: (patch) => setLocalApiSettings(patch),
  newKey: () => randomBytes(32).toString("hex"),
  runChat: (request, signal) => runLocalApiTurn(request, signal),
  logNetwork: (kind, endpoint, error) =>
    networkAudit.log({ kind, endpoint, assetId: "", bytesExpected: 0, bytesReceived: 0, ...(error ? { error } : {}) }),
});

// ---------------------------------------------------------------------
// La bóveda y el registro §8.9
// ---------------------------------------------------------------------

export function vaultExists(): boolean {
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

export async function onUnlocked(sess: VaultSession): Promise<void> {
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
  // PF2: el espejo público del tamaño del texto se re-sincroniza
  // en cada desbloqueo, tras la migración, como el de la región.
  await mirrorFontScale(await getFontScale().catch(() => prefs.fontScaleStep ?? "standard"));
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
    runInBackground("bloqueo", onLocked());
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
      await saveConversations(slot.conversationId);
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
  runInBackground("avisos al desbloquear", noticeVaultUnlocked());
  // E8 (paso 6): el menú de la bandeja relee su estado tras
  // el desbloqueo (el contador de sin atender ya es real).
  refreshTrayMenu();
  // E8 (paso 8, T-21): lo que venció con la bóveda bloqueada
  // corre una vez tras desbloquear, por la revisión de
  // apertura del disparo de tareas.
  pokeTaskRuntime();
  // Mensajes NIDO: con la bóveda abierta, las claves P2P se leen; si la
  // persona ya aceptó las condiciones, el enlace arranca solo, en vuelo
  // olvidado (el desbloqueo no espera a la red).
  runInBackground("mensajería al desbloquear", nidoMessaging.onUnlocked());
  runInBackground("MCP al desbloquear", mcp.onUnlocked());
  // API local: si la persona la encendió, vuelve a escuchar en
  // 127.0.0.1 con la clave sellada, ya legible.
  runInBackground("API local al desbloquear", localApi.onUnlocked());
}

export async function onLocked(): Promise<void> {
  if (tornDown) return;
  tornDown = true;
  loadEpoch += 1;
  // ARR-P1: la construcción a fondo del índice muere con
  // la sesión (su guarda por rodaja lo cobraría igual;
  // cancelarla aquí la para en el acto).
  searchIndexBuild = null;
  searchIndexReplanPending = false;
  drainPendingConfirms();
  // PS3: las rutas concedidas por el diálogo de guardar no
  // sobreviven al bloqueo.
  clearSavePaths();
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
  runInBackground("liberar la voz", voiceProcessManager?.releaseSpeech());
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
  // Mensajes NIDO: sin bóveda no hay claves P2P; la instancia del
  // mensajero se descarta entera (su destroy detiene el enlace) y el
  // estado del panel se limpia en este mismo tick, sin esperar a la red:
  // la sesión se suelta a continuación, síncrona como siempre.
  runInBackground("mensajería al bloquear", nidoMessaging.onLocked());
  runInBackground("MCP al bloquear", mcp.onLocked());
  // API local: deja de escuchar y la clave sale de la memoria en
  // este mismo tick (la parada del servidor sigue en la cola).
  runInBackground("API local al bloquear", localApi.onLocked());
  session = null;
  conversations = [];
  // EV-P3: la marca de datos ilegibles muere con la sesión,
  // con la lista: sin bóveda no hay aviso que servir.
  conversationsDataNotice = null;
  // ESC-P1: el censo del almacén muere con la sesión: la
  // forma en disco se cobra de nuevo al desbloquear.
  storeCensus = null;
  storeGone = [];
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
export async function dismantleVaultForSurgery(): Promise<void> {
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
export async function closeSurgeryHandles(): Promise<void> {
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
export let pendingLink: { raw: string; seq: number } | null = null;
export let linkSeq = 0;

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

export function resolvePendingLink(): { seq: number; resolution: LinkResolution } | null {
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
export let searchDb: SecureDb | null = null;
export let searchCounts = new Map<string, number>();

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
export function managedDbNamesFromBase(): string[] {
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
export let rotationOutcome: "done" | "recovered" | "failed" | "blocked" | null = null;

/**
 * Ronda 13 (H-3): el registro de abortos de las
 * instalaciones de voz en vuelo, a nivel de módulo (no
 * dentro de installServices, donde vive el conjunto de
 * ids en vuelo) para que el bloqueo lo alcance desde
 * onLocked sin abrir gestor alguno: al bloquear, cada
 * controlador se aborta y la instalación se asienta
 * como pausa (razón locked en su canal).
 */
export const voiceInstallAborts = new Set<AbortController>();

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
export async function settlePendingRotation(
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
      // ESC-P1 (§4): las partes y el índice del historial
      // se registran en el staging de la rotación como
      // ficheros a resellar, con la disciplina de las
      // bases: sin registro, un corte a mitad del
      // resellado dejaría un historial parcial y
      // silencioso.
      sealedFiles: conversationSealedFiles(),
      session: sess,
      providers: [provider],
    });
    rotationOutcome = "done";
    // ESC-P1: el guardado tras rotar es una reescritura de
    // cortesía (el staging ya reselló cada fichero con la
    // DEK nueva) y su error ya no se traga en este camino:
    // cae en la captura de la rotación y queda nombrado.
    await saveConversationsFull();
  } catch (err) {
    rotationOutcome = "failed";
    lastError = {
      reason: `rotation: ${err instanceof Error ? err.message : String(err)}`,
      at: new Date().toISOString(),
    };
  }
}

/**
 * ARR-P1 · El umbral del mantenimiento del índice: hasta
 * 200 escrituras pendientes, la deuda es corta y se paga
 * en línea, como siempre; por encima, la deuda es fría y
 * se construye a fondo en rodajas de este mismo tamaño,
 * con cesión entre rodajas, para que el desbloqueo no
 * pague el historial entero antes de pintar la puerta.
 */
export const SEARCH_INDEX_SYNC_BUDGET = 200;

export interface SearchIndexTask {
  id: string;
  turns: StoredTurn[];
  /** Mensajes ya indexados de esta conversación. */
  from: number;
  /** La conversación encogió: su pieza se suelta y se rehace. */
  rebuild: boolean;
}

interface SearchIndexBuild {
  session: VaultSession | null;
  db: SecureDb;
  tasks: SearchIndexTask[];
}

let searchIndexBuild: SearchIndexBuild | null = null;
let searchIndexReplanPending = false;

/** ARR-P1: si la construcción a fondo del índice corre ahora (lo sirve el canal de búsqueda). */
export function searchIndexBuilding(): boolean {
  return searchIndexBuild != null;
}

/**
 * Una rodaja del trabajo de una conversación: como mucho
 * `budget` escrituras. Devuelve las escrituras hechas y
 * deja la tarea avanzada en su `from` (y el conteo del
 * mantenimiento al día). Parametrizada por base y conteos
 * para su batería; el mantenimiento la llama con el
 * estado del módulo.
 */
export function runSearchIndexSlice(
  db: SecureDb,
  counts: Map<string, number>,
  task: SearchIndexTask,
  budget: number,
): number {
  if (task.rebuild) {
    dropConversationFromIndex(db, task.id);
    counts.set(task.id, 0);
    task.rebuild = false;
    task.from = 0;
  }
  const end = Math.min(task.turns.length, task.from + budget);
  if (end <= task.from) return 0;
  const writes = indexConversationMessages(
    db,
    task.id,
    task.turns.slice(0, end),
    task.from,
  );
  task.from = end;
  counts.set(task.id, end);
  return writes;
}

/**
 * ARR-P1 · El plan del mantenimiento, puro sobre los
 * conteos y la lista viva: qué piezas salen (las
 * conversaciones desaparecidas), qué tareas quedan (las
 * nuevas y las que encogieron, estas con rebuild) y el
 * total de escrituras que la deuda suma.
 */
export function planSearchIndexWork(
  counts: Map<string, number>,
  alive: { id: string; turns: StoredTurn[] }[],
): { drops: string[]; tasks: SearchIndexTask[]; totalWrites: number } {
  const aliveIds = new Set(alive.map((c) => c.id));
  const drops: string[] = [];
  for (const id of counts.keys()) {
    if (!aliveIds.has(id)) drops.push(id);
  }
  const tasks: SearchIndexTask[] = [];
  let totalWrites = 0;
  for (const c of alive) {
    const count = counts.get(c.id) ?? 0;
    if (count > c.turns.length) {
      tasks.push({ id: c.id, turns: c.turns, from: count, rebuild: true });
      totalWrites += c.turns.length;
    } else if (count < c.turns.length) {
      tasks.push({ id: c.id, turns: c.turns, from: count, rebuild: false });
      totalWrites += c.turns.length - count;
    }
  }
  return { drops, tasks, totalWrites };
}

/**
 * ARR-P1 · La construcción a fondo de la deuda fría:
 * rodajas de SEARCH_INDEX_SYNC_BUDGET escrituras con
 * cesión (setImmediate) entre ellas, vuelo único (un
 * segundo mantenimiento durante la construcción no
 * replantea: deja su marca y el plan se rehace al
 * terminar, con los conteos ya avanzados) y guarda de
 * sesión por rodaja (si la sesión o la base cambiaron,
 * la construcción muere sin escribir más: el siguiente
 * desbloqueo reconstruye el plan desde los conteos).
 */
function startSearchIndexBuild(tasks: SearchIndexTask[]): void {
  if (!searchDb || tasks.length === 0) return;
  const build: SearchIndexBuild = { session, db: searchDb, tasks: [...tasks] };
  searchIndexBuild = build;
  const step = (): void => {
    if (searchIndexBuild !== build) return;
    if (session !== build.session || searchDb !== build.db) {
      searchIndexBuild = null;
      searchIndexReplanPending = false;
      return;
    }
    try {
      let budget = SEARCH_INDEX_SYNC_BUDGET;
      while (budget > 0 && build.tasks.length > 0) {
        const head = build.tasks[0];
        const used = runSearchIndexSlice(build.db, searchCounts, head, budget);
        budget -= used;
        if (head.from >= head.turns.length) build.tasks.shift();
        else if (used === 0) break;
      }
    } catch (err) {
      console.error(
        `NIDO-BUSCADOR: la construcción del índice a fondo falló: ${err instanceof Error ? err.message : String(err)}`,
      );
      searchIndexBuild = null;
      return;
    }
    if (build.tasks.length > 0) {
      setImmediate(step);
      return;
    }
    searchIndexBuild = null;
    if (searchIndexReplanPending) {
      searchIndexReplanPending = false;
      maintainSearchIndex();
    }
  };
  setImmediate(step);
}

function maintainSearchIndex(): void {
  if (!searchDb) return;
  // ARR-P1: con una construcción a fondo en vuelo, este
  // mantenimiento no replantea sobre sus tareas (dos planes
  // sobre la misma conversación duplicarían escrituras):
  // deja la marca y el plan se rehace al terminar.
  if (searchIndexBuild) {
    searchIndexReplanPending = true;
    return;
  }
  try {
    const { drops, tasks, totalWrites } = planSearchIndexWork(searchCounts, conversations);
    for (const id of drops) {
      dropConversationFromIndex(searchDb, id);
      searchCounts.delete(id);
    }
    if (tasks.length === 0) return;
    // La deuda corta se paga en línea, entera, como antes
    // de la partición; la fría paga su primera rodaja en
    // línea y sigue a fondo.
    if (totalWrites <= SEARCH_INDEX_SYNC_BUDGET) {
      for (const t of tasks) runSearchIndexSlice(searchDb, searchCounts, t, Number.POSITIVE_INFINITY);
      return;
    }
    let budget = SEARCH_INDEX_SYNC_BUDGET;
    const rest: SearchIndexTask[] = [];
    for (const t of tasks) {
      if (budget > 0) {
        const used = runSearchIndexSlice(searchDb, searchCounts, t, budget);
        budget -= used;
        if (t.from < t.turns.length) rest.push(t);
      } else {
        rest.push(t);
      }
    }
    if (rest.length > 0) startSearchIndexBuild(rest);
  } catch (err) {
    console.error(
      `NIDO-BUSCADOR: el mantenimiento del índice falló: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * EV-P3 · La marca de los datos que no se pudieron leer:
 * «unreadable» (el fichero existe y la lectura falló) o
 * «corrupt» (el blob no abrió y quedó en cuarentena). Sin
 * marca (null), la lista vacía es la verdad: primera
 * apertura o historial vacío. La sirve el bootstrap como
 * `dataNotice` y la carcasa la enseña en contexto, para
 * que un historial ilegible no se disfrace de instalación
 * nueva. onLocked la limpia con la lista.
 */
export let conversationsDataNotice: "unreadable" | "corrupt" | null = null;

// ---------------------------------------------------------------------
// ESC-P1 · El almacén particionado del historial
// ---------------------------------------------------------------------

/**
 * El censo que el índice en disco refleja ahora (id →
 * updatedAt y turnos), y sus tumbas vivas. Lo asienta la
 * carga y lo mantiene cada guardado; con null, la forma
 * en disco no está cobrada en este proceso y el siguiente
 * guardado es una pasada entera. onLocked lo suelta con
 * la sesión.
 */
let storeCensus: Map<string, { updatedAt: string; turns: number }> | null = null;
let storeGone: string[] = [];

/** La validación CM-1 de la carga, una sola para todas las formas del almacén. */
function validateLoadedConversations(list: Conversation[]): void {
  if (!Array.isArray(list)) return;
  for (const conv of list) {
    if (!conv || !Array.isArray(conv.turns)) continue;
    for (const turn of conv.turns) {
      if (!turn) continue;
      if (turn.provenance !== undefined) {
        const valid = validateSentenceProvenance(turn.provenance);
        if (valid) turn.provenance = valid;
        else delete turn.provenance;
      }
      if (turn.numberConflicts !== undefined) {
        const valid = validNumberConflicts(turn.numberConflicts);
        if (valid) turn.numberConflicts = valid;
        else delete turn.numberConflicts;
      }
      if (turn.reportedAt !== undefined && typeof turn.reportedAt !== "string") {
        delete turn.reportedAt;
      }
    }
  }
}

function noteStoreCensus(list: readonly Conversation[]): void {
  storeCensus = new Map(list.map((c) => [c.id, { updatedAt: c.updatedAt, turns: c.turns.length }]));
}

/**
 * ESC-P1 · Los ficheros sellados del historial, por su
 * ruta absoluta: el índice y cada parte presente. Es la
 * lista que la rotación registra en su staging para
 * resellarlos con la disciplina de las bases (§4 del
 * papel de la partición: sin registro, un corte a mitad
 * del resellado dejaría un historial parcial y
 * silencioso).
 */
export function conversationSealedFiles(): string[] {
  const storeDir = dirs().store;
  const census = censusStore(storeDir);
  const out: string[] = [];
  if (census.index) out.push(indexPath(storeDir));
  for (const file of census.partFiles) out.push(path.join(conversationsDir(storeDir), file));
  if (census.monolith) out.push(monolithPath(storeDir));
  return out;
}

/**
 * La carga desde las partes (la forma (a) de §3.1, y la
 * base de la (c)): el contenido manda en cada parte, la
 * existencia y el orden en el índice; la parte que no
 * abre se pone en cuarentena SOLA y su conversación sale
 * (§3.5); la huérfana sin tumba se adopta y la que tiene
 * tumba se borra (§2.3); el índice dañado se reconstruye
 * por censo del directorio (§3.5). Deja asentados el
 * censo y las tumbas vivas para el guardado dirigido.
 */
function loadPartitioned(storeDir: string, dek: Buffer, partFiles: string[]): Conversation[] {
  const dir = conversationsDir(storeDir);
  let index: ConversationsIndex | null = null;
  let indexBroken = false;
  if (existsSync(indexPath(storeDir))) {
    try {
      index = asIndex(unsealJson(dek, readFileSync(indexPath(storeDir))));
      if (!index) indexBroken = true;
    } catch (err) {
      indexBroken = true;
      // EV-P3 heredada: un error de lectura del índice que
      // no es ausencia es «no se pudo leer», con su marca.
      if ((err as NodeJS.ErrnoException | null)?.code !== "ENOENT") {
        conversationsDataNotice = "unreadable";
        lastError = { reason: "conversations-read-failed", at: new Date().toISOString() };
      }
    }
  }
  const gone = new Set(index && !indexBroken ? index.gone : []);
  const byId = new Map<string, Conversation>();
  const order: string[] = [];
  const listed = new Set<string>();
  let dirty = indexBroken || !index;
  let quarantined = false;
  const serve = (conv: Conversation) => {
    if (!byId.has(conv.id)) {
      byId.set(conv.id, conv);
      order.push(conv.id);
    }
  };
  if (index && !indexBroken) {
    for (const entry of index.parts) {
      listed.add(entry.file);
      const abs = path.join(dir, entry.file);
      if (!existsSync(abs)) {
        dirty = true;
        continue;
      }
      try {
        const conv = asPartitionConversation(unsealJson(dek, readFileSync(abs))) as Conversation | null;
        if (!conv || conv.id !== entry.id) throw new Error("la parte no tiene su forma");
        serve(conv);
        // Si el censo y la parte discrepan, manda la parte
        // y el índice se reescribe en este mismo arranque.
        if (conv.updatedAt !== entry.updatedAt || conv.turns.length !== entry.turns) dirty = true;
      } catch {
        // La cuarentena se intenta y puede fallar (un
        // fichero que no se deja ni renombrar): como con el
        // monolito, el registro queda hecho y la carga
        // sigue; que la cuarentena no pueda moverse no
        // cierra la bóveda entera.
        try {
          quarantineFile(abs);
        } catch {
          /* el registro queda hecho; la parte queda donde está */
        }
        quarantined = true;
        dirty = true;
        lastError = {
          reason: `conversations-part-quarantined: ${entry.id}`,
          at: new Date().toISOString(),
        };
      }
    }
  }
  // Las huérfanas: ficheros que el índice no lista.
  for (const file of partFiles) {
    if (listed.has(file)) continue;
    const abs = path.join(dir, file);
    try {
      const conv = asPartitionConversation(unsealJson(dek, readFileSync(abs))) as Conversation | null;
      if (!conv) throw new Error("la parte no tiene su forma");
      if (gone.has(conv.id)) {
        // La tumba manda: la parte se borra y no resucita.
        deleteStoreFile(abs);
        continue;
      }
      // El corte de creación: la parte llegó y el índice
      // no; la conversación es real y se adopta.
      serve(conv);
      dirty = true;
    } catch {
      // La misma guarda que la parte listada: la
      // cuarentena que no puede moverse no cierra la
      // bóveda; la huérfana queda donde está y la carga
      // sigue con las demás.
      try {
        quarantineFile(abs);
      } catch {
        /* el registro queda hecho; la huérfana queda donde está */
      }
      quarantined = true;
      dirty = true;
    }
  }
  if (indexBroken) {
    // El orden de creación exacto es lo único que se
    // pierde: la foto reordena por updatedAt de todos modos.
    order.sort((a, b) => (byId.get(b)?.updatedAt ?? "").localeCompare(byId.get(a)?.updatedAt ?? ""));
    lastError = { reason: "conversations-index-rebuilt", at: new Date().toISOString() };
  }
  if (quarantined) conversationsDataNotice = "corrupt";
  // Las tumbas cuyo fichero ya no está se retiran en esta
  // misma carga, que es la que confirma la ausencia.
  const keptGone: string[] = [];
  for (const id of gone) {
    if (existsSync(path.join(dir, partFileFor(id)))) keptGone.push(id);
    else dirty = true;
  }
  const list = order.map((id) => byId.get(id) as Conversation);
  validateLoadedConversations(list);
  if (dirty) {
    writeIndex(storeDir, dek, { format: CONVERSATIONS_INDEX_FORMAT, parts: censusOf(list), gone: keptGone });
  }
  noteStoreCensus(list);
  storeGone = keptGone;
  return list;
}

/**
 * La migración del monolito a la partición (§3.2), con el
 * monolito como verdad hasta el final: partes e índice
 * escritos y VERIFICADOS (cada parte se desella y se
 * compara contra la lista en memoria) antes de borrar el
 * monolito. Si la verificación no casa, la migración se
 * aborta: se borran el índice y las partes del intento,
 * el monolito queda intacto y la app abre sirviendo la
 * lista leída de él; se reintenta en el próximo desbloqueo.
 */
function migrateMonolithToPartition(storeDir: string, dek: Buffer, list: Conversation[]): void {
  try {
    for (const conv of list) writePart(storeDir, dek, conv);
    writeIndex(storeDir, dek, { format: CONVERSATIONS_INDEX_FORMAT, parts: censusOf(list), gone: [] });
    for (const conv of list) {
      const back = asPartitionConversation(
        unsealJson(dek, readFileSync(path.join(conversationsDir(storeDir), partFileFor(conv.id)))),
      );
      if (!back || back.id !== conv.id || back.turns.length !== conv.turns.length || back.updatedAt !== conv.updatedAt) {
        throw new Error(`la verificación de la parte de ${conv.id} no casa`);
      }
    }
  } catch (err) {
    try {
      deleteStoreFile(indexPath(storeDir));
      for (const conv of list) deleteStoreFile(path.join(conversationsDir(storeDir), partFileFor(conv.id)));
    } catch {
      /* el monolito sigue siendo la verdad; la limpieza se reintenta con la migración */
    }
    lastError = {
      reason: `conversations-migration-aborted: ${err instanceof Error ? err.message : String(err)}`,
      at: new Date().toISOString(),
    };
    storeCensus = null;
    storeGone = [];
    return;
  }
  deleteStoreFile(monolithPath(storeDir));
  noteStoreCensus(list);
  storeGone = [];
}

/**
 * La fusión del estado (c) (§3.4): monolito e índice a la
 * vez. No se elige: se fusiona, con la partición como base
 * y el monolito como donante. Id ausente → se adopta; id
 * en los dos → manda la de más turnos, a igualdad la
 * parte. El monolito que no abre va a cuarentena y manda
 * la partición. Al final, verificado el censo contra lo
 * cargado, el monolito se retira.
 */
function fuseMonolithIntoPartition(storeDir: string, dek: Buffer): void {
  const file = monolithPath(storeDir);
  let raw: Buffer;
  try {
    raw = readFileSync(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") return;
    conversationsDataNotice = "unreadable";
    lastError = { reason: "conversations-read-failed", at: new Date().toISOString() };
    return;
  }
  let mono: Conversation[];
  try {
    const value = unsealJson(dek, raw);
    if (!Array.isArray(value)) throw new Error("el monolito no tiene su forma");
    mono = value as Conversation[];
  } catch {
    conversationsDataNotice = "corrupt";
    lastError = { reason: "conversations-corrupt-quarantined", at: new Date().toISOString() };
    try {
      quarantineFile(file);
    } catch {
      /* el registro queda hecho; el blob queda donde está */
    }
    return;
  }
  validateLoadedConversations(mono);
  const byId = new Map(conversations.map((c) => [c.id, c]));
  let changed = false;
  for (const donor of mono) {
    const current = byId.get(donor.id);
    if (!current) {
      conversations.push(donor);
      byId.set(donor.id, donor);
      writePart(storeDir, dek, donor);
      changed = true;
    } else if (donor.turns.length > current.turns.length) {
      conversations[conversations.indexOf(current)] = donor;
      byId.set(donor.id, donor);
      writePart(storeDir, dek, donor);
      changed = true;
    }
  }
  if (changed) {
    writeIndex(storeDir, dek, { format: CONVERSATIONS_INDEX_FORMAT, parts: censusOf(conversations), gone: storeGone });
    noteStoreCensus(conversations);
  }
  deleteStoreFile(file);
}

async function loadConversations(): Promise<void> {
  if (!session) return;
  conversationsDataNotice = null;
  const storeDir = dirs().store;
  const dek = session.dek;
  const census = censusStore(storeDir);
  storeCensus = null;
  storeGone = [];
  // (d) Ni monolito ni índice ni partes: instalación
  // nueva. El directorio y el índice nacen en el primer
  // guardado, no aquí.
  if (!census.monolith && !census.index && census.partFiles.length === 0) {
    conversations = [];
    noteStoreCensus(conversations);
    return;
  }
  // (a) y (c): hay forma particionada; la (c) fusiona el
  // monolito donante al final.
  if (census.index || census.partFiles.length > 0) {
    conversations = loadPartitioned(storeDir, dek, census.partFiles);
    if (census.monolith) fuseMonolithIntoPartition(storeDir, dek);
    return;
  }
  // (b) Solo el monolito: el camino de hoy entero, y tras
  // leerlo, la migración a la partición.
  const file = monolithPath(storeDir);
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch (err) {
    conversations = [];
    // EV-P3: el catch discrimina por el código. ENOENT es
    // ausencia de verdad (primera apertura: lista vacía,
    // silencio correcto). Cualquier otro error (EACCES,
    // EIO…) es un fichero que SÍ existe y no se pudo leer:
    // lista vacía, sí, pero con su registro y su marca, y
    // el fichero intacto donde está para el siguiente
    // arranque: «no se pudo medir» no es «medido: 0».
    if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") return;
    conversationsDataNotice = "unreadable";
    lastError = { reason: "conversations-read-failed", at: new Date().toISOString() };
    return;
  }
  try {
    const value = unsealJson(dek, raw);
    if (!Array.isArray(value)) throw new Error("el monolito no tiene su forma");
    conversations = value as Conversation[];
    validateLoadedConversations(conversations);
  } catch {
    // Existe pero no abre (la conducta de hoy, entera): el
    // blob dañado se pone en cuarentena con su nombre, el
    // hecho queda registrado y la app abre con la lista
    // vacía SIN sobrescribir el dañado. No se migra lo que
    // no se pudo leer.
    conversations = [];
    conversationsDataNotice = "corrupt";
    lastError = { reason: "conversations-corrupt-quarantined", at: new Date().toISOString() };
    try {
      quarantineFile(file);
    } catch {
      // Si ni la cuarentena puede moverse, el blob queda donde
      // está y el registro queda hecho; no se borra en silencio.
    }
    return;
  }
  await mkdir(conversationsDir(storeDir), { recursive: true });
  migrateMonolithToPartition(storeDir, dek, conversations);
}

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
export function schedulePendingDelete(id: string): void {
  if (pendingDeletes.has(id)) return;
  armPendingDelete(id, deleteUndoWindowMs);
}

function armPendingDelete(id: string, ms: number): void {
  const timer = setTimeout(() => {
    runInBackground("caducar un borrado pendiente", expirePendingDelete(id));
  }, ms);
  pendingDeletes.set(id, timer);
  pendingDeleteDeadline.set(id, Date.now() + ms);
}

/** Auditoría 2026-12-15 (PF10, WCAG 2.2.1): retener o soltar la
 * ventana de deshacer mientras la persona tiene el aviso bajo el ratón
 * o el foco. Retener guarda lo que quedaba y desarma; soltar re-arma
 * con eso (nunca menos de DELETE_RESUME_MIN_MS). Devuelve si había
 * pendiente. Bloquear la bóveda cancela también los retenidos. */
export function holdPendingDelete(id: string, hold: boolean): boolean {
  if (!pendingDeletes.has(id)) return false;
  const timer = pendingDeletes.get(id) ?? null;
  if (hold) {
    if (timer === null) return true;
    clearTimeout(timer);
    const left = (pendingDeleteDeadline.get(id) ?? Date.now()) - Date.now();
    pendingDeleteRemaining.set(id, Math.max(0, left));
    pendingDeletes.set(id, null);
    return true;
  }
  if (timer !== null) return true;
  const left = pendingDeleteRemaining.get(id) ?? deleteUndoWindowMs;
  pendingDeleteRemaining.delete(id);
  armPendingDelete(id, Math.max(left, DELETE_RESUME_MIN_MS));
  return true;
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
        runInBackground("caducar un borrado pendiente", expirePendingDelete(id));
      }, 2_000),
    );
    return;
  }
  pendingDeletes.delete(id);
  pendingDeleteDeadline.delete(id);
  pendingDeleteRemaining.delete(id);
  await finalizeConversationDelete(id);
}

/** Deshacer el pendiente: desarma y desmarca. Devuelve
 * si había pendiente. */
export function cancelPendingDelete(id: string): boolean {
  if (!pendingDeletes.has(id)) return false;
  const timer = pendingDeletes.get(id);
  if (timer) clearTimeout(timer);
  pendingDeletes.delete(id);
  pendingDeleteDeadline.delete(id);
  pendingDeleteRemaining.delete(id);
  return true;
}

/** El vaciado del pendiente al bloquear (UI-5): cada
 * temporizador se limpia y el conjunto se vacía.
 * Cancelar, no finalizar: la lectura fail-closed de la
 * pieza, y tras desbloquear cada conversación está
 * ahí, como si el borrado no se hubiera pedido. */
function clearPendingDeletes(): void {
  for (const timer of pendingDeletes.values()) if (timer) clearTimeout(timer);
  pendingDeletes.clear();
  pendingDeleteDeadline.clear();
  pendingDeleteRemaining.clear();
}

/**
 * ESC-P1 · El guardado dirigido: el array en memoria queda
 * durable, y el coste es el de lo que cambió, no el del
 * historial. La conversación tocada (la que el llamante
 * declara) se escribe siempre; cualquier otra cuyo censo
 * difiera del índice en disco se escribe también (la red
 * contra el sitio olvidado: ningún llamante que mute el
 * array sin declarar su conversación guarda tarde); las
 * bajas por diferencia de conjuntos (borrados y podas)
 * entran en `gone` en el índice de este guardado y sus
 * ficheros se borran DESPUÉS de escribir ese índice, que
 * es el orden que distingue el corte de borrado del de
 * creación (§2.3). El índice solo se reescribe si el censo
 * se movió. Sin censo cobrado (la forma en disco no se
 * conoce en este proceso), la pasada es entera y retira
 * el monolito si lo había: la forma nueva queda como
 * verdad única.
 */
export async function saveConversations(touchedId?: string): Promise<void> {
  if (!session) return;
  const d = dirs();
  const storeDir = d.store;
  const dek = session.dek;
  await mkdir(conversationsDir(storeDir), { recursive: true });
  const alive = new Map(conversations.map((c) => [c.id, c]));
  if (!storeCensus) {
    for (const conv of conversations) writePart(storeDir, dek, conv);
    writeIndex(storeDir, dek, { format: CONVERSATIONS_INDEX_FORMAT, parts: censusOf(conversations), gone: storeGone });
    if (existsSync(monolithPath(storeDir))) deleteStoreFile(monolithPath(storeDir));
    noteStoreCensus(conversations);
    maintainSearchIndex();
    return;
  }
  const deleted: string[] = [];
  for (const id of storeCensus.keys()) {
    if (!alive.has(id)) deleted.push(id);
  }
  const changed: Conversation[] = [];
  for (const conv of conversations) {
    const known = storeCensus.get(conv.id);
    if (!known || known.updatedAt !== conv.updatedAt || known.turns !== conv.turns.length) {
      changed.push(conv);
    }
  }
  const touched = touchedId ? alive.get(touchedId) : undefined;
  if (touched && !changed.includes(touched)) changed.push(touched);
  for (const conv of changed) writePart(storeDir, dek, conv);
  if (changed.length > 0 || deleted.length > 0) {
    const gone = [...new Set([...storeGone, ...deleted])];
    writeIndex(storeDir, dek, { format: CONVERSATIONS_INDEX_FORMAT, parts: censusOf(conversations), gone });
    storeGone = gone;
    // El índice con la tumba ya es durable: ahora sí, los
    // ficheros de las bajas.
    for (const id of deleted) {
      deleteStoreFile(path.join(conversationsDir(storeDir), partFileFor(id)));
    }
    noteStoreCensus(conversations);
  }
  // E11 (paso 9): el índice de búsqueda se mantiene en el
  // mismo guardado, con su coste declarado (una escritura
  // por mensaje nuevo; ARR-P1 lo trocea tras su umbral).
  maintainSearchIndex();
}

/**
 * La pasada entera del guardado: reescribe todas las
 * partes y el índice. La usa el resellado de cortesía tras
 * la rotación (con todo ya resellado por el staging, es
 * una reescritura con la DEK viva) y cualquier llamante
 * que no pueda declarar su conversación.
 */
export async function saveConversationsFull(): Promise<void> {
  if (!session) return;
  const storeDir = dirs().store;
  const dek = session.dek;
  await mkdir(conversationsDir(storeDir), { recursive: true });
  for (const conv of conversations) writePart(storeDir, dek, conv);
  writeIndex(storeDir, dek, { format: CONVERSATIONS_INDEX_FORMAT, parts: censusOf(conversations), gone: storeGone });
  noteStoreCensus(conversations);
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
    await saveConversations(conv.id);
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

async function askConfirm(
  event: { sender: { send(channel: string, payload: unknown): void } },
  payload: Record<string, unknown>,
): Promise<boolean> {
  const id = `c${++confirmSeq}`;
  return new Promise<boolean>((resolve) => {
    pendingConfirms.set(id, resolve);
    event.sender.send("nido:confirm-request", { id, ...payload });
  });
}

/**
 * API local: la confirmación de una acción pedida por otra app se
 * enseña en la ventana de NIDO, sobre cualquier sección (su tarjeta
 * vive en LocalApiConfirm.tsx, con el kind «local-api-tool» o
 * «local-api-policy»), con una línea que dice de dónde viene. Sin
 * ventana no hay a quién preguntar y la acción no corre (falla
 * cerrado, como withConfirmation sin canal).
 */
function askConfirmInWindow(payload: Record<string, unknown>): Promise<boolean> {
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && !w.webContents.isDestroyed());
  if (!win) return Promise.resolve(false);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  const note = localApiString("confirmNote");
  const kind = payload.kind === "policy" ? "local-api-policy" : "local-api-tool";
  return askConfirm(
    { sender: win.webContents },
    { ...payload, kind, message: `${note}\n\n${String(payload.message ?? "")}` },
  );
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
  const ids = [...pendingConfirms.keys()];
  for (const resolve of pendingConfirms.values()) resolve(false);
  pendingConfirms.clear();
  // Pasada como usuario (2026-12-16): la tarjeta drenada se cierra
  // también en la ventana. Si la otra app de la API local colgaba (o la
  // persona escribía en el chat), la tarjeta seguía abierta y un «Sí»
  // posterior no hacía nada, sin que nadie lo dijera.
  if (ids.length > 0) notifyConfirmsCancelled(ids);
}

function notifyConfirmsCancelled(ids: string[]): void {
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send("nido:confirm-cancelled", { ids });
    }
  } catch (e) {
    console.warn(`[confirm] no se pudo avisar del cierre de tarjetas: ${e instanceof Error ? e.message : String(e)}`);
  }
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

/**
 * A-4: el tono elegido gobierna el turno. La composición es la del
 * móvil: el prompt de sistema es el de la personalidad elegida y su
 * recordatorio de estilo viaja junto a la pregunta; con el tono
 * «custom», el prompt es el que la persona escribió (y sin texto
 * propio, el de por defecto). Lo comparten el chat y la API local.
 */
async function turnSystemPrompt(): Promise<{ systemPrompt: string; styleReminder: string | undefined }> {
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
  return { systemPrompt, styleReminder };
}

/**
 * La API local corre aquí cada pregunta de otra app, por el mismo
 * runTurn que el chat y con los mismos deps de producción: respuestas
 * de seguridad, guías tal cual, el juez y la política del agente
 * intactos. Lo que cambia:
 *
 * - Comparte la guarda de un turno a la vez con el chat y el banco de
 *   velocidad (inFlightTurn, currentAbort, benchInFlight): si NIDO está
 *   ocupado, la otra app recibe «ocupado» y nada se pisa.
 * - El botón de parar de NIDO y el bloqueo la paran igual que a un
 *   turno del chat; y si la otra app cierra la conexión, también.
 * - Las confirmaciones salen en la ventana de NIDO, sobre cualquier
 *   sección, diciendo que las pide otra app (askConfirmInWindow).
 * - No se guarda como conversación: la otra app trae su historia.
 * - Los mensajes de sistema de la otra app viajan como nota aparte,
 *   detrás del prompt de NIDO, y no lo sustituyen.
 * - No pide un turno de usuario al enrutador ni toca su seguimiento.
 */
async function runLocalApiTurn(request: ParsedChatRequest, signal: AbortSignal): Promise<LocalApiChatOutcome> {
  if (!session) {
    return { ok: false, status: 503, code: "nido_locked", message: "NIDO is locked. Open NIDO on this computer and try again." };
  }
  if (benchInFlight || inFlightTurn || currentAbort) {
    return { ok: false, status: 503, code: "nido_busy", message: "NIDO is answering another question. Try again in a moment." };
  }
  const abort = new AbortController();
  currentAbort = abort;
  apiTurnAbort = abort;
  let settle: () => void = () => undefined;
  const settled = new Promise<void>((r) => {
    settle = r;
  });
  apiTurnSettled = settled;
  const onClientGone = () => {
    abort.abort();
    // La tarjeta pendiente de esta pregunta ya no tiene quien espere.
    drainPendingConfirms();
  };
  signal.addEventListener("abort", onClientGone);
  const lang = prefs.lang;
  const p = (async (): Promise<LocalApiChatOutcome> => {
    const { systemPrompt, styleReminder } = await turnSystemPrompt();
    const note = request.systemNote
      ? `${systemPrompt}\n\n${localApiString("systemNoteLead")}\n${request.systemNote}`
      : systemPrompt;
    const requestConfirm = (req: ConfirmRequest) =>
      askConfirmInWindow({
        kind: "tool",
        tool: req.tool,
        title: req.title,
        scope: req.scope ?? null,
        message: req.message,
      });
    // Por la API, todo lo que no sea solo leer pregunta en la
    // ventana de NIDO, también guardar una nota o un recordatorio.
    const handlers = guardLocalApiHandlers(buildToolHandlers({ requestConfirm }), requestConfirm, localApiString);
    const deps = await productionTurnDeps({
      handlers,
      // La vía determinista de «guarda el contacto de X» no pasa por
      // el despacho: se le da el save_person guardado, el mismo que
      // pregunta, en lugar del de producción que no pregunta.
      contactSave: ({ name, phone }) => handlers.save_person!({ name, ...(phone ? { phone } : {}) }),
      packFacts: async () => {
        const all = await loadAllPackFacts();
        return { regions: all.regions, facts: all.facts };
      },
      onConfirmTool: (decision, action) => askConfirmInWindow(policyConfirmPayload(decision, action, lang)),
    });
    const result = await runTurn(
      {
        query: request.query,
        lang,
        systemPrompt: note,
        styleReminder,
        history: request.history,
        summary: null,
        researchMode: false,
        signal: abort.signal,
      },
      deps,
    );
    // Una respuesta parada a medias no pasó por el juez: no sale
    // por la API, ni el trozo que hubiera.
    if (result.stopped) {
      return { ok: false, status: 503, code: "nido_stopped", message: "The answer was stopped in NIDO before it was finished." };
    }
    if (result.text.trim() === "" && result.warnings.some((w) => w.startsWith("model-unavailable") || w === "no-generate-step:no-model-available")) {
      return { ok: false, status: 503, code: "nido_no_model", message: "NIDO has no model ready. Download or load one in NIDO first." };
    }
    return {
      ok: true,
      text: result.text,
      nido: {
        route: result.route,
        judge_status: result.judgeStatus ?? null,
        judge_mode: result.judgeMode ?? null,
        stopped: false,
        timed_out: result.timedOut === true,
        sources: result.sources.map((src) => src.title),
      },
    };
  })();
  inFlightTurn = p;
  try {
    return await p;
  } catch {
    return { ok: false, status: 500, code: "nido_error", message: "NIDO could not answer this request." };
  } finally {
    signal.removeEventListener("abort", onClientGone);
    if (inFlightTurn === p) inFlightTurn = null;
    if (currentAbort === abort) currentAbort = null;
    if (apiTurnAbort === abort) apiTurnAbort = null;
    if (apiTurnSettled === settled) apiTurnSettled = null;
    settle();
  }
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
  // Pasada como usuario (2026-12-16): la persona delante de NIDO va
  // primero. Una pregunta de otra app por la API local ocupaba el motor
  // y el chat de la ventana, Emergencia incluida, se rechazaba como
  // «turno en vuelo» y se pintaba como fallo. Ahora el turno de la
  // ventana para el de la API (la otra app recibe «parada», igual que
  // con el botón de parar) y espera a que suelte el motor.
  if (currentAbort && currentAbort === apiTurnAbort) {
    currentAbort.abort();
    drainPendingConfirms();
    // Se espera a que su finally suelte la guarda, no solo a su respuesta.
    if (apiTurnSettled) await apiTurnSettled;
    if (!session) return { ok: false, reason: "locked" };
  }
  // L-4: un solo turno en vuelo. Sin esta guarda, un segundo
  // envío pisaba el AbortController del primero y el stop caía
  // sobre el turno equivocado; el segundo envío se rechaza en
  // llano y el primero sigue siendo el dueño de la señal.
  // Cura 11 de la ronda 2 (H-5): la guarda y el controlador
  // nacen antes de los await de apertura. Pasada como usuario
  // (2026-12-16): y antes de crear la conversación, que con la
  // guarda detrás nacía vacía en la lista aunque el envío se
  // rechazara.
  if (currentAbort) return { ok: false, reason: "turn-in-flight" };
  const abort = new AbortController();
  currentAbort = abort;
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
  // La pregunta sobre una foto: un solo adjunto que es una
  // imagen y un modelo que sabe mirarla, ya descargado. Entonces
  // la imagen no pasa por el OCR: el turno guarda la marca y la
  // pregunta (nunca la imagen) y la foto viaja al modelo de
  // visión por la dependencia del turno. Sin modelo de fotos, la
  // imagen sigue el camino de siempre.
  const photoCandidate = photoAttachmentOf(args.attachments);
  const photoPieces = photoCandidate ? photoTurnDeps() : null;
  const photo: PhotoSource | null =
    photoCandidate && photoPieces && (await photoRouteAvailable(photoPieces)) ? photoCandidate : null;
  const photoQuestion = photo ? photoQuestionOf(args.text, lang) : null;
  const turnText = photo
    ? photoTurnText(photoQuestion!, lang)
    : await composeTurnMaterial(args.text, args.attachments, lang);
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
  const { systemPrompt, styleReminder } = await turnSystemPrompt();
  // Las dependencias se reconstruyen POR TURNO: el censo de
  // presencia de la fábrica (H-1) se mide al construirlas, y un
  // modelo descargado a mitad de sesión entra en el siguiente
  // turno sin reiniciar nada (obligación del llamador, §2.1 de la
  // preparación de la cura).
  const requestConfirm = (req: ConfirmRequest) =>
    askConfirm(event, {
      kind: "tool",
      tool: req.tool,
      title: req.title,
      scope: req.scope ?? null,
      message: req.message,
    });
  const deps = await productionTurnDeps({
    handlers: buildToolHandlers({ requestConfirm }),
    // Las herramientas de los servidores MCP listos; cada llamada
    // pregunta en esta conversación antes de ir al programa, y la
    // señal de ESTE turno viaja hasta el programa: si la persona
    // para, el servidor recibe la cancelación (C-1).
    mcpTools: mcp.turnTools(requestConfirm, mcpString, abort.signal),
    packFacts: async () => {
      const all = await loadAllPackFacts();
      return { regions: all.regions, facts: all.facts };
    },
    onConfirmTool: (decision, action) =>
      askConfirm(event, policyConfirmPayload(decision, action, lang)),
    ...(photo && photoPieces ? { askAboutPhoto: photoAskerFor(photo, photoPieces) } : {}),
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
    await saveConversations(conv.id);
  } catch (err) {
    if (!(err instanceof VaultLockedError)) throw err;
  }
  let firstTokenSeen = false;
  let result: TurnResult;
  const turnStartedAt = Date.now();
  try {
    result = await runTurn(
      {
        query: photoQuestion ?? turnText,
        lang,
        systemPrompt,
        styleReminder,
        history,
        summary: conv.summary,
        researchMode: args.researchMode === true,
        researchPlan: args.researchPlan,
        researchSession,
        guideKey: args.guideKey,
        ...(photo ? { photo: { name: photo.name } } : {}),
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
  // El turno de foto lo escribe el modelo de visión, no el de
  // chat: su tasa no es la de la barra.
  if (result.route !== "photo" && result.text.trim().length > 0 && llamaEngine.isLoaded) {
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
      numberConflicts: result.numberConflicts,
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
  runInBackground("resumen de la conversación", maybeSummarize(conv, lang));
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
    if (summary === null) {
      // Auditoría 0.1.146 del móvil (C-05), traída a PC: el descarte ya
      // no pasa sin rastro. Queda un evento en la telemetría local (sin
      // texto de la conversación); el próximo turno lo reintenta.
      noteSummaryOutcome("stopped");
      return;
    }
    conv.summary = summary;
    conv.summarizedTurns += slice.length;
    await saveConversations(conv.id);
  } catch (err) {
    // El resumen es una mejora, no una condición del turno; pero su
    // fallo tampoco se traga en silencio (C-05).
    console.warn("[resumen] falló:", err instanceof Error ? err.message : String(err));
    noteSummaryOutcome("error");
  }
}

function noteSummaryOutcome(stopReason: "stopped" | "error"): void {
  try {
    recordInferenceEvent({
      ts: Date.now(),
      modelId: null,
      taskType: "summary",
      promptChars: 0,
      promptTokensEst: 0,
      completionTokens: 0,
      ttftMs: null,
      totalMs: 0,
      tokensPerSec: null,
      stopReason,
      nPredict: 0,
    });
  } catch {
    /* la telemetría nunca tumba nada */
  }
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
export async function manager(): Promise<ModelManager> {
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
        // P-07: el apéndice y su poda (tope de 1.000 líneas,
        // conserva las 500 últimas) van serializados en
        // recycleLog; su fallo no se propaga, como aquí.
        void appendRecycleLogLine(path.join(dirs().base, "m02-registro.jsonl"), line);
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

export async function currentSpeedSummaries(light: boolean): Promise<Map<string, ModelSpeedSummary>> {
  if (light && speedSummaryCache) return speedSummaryCache;
  const list = await modelSpeedSummaries();
  const speeds = new Map(list.map((s) => [s.modelId, s]));
  speedSummaryCache = speeds;
  return speeds;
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
/** PF2: el escritor del espejo del tamaño del texto, con la misma forma. */
export async function mirrorFontScale(step: FontScale): Promise<void> {
  if (!isFontScale(step)) return;
  if (prefs.fontScaleStep === step) return;
  prefs = { ...prefs, fontScaleStep: step };
  await savePrefs().catch(() => undefined); // silencio-justificado: el espejo es una comodidad; la verdad sigue sellada en el almacén
}

export function isFontScale(v: unknown): v is FontScale {
  return v === "small" || v === "compact" || v === "standard" || v === "large" || v === "extra-large";
}

async function mirrorEmergencyRegion(code: string): Promise<void> {
  if (!/^[A-Z]{2}$/.test(code)) return;
  if (prefs.emergencyRegion === code) return;
  prefs = { ...prefs, emergencyRegion: code };
  await savePrefs().catch(() => undefined);
}

// ARR-P3: el estado de la partición de la instalación. Sin
// guardas de «una sola vez»: installServices se puede llamar
// más de una vez en un proceso (el banco y las escenas lo
// hacen) y cada llamada reinstala entera, como la forma
// monolítica; la entrada de producción llama una sola vez.
let tailPromise: Promise<void> | null = null;

export async function installServicesHead(): Promise<void> {
  // El cierre de la ventana drena las confirmaciones pendientes
  // (H-1): ninguna promesa del loop queda colgada sin proceso.
  app.on("before-quit", () => {
    drainPendingConfirms();
    // H-5 (ronda 9): la salida ordenada estampa la salida
    // limpia en el registro de sesión nativa, para que el
    // cruce del próximo arranque no la lea como una muerte.
    llamaEngine.stampNativeSessionCleanExit();
    // Pieza 7: los programas MCP no sobreviven a NIDO.
    mcp.shutdown();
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
  // ARR-P4: el conjunto residente de paquetes de idioma (el
  // de las prefs y el inglés) se carga aquí, tras conocer el
  // idioma de la persona y antes de que ningún consumidor
  // sirva textos; el tercer paquete llega al primer cambio.
  await loadResidentLocalesFor(prefs.lang);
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
  // El directorio de modelos se registra ya: el censo de presencia
  // y la recomendación de S-8 se miden antes de desbloquear.
  setLlamaModelsDir(dirs().models);
  // Decodificación especulativa: la fachada lee el ajuste en cada
  // carga. Sin sesión (bóveda cerrada) cuenta como apagado.
  setSpeculativeSettingReader(async () => (session ? await getSpeculativeEnabled() : false));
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

  registerVaultIpc();
}

/**
 * ARR-P3 · El bloque B de la instalación: todo lo que la
 * puerta no necesita para pintarse (la persistencia del
 * registro de acciones, los ejecutores de avisos y tareas,
 * la carcasa de avisos, los servidores P2P/MCP/API local y
 * el resto de canales). La entrada lo lanza tras
 * bootShell() sin esperarlo; el cerrojo de
 * `servicesTailSettled` protege el desbloqueo y la
 * creación de bóveda.
 */
export function startServicesTail(): void {
  tailPromise = (async () => {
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
  nidoMessaging.install();
  mcp.install();

  localApi.install();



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

  registerResearchIpc();

  registerBackupIpc();

  registerExportIpc();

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
      // PS12: los temporales solo para esta cuenta del sistema.
      await mkdir(dir, { recursive: true, mode: 0o700 });
      draftPath = path.join(
        dir,
        `draft-${Date.now()}-${randomUUID().slice(0, 8)}.pdf`,
      );
      await writeFile(draftPath, pdf, { mode: 0o600 });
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

  registerConversationIpc();

  registerModelIpc();
  handle("nido:model-load", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    // Los modelos de foto no se cargan como modelo de chat.
    if (entry.kind === "vision" || entry.kind === "projector") return { ok: false, reason: "photo-model" };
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

  handle("nido:settings-set", async (_e, args: { personality?: string; memoryAutoSummarize?: boolean; memoryHistoryTurnThreshold?: number; memoryMaxSavedSessions?: number; memoryAutoGenerateTitles?: boolean; customSystemPrompt?: string; disabledTools?: unknown; noticesShowText?: boolean; noticesResident?: boolean; noticesAutostart?: boolean; voiceInputEnabled?: boolean; readAloudEnabled?: boolean; voiceSystemReserveEnabled?: boolean; deepResearchMode?: boolean; sendOnEnter?: boolean; fontScaleStep?: string; emergencyRegion?: string; maxTokens?: number; hidePromptIdeas?: boolean; routingPreset?: string; modelRoleAssignments?: unknown; adaptiveRoutingEnabled?: boolean; speculativeEnabled?: boolean }) => {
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
      if (typeof args?.speculativeEnabled === "boolean") {
        await setSpeculativeEnabled(args.speculativeEnabled);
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
        await mirrorFontScale(args.fontScaleStep);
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

  registerLibraryIpc();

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

  registerDocumentIpc();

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

  registerMemoryIpc();

  registerAgendaIpc();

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

  registerVoiceIpc();
  })();
  tailPromise.catch(() => {
    lastError = { reason: "services-tail-failed", at: new Date().toISOString() };
  });
}

/**
 * ARR-P3 · El cerrojo del bloque B: true cuando la cola de
 * la instalación terminó bien. Si la cola nunca arrancó
 * (los bancos y las baterías que instalan por su cuenta),
 * no hay nada que esperar y el paso es libre: la forma
 * monolítica de installServices() arranca la cola y la
 * espera, así que su fin es el mismo estado de siempre.
 */
export async function servicesTailSettled(): Promise<boolean> {
  if (!tailPromise) return true;
  try {
    await tailPromise;
    return true;
  } catch {
    return false;
  }
}

/**
 * La instalación entera, en su forma monolítica de
 * siempre (la entrada de producción usa la partición:
 * cabeza, carcasa y cola sin esperar; el banco y las
 * baterías llaman a esta y cobran el mismo estado final).
 */
export async function installServices(): Promise<void> {
  await installServicesHead();
  startServicesTail();
  await tailPromise;
}
