/**
 * secureDatabase.ts — el almacén cifrado (E2, pasos 2 y 3).
 *
 * Diseño: estudios/MEMORIA-CIFRADA-ETAPA.md §2.2, §3.2 y §3.3. Puerto del
 * móvil (su secureDatabase.ts) a better-sqlite3-multiple-ciphers, con la
 * misma forma: función única de apertura, sonda de tipo, máquina de
 * estados de migración y verificación por huella (esquema + conteos).
 *
 * LA FUNCIÓN ÚNICA DE APERTURA. Ningún otro código de la app abre la
 * base. El orden de pragmas es parte del formato y no se negocia:
 *   PRAGMA cipher = 'sqlcipher'   (ANTES de la clave, siempre)
 *   PRAGMA legacy = 4             (parámetros SQLCipher v4, los del móvil)
 *   db.key(Buffer «x'<DEK hex>'»)   (DEK cruda de 32 bytes; B-5)
 *   PRAGMA journal_mode = WAL · foreign_keys = ON · secure_delete = ON
 * Tras aplicar la clave se verifica con lectura real e integrity_check;
 * si la verificación falla, se cierra y se lanza: jamás se crea una base
 * nueva vacía encima de una que no abrió (ese es el fallo que caza T-1).
 *
 * EL MARCADOR DE FORMATO corre por primera vez aquí (pasos 0 y 2): una
 * base existente solo se abre si su marcador coincide con lo que esta
 * app sabe abrir (formatMarker.ts); una base nueva nace con su marcador.
 *
 * DIFERENCIA DE MECANISMO con el móvil, asentada en el CHECKPOINT: esta
 * build de la librería no registra sqlcipher_export, así que la copia de
 * la migración se hace por replay (esquema desde sqlite_master + filas
 * tabla a tabla) en vez de por exportación interna. El contrato es el
 * mismo: copia a *.migtmp, verificación de la copia (integridad, esquema
 * comparado por sqlite_master, conteos por tabla, foreign_key_check) y
 * solo entonces el rename atómico y el marcador *.sqlcipher.
 */

import Database from "better-sqlite3-multiple-ciphers";
import { closeSync, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { createHmac, pbkdf2Sync, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { renameDurable } from "./durableFs.js";
import {
  FormatMarkerError,
  assertFormatMarkerCompatible,
  markerSealPending,
  writeFormatMarker,
} from "./formatMarker.js";

export type SecureDb = Database.Database;

export class SecureDbOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecureDbOpenError";
  }
}

export class RecoveryRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecoveryRequiredError";
  }
}

/** Corte simulado para los tests de interrupción (M-2): no es un error real. */
export class SimulatedCrashError extends Error {
  constructor(point: string) {
    super(`corte simulado en ${point}`);
    this.name = "SimulatedCrashError";
  }
}

export function assertDek(dek: Buffer): void {
  if (!Buffer.isBuffer(dek) || dek.length !== 32) {
    throw new SecureDbOpenError("la DEK debe ser un Buffer de 32 bytes (fail-closed)");
  }
}

/**
 * Auditoría externa B-5: la DEK iba en hex dentro del texto del
 * PRAGMA key, una cadena de JS que nadie puede poner a ceros y que
 * queda en la memoria del proceso hasta que la recoja el recolector.
 * Ahora la especificación de clave cruda («x'<hex>'», la misma que
 * entendía el PRAGMA) se escribe byte a byte en un Buffer, se
 * entrega con db.key()/db.rekey() de la librería y se pone a ceros
 * al momento. El formato en disco no cambia: es la misma clave cruda.
 */
export function rawKeySpec(dek: Buffer): Buffer {
  assertDek(dek);
  const H = "0123456789abcdef";
  const out = Buffer.alloc(3 + dek.length * 2);
  out[0] = 0x78; // x
  out[1] = 0x27; // '
  for (let i = 0; i < dek.length; i++) {
    out[2 + i * 2] = H.charCodeAt(dek[i]! >> 4);
    out[3 + i * 2] = H.charCodeAt(dek[i]! & 15);
  }
  out[out.length - 1] = 0x27; // '
  return out;
}

const VERIFY_READ_SQL = "SELECT count(*) AS n FROM sqlite_master";
const INTEGRITY_CHECK_SQL = "integrity_check"; // Sin el prefijo: db.pragma() ya lo pone.
const SCHEMA_SQL = "SELECT type AS type, name AS name, sql AS sql FROM sqlite_master ORDER BY type, name";

/**
 * Apertura cruda con la disciplina de pragmas, SIN puerta de marcador y
 * SIN verificación. Solo la usan esta pieza (para verificar temporales y
 * sondas) y la rotación; el resto de la app abre por openSecureDatabase.
 */
export function rawOpenEncrypted(dbPath: string, dek: Buffer): SecureDb {
  assertDek(dek);
  const db = new Database(dbPath);
  try {
    db.pragma("cipher = 'sqlcipher'"); // ANTES de la clave, siempre
    db.pragma("legacy = 4");
    const spec = rawKeySpec(dek);
    try {
      db.key(spec);
    } finally {
      spec.fill(0);
    }
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.pragma("secure_delete = ON");
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Verificación de TODAS las páginas (auditoría externa M-2)
// ---------------------------------------------------------------------------

/**
 * SQLCipher 4 (cipher = 'sqlcipher', legacy = 4) reserva al final de
 * cada página 80 bytes: el IV (16) y el HMAC-SHA512 (64) de la página.
 * `integrity_check` solo lee las páginas vivas del árbol: un byte
 * tocado en una página de la lista libre no se detectaba. Esta
 * comprobación recalcula el HMAC de cada página del fichero, viva o
 * libre, con la clave HMAC que SQLCipher 4 deriva de la clave cruda
 * (PBKDF2-HMAC-SHA512 con la sal de la página 1 XOR 0x3a, 2
 * iteraciones, 32 bytes) y el número de página en little-endian. La
 * batería lo contrasta con la propia librería: una base limpia
 * verifica entera; una página libre tocada, no.
 */
export const SQLCIPHER4_PAGE_RESERVE = 80;
const SQLCIPHER4_HMAC_BYTES = 64;
const SQLCIPHER4_SALT_BYTES = 16;

export function verifyAllPageMacs(dbPath: string, dek: Buffer, pageSize: number): void {
  assertDek(dek);
  const fd = openSync(dbPath, "r");
  let hmacKey: Buffer | null = null;
  try {
    const size = fstatSync(fd).size;
    if (size === 0) return; // Base recién creada sin páginas escritas.
    if (size % pageSize !== 0) {
      throw new SecureDbOpenError(
        `el fichero mide ${size} bytes, que no es múltiplo de la página (${pageSize}): truncado o manipulado`,
      );
    }
    const page = Buffer.alloc(pageSize);
    readSync(fd, page, 0, pageSize, 0);
    const hmacSalt = Buffer.from(page.subarray(0, SQLCIPHER4_SALT_BYTES).map((b) => b ^ 0x3a));
    hmacKey = pbkdf2Sync(dek, hmacSalt, 2, 32, "sha512");
    const pages = size / pageSize;
    const pgno = Buffer.alloc(4);
    for (let n = 1; n <= pages; n++) {
      if (n > 1) readSync(fd, page, 0, pageSize, (n - 1) * pageSize);
      const start = n === 1 ? SQLCIPHER4_SALT_BYTES : 0;
      const signed = page.subarray(start, pageSize - SQLCIPHER4_HMAC_BYTES);
      const mac = page.subarray(pageSize - SQLCIPHER4_HMAC_BYTES);
      pgno.writeUInt32LE(n, 0);
      const expected = createHmac("sha512", hmacKey).update(signed).update(pgno).digest();
      if (!timingSafeEqual(expected, mac)) {
        throw new SecureDbOpenError(`la página ${n} no verifica su HMAC: fichero manipulado o corrupto (no se entrega nada)`);
      }
    }
  } finally {
    hmacKey?.fill(0);
    closeSync(fd);
  }
}

/** Verificación de apertura: lectura real + integrity_check en `ok`. */
export function verifyHandle(db: SecureDb): void {
  db.prepare(VERIFY_READ_SQL).get();
  const rows = db.pragma(INTEGRITY_CHECK_SQL) as Array<{ integrity_check: string }>;
  const verdict = String(rows?.[0]?.integrity_check ?? "").toLowerCase();
  if (verdict !== "ok") {
    throw new SecureDbOpenError(`integrity_check no pasó (${verdict || "sin veredicto"})`);
  }
}

/**
 * LA función única de apertura de la app. Crea el directorio, exige el
 * marcador de formato en las bases existentes, aplica la disciplina de
 * pragmas, verifica y solo entonces entrega el handle. Si la
 * verificación falla, cierra y lanza sin tocar el fichero.
 */
export function openSecureDatabase(dbPath: string, dek: Buffer): SecureDb {
  assertDek(dek);
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const existed = existsSync(dbPath);
  const marker = existed ? assertFormatMarkerCompatible(dbPath) : null; // Fail-closed (FormatMarkerError).
  let db: SecureDb;
  try {
    db = rawOpenEncrypted(dbPath, dek);
  } catch (err) {
    throw new SecureDbOpenError(`la base no abrió: ${(err as Error).message}`);
  }
  try {
    verifyHandle(db);
  } catch (err) {
    db.close();
    throw new SecureDbOpenError(
      `la base no verificó con la DEK dada (¿clave equivocada?): ${(err as Error).message}. No se creó ninguna base nueva.`,
    );
  }
  // D-10 (ATAQUE4-P9): el pageSize del marcador se CONTRASTA contra el
  // real de la base ya abierta. El marcador lo puede mentir quien tenga
  // acceso al fichero; si difiere, el marcador no es de esta base y se
  // falla cerrado antes de entregar el handle.
  if (marker) {
    const realPageSize = Number(db.pragma("page_size", { simple: true }));
    if (realPageSize !== marker.pageSize) {
      db.close();
      throw new FormatMarkerError(
        dbPath,
        marker.pageSize,
        `el pageSize del marcador (${marker.pageSize}) no coincide con el de la base (${realPageSize})`,
      );
    }
    // BSMC: el sello de una base admitida se reescribe SOLO aquí,
    // dentro de la puerta única, y solo ahora: la base ya abrió, ya
    // verificó (lectura real + integrity_check) y su pageSize ya
    // contrastó. Si algo de eso hubiera fallado, la función ya cerró
    // y lanzó sin tocar el fichero: el marcador quedaría en su
    // versión anterior y la base seguiría siendo de aquella versión
    // a todos los efectos. La subida de sello es por base y perezosa,
    // en su primera apertura con éxito bajo la librería vigente.
    if (markerSealPending(marker)) {
      writeFormatMarker(dbPath, realPageSize);
    }
  }
  if (existed) {
    // M-2 (auditoría externa): un byte tocado en CUALQUIER página,
    // también en las libres que integrity_check no lee, falla cerrado.
    // Antes se consolida el WAL: un checkpoint interrumpido por un
    // corte puede dejar en el fichero principal una página que el
    // propio WAL rehace, y no debe leerse como manipulación.
    try {
      db.pragma("wal_checkpoint(TRUNCATE)");
      verifyAllPageMacs(dbPath, dek, Number(db.pragma("page_size", { simple: true })));
    } catch (err) {
      db.close();
      throw err instanceof SecureDbOpenError
        ? err
        : new SecureDbOpenError(`la verificación de páginas no pasó: ${(err as Error).message}`);
    }
  }
  if (!existed) {
    const pageSize = Number(db.pragma("page_size", { simple: true }));
    writeFormatMarker(dbPath, pageSize);
  }
  return db;
}

// ---------------------------------------------------------------------------
// Sonda de tipo (DbKind), espejo del móvil
// ---------------------------------------------------------------------------

export type DbKind = "plaintext" | "encrypted" | "unreadable";

/**
 * Distingue base en claro / cifrada / ilegible sin abrirla de verdad.
 * Sin DEK, una cifrada y una ilegible no se distinguen: se devuelve
 * "unreadable", como en el móvil.
 */
export function probeDbKind(dbPath: string, dek: Buffer | null): DbKind {
  for (const readonly of [true, false]) {
    try {
      const db = new Database(dbPath, { readonly });
      try {
        db.prepare(VERIFY_READ_SQL).get();
        return "plaintext";
      } finally {
        db.close();
      }
    } catch {
      // No abre sin clave (o el readonly no pudo con el WAL): se sigue.
    }
  }
  if (!dek) return "unreadable";
  try {
    const db = rawOpenEncrypted(dbPath, dek);
    try {
      db.prepare(VERIFY_READ_SQL).get();
      return "encrypted";
    } finally {
      db.close();
    }
  } catch {
    return "unreadable";
  }
}

// ---------------------------------------------------------------------------
// Huella de contenido: esquema comparado por sqlite_master + conteos
// ---------------------------------------------------------------------------

export interface TableFingerprint {
  name: string;
  sql: string | null;
  count: number;
}

interface SchemaRow {
  type: string;
  name: string;
  sql: string | null;
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function collectFingerprint(db: SecureDb): TableFingerprint[] {
  const objs = db.prepare(SCHEMA_SQL).all() as SchemaRow[];
  const out: TableFingerprint[] = [];
  for (const t of objs.filter((o) => o.type === "table")) {
    const row = db.prepare(`SELECT count(*) AS n FROM ${quoteIdent(t.name)}`).get() as { n: number };
    out.push({ name: t.name, sql: t.sql, count: Number(row?.n ?? -1) });
  }
  return out;
}

export function fingerprintsEqual(a: TableFingerprint[], b: TableFingerprint[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((t, i) => t.name === b[i].name && t.sql === b[i].sql && t.count === b[i].count);
}

/** Verifica que `dbPath` abre con la DEK, pasa integrity_check y (si se pide) coincide con la huella. */
export function verifyEncryptedFile(dbPath: string, dek: Buffer, expected?: TableFingerprint[]): void {
  const db = rawOpenEncrypted(dbPath, dek);
  try {
    verifyHandle(db);
    if (expected) {
      const actual = collectFingerprint(db);
      if (!fingerprintsEqual(expected, actual)) {
        throw new SecureDbOpenError("la base no coincide con la huella esperada (esquema o conteos)");
      }
    }
  } finally {
    db.close();
  }
}

/**
 * Pre-vuelo de apertura: ¿el fichero ABRE con esta DEK (la lectura del
 * esquema prospera), sin exigir integridad ni huella? Es la pregunta que
 * distingue «fichero cifrado con ESTA clave pero de otro contenido» de
 * «no abre con esta clave» (otra clave, o basura). La recuperación de
 * migración la usa para no descartar a ciegas un temporal que podría
 * ser válido con la clave buena (D-1 de la auditoría de ataque 4).
 */
function opensWithDek(dbPath: string, dek: Buffer): boolean {
  try {
    const db = rawOpenEncrypted(dbPath, dek);
    try {
      db.prepare(VERIFY_READ_SQL).get();
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Migración en claro → cifrado: máquina de estados del móvil, tal cual
// ---------------------------------------------------------------------------

export type MigrationState =
  | "MIGRATION_NOT_REQUIRED"
  | "MIGRATION_REQUIRED"
  | "MIGRATION_IN_PROGRESS"
  | "MIGRATION_COMPLETE"
  | "RECOVERY_REQUIRED";

export interface DbPaths {
  main: string;
  tmp: string;
  marker: string;
  sidecars: string[];
}

export function dbPaths(dir: string, name: string): DbPaths {
  const main = path.join(dir, name);
  return {
    main,
    tmp: `${main}.migtmp`,
    marker: `${main}.sqlcipher`,
    sidecars: [`${main}-wal`, `${main}-shm`, `${main}-journal`],
  };
}

export function getMigrationState(dir: string, name: string, dek: Buffer | null): MigrationState {
  const p = dbPaths(dir, name);
  if (existsSync(p.tmp)) return "MIGRATION_IN_PROGRESS";
  if (!existsSync(p.main)) return "MIGRATION_NOT_REQUIRED";
  if (existsSync(p.marker)) return "MIGRATION_COMPLETE";
  const kind = probeDbKind(p.main, dek);
  if (kind === "plaintext") return "MIGRATION_REQUIRED";
  if (kind === "encrypted") return "MIGRATION_COMPLETE"; // Cifrada sin marcador (instalación intermedia).
  return "RECOVERY_REQUIRED";
}

function removeWithSidecars(mainPath: string): void {
  for (const p of [mainPath, `${mainPath}-wal`, `${mainPath}-shm`, `${mainPath}-journal`]) {
    rmSync(p, { force: true });
  }
}

function writeMigrationMarker(p: DbPaths, name: string): void {
  writeFileSync(
    p.marker,
    JSON.stringify({ v: 1, cipher: "sqlcipher4", migratedAt: new Date().toISOString(), db: name }),
    "utf8",
  );
}

/**
 * Escribe los dos marcadores de una base YA verificada con la DEK (la de
 * migración y la de formato). Cura la ventana de corte entre el rename y
 * los marcadores: una base que abre con nuestra DEK e integrity ok es
 * demostrablemente nuestra y puede recibir sus marcadores; una que no
 * abre, no recibe nada (fail-closed).
 */
function writeMarkersForVerifiedDb(p: DbPaths, name: string, dek: Buffer): void {
  const db = rawOpenEncrypted(p.main, dek);
  try {
    verifyHandle(db);
    writeFormatMarker(p.main, Number(db.pragma("page_size", { simple: true })));
  } finally {
    db.close();
  }
  writeMigrationMarker(p, name);
}

/** Copia las filas de una tabla del origen (en claro) al destino (cifrado). */
function copyTableRows(src: SecureDb, dst: SecureDb, table: string): void {
  const info = src.prepare(`PRAGMA table_xinfo(${quoteIdent(table)})`).all() as Array<{ name: string; hidden: number }>;
  // hidden: 0 = columna normal; 2/3 = generada (no se inserta); 1 = oculta de tabla virtual.
  const cols = info.filter((c) => c.hidden === 0).map((c) => c.name);
  if (cols.length === 0) return;
  const colList = cols.map(quoteIdent).join(", ");
  const rows = src.prepare(`SELECT ${colList} FROM ${quoteIdent(table)}`).all() as Array<Record<string, unknown>>;
  if (rows.length === 0) return;
  const insert = dst.prepare(
    `INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${cols.map(() => "?").join(", ")})`,
  );
  for (const row of rows) {
    insert.run(...cols.map((c) => row[c] as never));
  }
}

/**
 * Construye la copia cifrada en `tmpPath` por replay y la verifica contra
 * la huella del origen. El origen queda intacto pase lo que pase.
 */
function buildEncryptedCopy(srcPath: string, tmpPath: string, dek: Buffer): TableFingerprint[] {
  // Checkpoint del origen para que lo reciente no viva solo en su -wal.
  const setup = new Database(srcPath);
  try {
    setup.pragma("wal_checkpoint(TRUNCATE)");
  } catch {
    /* si el origen no está en WAL, no hay nada que consolidar */
  } finally {
    setup.close();
  }
  const src = new Database(srcPath, { readonly: true });
  try {
    const fingerprint = collectFingerprint(src);
    const objects = src.prepare(SCHEMA_SQL).all() as SchemaRow[];
    const dst = rawOpenEncrypted(tmpPath, dek);
    try {
      dst.pragma("foreign_keys = OFF"); // Durante la carga; se comprueba al final.
      const tables = objects.filter((o) => o.type === "table");
      const rest = objects.filter((o) => o.type !== "table" && o.sql);
      dst.transaction(() => {
        // sqlite_sequence no se crea a mano (nombre reservado): nace sola
        // al crear la primera tabla AUTOINCREMENT, con el mismo sql.
        for (const t of tables) if (t.sql && t.name !== "sqlite_sequence") dst.exec(t.sql);
        for (const t of tables) {
          if (t.name === "sqlite_sequence") continue; // Se copia al final, verbatim.
          copyTableRows(src, dst, t.name);
        }
        if (tables.some((t) => t.name === "sqlite_sequence")) {
          // La secuencia exacta del origen (puede ir por delante del
          // máximo id si hubo borrados): se impone tras la carga.
          dst.exec("DELETE FROM sqlite_sequence");
          copyTableRows(src, dst, "sqlite_sequence");
        }
        for (const o of rest) dst.exec(o.sql as string);
      })();
      const fkViolations = dst.pragma("foreign_key_check") as unknown[];
      if (fkViolations.length > 0) {
        throw new SecureDbOpenError("la copia no pasa foreign_key_check: migración abortada");
      }
    } finally {
      dst.close();
    }
    verifyEncryptedFile(tmpPath, dek, fingerprint);
    return fingerprint;
  } finally {
    src.close();
  }
}

/**
 * MIG-02: la copia previa sellada de una base cifrada viva, con
 * la misma DEK, junto a ella (`nido_memory.db.bak-v{from}`). Es
 * el mecanismo de replay de esta pieza (esquema desde
 * sqlite_master + filas tabla a tabla) con el origen abierto
 * por la vía cifrada, y su contrato de siempre: copia a un
 * temporal, verificación de la copia (integridad, esquema
 * comparado, conteos por tabla, foreign_key_check) y solo
 * entonces el renombrado atómico al nombre final.
 *
 * Si el destino ya existe (un intento anterior murió entre la
 * copia y la cadena), NO se sobrescribe: la existente es el
 * estado pre-migración más viejo y por tanto el verdadero; se
 * verifica su huella contra el origen y se sigue. Si esa
 * verificación no casa, se lanza: una copia que no acredita al
 * origen no es una copia, y quien llama (la puerta de
 * migraciones) decide el nombre del rechazo.
 */
export function copyEncryptedDatabaseVerified(srcPath: string, destPath: string, dek: Buffer): void {
  assertDek(dek);
  const src = rawOpenEncrypted(srcPath, dek);
  let fingerprint: TableFingerprint[];
  let objects: SchemaRow[];
  try {
    fingerprint = collectFingerprint(src);
    objects = src.prepare(SCHEMA_SQL).all() as SchemaRow[];
  } finally {
    src.close();
  }
  if (existsSync(destPath)) {
    verifyEncryptedFile(destPath, dek, fingerprint);
    return;
  }
  const tmpPath = `${destPath}.migtmp`;
  rmSync(tmpPath, { force: true });
  const srcRo = rawOpenEncrypted(srcPath, dek);
  try {
    const dst = rawOpenEncrypted(tmpPath, dek);
    try {
      dst.pragma("foreign_keys = OFF"); // Durante la carga; se comprueba al final.
      const tables = objects.filter((o) => o.type === "table");
      const rest = objects.filter((o) => o.type !== "table" && o.sql);
      dst.transaction(() => {
        for (const t of tables) if (t.sql && t.name !== "sqlite_sequence") dst.exec(t.sql);
        for (const t of tables) {
          if (t.name === "sqlite_sequence") continue; // Se copia al final, verbatim.
          copyTableRows(srcRo, dst, t.name);
        }
        if (tables.some((t) => t.name === "sqlite_sequence")) {
          dst.exec("DELETE FROM sqlite_sequence");
          copyTableRows(srcRo, dst, "sqlite_sequence");
        }
        for (const o of rest) dst.exec(o.sql as string);
      })();
      const fkViolations = dst.pragma("foreign_key_check") as unknown[];
      if (fkViolations.length > 0) {
        throw new SecureDbOpenError("la copia previa no pasa foreign_key_check: migración abortada");
      }
    } finally {
      dst.close();
    }
  } finally {
    srcRo.close();
  }
  try {
    verifyEncryptedFile(tmpPath, dek, fingerprint);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }
  renameDurable(tmpPath, destPath);
}

export type MigrationFaultPoint = "afterCopy" | "afterVerify" | "afterRename";

/**
 * M-4 (auditoría externa): sustituir la base en claro por un rename
 * dejaba sus bytes en los bloques liberados del disco. Antes del
 * rename se abre la principal vieja; tras el rename (y la verificación
 * de quien llama) se sobrescribe con ceros ESE inodo y se sincroniza.
 * Si el sistema no deja renombrar sobre un fichero abierto, se
 * renombra sin borrado: es de mejor esfuerzo. En un SSD el borrado
 * físico no lo garantiza ningún programa (el controlador reubica
 * bloques): esto reduce el rastro, no lo certifica.
 */
function replaceKeepingOldOpen(tmp: string, main: string): number | null {
  let oldFd: number | null = null;
  try {
    oldFd = existsSync(main) ? openSync(main, "r+") : null;
  } catch {
    oldFd = null;
  }
  try {
    renameDurable(tmp, main);
  } catch (err) {
    if (oldFd === null) throw err;
    closeSync(oldFd);
    oldFd = null;
    renameDurable(tmp, main);
  }
  return oldFd;
}

/** Sobrescribe con ceros el fichero abierto en `fd`, lo sincroniza y lo cierra. */
function scrubAndClose(fd: number | null): void {
  if (fd === null) return;
  try {
    const size = fstatSync(fd).size;
    const zeros = Buffer.alloc(Math.min(size, 1 << 20));
    let off = 0;
    while (off < size) {
      off += writeSync(fd, zeros, 0, Math.min(zeros.length, size - off), off);
    }
    fsyncSync(fd);
  } catch {
    // Mejor esfuerzo: un fallo aquí no puede tumbar una migración ya verificada.
  } finally {
    closeSync(fd);
  }
}

/** Ceros sobre un sidecar en claro antes de borrarlo (mejor esfuerzo). */
function scrubAndRemove(filePath: string): void {
  if (!existsSync(filePath)) return;
  try {
    scrubAndClose(openSync(filePath, "r+"));
  } catch {
    /* mejor esfuerzo */
  }
  rmSync(filePath, { force: true });
}

/**
 * Migra una base en claro a SQLCipher. La única operación destructiva es
 * el rename atómico tmp→main, y solo ocurre tras la verificación
 * completa de la copia. Ante cualquier fallo la original queda intacta
 * y se lanza: nunca se sigue en claro en silencio.
 * `faultAt` existe solo para que M-2 inyecte cortes; en producción no se pasa.
 */
export function migratePlaintextToEncrypted(
  dir: string,
  name: string,
  dek: Buffer,
  opts?: { faultAt?: MigrationFaultPoint },
): void {
  assertDek(dek);
  const p = dbPaths(dir, name);
  const label = `migración(${name})`;
  // Un temporal previo es basura no verificada: fuera antes de empezar.
  if (existsSync(p.tmp)) removeWithSidecars(p.tmp);

  const fingerprint = buildEncryptedCopy(p.main, p.tmp, dek);
  if (opts?.faultAt === "afterCopy" || opts?.faultAt === "afterVerify") throw new SimulatedCrashError(opts.faultAt);

  // Sustitución atómica y durable (renameDurable, A-4): el rename
  // sobrescribe la original en claro, cuyo inodo queda abierto para
  // borrarlo con ceros cuando la cifrada esté verificada (M-4).
  const oldPlain = replaceKeepingOldOpen(p.tmp, p.main);
  try {
    if (opts?.faultAt === "afterRename") throw new SimulatedCrashError("afterRename");
    // Los sidecars pertenecen al fichero en claro: ceros y fuera.
    for (const s of p.sidecars) scrubAndRemove(s);
    // La base migrada nace con sus dos marcadores (migración y formato).
    writeMarkersForVerifiedDb(p, name, dek);
    // Apertura final de confirmación, con huella.
    verifyEncryptedFile(p.main, dek, fingerprint);
    // Solo con la cifrada verificada se borran los bytes en claro.
    scrubAndClose(oldPlain);
  } catch (err) {
    if (oldPlain !== null) closeSync(oldPlain);
    throw err;
  }
  void label;
}

/**
 * Recupera un intento interrumpido (quedó el temporal). Idempotente.
 *
 * INVARIANTE (del móvil, A/F-NEW-1): la principal NUNCA se sustituye ni
 * se destruye hasta que el temporal haya DEMOSTRADO contener su
 * contenido (esquema + conteos idénticos a la huella de la principal).
 * Si la principal existe pero no puede leerse, no se promueve ni se
 * descarta nada y se lanza RECOVERY_REQUIRED: fail-closed explícito.
 *
 * PRE-VUELO DEL TEMPORAL (arreglo ATAQUE4-P1, de D-1/E-02): si el
 * temporal no verifica con la DEK dada hay dos mundos distintos y no
 * se tratan igual. Si el temporal ABRE con esta DEK pero su contenido
 * no es el de la principal (copia parcial de un corte durante la
 * copia, o temporal de otra base con la misma clave), es demostrable
 * que no guarda nada que esta clave deba conservar: se descarta y se
 * reintenta desde la principal. Si el temporal NO abre con esta DEK,
 * no se puede distinguir «temporal válido cifrado con OTRA clave» de
 * «basura»: descartarlo y re-migrar la principal con la clave dada
 * sellaría la base con una clave que la bóveda podría no guardar
 * (eso cazó E-02). En ese mundo no se toca NADA (ni temporal ni
 * principal) y se lanza RECOVERY_REQUIRED.
 */
export function recoverInterruptedMigration(dir: string, name: string, dek: Buffer): void {
  assertDek(dek);
  const p = dbPaths(dir, name);
  const label = `recuperación(${name})`;

  // Huella de la principal ANTES de cualquier operación destructiva.
  let expected: TableFingerprint[] | undefined;
  if (existsSync(p.main)) {
    try {
      const kind = probeDbKind(p.main, dek);
      if (kind === "unreadable") throw new Error("no abre ni en claro ni con la clave");
      const h = kind === "plaintext" ? new Database(p.main, { readonly: true }) : rawOpenEncrypted(p.main, dek);
      try {
        expected = collectFingerprint(h);
      } finally {
        h.close();
      }
    } catch {
      throw new RecoveryRequiredError(
        `${label}: RECOVERY_REQUIRED — la base principal existe pero no es legible con la DEK disponible; ` +
          "el temporal no puede demostrar que contiene su contenido. No se promueve ni se descarta nada.",
      );
    }
  }

  let tmpValid = false;
  if (existsSync(p.tmp)) {
    try {
      verifyEncryptedFile(p.tmp, dek, expected);
      tmpValid = true;
    } catch {
      tmpValid = false;
    }
  }
  if (tmpValid) {
    const oldMain = replaceKeepingOldOpen(p.tmp, p.main);
    try {
      for (const s of p.sidecars) scrubAndRemove(s);
      writeMarkersForVerifiedDb(p, name, dek);
      verifyEncryptedFile(p.main, dek, expected);
      scrubAndClose(oldMain);
    } catch (err) {
      if (oldMain !== null) closeSync(oldMain);
      throw err;
    }
    return;
  }
  if (existsSync(p.tmp)) {
    // El temporal no demostró el contenido de la principal con esta
    // DEK. Antes de descartarlo, el pre-vuelo: si ni siquiera abre con
    // esta DEK, puede ser un temporal VÁLIDO cifrado con otra clave
    // (la buena) y la DEK dada la equivocada: no se descarta, no se
    // re-migra y no se toca nada (D-1). Solo se descarta el temporal
    // que abre con esta DEK y aun así no demuestra el contenido.
    if (!opensWithDek(p.tmp, dek)) {
      throw new RecoveryRequiredError(
        `${label}: RECOVERY_REQUIRED — el temporal existe pero no abre con la DEK disponible: ` +
          "podría ser un temporal válido cifrado con otra clave y descartarlo sellaría la base con la clave equivocada. " +
          "No se descartó ni se re-migró nada.",
      );
    }
    removeWithSidecars(p.tmp);
  }
  const kind = existsSync(p.main) ? probeDbKind(p.main, dek) : "unreadable";
  if (kind === "plaintext") {
    migratePlaintextToEncrypted(dir, name, dek);
    return;
  }
  if (kind === "encrypted") {
    writeMarkersForVerifiedDb(p, name, dek);
    verifyEncryptedFile(p.main, dek, expected);
    return;
  }
  throw new RecoveryRequiredError(
    `${label}: RECOVERY_REQUIRED — ni el temporal ni la principal son legibles. No se tocó nada.`,
  );
}

/**
 * Punto de entrada del almacén: garantiza que `name` queda abierta
 * CIFRADA, ejecutando la máquina de estados. RECOVERY_REQUIRED lanza:
 * nunca se abre en claro en silencio.
 */
export function ensureEncryptedDatabase(dir: string, name: string, dek: Buffer): SecureDb {
  const p = dbPaths(dir, name);
  const state = getMigrationState(dir, name, dek);
  switch (state) {
    case "MIGRATION_NOT_REQUIRED":
      return openSecureDatabase(p.main, dek);
    case "MIGRATION_COMPLETE":
      // Ventana de corte entre el rename y los marcadores: la base ya es
      // la cifrada pero puede faltarle el marcador de formato. Se cura
      // verificándola con la DEK y escribiendo los marcadores; si no
      // verificara, no se escribe nada y la apertura falla cerrada.
      if (existsSync(p.main) && !existsSync(`${p.main}.format.json`)) {
        writeMarkersForVerifiedDb(p, name, dek);
      }
      return openSecureDatabase(p.main, dek);
    case "MIGRATION_REQUIRED":
      migratePlaintextToEncrypted(dir, name, dek);
      return openSecureDatabase(dbPaths(dir, name).main, dek);
    case "MIGRATION_IN_PROGRESS":
      recoverInterruptedMigration(dir, name, dek);
      return openSecureDatabase(dbPaths(dir, name).main, dek);
    case "RECOVERY_REQUIRED":
      throw new RecoveryRequiredError(
        `${name}: RECOVERY_REQUIRED — la base no abre ni en claro ni con la clave. No se abrió en claro.`,
      );
  }
}

/**
 * Cambia la DEK de una base en disco (PRAGMA rekey con la disciplina de
 * pragmas) y lo verifica abriendo con la nueva. La usa la rotación
 * (paso 4); el marcador de formato no cambia con la clave.
 */
export function rekeyDatabaseFile(dbPath: string, oldDek: Buffer, newDek: Buffer): void {
  assertDek(oldDek);
  assertDek(newDek);
  const db = rawOpenEncrypted(dbPath, oldDek);
  try {
    verifyHandle(db);
    const spec = rawKeySpec(newDek);
    try {
      db.rekey(spec);
    } finally {
      spec.fill(0);
    }
  } finally {
    db.close();
  }
  verifyEncryptedFile(dbPath, newDek);
}

/** Limpieza total de una base gestionada: principal, sidecars, temporal y marcadores. */
export function deleteManagedDatabase(dir: string, name: string): void {
  const p = dbPaths(dir, name);
  removeWithSidecars(p.main);
  rmSync(p.tmp, { force: true });
  rmSync(p.marker, { force: true });
  rmSync(`${p.main}.format.json`, { force: true });
}

