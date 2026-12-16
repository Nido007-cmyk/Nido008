/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * telemetry.ts — lightweight, ON-DEVICE-ONLY inference instrumentation (P2.4).
 *
 * PRIVACY: this never leaves the device. Events are kept in an in-memory
 * ring buffer and persisted to the app's encrypted SQLite database
 * (same SQLCipher database as everything else). No network calls, no
 * analytics SDKs, no third parties. The user can inspect this data; a
 * future UI surface can read getRecentTelemetry().
 *
 * What it records per generation: timing (TTFT, total, tok/s), token
 * counts, stop reason, sampling preset, task type, and whether the
 * response was deterministic (canned — never touched the model).
 * Pre-flight rejections are readable back via listStoredRamRejections()
 * (0.1.84): the Execution Telemetry screen shows them and its export
 * carries them, closing the surface this header once left as future.
 *
 * Design: recordInferenceEvent() is synchronous and never throws — the
 * ring buffer always works, even when the database isn't available
 * (tests, early startup). DB persistence is fire-and-forget best-effort.
 * Telemetry must NEVER break or slow down inference.
 *
 * This module has no top-level native imports (the DB is reached via a
 * lazy dynamic import) so it stays unit-testable under plain Node/vitest.
 */

export type TelemetryStopReason = "completed" | "timeout" | "stopped" | "error" | "rejected";

export interface InferenceTelemetryEvent {
  /** Unix ms timestamp of generation start. */
  ts: number;
  /** Loaded model filename, or null when unknown. */
  modelId: string | null;
  /** Caller-provided context, e.g. "agent-loop", "research-generate". */
  taskType?: string;
  /** True when the response was served deterministically (no model call). */
  deterministic?: boolean;
  promptChars: number;
  /** Conservative estimate (chars/3), same basis as assertPromptBudget. */
  promptTokensEst: number;
  completionTokens: number;
  /** ms to first token; null when nothing was generated. */
  ttftMs: number | null;
  totalMs: number;
  tokensPerSec: number | null;
  stopReason: TelemetryStopReason;
  samplingPreset?: string;
  temperature?: number;
  nPredict: number;
  /**
   * Decodificación especulativa (speculative.ts): tokens que el
   * borrador propuso y el objetivo comprobó, y cuántos aceptó.
   * Solo en generaciones con borrador; en el anillo en memoria.
   */
  draftProposed?: number;
  draftAccepted?: number;
  /**
   * Solo en eventos de rechazo del pre-flight (stopReason "rejected"):
   * las cifras que la comprobación de memoria vio al rechazar. Es lo
   * que permite distinguir en el aparato un rechazo del pre-flight de
   * un fallo nativo de initLlama (que no deja este registro).
   */
  ramRejection?: {
    totalRamBytes: number;
    rssBytes: number;
    availBytes: number | null;
    thresholdBytes: number | null;
    availableBytes: number;
    neededBytes: number;
    nCtxChosen: number;
    nCtxRequested: number;
    crashSafety: number | null;
    /** 0.1.85: "live" cuando la lectura de memoria libre en vivo no
     * llegó a la foto que juzgó; null cuando la foto fue completa. */
    readFailure?: "live" | null;
  };
}

const RING_CAP = 500;
const DB_MAX_ROWS = 1000;

const ring: InferenceTelemetryEvent[] = [];

const TELEMETRY_DDL = `
CREATE TABLE IF NOT EXISTS inference_telemetry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  model_id TEXT,
  task_type TEXT,
  deterministic INTEGER NOT NULL DEFAULT 0,
  prompt_chars INTEGER NOT NULL,
  prompt_tokens_est INTEGER NOT NULL,
  completion_tokens INTEGER NOT NULL,
  ttft_ms REAL,
  total_ms REAL NOT NULL,
  tokens_per_sec REAL,
  stop_reason TEXT NOT NULL,
  sampling_preset TEXT,
  temperature REAL,
  n_predict INTEGER NOT NULL
);`;

/** Detalle de un rechazo del pre-flight, como JSON en su propia columna. */
const REJECTION_DDL = `
CREATE TABLE IF NOT EXISTS inference_telemetry_rejections (
  telemetry_id INTEGER PRIMARY KEY,
  detail TEXT NOT NULL
);`;

/**
 * G-1: la medición de cada carga de modelo (el delta de RSS
 * muestreado por el gestor alrededor de la carga y el contexto
 * real con el que cargó). Las columnas de aceleración nacen a
 * NULL: son el hueco que VEL-4 llenará cuando la aceleración
 * efectiva se lea en la carga; hasta entonces ningún lector
 * las inventa. La tabla vive en la misma base cifrada que el
 * resto: muere con el borrado total, que elimina el fichero.
 */
const LOAD_MEASUREMENTS_DDL = `
CREATE TABLE IF NOT EXISTS model_load_measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  model_id TEXT NOT NULL,
  rss_delta_bytes INTEGER NOT NULL,
  context_size INTEGER NOT NULL,
  gpu_layers INTEGER,
  flash_attention INTEGER
);
CREATE INDEX IF NOT EXISTS idx_load_measurements_model ON model_load_measurements(model_id, id);
`;

/**
 * Auditoría completa 2026-10-31 (F3-13): guarda de borrado, espejo de
 * la de networkAudit (auditoría 2026-10-29). persistEvent es
 * fire-and-forget: un evento del mundo anterior al borrado podía
 * completar su escritura DESPUÉS del wipe y resucitar telemetría
 * vieja dentro de la base nueva. Mientras el borrado está en curso
 * no se persiste nada y el anillo en memoria se vacía; los eventos
 * registrados antes del borrado pero escritos durante él se
 * descartan al comprobar la marca tras la espera.
 */
let telemetryWiping = false;

export function beginTelemetryWipe(): void {
  telemetryWiping = true;
  ring.length = 0;
}

export function endTelemetryWipe(): void {
  telemetryWiping = false;
}

async function persistEvent(e: InferenceTelemetryEvent): Promise<void> {
  const recordedWhileWiping = telemetryWiping;
  // Best-effort: telemetry must never break inference. Any failure here
  // (no DB in tests, DB locked, wiped) is silently swallowed — the
  // in-memory ring buffer above remains the source of truth for the session.
  try {
    const { getDatabase } = await import("../security/databaseManager.js");
    const db = await getDatabase();
    // F3-13: si el borrado empezó antes del registro o durante la
    // espera, este evento es del mundo borrado: no entra en la base nueva.
    if (recordedWhileWiping || telemetryWiping) return;
    await db.execAsync(TELEMETRY_DDL);
    const inserted = await db.runAsync(
      `INSERT INTO inference_telemetry
       (ts, model_id, task_type, deterministic, prompt_chars, prompt_tokens_est,
        completion_tokens, ttft_ms, total_ms, tokens_per_sec, stop_reason,
        sampling_preset, temperature, n_predict)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        e.ts,
        e.modelId,
        e.taskType ?? null,
        e.deterministic ? 1 : 0,
        e.promptChars,
        e.promptTokensEst,
        e.completionTokens,
        e.ttftMs,
        e.totalMs,
        e.tokensPerSec,
        e.stopReason,
        e.samplingPreset ?? null,
        e.temperature ?? null,
        e.nPredict,
      ]
    );
    // El detalle de un rechazo vive en su tabla: la principal no cambia
    // de esquema (las instalaciones ya la tienen creada) y el detalle es
    // un JSON que solo estos eventos llevan.
    if (e.ramRejection) {
      await db.execAsync(REJECTION_DDL);
      await db.runAsync(
        `INSERT INTO inference_telemetry_rejections (telemetry_id, detail) VALUES (?, ?)`,
        [inserted.lastInsertRowId, JSON.stringify(e.ramRejection)]
      );
    }
    // Prune: keep only the newest DB_MAX_ROWS events.
    await db.execAsync(
      `DELETE FROM inference_telemetry WHERE id NOT IN (SELECT id FROM inference_telemetry ORDER BY id DESC LIMIT ${DB_MAX_ROWS})`
    );
  } catch {
    /* telemetry is best-effort by design */
  }
}

/**
 * Records one inference event. Synchronous, never throws. The DB write
 * is fire-and-forget — callers must NOT await this.
 */
export function recordInferenceEvent(e: InferenceTelemetryEvent): void {
  ring.push(e);
  if (ring.length > RING_CAP) ring.splice(0, ring.length - RING_CAP);
  void persistEvent(e);
}

/**
 * Fase 2 del arreglo del defecto de memoria (reapertura 2026-11-08):
 * el registro de los rechazos del pre-flight. Hasta aquí un rechazo
 * no dejaba rastro en ningún sitio: el mensaje viajaba a la tarjeta y
 * moría ahí, y la foto del dueño era la única «telemetría» — por eso
 * la primera pasada tuvo que modelar las cifras del aparato en vez de
 * leerlas. Cada rechazo queda ahora en el mismo anillo y la misma
 * tabla que las generaciones (SQLite cifrada, solo en el aparato),
 * con las cifras que el pre-flight vio: total, RSS, libre en vivo,
 * umbral, disponible calculado, coste del plan al peldaño elegido,
 * techo pedido y factor del CrashGuard. stop_reason "rejected" lo
 * distingue de cualquier generación; los contadores de una generación
 * que nunca ocurrió van a cero y los tiempos a null.
 */
export interface RamRejectionInfo {
  modelId: string | null;
  totalRamBytes: number;
  rssBytes: number;
  availBytes?: number | null;
  thresholdBytes?: number | null;
  availableBytes: number;
  neededBytes: number;
  nCtxChosen: number;
  nCtxRequested: number;
  crashSafety: number | null;
  /** Solo memoria: el rechazo del motor de embeddings (sin escalera ni CrashGuard). */
  embedding?: boolean;
  /**
   * 0.1.85: la foto que juzgó la carga se tomó SIN una de las lecturas
   * reales ("live" = la memoria libre en vivo no llegó: build nativo
   * sin ella o fallo de lectura). El rechazo sigue siendo por la
   * cuenta que sí hubo, pero el instrumento lo distingue de un
   * «memoria insuficiente» con todas las lecturas encima de la mesa:
   * la decisión nunca se apoya en un supuesto sin decirlo.
   */
  readFailure?: "live" | null;
}

/** Un rechazo del pre-flight como evento de telemetría. Puro. */
export function ramRejectionEvent(info: RamRejectionInfo, now = Date.now()): InferenceTelemetryEvent {
  return {
    ts: now,
    modelId: info.modelId,
    taskType: info.embedding ? "model-load-embedding" : "model-load",
    promptChars: 0,
    promptTokensEst: 0,
    completionTokens: 0,
    ttftMs: null,
    totalMs: 0,
    tokensPerSec: null,
    stopReason: "rejected",
    nPredict: 0,
    ramRejection: {
      totalRamBytes: info.totalRamBytes,
      rssBytes: info.rssBytes,
      availBytes: info.availBytes ?? null,
      thresholdBytes: info.thresholdBytes ?? null,
      availableBytes: info.availableBytes,
      neededBytes: info.neededBytes,
      nCtxChosen: info.nCtxChosen,
      nCtxRequested: info.nCtxRequested,
      crashSafety: info.crashSafety,
      readFailure: info.readFailure ?? null,
    },
  };
}

/** Registra un rechazo del pre-flight (mismo canal que las generaciones; nunca lanza). */
export function recordRamRejection(info: RamRejectionInfo): void {
  recordInferenceEvent(ramRejectionEvent(info));
}
export interface StoredRamRejection {
  /** Id de la fila en inference_telemetry (estable entre lecturas). */
  id: number;
  /** Unix ms del rechazo. */
  ts: number;
  /** Fichero del modelo rechazado, o null. */
  modelId: string | null;
  /** true si el rechazo fue del motor de embeddings. */
  embedding: boolean;
  ramRejection: NonNullable<InferenceTelemetryEvent["ramRejection"]>;
}

interface RamRejectionRow {
  id: number;
  ts: number;
  model_id: string | null;
  task_type: string | null;
  detail: string;
}

/**
 * Parsea el detalle JSON de una fila de rechazo. Puro y tolerante:
 * una fila ilegible se descarta (null), nunca rompe la lista. El
 * detalle lo escribe ramRejectionEvent con claves en inglés; aquí se
 * valida número a número porque la base es del aparato, no nuestra.
 */
export function parseStoredRamRejection(row: RamRejectionRow): StoredRamRejection | null {
  try {
    const d = JSON.parse(row.detail) as Record<string, unknown>;
    const num = (v: unknown): number | null =>
      typeof v === "number" && Number.isFinite(v) ? v : null;
    const totalRamBytes = num(d.totalRamBytes);
    const rssBytes = num(d.rssBytes);
    const availableBytes = num(d.availableBytes);
    const neededBytes = num(d.neededBytes);
    const nCtxChosen = num(d.nCtxChosen);
    const nCtxRequested = num(d.nCtxRequested);
    if (
      totalRamBytes === null ||
      rssBytes === null ||
      availableBytes === null ||
      neededBytes === null ||
      nCtxChosen === null ||
      nCtxRequested === null
    ) {
      return null;
    }
    return {
      id: row.id,
      ts: row.ts,
      modelId: row.model_id,
      embedding: row.task_type === "model-load-embedding",
      ramRejection: {
        totalRamBytes,
        rssBytes,
        availBytes: num(d.availBytes),
        thresholdBytes: num(d.thresholdBytes),
        availableBytes,
        neededBytes,
        nCtxChosen,
        nCtxRequested,
        crashSafety: num(d.crashSafety),
        readFailure: d.readFailure === "live" ? "live" : null,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Lector de los rechazos persistidos (0.1.84): la superficie que la
 * fase 2 de la 0.1.83 dejó sin construir. Lee la tabla principal con
 * LEFT JOIN sobre el detalle — el rechazo vive en su propia tabla
 * desde que se registra — ordenado del más reciente al más viejo.
 * Sobrevive a los reinicios porque lee SQLite, no el anillo en
 * memoria. Nunca lanza: sin base (arranque temprano, pruebas) o con
 * la lectura rota devuelve lista vacía, como el resto del módulo.
 */
export async function listStoredRamRejections(limit = 50): Promise<StoredRamRejection[]> {
  try {
    const { getDatabase } = await import("../security/databaseManager.js");
    const db = await getDatabase();
    await db.execAsync(TELEMETRY_DDL);
    await db.execAsync(REJECTION_DDL);
    const rows = await db.getAllAsync<RamRejectionRow>(
      `SELECT t.id AS id, t.ts AS ts, t.model_id AS model_id, t.task_type AS task_type,
              r.detail AS detail
       FROM inference_telemetry t
       INNER JOIN inference_telemetry_rejections r ON r.telemetry_id = t.id
       ORDER BY t.id DESC
       LIMIT ?`,
      [Math.max(1, Math.floor(limit) || 50)],
    );
    const out: StoredRamRejection[] = [];
    for (const row of rows) {
      const parsed = parseStoredRamRejection(row);
      if (parsed) out.push(parsed);
    }
    return out;
  } catch {
    return [];
  }
}

export function getRecentTelemetry(limit = 100): InferenceTelemetryEvent[] {
  return ring.slice(Math.max(0, ring.length - limit));
}

/**
 * G-1 · Una medición de carga, tal como el gestor la
 * muestrea en activate(): cuánto creció el RSS del proceso
 * al cargar el modelo y el contexto real confirmado por el
 * motor. gpuLayers/flashAttention viajan en la fila desde
 * el primer día pero nacen a null: los llena VEL-4.
 */
export interface ModelLoadMeasurementRecord {
  /** Id del catálogo (sin .gguf): la forma del gestor. */
  modelId: string;
  ts: number;
  rssDeltaBytes: number;
  contextSize: number;
  gpuLayers: number | null;
  flashAttention: boolean | null;
}

async function persistLoadMeasurement(m: ModelLoadMeasurementRecord): Promise<void> {
  const recordedWhileWiping = telemetryWiping;
  // La misma guarda F3-13 que persistEvent: una medición del
  // mundo anterior al borrado no resucita en la base nueva.
  // Best-effort como todo el módulo: nunca lanza.
  try {
    const { getDatabase } = await import("../security/databaseManager.js");
    const db = await getDatabase();
    if (recordedWhileWiping || telemetryWiping) return;
    await db.execAsync(LOAD_MEASUREMENTS_DDL);
    await db.runAsync(
      `INSERT INTO model_load_measurements
       (ts, model_id, rss_delta_bytes, context_size, gpu_layers, flash_attention)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        m.ts,
        m.modelId,
        m.rssDeltaBytes,
        m.contextSize,
        m.gpuLayers,
        m.flashAttention === null ? null : m.flashAttention ? 1 : 0,
      ],
    );
  } catch {
    /* la medición es best-effort por diseño */
  }
}

/**
 * Registra una medición de carga. Síncrono, nunca lanza;
 * la escritura es fire-and-forget, como recordInferenceEvent.
 */
export function recordModelLoadMeasurement(m: ModelLoadMeasurementRecord): void {
  void persistLoadMeasurement(m);
}

interface LoadMeasurementRow {
  model_id: string;
  ts: number;
  rss_delta_bytes: number;
  context_size: number;
  gpu_layers: number | null;
  flash_attention: number | null;
}

/**
 * La última medición de carga de cada modelo (la fila de
 * mayor id por modelo: el orden de asiento manda sobre el
 * reloj). Nunca lanza: sin base devuelve lista vacía.
 */
export async function listModelLoadMeasurements(): Promise<ModelLoadMeasurementRecord[]> {
  try {
    const { getDatabase } = await import("../security/databaseManager.js");
    const db = await getDatabase();
    await db.execAsync(LOAD_MEASUREMENTS_DDL);
    const rows = await db.getAllAsync<LoadMeasurementRow>(
      `SELECT m.model_id AS model_id, m.ts AS ts,
              m.rss_delta_bytes AS rss_delta_bytes,
              m.context_size AS context_size,
              m.gpu_layers AS gpu_layers,
              m.flash_attention AS flash_attention
       FROM model_load_measurements m
       WHERE m.id = (SELECT MAX(id) FROM model_load_measurements WHERE model_id = m.model_id)
       ORDER BY m.model_id`,
    );
    const num = (v: unknown): number | null =>
      typeof v === "number" && Number.isFinite(v) ? v : null;
    const out: ModelLoadMeasurementRecord[] = [];
    for (const row of rows) {
      const rssDeltaBytes = num(row.rss_delta_bytes);
      const contextSize = num(row.context_size);
      const ts = num(row.ts);
      if (rssDeltaBytes === null || contextSize === null || ts === null) continue;
      out.push({
        modelId: row.model_id,
        ts,
        rssDeltaBytes,
        contextSize,
        gpuLayers: num(row.gpu_layers),
        flashAttention:
          row.flash_attention === null || row.flash_attention === undefined
            ? null
            : row.flash_attention !== 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * G-1 · El resumen de velocidad de un modelo: la mediana de
 * tokensPerSec de sus últimas 20 generaciones que califican.
 * Califica lo que un usuario vivió de verdad: una generación
 * del modelo (no determinista), con velocidad asentada y
 * positiva, de al menos 32 tokens generados, terminada o
 * parada por el llamador. La velocidad cuenta SOLO los
 * tokens generados (hueco de rivales nº 4: ni los del prompt
 * ni los cacheados entran, porque el evento ya nació así en
 * la fachada). Con menos de 2 que califiquen no hay mediana
 * que enseñar: speedTokPerSec vuelve null y el resumen trae
 * el conteo, para que la letra pueda decir la verdad.
 * #118-B: las pasadas del banco de velocidad (task_type
 * «speed-bench») quedan fuera de esta mediana: son medida
 * de banco, distinguida en el registro, y esto es lo que
 * un usuario vivió, no lo que el banco corrió.
 */
export interface ModelSpeedSummary {
  /** Nombre de fichero (con .gguf): la forma de la fachada. */
  modelId: string;
  speedTokPerSec: number | null;
  generations: number;
  lastTs: number;
}

interface SpeedRow {
  model_id: string;
  tokens_per_sec: number;
  ts: number;
}

const SPEED_WINDOW = 20;
const SPEED_MIN_SAMPLES = 2;
const SPEED_MIN_COMPLETION_TOKENS = 32;

export async function modelSpeedSummaries(): Promise<ModelSpeedSummary[]> {
  try {
    const { getDatabase } = await import("../security/databaseManager.js");
    const db = await getDatabase();
    await db.execAsync(TELEMETRY_DDL);
    const rows = await db.getAllAsync<SpeedRow>(
      `SELECT model_id, tokens_per_sec, ts
       FROM inference_telemetry
       WHERE model_id IS NOT NULL
         AND deterministic = 0
         AND tokens_per_sec IS NOT NULL
         AND tokens_per_sec > 0
         AND completion_tokens >= ${SPEED_MIN_COMPLETION_TOKENS}
         AND stop_reason IN ('completed', 'stopped')
         AND (task_type IS NULL OR task_type <> 'speed-bench')
       ORDER BY model_id, ts DESC, id DESC`,
    );
    const byModel = new Map<string, SpeedRow[]>();
    for (const row of rows) {
      const list = byModel.get(row.model_id) ?? [];
      if (list.length < SPEED_WINDOW) list.push(row);
      byModel.set(row.model_id, list);
    }
    const out: ModelSpeedSummary[] = [];
    for (const [modelId, list] of byModel) {
      let speedTokPerSec: number | null = null;
      if (list.length >= SPEED_MIN_SAMPLES) {
        const sorted = list.map((r) => r.tokens_per_sec).sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        speedTokPerSec =
          sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
      }
      out.push({
        modelId,
        speedTokPerSec,
        generations: list.length,
        lastTs: list[0]!.ts,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** Test/utility hook: clears the in-memory ring (does not touch the DB). */
export function clearTelemetry(): void {
  ring.length = 0;
}
