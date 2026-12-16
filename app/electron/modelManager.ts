/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * El servicio gestor de modelos del proceso principal (E4,
 * paso 5): la cola serial por la que pasa toda operación
 * sobre los modelos (descargar, descartar, activar,
 * refrescar), el residente con su crédito, y el estado
 * honesto del que la superficie deriva sus tarjetas. Vive
 * en el proceso principal y consume la copia sincronizada
 * del núcleo (app/electron/core/), nunca la raíz.
 *
 * Lo que cobra, con su partida:
 *
 *   - Cola serial única y deduplicación por id (D-6):
 *     encolar una descarga de un id con transferencia viva
 *     devuelve la transferencia existente; dos activaciones
 *     nunca se pisan: la segunda carga empieza después de
 *     que la primera descarga al residente anterior.
 *   - El residente con su crédito: la foto con la que se
 *     derivan las tarjetas trae el conjunto de trabajo del
 *     residente como liberable (machineSnapshot), para que
 *     su tarjeta no se juzgue apilada sobre sí mismo.
 *   - Error de carga con reintento de peldaño: si la carga
 *     al contexto del plan falla, se reintenta una sola vez
 *     en el peldaño inferior; el doble fallo deja la tarjeta
 *     en estado de error con su causa.
 *   - El mapa de errores (D-8.2): los errores crudos (el
 *     TypeError de red, el ENOENT) no llegan a la superficie:
 *     se clasifican en causas honestas (red, integridad,
 *     huella de memoria, motor, disco, no descargado). Y el
 *     gestor crea el directorio de modelos al abrir: el
 *     ENOENT crudo de la sonda c18 no vuelve a existir.
 *   - La vigilancia de RSS del instrumento M-02 y el
 *     reciclado de su disparador firmado (apertura §3.3):
 *     residuo acumulado ≥ 256 MiB sobre la base en frío Y
 *     al menos 4 cambios desde el arranque o el último
 *     reciclado ⇒ en la siguiente activación (perezoso,
 *     nunca durante una generación) el residente se
 *     descarga y la base se re-mide. M-02 queda
 *     instrumentada y abierta, no cerrada.
 *
 * Las dependencias se inyectan (deps) para que su batería
 * corra sin red, sin disco y sin motor nativo; la forma de
 * producción cablea las piezas reales del núcleo.
 */

import { mkdir } from "node:fs/promises";
import { networkAudit, sanitizeEndpoint } from "../../src/privacy/networkAudit.js";
import { DESKTOP_CATALOG, type CatalogEntry } from "./core/catalog.js";
import {
  deleteInstalledModel,
  discardDownload,
  downloadModel,
  DownloadPaused,
  type DownloadOptions,
  type DownloadResult,
} from "./core/download.js";
import { LocalEngine, type LoadReadback } from "./core/engine.js";
import { censusModels, type DiskState } from "./core/library.js";
import { LoadRefusal } from "./core/loadPath.js";
import { canonicalBudgetBytes, machineSnapshot } from "./core/machine.js";
import { deriveCards, isPhotoModelKind, type ModelCard, type ModelTransfer } from "./core/modelCards.js";
import {
  estimateWorkingSet,
  kvBytesPerElement,
  kvCacheTypeAt,
  MIN_CONTEXT,
  planDesktopContext,
  type KvCacheType,
  type MachineSnapshot,
} from "./core/ram.js";

/** Lo que el gestor necesita de un motor cargado. */
export interface EngineLike {
  unload(): Promise<void>;
  countTokens(text: string): number;
  /**
   * El contexto real con el que cargó, cuando el motor lo
   * sabe por su cuenta (la fachada de la carcasa planea el
   * suyo): manda sobre el pedido para la huella del residente.
   */
  contextSize?: number;
  /**
   * La lectura de vuelta de la carga (VEL-1/VEL-3B/VEL-4),
   * cuando el motor la expone: de ella asienta el gestor la
   * aceleración que la medición de G-1 enseña. Sin ella, la
   * medición deja esos campos a null (el hueco declarado).
   */
  loadReadback?: LoadReadback | null;
}

/**
 * G-1: una medición de carga tal como la enseña la ficha:
 * cuánto ocupó el modelo en memoria al cargarlo en ESTA
 * computadora (el delta de RSS muestreado en activate()) y
 * el contexto real con el que cargó. gpuLayers y
 * flashAttention los llena VEL-4 desde la lectura de
 * vuelta del motor (las capas que resolvió y la flash
 * attention del contexto que corrió; «auto» resuelto
 * cuenta como verdadera, porque la librería la aplica
 * cuando el modelo la soporta): la superficie pinta la
 * fila de aceleración solo cuando dejan de ser null, y
 * sin lectura del motor quedan a null, el hueco declarado.
 */
export interface LoadMeasurement {
  modelId: string;
  ts: number;
  memoryBytes: number;
  contextSize: number;
  gpuLayers: number | null;
  flashAttention: boolean | null;
}

/** La causa honesta de un error de tarjeta (mapa D-8.2). */
export type CardErrorKind =
  | "network"
  | "integrity"
  | "footprint"
  | "engine"
  | "disk"
  | "not-downloaded";

export interface CardError {
  kind: CardErrorKind;
  message: string;
}

export interface ModelManagerDeps {
  loadEngine: (
    entry: CatalogEntry,
    contextSize: number,
    kvCacheType: KvCacheType,
  ) => Promise<EngineLike>;
  download: (entry: CatalogEntry, opts: DownloadOptions) => Promise<DownloadResult>;
  discard: (entry: CatalogEntry) => Promise<void>;
  deleteInstalled: (entry: CatalogEntry) => Promise<void>;
  census: () => Promise<Map<string, DiskState>>;
  snapshot: () => MachineSnapshot;
  rssBytes: () => number;
  /**
   * M-02-P: el asiento de la lectura de la válvula. Se invoca en el
   * único sitio donde la válvula dispara, con la lectura ANTERIOR
   * a la re-medición de la base y el contador ya sumado. Opcional:
   * sin cablear, el gestor se comporta exactamente como siempre.
   */
  onRecycle?: (info: { coldBaseRssBytes: number; residueBytes: number; switches: number; recycledCount: number }) => void;
  /**
   * La costura de prueba de la guarda de atasco (A-U4,
   * hueco nº 2 de rivales): el plazo de inactividad de una
   * descarga antes de pausarla. Opcional: producción usa
   * DOWNLOAD_INACTIVITY_TIMEOUT_MS (60 s), la forma del
   * móvil («override for tests; production uses 60s»).
   */
  inactivityTimeoutMs?: number;
  /**
   * G-1: el asiento de una medición de carga. El gestor lo
   * invoca en el único sitio donde una carga tiene éxito,
   * con la medición ya guardada en su mapa de sesión.
   * Opcional: sin cablear, la medición vive solo en la
   * sesión (el defecto de open() es un no-op).
   */
  recordLoadMeasurement?: (m: LoadMeasurement) => void;
  /**
   * G-1: el lector de las mediciones guardadas, para
   * hidratar el mapa de sesión al abrir (la última por
   * modelo). Opcional: el defecto de open() es lista vacía.
   */
  loadMeasurements?: () => Promise<LoadMeasurement[]>;
  /**
   * H-1 (ronda 9): el factor del CrashGuard para el plan de
   * cada activación. La fachada es la dueña del registro; el
   * gestor solo pide el factor ya asentado por esta costura
   * y planea con él, nunca abre el fichero. Opcional: sin
   * cablear, el factor es 1 y el plan es el de siempre.
   */
  crashSafety?: () => number;
}

/** El disparador firmado de la válvula M-02 (apertura §3.3). */
export const RECYCLE_RESIDUE_BYTES = 256 * 1024 * 1024;
export const RECYCLE_MIN_SWITCHES = 4;

/**
 * A-U4 (hueco nº 2 de rivales, dirimen DIRIMEN-AU4-HUECO2):
 * el plazo de inactividad de una descarga. Si en este
 * tiempo la transferencia no da ni un byte de progreso,
 * el vigilante de downloadNow aborta el controlador y la
 * descarga se asienta pausada con su parcial contado (el
 * desenlace de DownloadPaused, con el `.part` conservado
 * para continuar), en vez de quedar en «descargando» para
 * siempre. Es la forma del móvil publicado (su guarda de
 * atasco sin bytes, del arreglo que la auditoría de
 * rivales cobró en Ollama v0.32.3): 60 s sin progreso,
 * rearmado en cada progreso, y la pausa conserva el
 * parcial y puede continuar.
 */
export const DOWNLOAD_INACTIVITY_TIMEOUT_MS = 60_000;

interface Resident {
  entry: CatalogEntry;
  engine: EngineLike;
  contextSize: number;
  /** Su conjunto de trabajo: el crédito liberable de la foto. */
  footprintBytes: number;
}

/** El peldaño inferior de la escalera de contextos (potencias de dos hasta el mínimo). */
function nextLowerContext(contextSize: number): number {
  let rung = MIN_CONTEXT;
  while (rung * 2 < contextSize) rung *= 2;
  return rung;
}

export function classifyError(err: unknown): CardError {
  if (err instanceof LoadRefusal) {
    return { kind: "integrity", message: err.message };
  }
  if (err instanceof TypeError) {
    return { kind: "network", message: err.message };
  }
  const code = (err as { code?: unknown })?.code;
  if (code === "ENOENT" || code === "ENOTDIR") {
    return { kind: "disk", message: err instanceof Error ? err.message : String(err) };
  }
  return { kind: "engine", message: err instanceof Error ? err.message : String(err) };
}

/**
 * El rechazo nombrado del borrado de un modelo instalado
 * (UI-4): el gestor no enseña mensajes crudos; el canal
 * traduce esta razón a la suya (`reason`), en la forma de
 * `LoadRefusal` del núcleo.
 */
export class ModelDeleteRefusal extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`borrado de modelo rechazado: ${reason}`);
    this.name = "ModelDeleteRefusal";
    this.reason = reason;
  }
}

export class ModelManager {
  private readonly modelsDir: string;
  private readonly deps: ModelManagerDeps;
  private tail: Promise<unknown> = Promise.resolve();
  private census = new Map<string, DiskState>();
  private resident: Resident | null = null;
  private transfers = new Map<string, ModelTransfer>();
  private inFlightDownloads = new Map<string, Promise<DownloadResult>>();
  private downloadAborts = new Map<string, AbortController>();
  /** La compuerta de arranque de la cura §6: la arma la pausa y la desarma una petición nueva. */
  private downloadsHalted = false;
  private errors = new Map<string, CardError>();
  /** G-1: la última medición de carga por modelo (sesión sobre guardada). */
  private measurements = new Map<string, LoadMeasurement>();
  /**
   * Paridad con el móvil (0.1.121 p13): el mayor contexto
   * que cada modelo ha cargado de verdad en esta
   * computadora, sobre todas sus mediciones guardadas.
   * La última medición manda para la memoria; lo probado
   * no se desdice porque una carga posterior bajara el
   * contexto.
   */
  private provenMaxContext = new Map<string, number>();
  private coldBaseRssBytes = 0;
  private switches = 0;
  private recycledCount = 0;

  private constructor(modelsDir: string, deps: ModelManagerDeps) {
    this.modelsDir = modelsDir;
    this.deps = deps;
  }

  static async open(
    modelsDir: string,
    deps?: Partial<ModelManagerDeps>,
  ): Promise<ModelManager> {
    const full: ModelManagerDeps = {
      loadEngine: (entry, contextSize, kvCacheType) =>
        LocalEngine.load(modelsDir, entry, contextSize, kvCacheType),
      download: (entry, opts) => downloadModel(entry, modelsDir, opts),
      discard: (entry) => discardDownload(entry, modelsDir),
      deleteInstalled: (entry) => deleteInstalledModel(entry, modelsDir),
      // El censo del gestor es el de post-descarga: verifica
      // huellas. Con el censo de escaneo (sin huella), toda
      // tarjeta saldría «no coincide» sin que nada haya
      // fallado: la distinción de la hoja §3.2 existe para
      // quien escanea, y el gestor no escanea, cobra.
      census: () => censusModels(modelsDir, { verifyHashes: true }),
      snapshot: () => machineSnapshot(),
      rssBytes: () => process.memoryUsage().rss,
      recordLoadMeasurement: () => undefined,
      loadMeasurements: async () => [],
      ...deps,
    };
    // D-8.2: el gestor crea el directorio al abrir; el ENOENT
    // crudo contra un directorio que nadie creó no existe.
    await mkdir(modelsDir, { recursive: true });
    const manager = new ModelManager(modelsDir, full);
    manager.coldBaseRssBytes = full.rssBytes();
    await manager.refreshNow();
    // G-1: el mapa de mediciones se hidrata al abrir con la
    // última guardada de cada modelo; lo que la sesión mida
    // después manda sobre lo hidratado. Best-effort: un
    // lector roto deja el mapa vacío, nunca rompe la apertura.
    try {
      const stored = (await full.loadMeasurements?.()) ?? [];
      for (const m of stored) {
        manager.measurements.set(m.modelId, m);
        const prev = manager.provenMaxContext.get(m.modelId) ?? 0;
        if (m.contextSize > prev) manager.provenMaxContext.set(m.modelId, m.contextSize);
      }
    } catch {
      /* la medición nunca rompe la apertura del gestor */
    }
    return manager;
  }

  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    const run = this.tail.then(op);
    this.tail = run.catch(() => undefined);
    return run;
  }

  private entry(id: string): CatalogEntry {
    const entry = DESKTOP_CATALOG.find((e) => e.id === id);
    if (!entry) throw new Error(`model manager: «${id}» no es un modelo del catálogo`);
    return entry;
  }

  /** La foto con el crédito del residente, la de las tarjetas. */
  private photo(): MachineSnapshot {
    const base = this.deps.snapshot();
    return machineSnapshot(this.resident?.footprintBytes, {
      totalRamBytes: () => base.totalRamBytes,
      freeRamBytes: () => base.freeRamBytes,
    });
  }

  /** Las tarjetas derivadas del estado de ahora mismo. */
  cards(): ModelCard[] {
    const base = this.deps.snapshot();
    return deriveCards({
      snapshot: this.photo(),
      canonicalBudget: canonicalBudgetBytes(base.totalRamBytes),
      census: this.census,
      residentId: this.resident?.entry.id ?? null,
      transfers: this.transfers,
    });
  }

  residentId(): string | null {
    return this.resident?.entry.id ?? null;
  }

  errorFor(id: string): CardError | null {
    return this.errors.get(id) ?? null;
  }

  /** El instrumento M-02: su lectura, para la pasada y el cierre. */
  recycleInfo(): { coldBaseRssBytes: number; residueBytes: number; switches: number; recycledCount: number } {
    return {
      coldBaseRssBytes: this.coldBaseRssBytes,
      residueBytes: Math.max(0, this.deps.rssBytes() - this.coldBaseRssBytes),
      switches: this.switches,
      recycledCount: this.recycledCount,
    };
  }

  /** Disparador de refresco: re-censar (tras una descarga, un descarte, un borrado externo). */
  refresh(): Promise<void> {
    return this.enqueue(() => this.refreshNow());
  }

  private async refreshNow(): Promise<void> {
    this.census = await this.deps.census();
  }

  /**
   * Descargar un modelo. D-6: si ya hay una transferencia
   * viva de este id, se devuelve esa misma; no nace una
   * segunda.
   */
  download(id: string): Promise<DownloadResult> {
    // Una petición nueva desarma la compuerta de arranque
    // (cura §6): toda llamada llega del canal
    // nido:model-download, que cobra la sesión antes de
    // llegar al gestor, así que una petición en sesión viva
    // es la palabra que desarma; con la bóveda bloqueada
    // ninguna llamada llega aquí y la compuerta no se
    // desarma en silencio a mitad de un bloqueo.
    this.downloadsHalted = false;
    const existing = this.inFlightDownloads.get(id);
    if (existing) return existing;
    const promise = this.enqueue(() => this.downloadNow(id));
    this.inFlightDownloads.set(id, promise);
    const clear = () => {
      if (this.inFlightDownloads.get(id) === promise) this.inFlightDownloads.delete(id);
    };
    promise.then(clear, clear);
    return promise;
  }

  /** Pausar la descarga viva de un id: su `.part` se queda para continuar. */
  pauseDownload(id: string): void {
    this.downloadAborts.get(id)?.abort();
  }

  /**
   * Pausar todas las descargas vivas, por el mismo mecanismo de
   * la pausa (el AbortController de cada una): es la mitad del
   * gestor de la cura del bloqueo a mitad de descarga. Cada
   * transferencia se asienta como pausada con sus bytes contados,
   * como si la persona hubiera pulsado pausar en cada tarjeta.
   */
  pauseAllDownloads(): void {
    // La compuerta de arranque de la cura §6: la pausa también
    // arma el alto de arranques. Su único llamante de
    // producción es el bloqueo, así que la compuerta queda
    // armada exactamente por el bloqueo y por ningún otro
    // gesto: la descarga que aún no arrancó cuando la pausa
    // llega no tiene controlador que abortar, y sin compuerta
    // arrancaría después y correría entera por delante de la
    // desactivación que el bloqueo espera.
    this.downloadsHalted = true;
    for (const controller of this.downloadAborts.values()) controller.abort();
  }

  private async downloadNow(id: string): Promise<DownloadResult> {
    const entry = this.entry(id);
    this.errors.delete(id);
    this.transfers.set(id, { downloadedBytes: 0, paused: false });
    let lastProgress = 0;
    let controller: AbortController | undefined;
    // La guarda de atasco (A-U4): el vigilante vive lo que
    // la transferencia; se declara fuera del try para que
    // el finally lo desarme en toda salida.
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      // La compuerta de arranque (cura §6) se cobra primero,
      // antes de crear el controlador y de invocar la
      // transferencia: si el bloqueo la armó, esta descarga se
      // asienta pausada con 0 bytes por el catch de siempre,
      // la misma forma que una pausa real, y su `.part` ni
      // nace. Ninguna forma nueva de asentamiento se inventa.
      if (this.downloadsHalted) throw new DownloadPaused(id);
      controller = new AbortController();
      this.downloadAborts.set(id, controller);
      // D-8: el productor del registro de red. El start vive
      // tras la compuerta y el controlador, antes de invocar
      // la transferencia: una descarga parada por la
      // compuerta no asienta start, y su pausa tampoco
      // asienta failed (el gancho del catch va en la rama
      // no pausada, junto a errors.set; enmienda D-8 §5).
      networkAudit.log({
        kind: "download_start",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.fileBytes,
        bytesReceived: 0,
      });
      // El vigilante se arma al arrancar y se rearma en
      // cada progreso: solo vence si la transferencia
      // calla el plazo entero. Al vencer aborta el
      // controlador, y la descarga real responde con
      // DownloadPaused conservando el `.part`: el
      // asentamiento es el de la pausa de siempre, con
      // sus bytes contados y sin error.
      const inactivityMs = this.deps.inactivityTimeoutMs ?? DOWNLOAD_INACTIVITY_TIMEOUT_MS;
      const armStallWatchdog = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => controller?.abort(), inactivityMs);
      };
      armStallWatchdog();
      const result = await this.deps.download(entry, {
        signal: controller.signal,
        onProgress: (downloadedBytes) => {
          lastProgress = downloadedBytes;
          this.transfers.set(id, { downloadedBytes, paused: false });
          armStallWatchdog();
        },
      });
      this.transfers.delete(id);
      await this.refreshNow();
      // D-8: el complete cobra los bytes totales del
      // resultado verificado (también en una reanudación
      // desde .part: los totales, no los del tramo).
      networkAudit.log({
        kind: "download_complete",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.fileBytes,
        bytesReceived: result.bytes,
      });
      return result;
    } catch (err) {
      this.transfers.delete(id);
      if (err instanceof DownloadPaused) {
        // La pausa deja la transferencia visible como pausada,
        // con los bytes contados hasta el corte, no como error.
        this.transfers.set(id, { downloadedBytes: lastProgress, paused: true });
        throw err;
      }
      const classified = classifyError(err);
      this.errors.set(id, classified);
      // D-8: el failed vive aquí, en la rama no pausada del
      // catch, con el error ya clasificado y los bytes
      // contados hasta el corte. Un gancho en el catch en
      // bruto asentaría cada pausa como un fallo.
      networkAudit.log({
        kind: "download_failed",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.fileBytes,
        bytesReceived: lastProgress,
        error: classified.message,
      });
      throw err;
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
      if (controller && this.downloadAborts.get(id) === controller) this.downloadAborts.delete(id);
    }
  }

  /** Descartar la descarga a medias de un modelo: solo su `.part`. */
  discard(id: string): Promise<void> {
    return this.enqueue(async () => {
      await this.deps.discard(this.entry(id));
      this.transfers.delete(id);
      this.errors.delete(id);
      await this.refreshNow();
    });
  }

  /**
   * Borrar un modelo instalado y recuperar su disco
   * (UI-4). Con transferencia en vuelo de ese id se
   * rechaza: la descarga manda sobre su propio fichero.
   * Si es el residente, se libera antes (un motor con el
   * fichero abierto lo retiene, y en Windows el borrado
   * fallaría).
   */
  deleteInstalled(id: string): Promise<void> {
    return this.enqueue(async () => {
      const entry = this.entry(id);
      if (this.transfers.has(id)) {
        throw new ModelDeleteRefusal("transfer-in-flight");
      }
      if (this.resident?.entry.id === id) await this.unloadResident();
      await this.deps.deleteInstalled(entry);
      this.transfers.delete(id);
      this.errors.delete(id);
      await this.refreshNow();
    });
  }

  /** Activar un modelo: pasa a ser el residente, liberando al anterior. */
  activate(id: string): Promise<void> {
    return this.enqueue(() => this.activateNow(id));
  }

  private async activateNow(id: string): Promise<void> {
    const entry = this.entry(id);
    // Los modelos de foto no se activan: el de visión se carga
    // solo, en su propio proceso, el tiempo de una pregunta.
    if (isPhotoModelKind(entry.kind)) {
      throw new Error(`model manager: «${id}» es un modelo de fotos y no se activa como modelo de chat`);
    }
    if (this.resident?.entry.id === id) return;
    this.errors.delete(id);

    const state = this.census.get(id);
    if (state?.kind !== "installed") {
      const error: CardError = {
        kind: "not-downloaded",
        message: `«${entry.label}» aún no está descargado: la activación no descarga en silencio.`,
      };
      this.errors.set(id, error);
      throw new Error(error.message);
    }

    // H-4 (ronda 9): el plan se juzga ANTES de liberar,
    // contra la foto honesta: el libre de ahora (el
    // saliente aún cargado, su huella todavía fuera del
    // libre) más su crédito, contado una sola vez. Hasta
    // aquí se descargaba primero: la foto leía un libre
    // que ya podía traer la huella devuelta y la sumaba
    // otra vez como liberable (el doble conteo de H-3),
    // y un plan rojo dejaba a la persona sin el modelo
    // que funcionaba.
    const outgoingFootprint = this.resident?.footprintBytes;
    const base = this.deps.snapshot();
    const photo = machineSnapshot(outgoingFootprint, {
      totalRamBytes: () => base.totalRamBytes,
      freeRamBytes: () => base.freeRamBytes,
    });
    // H-1 (ronda 9): el plan se juzga con el factor del
    // CrashGuard que la costura devuelve (1 sin cablear).
    const safety = this.deps.crashSafety?.() ?? 1;
    const plan = planDesktopContext(entry, photo, { safety });
    if (!plan || plan.fit === "red") {
      // H-4: si el rojo solo existe bajo el factor, el
      // error nombra la guarda y no la máquina: afirmar
      // de la máquina lo que es del historial sería la
      // deshonestidad de CM-1 en esta vía.
      const redOnlyUnderGuard =
        plan !== null &&
        safety < 1 &&
        planDesktopContext(entry, photo)?.fit !== "red";
      const error: CardError = {
        kind: "footprint",
        message: redOnlyUnderGuard
          ? `«${entry.label}» no se carga tras la muerte anterior: con el presupuesto de seguridad del CrashGuard no cabe ni en su contexto mínimo.`
          : `«${entry.label}» no cabe en la memoria de esta máquina ni en su contexto mínimo.`,
      };
      this.errors.set(id, error);
      throw new Error(error.message);
    }

    // La válvula M-02 corre tras el plan: un plan rojo
    // no paga ni el reciclado ni la descarga. Sigue
    // siendo perezosa en la activación: nunca durante
    // una generación (el gestor no genera; activa). Si
    // recicla, descarga ella al residente y la descarga
    // principal de después es un no-op en ese camino.
    const residue = this.deps.rssBytes() - this.coldBaseRssBytes;
    if (this.switches >= RECYCLE_MIN_SWITCHES && residue >= RECYCLE_RESIDUE_BYTES) {
      // M-02-P: la lectura del evento es la anterior a la
      // re-medición (la que recycleInfo() habría dado un instante
      // antes), con recycledCount ya sumado.
      const info = {
        coldBaseRssBytes: this.coldBaseRssBytes,
        residueBytes: Math.max(0, residue),
        switches: this.switches,
        recycledCount: this.recycledCount + 1,
      };
      await this.unloadResident();
      this.coldBaseRssBytes = this.deps.rssBytes();
      this.switches = 0;
      this.recycledCount += 1;
      this.deps.onRecycle?.(info);
    }

    await this.unloadResident();

    // G-1: la foto de antes de la carga, con el residente
    // saliente ya descargado y el plan ya juzgado: el delta
    // contra la foto de después de la carga es lo que el
    // modelo ocupó al cargarlo. (La lectura de la válvula
    // de arriba es otra foto, con otro oficio: no se toca.)
    const rssBeforeLoad = this.deps.rssBytes();

    let engine: EngineLike;
    let contextSize = plan.contextSize;
    // VEL-3B: la carga recibe el plan, no solo el contexto:
    // el tipo de KV del primer intento es el que el plan
    // declara.
    let kvCacheType: KvCacheType = plan.kvCacheType;
    try {
      engine = await this.deps.loadEngine(entry, contextSize, kvCacheType);
    } catch {
      // Reintento de peldaño: una sola vez, en el peldaño inferior.
      const lower = nextLowerContext(contextSize);
      if (lower >= contextSize) {
        const error: CardError = {
          kind: "engine",
          message: `«${entry.label}» no cargó en su contexto mínimo.`,
        };
        this.errors.set(id, error);
        throw new Error(error.message);
      }
      contextSize = lower;
      // VEL-3B: el tipo del reintento se RE-DERIVA para el
      // peldaño nuevo contra la misma foto; nunca se hereda
      // el del plan caído.
      kvCacheType = kvCacheTypeAt(entry, photo, contextSize);
      try {
        engine = await this.deps.loadEngine(entry, contextSize, kvCacheType);
      } catch (err) {
        const error = classifyError(err);
        this.errors.set(id, error);
        throw err;
      }
    }

    const realContext = engine.contextSize ?? contextSize;
    this.resident = {
      entry,
      engine,
      contextSize: realContext,
      // La huella se estima con el tipo de KV del intento
      // que cargó: es el crédito que el residente libera.
      footprintBytes: estimateWorkingSet(
        entry,
        realContext,
        kvBytesPerElement(kvCacheType),
      ).totalBytes,
    };
    this.switches += 1;

    // G-1: la medición de la carga. Solo con la carga ya en
    // pie (la primera o la del reintento de peldaño: el
    // contexto asentado es el real con el que cargó) y solo
    // si el delta es positivo: un delta cero o negativo es
    // ruido de recolección, no una medida, y no se asienta
    // ni se enseña. La medición nunca rompe la activación.
    const rssDelta = this.deps.rssBytes() - rssBeforeLoad;
    if (rssDelta > 0) {
      const readback = engine.loadReadback ?? null;
      const measurement: LoadMeasurement = {
        modelId: id,
        ts: Date.now(),
        memoryBytes: rssDelta,
        contextSize: realContext,
        gpuLayers: readback?.gpuLayers ?? null,
        flashAttention:
          readback === null
            ? null
            : readback.contextFlashAttention !== false,
      };
      this.measurements.set(id, measurement);
      const prevProven = this.provenMaxContext.get(id) ?? 0;
      if (measurement.contextSize > prevProven) {
        this.provenMaxContext.set(id, measurement.contextSize);
      }
      try {
        this.deps.recordLoadMeasurement?.(measurement);
      } catch {
        /* la medición nunca rompe la activación */
      }
    }
  }

  /** G-1: la última medición de carga de un modelo, o null si nunca se midió aquí. */
  measurementFor(id: string): LoadMeasurement | null {
    return this.measurements.get(id) ?? null;
  }

  /** Paridad 0.1.121 p13: el mayor contexto probado de un modelo aquí, o null. */
  provenContextFor(id: string): number | null {
    return this.provenMaxContext.get(id) ?? null;
  }

  /** Descargar el residente actual, si lo hay. */
  deactivate(): Promise<void> {
    return this.enqueue(() => this.unloadResident());
  }

  private async unloadResident(): Promise<void> {
    const resident = this.resident;
    this.resident = null;
    if (resident) await resident.engine.unload();
  }
}
