/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * formatVersion.ts — contrato de versionado de formatos persistentes (L1).
 *
 * NIDO guarda estado durable en varios formatos: bases SQLCipher
 * (knowledge, memory), ficheros JSON (settings, journal de instalación).
 * Cada formato estampa un identificador de formato + versión major al
 * crearse, y lo EXIGE al abrirse:
 *
 * - major desconocido, ausente donde se espera, o corrupto → fail-closed
 *   con un error nombrado (nunca skip silencioso, nunca "probar suerte");
 * - la mecánica accept/reject vive aquí, en código puro y unit-testeable,
 *   para que no dependa de un dispositivo;
 * - L1 fijó major 1 en todos los formatos; desde entonces hay dos
 *   excepciones nombradas y solo dos: la base de memoria va en v2
 *   (E10, con su cadena de migraciones) y la base de conocimiento
 *   estampa su era de vectores en el mismo valor (MIG-01: v2 = la
 *   era int8 se cruzó en esta base). Lo demás sigue en major 1
 *   exacto.
 *
 * Los errores fijan `name` (p. ej. "KnowledgeDbVersionError") para que sean
 * greppables en logs y en el código. Los nombres son en inglés; el copy de
 * UI que los presente al usuario lo decide otra capa (no UI en L1).
 */

// ── Versiones soportadas ────────────────────────────────────────────────────

export const KNOWLEDGE_DB_SCHEMA_VERSION = 1;
/**
 * MIG-01: la era de vectores de la base de conocimiento, estampada
 * en el mismo `schema_version` que el lector anterior ya contrasta
 * (una clave meta nueva le sería invisible y la puerta seguiría
 * sin distinguir nada). La semántica queda fijada para siempre:
 *
 * - v1 = la base nació antes del estampado de era; sus filas
 *   pueden ser float32, mixtas o int8 selladas, y el lector dual
 *   las sirve todas.
 * - v2 = la era int8 se cruzó en esta base (hay o puede haber
 *   filas int8); un lector anterior la rechaza en su puerta de
 *   major exacto, con error nombrado, en vez de puntuar basura.
 *
 * `KNOWLEDGE_DB_SCHEMA_VERSION` queda en 1 como major base: la
 * puerta de esta base es `checkKnowledgeDbVersion`, que acepta
 * los dos valores; `checkFormatVersion` no se ensancha y los
 * demás formatos siguen con su major exacto.
 */
export const KNOWLEDGE_DB_VECTOR_ERA_VERSION = 2;
/**
 * E10 (paso 6): la base de memoria sube a v2 con la migración
 * 1→2 de `memoryMigrations.ts` (la tabla de sesiones de
 * investigación). Es la primera migración versionada real del
 * formato: las instalaciones v1 la aplican al abrir y las
 * nuevas nacen en v2 con la misma tabla por el DDL unificado.
 */
export const MEMORY_DB_SCHEMA_VERSION = 2;
export const SETTINGS_FORMAT_VERSION = 1;
export const INSTALL_JOURNAL_VERSION = 1;

// ── Errores nombrados ──────────────────────────────────────────────────────

function describeFound(found: unknown): string {
  if (found === undefined) return "missing";
  if (found === null) return "null";
  if (typeof found === "string") return JSON.stringify(found);
  return String(found);
}

export class FormatVersionError extends Error {
  readonly formatId: string;
  readonly found: unknown;
  readonly supportedMajor: number;

  constructor(formatId: string, found: unknown, supportedMajor: number, reason: string) {
    super(
      `[${formatId}] unsupported format version ${describeFound(found)}: ${reason} ` +
        `(supported major: ${supportedMajor})`
    );
    this.name = "FormatVersionError";
    this.formatId = formatId;
    this.found = found;
    this.supportedMajor = supportedMajor;
  }
}

export class KnowledgeDbVersionError extends FormatVersionError {
  constructor(found: unknown, reason: string) {
    super("nido_knowledge.db", found, KNOWLEDGE_DB_SCHEMA_VERSION, reason);
    this.name = "KnowledgeDbVersionError";
  }
}

export class MemoryDbVersionError extends FormatVersionError {
  constructor(found: unknown, reason: string) {
    super("nido_memory.db", found, MEMORY_DB_SCHEMA_VERSION, reason);
    this.name = "MemoryDbVersionError";
  }
}

export class SettingsVersionError extends FormatVersionError {
  constructor(found: unknown, reason: string) {
    super("settings.json", found, SETTINGS_FORMAT_VERSION, reason);
    this.name = "SettingsVersionError";
  }
}

export class InstallJournalVersionError extends FormatVersionError {
  constructor(found: unknown, reason: string) {
    super("nido-install-state.json", found, INSTALL_JOURNAL_VERSION, reason);
    this.name = "InstallJournalVersionError";
  }
}

// ── Chequeo ────────────────────────────────────────────────────────────────

export interface FormatVersionCheck {
  /** Identificador estable del formato (se lo lleva el error). */
  formatId: string;
  /** Valor crudo leído del formato durable. */
  found: unknown;
  /** Major que este lector soporta. */
  supportedMajor: number;
  /** Constructor del error nombrado a lanzar si no se acepta. */
  ErrorClass: new (found: unknown, reason: string) => FormatVersionError;
  /**
   * Si se define, un valor ausente (undefined/null) se acepta como esta
   * versión: grandfathering para datos escritos antes del versionado.
   * Sin esto, ausente = fail-closed ("missing version field").
   */
  allowMissingAs?: number;
}

/**
 * Valida la versión cruda leída de un formato durable.
 *
 * Acepta número entero o string numérico igual al major soportado.
 * Devuelve el major aceptado. Lanza el error nombrado configurado si el
 * valor falta (sin grandfathering), es corrupto (no numérico entero), o es
 * un major distinto del soportado — incluyendo datos MÁS NUEVOS que este
 * lector: nunca se interpreta un formato futuro.
 */
export function checkFormatVersion(check: FormatVersionCheck): number {
  const { found, supportedMajor, ErrorClass, allowMissingAs } = check;

  if (found === undefined || found === null) {
    if (allowMissingAs !== undefined) {
      // F-PC65: un grandfathering que no coincide con el major
      // soportado es un error de configuración de la puerta, y la
      // puerta falla cerrada en vez de devolverlo sin contrastar.
      if (allowMissingAs !== supportedMajor) {
        throw new ErrorClass(found, "allowMissingAs does not match the supported major");
      }
      return allowMissingAs;
    }
    throw new ErrorClass(found, "missing version field");
  }

  let major: number;
  if (typeof found === "number") {
    major = found;
  } else if (typeof found === "string") {
    const trimmed = found.trim();
    if (trimmed === "") throw new ErrorClass(found, "corrupt version value");
    // F-PC65: la representación durable debe ser el entero decimal
    // sin adornos antes de pasar por Number(). "01" y " 1 " siguen
    // aceptadas (son el entero decimal que la propia app escribe);
    // la clase del defecto son las formas no decimales que Number()
    // colaba: hexadecimal, exponente y punto decimal en cadena.
    if (!/^\d+$/.test(trimmed)) throw new ErrorClass(found, "corrupt version value");
    const n = Number(trimmed);
    if (!Number.isInteger(n)) throw new ErrorClass(found, "corrupt version value");
    major = n;
  } else {
    throw new ErrorClass(found, "corrupt version value");
  }

  if (!Number.isInteger(major)) throw new ErrorClass(found, "corrupt version value");
  if (major !== supportedMajor) {
    throw new ErrorClass(
      found,
      major > supportedMajor
        ? "data is newer than this reader supports"
        : "unsupported major version"
    );
  }
  return major;
}

/**
 * MIG-01: la puerta de la base de conocimiento. El valor durable
 * estampa dos cosas a la vez: el major base (1) y la era de
 * vectores (2 cuando la era int8 se cruzó en esta base), porque
 * es el único valor que un lector anterior ya contrasta en su
 * puerta de major exacto. Acepta 1 y 2; cualquier otro major se
 * rechaza con el mismo error nombrado de siempre (mayor que la
 * era → «data is newer than this reader supports»; 0 o negativo
 * → «unsupported major version») y el parseo es el de
 * `checkFormatVersion` (entero o string decimal; lo demás,
 * «corrupt version value»). `checkFormatVersion` NO se ensancha:
 * memoria, settings y el diario siguen con su major exacto, y
 * esta función es solo de esta base.
 */
export function checkKnowledgeDbVersion(found: unknown): number {
  const ErrorClass = KnowledgeDbVersionError;
  if (found === undefined || found === null) {
    throw new ErrorClass(found, "missing version field");
  }
  let major: number;
  if (typeof found === "number") {
    major = found;
  } else if (typeof found === "string") {
    const trimmed = found.trim();
    if (trimmed === "") throw new ErrorClass(found, "corrupt version value");
    if (!/^\d+$/.test(trimmed)) throw new ErrorClass(found, "corrupt version value");
    major = Number(trimmed);
  } else {
    throw new ErrorClass(found, "corrupt version value");
  }
  if (!Number.isInteger(major)) throw new ErrorClass(found, "corrupt version value");
  if (major === KNOWLEDGE_DB_SCHEMA_VERSION || major === KNOWLEDGE_DB_VECTOR_ERA_VERSION) {
    return major;
  }
  throw new ErrorClass(
    found,
    major > KNOWLEDGE_DB_VECTOR_ERA_VERSION
      ? "data is newer than this reader supports"
      : "unsupported major version"
  );
}
