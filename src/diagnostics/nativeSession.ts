/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Asiento de PC (E3, tanda 3 · J-2): equivalente fiel mínimo de
 * la sesión nativa del móvil, recreado en su ruta de origen
 * según la apertura de la tanda (§2.2.2 y §5.2). La superficie
 * recreada es exactamente la que las piezas de J-2 ejercitan:
 * el trío de la bandera M3 (el fondo apagado esta sesión), que
 * `reembed.ts` consulta y su batería ejercita. El resto del
 * módulo del móvil (el registro del cruce de arranques y la
 * detección de la muerte nativa que levanta esta bandera)
 * pertenece al mundo del motor y la carcasa, que lo recreará o
 * adoptará declarándolo; aquí la bandera nace sin levantar y
 * solo la levantan las llamadas a `holdBackgroundIndexingForSession`.
 *
 * Ronda 9 (H-5): la adopción llegó. Debajo del trío vive la
 * mitad pura del registro de sesión: su forma, su lectura
 * tolerante y el cruce que cobra una desaparición generando.
 * El escritorio no tiene registro de cierres del SO (el
 * `ApplicationExitInfo` del móvil), así que el cruce lee el
 * propio registro: una generación en vuelo sin la salida
 * limpia que la carcasa estampa al salir cuenta una vez, sin
 * distinguir la causa — la dirección conservadora de la
 * pieza, con su falso positivo declarado (matar el proceso o
 * cortar la luz a mitad de generación cuesta una carga
 * conservadora y se cura al confirmar). La propiedad del
 * fichero y su IO viven en la fachada (LlamaEngine), como la
 * cabecera de memoryLadder.ts manda para el registro del
 * CrashGuard; aquí todo es puro y testeable.
 */

// ------------------------------------------------------------ M3: el fondo apagado esta sesión

/**
 * La bandera de sesión de M3: el cruce la levanta y la consultan los
 * indexadores dentro de sus propios llamados (como la puerta nativa
 * de M1), así ningún lanzador puede saltársela. Vive solo en memoria:
 * es una degradación de UNA sesión, no un ajuste del usuario; el
 * siguiente arranque sin muerte nueva arranca con el fondo normal.
 */
let backgroundHeld = false;

export function holdBackgroundIndexingForSession(): void {
  backgroundHeld = true;
}

export function isBackgroundIndexingHeld(): boolean {
  return backgroundHeld;
}

/** Borrado total y tests: la sesión degradada se olvida con todo lo demás. */
export function resetBackgroundIndexingHold(): void {
  backgroundHeld = false;
}

// ------------------------------------------------------------ El registro de sesión

/** El fichero del registro, junto a los modelos (lo persiste la fachada). */
export const NATIVE_SESSION_FILENAME = "nido-native-session.json";

export interface NativeSessionVerdict {
  /** En PC no hay registro de cierres del SO: el veredicto
   *  data la generación cruzada, no un cierre. */
  exitAt: number;
  diedGenerating: boolean;
  reembedRunning: boolean;
  model: string;
  nCtx: number;
  memoryProfile: string | null;
}

export interface NativeSessionRecord {
  at: number;
  model: string;
  nCtx: number;
  memoryProfile: string | null;
  reembed: { running: boolean; done: number; total: number };
  generating: boolean;
  /** La salida limpia que la carcasa estampa al salir
   *  (before-quit); null si el proceso no salió por su puerta. */
  cleanExitAt: number | null;
  /** El `at` de la generación ya cruzada: una misma
   *  generación nunca se cruza dos veces. */
  crossedAt: number | null;
  verdict: NativeSessionVerdict | null;
}

/** El registro vacío: lo que la lectura tolerante devuelve de lo ilegible. */
export const EMPTY_NATIVE_SESSION_RECORD: NativeSessionRecord = {
  at: 0,
  model: "",
  nCtx: 0,
  memoryProfile: null,
  reembed: { running: false, done: 0, total: 0 },
  generating: false,
  cleanExitAt: null,
  crossedAt: null,
  verdict: null,
};

function numOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stampOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseNativeSessionVerdict(raw: unknown): NativeSessionVerdict | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Partial<NativeSessionVerdict>;
  return {
    exitAt: numOr(v.exitAt, 0),
    diedGenerating: v.diedGenerating === true,
    reembedRunning: v.reembedRunning === true,
    model: typeof v.model === "string" ? v.model : "",
    nCtx: numOr(v.nCtx, 0),
    memoryProfile: typeof v.memoryProfile === "string" ? v.memoryProfile : null,
  };
}

/**
 * Lectura tolerante del registro persistido, en la forma de
 * `parseCrashGuardRecord`: lo ilegible cae al registro vacío
 * POR CAMPOS, nunca lanza. Un registro a medias sigue
 * atestiguando lo que trae bien tipado.
 */
export function parseNativeSessionRecord(
  raw: string | null | undefined,
): NativeSessionRecord {
  if (!raw) return { ...EMPTY_NATIVE_SESSION_RECORD, reembed: { running: false, done: 0, total: 0 } };
  try {
    const parsed = JSON.parse(raw) as Partial<NativeSessionRecord>;
    const reembed =
      parsed.reembed && typeof parsed.reembed === "object"
        ? {
            running: parsed.reembed.running === true,
            done: numOr(parsed.reembed.done, 0),
            total: numOr(parsed.reembed.total, 0),
          }
        : { running: false, done: 0, total: 0 };
    return {
      at: numOr(parsed.at, 0),
      model: typeof parsed.model === "string" ? parsed.model : "",
      nCtx: numOr(parsed.nCtx, 0),
      memoryProfile: typeof parsed.memoryProfile === "string" ? parsed.memoryProfile : null,
      reembed,
      generating: parsed.generating === true,
      cleanExitAt: stampOrNull(parsed.cleanExitAt),
      crossedAt: stampOrNull(parsed.crossedAt),
      verdict: parseNativeSessionVerdict(parsed.verdict),
    };
  } catch {
    return { ...EMPTY_NATIVE_SESSION_RECORD, reembed: { running: false, done: 0, total: 0 } };
  }
}

export interface NativeSessionCross {
  record: NativeSessionRecord;
  /** La desaparición se cobró: una generación en vuelo sin salida limpia. */
  countedCrash: boolean;
  /** El cruce pide la bandera M3 para esta sesión. */
  holdBackground: boolean;
}

/**
 * El cruce del registro al arrancar la siguiente carga:
 *
 *  - registro vacío o ya cruzado: la MISMA referencia, sin
 *    conteo (una misma generación nunca se cruza dos veces);
 *  - sin generación en vuelo, o con la salida limpia
 *    estampada tras ella: cruza en silencio (asienta
 *    `crossedAt` y baja `generating`), sin conteo ni bandera
 *    — el proceso salió por su puerta y su desmontaje cortó
 *    lo encolado; no es una desaparición;
 *  - generación en vuelo SIN salida limpia: la desaparición
 *    se cobra una vez, el veredicto queda asentado en el
 *    registro cruzado y la bandera M3 se pide.
 */
export function crossNativeSessionRecord(record: NativeSessionRecord): NativeSessionCross {
  if (record.at <= 0 || record.crossedAt === record.at) {
    return { record, countedCrash: false, holdBackground: false };
  }
  const crossed: NativeSessionRecord = { ...record, crossedAt: record.at, generating: false };
  if (!record.generating) {
    return { record: crossed, countedCrash: false, holdBackground: false };
  }
  if (record.cleanExitAt !== null && record.cleanExitAt >= record.at) {
    return { record: crossed, countedCrash: false, holdBackground: false };
  }
  crossed.verdict = {
    exitAt: record.at,
    diedGenerating: true,
    reembedRunning: record.reembed.running,
    model: record.model,
    nCtx: record.nCtx,
    memoryProfile: record.memoryProfile,
  };
  return { record: crossed, countedCrash: true, holdBackground: true };
}
