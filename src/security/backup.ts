/**
 * backup.ts — respaldo y restauración de las bases cifradas (E2, paso 5).
 *
 * Diseño: estudios/MEMORIA-CIFRADA-ETAPA.md §3.6, espejo del móvil
 * (backup.ts + vaultBackupGate.ts + restoreNotice.ts). Un respaldo es
 * UN fichero contenedor:
 *
 *   "NID1" ‖ uint32LE(longitud de la cabecera) ‖ cabecera JSON ‖ carga
 *
 * La cabecera es el manifiesto: formato y versión, la clave de las
 * bases y una entrada por fichero con su sha256 **sobre los bytes**
 * (`sha256Kind: "bytes"`). La carga es la concatenación de los ficheros
 * en el orden del manifiesto (las bases y sus marcadores de formato).
 *
 * Formato 2 (tanda de seguridad, A-3): el manifiesto NO lleva la DEK en
 * claro en ninguna forma. Lleva la DEK envuelta (`keyWrap`) por el
 * proveedor de contraseña con una contraseña DE RESPALDO, distinta de
 * la de la bóveda, con los parámetros sellados de E2 (scrypt N=2^17,
 * r=8, p=1, AES-256-GCM): quien tenga el fichero sin la contraseña no
 * puede leer nada de lo que lleva. El formato 1 (la DEK en hex en la
 * cabecera, la «clave del respaldo» exportable del móvil) queda como
 * vía LEGADA DE LECTURA: se sigue restaurando, y el resultado lo
 * declara (`legacyCleartextKey: true`) con su aviso propio, porque
 * cualquiera que tenga un fichero v1 puede leer los datos que trae.
 *
 * Formato 3 (auditoría externa, resto de A-3): igual que el 2, pero la
 * envoltura de la DEK (blob v2 del proveedor de contraseña) lleva como
 * AAD la cabecera entera salvo la propia envoltura: formato, versión,
 * fecha, app y cada entrada con su tamaño y su huella
 * (`backupHeaderContext`). Quien cambie una entrada, la quite, la
 * reordene o cambie una huella deja de poder desenvolver la DEK con la
 * contraseña buena: el respaldo manipulado no se restaura. Los
 * formatos 2 y 1 se siguen leyendo; todo respaldo nuevo nace 3.
 *
 * Reglas que no se negocian:
 * - Crear un respaldo exige la bóveda DESBLOQUEADA (la puerta del
 *   móvil): la DEK sale de la sesión, nunca de un fichero.
 * - Restaurar exige aceptar el aviso (la restauración SUSTITUYE los
 *   datos actuales) y verifica la huella de cada entrada ANTES de tocar
 *   nada; una sola huella mala aborta sin tocar el destino.
 * - La sustitución es atómica por base, con `.pre-restore-bak` y
 *   rollback si algo falla a mitad; el rollback devuelve también los
 *   sidecars (-wal/-shm/-journal) del destino y el blob de custodia
 *   anterior (ATAQUE4-P2).
 * - Al terminar, la DEK restaurada se re-envuelve con la custodia LOCAL
 *   (la bóveda de este PC pasa a abrir los datos restaurados con la
 *   credencial de este PC).
 * - Una versión de respaldo más nueva que la soportada se rechaza
 *   (`tooNew`): jamás se restaura a ciegas un formato futuro.
 */

import { createHash, randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  statSync,
  statfsSync,
  writeSync,
} from "node:fs";
import path from "node:path";
import { moveDurable, renameDurable, syncDir, writeFileDurable } from "./durableFs.js";
import {
  type CustodyLevel,
  type KeyCustodyProvider,
  type WrappedBlob,
  PasswordCustodyProvider,
  SALT_BYTES,
  SCRYPT_N,
  SCRYPT_P,
  SCRYPT_R,
  VAULT_BLOB_FILE,
  selectCustodyProvider,
  vaultBlobPath,
  writeVaultBlobVerified,
} from "./keyVault.js";
import { ROTATION_STAGING_FILE } from "./stagingSeal.js";
import { formatMarkerPath } from "./formatMarker.js";
import { openSecureDatabase, rawOpenEncrypted, verifyHandle } from "./secureDatabase.js";
import { unseal } from "./appStore.js";
import type { VaultSession } from "./vaultSession.js";

export const BACKUP_FORMAT = "nido-pc-backup";
export const BACKUP_FORMAT_VERSION = 3 as const;
const MAGIC = Buffer.from("NID1", "latin1");

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

/**
 * Auditoría 2026-12-15 (PA19): un respaldo del móvil (`.nidobackup.json`,
 * un JSON con `"format":"nidobackup"`) no es un respaldo de PC. Los dos
 * formatos no se cruzan; decirlo es mejor que llamarlo «dañado». Para
 * llevar la memoria entre el móvil y la PC está la memoria portable.
 */
export class BackupFromPhoneError extends BackupError {
  constructor() {
    super("el fichero es un respaldo de NIDO para el móvil, no de NIDO PC");
    this.name = "BackupFromPhoneError";
  }
}

/** ¿Empieza el fichero como el respaldo portable del móvil? */
export function looksLikePhoneBackup(raw: Buffer): boolean {
  const head = raw.subarray(0, 256).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  return head.startsWith("{") && /"format"\s*:\s*"nidobackup"/.test(head);
}

export class BackupTooNewError extends BackupError {
  constructor(version: number) {
    super(`el respaldo es de la versión ${version} y esta app soporta hasta la ${BACKUP_FORMAT_VERSION}: no se restaura a ciegas`);
    this.name = "BackupTooNewError";
  }
}

/**
 * El aviso de restauración (espejo de restoreNotice.ts del móvil, con
 * el límite de autenticidad nombrado: ATAQUE4-P6, de D-6). Las huellas
 * garantizan integridad contra corrupción, NO origen: ningún respaldo
 * trae prueba de quién lo creó, y el aviso lo dice antes de que nadie
 * restaure el fichero de otro. (El formato 1 sí llevaba la clave en la
 * cabecera por diseño; su aviso propio es legacyBackupWarningText.)
 */
export function restoreNoticeText(): string {
  return (
    "Restaurar un respaldo sustituye los datos actuales de NIDO en este PC por los del respaldo. " +
    "Lo que no esté en el respaldo se pierde. Si algo falla a mitad, la restauración se deshace sola. " +
    "Un respaldo solo es de fiar si el fichero ha estado bajo tu custodia: NIDO comprueba que el respaldo " +
    "no esté corrupto, pero no puede verificar quién lo creó."
  );
}

/**
 * El aviso de CREACIÓN del formato 2 (A-3): el respaldo nace cerrado
 * con su propia contraseña de respaldo, y sin ella no hay
 * recuperación posible ni restablecimiento por parte de NIDO.
 * Enmienda del canal D-1(a) (decisión del dueño del 2026-11-26):
 * el aviso dice ahora la verdad entera de la llave maestra, que
 * con el canal la contraseña del respaldo TAMBIÉN es la vuelta
 * cuando la de la bóveda se olvida; se guarda con el mismo
 * cuidado que la de la bóveda. La enmienda entra sin caso nuevo:
 * la batería de textos del respaldo la cobra por igualdad.
 */
export function backupCreationNoticeText(): string {
  return (
    "Este respaldo queda cerrado con su propia contraseña de respaldo: sin ella, el fichero no se abre " +
    "y los datos no se pueden recuperar. Con ella se puede restaurar todo, también si olvidas la " +
    "contraseña de la bóveda: guárdala con el mismo cuidado que la de la bóveda, en un sitio seguro. " +
    "NIDO no la conoce y no puede restablecerla. Quien tenga el fichero sin la contraseña no puede " +
    "leer nada de lo que lleva."
  );
}

/**
 * El aviso de la vía legada (A-3): un respaldo de formato 1 lleva su
 * clave en claro dentro del fichero; se dice al restaurar y se
 * recomienda sustituirlo por uno nuevo en cuanto se termine.
 */
export function legacyBackupWarningText(): string {
  return (
    "Este respaldo es de un formato antiguo: lleva su clave en claro dentro del fichero, así que " +
    "cualquiera que lo tenga puede leer los datos que trae. Cuando termines de restaurar, crea un " +
    "respaldo nuevo, que sí va cerrado con contraseña, y borra este fichero."
  );
}

/**
 * Normaliza la clave de un respaldo LEGADO (formato 1), leída de su
 * cabecera o escrita a mano: quita espacios y guiones, pasa a
 * minúsculas y exige exactamente 64 hex. Lo demás se rechaza sin
 * intentar abrir nada.
 */
export function normalizeBackupKey(input: string): Buffer {
  const clean = input.replace(/[\s-]/g, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new BackupError("la clave del respaldo debe ser de 64 caracteres hexadecimales");
  }
  return Buffer.from(clean, "hex");
}

export interface BackupManifestEntry {
  /** Ruta relativa a la base (userData); la lectura admite también la forma legada con una subida (`../store/…`), el ancla histórica en la bóveda. */
  path: string;
  bytes: number;
  sha256: string;
  sha256Kind: "bytes";
}

/**
 * El manifiesto de los formatos 2 y 3: la DEK viaja ENVUELTA, nunca en
 * claro. En el 3 la envoltura además ata la cabecera (ver arriba).
 */
export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  version: 2 | 3;
  createdAt: string;
  app: "nido-pc";
  /** La DEK envuelta con la contraseña de respaldo (proveedor `contrasena`). */
  keyWrap: WrappedBlob;
  entries: BackupManifestEntry[];
}

/** El manifiesto del formato 1, declarado aparte: solo se lee (vía legada). */
export interface BackupManifestV1 {
  format: typeof BACKUP_FORMAT;
  version: 1;
  createdAt: string;
  app: "nido-pc";
  /** La DEK en claro, en hex: el defecto que el formato 2 cierra. */
  databaseKeyHex: string;
  entries: BackupManifestEntry[];
}

const sha256Hex = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

/**
 * Los compañeros sellados (cura 1 de la caza post-E12,
 * ronda 2; hallazgo 9): lo que la DEK sella FUERA de las
 * bases. El historial entero, los ajustes y su marcador
 * (los escribe el adaptador de `fileSystem.ts`, que sella
 * todo lo que escribe) y el almacén seguro (un fichero
 * por alias bajo `secure-store/`, con la regex del propio
 * almacén, `keyManager.ts`). Censado el árbol, ese es el
 * conjunto entero: `models/settings.ts` es el único
 * consumidor del adaptador. Sin viajar en el respaldo,
 * una restauración con otra DEK los dejaba sellados con
 * la clave vieja y nadie volvía a abrirlos. Desde ESC-P1
 * el historial vive además particionado bajo
 * `store/conversations/` (el índice y una parte por
 * conversación): ese conjunto abierto entra por su
 * gramática de prefijo en `isSealedCompanion`, no por
 * esta lista.
 */
const SEALED_COMPANIONS = [
  "store/conversations.sealed",
  "store/settings.json",
  "store/settings-recovered.json",
] as const;
const SECURE_STORE_PREFIX = "store/secure-store/";
const SECURE_STORE_ALIAS = /^[A-Za-z0-9_]+$/;
const CONVERSATIONS_PREFIX = "store/conversations/";
const CONVERSATIONS_PART_NAME = /^[0-9a-f]{64}\.sealed$/;

/**
 * La gramática de un nombre dentro de la partición del
 * historial (ESC-P1 §5): el índice y las partes por su
 * sha256 hex. Espejo de la gramática de
 * `conversationsStore.ts` (`isPartitionFileName`), que vive
 * en la capa de Electron y este núcleo no importa; como la
 * regex del almacén seguro espeja la de `keyManager.ts`.
 * Lo que no cumple la gramática (una cuarentena
 * `.corrupt-<ts>`, un temporal) no es compañero: no viaja
 * en el respaldo ni se restaura.
 */
function isPartitionEntryName(name: string): boolean {
  return name === "index.sealed" || CONVERSATIONS_PART_NAME.test(name);
}

/** ¿Es esta ruta efectiva uno de los compañeros sellados, en su forma exacta? */
function isSealedCompanion(eff: string): boolean {
  if ((SEALED_COMPANIONS as readonly string[]).includes(eff)) return true;
  if (eff.startsWith(SECURE_STORE_PREFIX) && eff.endsWith(".sealed")) {
    const alias = eff.slice(SECURE_STORE_PREFIX.length, -".sealed".length);
    return SECURE_STORE_ALIAS.test(alias);
  }
  if (eff.startsWith(CONVERSATIONS_PREFIX)) {
    // La partición del historial (ESC-P1 §5): el índice y
    // cada parte son compañeros por su gramática de
    // prefijo, no por una lista de nombres: el conjunto es
    // abierto, una parte por conversación.
    return isPartitionEntryName(eff.slice(CONVERSATIONS_PREFIX.length));
  }
  return false;
}

/**
 * La regla de UN segmento de nombre de entrada (la constante de
 * E2, con oficio nuevo desde la tanda breve de núcleo del
 * respaldo): un segmento empieza en alfanumérico y sigue con
 * letras, dígitos, punto, guion y guion bajo. Juzga segmentos, no
 * nombres enteros: el `..` como subcadena dentro de un segmento
 * (`a..b.db`) no es una subida y entra; la subida se juzga como
 * segmento en entryPathSegments.
 */
const SAFE_ENTRY_PATH = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * La gramática de un nombre de entrada (tanda breve de núcleo
 * del respaldo, Forma A; el hallazgo en
 * cadena-prep/ACTO-0-BOVEDA-HALLAZGO.md): parte el nombre por
 * `/` o `\` — las dos grafías que path.relative pudo escribir,
 * la de la plataforma y la de Windows — y admite el nombre
 * plano (`nido.db`), el relativo a la base
 * (`store/nido_memory.db`) y la forma legada con UNA sola
 * subida en primera posición (`../store/…`, el ancla histórica
 * en la bóveda). Todo lo demás se rechaza con el mensaje de
 * siempre: cadena vacía, ruta absoluta (el segmento inicial
 * vacío de `/etc/passwd`), prefijo de unidad (`C:` y su
 * familia, con rechazo expreso), segmento vacío (separador
 * doblado o final: `store//x`, `store/`), segmento `.`, un
 * `..` fuera de la primera posición o sin un segmento útil
 * detrás, y cualquier segmento fuera de la clase sellada.
 * Devuelve los segmentos; la forma canónica del nombre es
 * `segmentos.join("/")`.
 */
function entryPathSegments(raw: string): string[] {
  const insegura = () => new BackupError(`el respaldo trae una ruta insegura: ${raw}`);
  if (typeof raw !== "string" || raw.length === 0) throw insegura();
  if (/^[A-Za-z]:/.test(raw)) throw insegura();
  const segments = raw.split(/[/\\]/);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg === "..") {
      if (i !== 0 || segments.length < 2) throw insegura();
      continue;
    }
    if (!SAFE_ENTRY_PATH.test(seg)) throw insegura();
  }
  return segments;
}

/**
 * La envoltura de clave de un manifiesto v2 se valida ENTERA en la
 * lectura, antes de desenvolver nada: forma, proveedor y los
 * parámetros sellados de E2. Un `n` rebajado se rechaza aquí, sin
 * derivar: desenvolver un blob rebajado sería aceptar en silencio una
 * clave cerrada con menos coste del sellado.
 */
function assertSealedKeyWrap(keyWrap: unknown, blobVersion: 1 | 2): asserts keyWrap is WrappedBlob {
  const kw = keyWrap as Partial<WrappedBlob> | null;
  if (
    !kw ||
    typeof kw !== "object" ||
    kw.version !== blobVersion ||
    kw.provider !== "contrasena" ||
    typeof kw.wrapped !== "string" ||
    kw.wrapped.length === 0 ||
    !kw.params ||
    kw.params.kdf !== "scrypt"
  ) {
    throw new BackupError("el manifiesto del respaldo no trae una envoltura de clave válida (keyWrap)");
  }
  if (kw.params.n !== SCRYPT_N || kw.params.r !== SCRYPT_R || kw.params.p !== SCRYPT_P) {
    throw new BackupError("la envoltura de clave del respaldo trae parámetros de derivación rebajados: no se desenvuelve");
  }
  if (Buffer.from(kw.params.salt, "base64").length !== SALT_BYTES) {
    throw new BackupError("la envoltura de clave del respaldo trae una sal de tamaño inválido");
  }
}

/**
 * La cabecera de un respaldo v3 tal como se ata a la envoltura de la
 * DEK (AAD): todo el manifiesto salvo la propia envoltura, en una forma
 * fija que no depende del orden de las claves del JSON.
 */
export function backupHeaderContext(
  m: Pick<BackupManifest, "format" | "version" | "createdAt" | "app" | "entries">,
): Buffer {
  return Buffer.from(
    JSON.stringify([
      "nido-pc-backup-header",
      m.format,
      m.version,
      m.createdAt,
      m.app,
      m.entries.map((e) => [e.path, e.bytes, e.sha256, e.sha256Kind]),
    ]),
    "utf8",
  );
}

/**
 * Desenvuelve la DEK de un respaldo con su contraseña de respaldo. En
 * el formato 3 exige además que la cabecera sea la misma que se firmó
 * al crearlo; en el 2, la envoltura no ata nada más. Lanza
 * VaultUnlockError si la contraseña no es la buena o si la cabecera
 * fue modificada: las dos cosas son indistinguibles a propósito.
 */
export async function unwrapBackupKey(manifest: BackupManifest, backupPassword: string): Promise<Buffer> {
  const provider = new PasswordCustodyProvider(backupPassword);
  if (manifest.version === 3) return provider.unwrap(manifest.keyWrap, backupHeaderContext(manifest));
  return provider.unwrap(manifest.keyWrap);
}

/** No cabe: se dice antes de tocar nada (F6-3, 2026-12-21). */
export class BackupNoSpaceError extends BackupError {
  constructor(readonly neededBytes: number, readonly freeBytes: number) {
    super(`no hay espacio libre suficiente: hacen falta ${neededBytes} bytes y quedan ${freeBytes}`);
    this.name = "BackupNoSpaceError";
  }
}

/** Holgura sobre lo que se va a escribir (sidecars, diario, directorios). */
const SPACE_MARGIN_BYTES = 32 * 1024 * 1024;

/**
 * Exige sitio para `bytes` en el volumen de `dir`. Si el sistema no sabe
 * decir cuánto queda, no se inventa un rechazo: manda el error de escritura,
 * que deshace todo. `free` es la costura de la batería.
 */
export function assertFreeSpace(dir: string, bytes: number, free: (dir: string) => number = freeBytesOf): void {
  let available: number;
  try {
    available = free(dir);
  } catch {
    return;
  }
  const needed = bytes + SPACE_MARGIN_BYTES;
  if (available < needed) throw new BackupNoSpaceError(needed, available);
}

function freeBytesOf(dir: string): number {
  const s = statfsSync(dir);
  return s.bavail * s.bsize;
}

/**
 * S-05 (2026-12-21): lo grande va por tramos. Hasta aquí el contenedor se
 * montaba y se leía entero en memoria, y Node no lee un fichero de más de
 * 2 GiB de una vez: un respaldo así se CREABA sin queja y ya no se podía
 * restaurar nunca. Por debajo del umbral se sigue leyendo de una vez, que
 * además congela los bytes frente a una escritura del mismo instante.
 */
const CHUNK_BYTES = 4 * 1024 * 1024;
const STREAM_MIN_BYTES = 64 * 1024 * 1024;

/** Recorre `bytes` desde `offset`, entregando tramos; devuelve su huella. */
function pumpRange(fd: number, offset: number, bytes: number, sink?: (chunk: Buffer) => void): string {
  const hash = createHash("sha256");
  const buf = Buffer.allocUnsafe(Math.min(CHUNK_BYTES, Math.max(1, bytes)));
  let done = 0;
  while (done < bytes) {
    const n = readSync(fd, buf, 0, Math.min(buf.length, bytes - done), offset + done);
    if (n <= 0) throw new BackupError("el fichero se acaba antes de lo que declara: está truncado");
    const part = buf.subarray(0, n);
    hash.update(part);
    sink?.(part);
    done += n;
  }
  return hash.digest("hex");
}

function writeAll(fd: number, chunk: Buffer): void {
  let at = 0;
  while (at < chunk.length) at += writeSync(fd, chunk, at, chunk.length - at);
}

function withFile<T>(file: string, flags: string, work: (fd: number) => T, mode?: number): T {
  const fd = openSync(file, flags, mode);
  try {
    return work(fd);
  } finally {
    closeSync(fd);
  }
}

/** La huella de un fichero entero, sin cargarlo. */
function hashFile(file: string): string {
  return withFile(file, "r", (fd) => pumpRange(fd, 0, statSync(file).size));
}

/** Un trozo de un fichero, con la huella que tiene que tener al copiarlo. */
class PayloadRef {
  constructor(
    private readonly file: string,
    private readonly offset: number,
    readonly bytes: number,
    private readonly sha256: string,
    private readonly label: string,
  ) {}

  private changed(): BackupError {
    return new BackupError(`${this.label} cambió mientras se copiaba: no se usa una copia a medias`);
  }

  copyInto(out: number): void {
    const got = withFile(this.file, "r", (fd) => pumpRange(fd, this.offset, this.bytes, (c) => writeAll(out, c)));
    if (got !== this.sha256) throw this.changed();
  }

  /** Copia durable: temporal verificado → fsync → rename → fsync del directorio. */
  copyTo(dest: string, tmpPath: string): void {
    try {
      withFile(tmpPath, "w", (out) => this.copyInto(out), 0o600);
      renameDurable(tmpPath, dest);
    } catch (err) {
      rmSync(tmpPath, { force: true });
      throw err;
    }
  }

  read(): Buffer {
    const parts: Buffer[] = [];
    const got = withFile(this.file, "r", (fd) => pumpRange(fd, this.offset, this.bytes, (c) => parts.push(Buffer.from(c))));
    if (got !== this.sha256) throw this.changed();
    return Buffer.concat(parts);
  }
}

function writeContainer(destPath: string, manifest: BackupManifest, payloads: Array<Buffer | PayloadRef>): void {
  const header = Buffer.from(JSON.stringify(manifest), "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(header.length, 0);
  const total = payloads.reduce((n, p) => n + (Buffer.isBuffer(p) ? p.length : p.bytes), header.length + 8);
  assertFreeSpace(path.dirname(destPath), total);
  const tmp = `${destPath}.tmp-${randomBytes(4).toString("hex")}`;
  try {
    withFile(
      tmp,
      "wx",
      (out) => {
        for (const part of [MAGIC, len, header, ...payloads]) {
          if (Buffer.isBuffer(part)) writeAll(out, part);
          else part.copyInto(out);
        }
        fsyncSync(out);
      },
      0o600,
    );
    renameDurable(tmp, destPath);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

interface OpenContainer {
  manifest: BackupManifest | BackupManifestV1;
  payloads: Map<string, PayloadRef>;
}

/** Bytes que ocupa lo que el respaldo trae: lo que hay que tener libre para restaurarlo. */
export function backupPayloadBytes(manifest: BackupManifest | BackupManifestV1): number {
  return manifest.entries.reduce((n, e) => n + e.bytes, 0);
}

interface ReadContainer {
  manifest: BackupManifest | BackupManifestV1;
  payloads: Map<string, Buffer>;
}

/**
 * Lee un respaldo y verifica la huella de CADA entrada antes de
 * devolver un solo byte. Cualquier desvío (magia, versión, tamaño,
 * huella, ruta insegura) lanza sin entregar carga.
 */
export function readBackupContainer(srcPath: string): ReadContainer {
  const { manifest, payloads } = openBackupContainer(srcPath);
  return { manifest, payloads: new Map([...payloads].map(([name, ref]) => [name, ref.read()])) };
}

/** La misma lectura verificada, sin cargar las bases en memoria (S-05). */
export function openBackupContainer(srcPath: string): OpenContainer {
  return withFile(srcPath, "r", (fd) => parseContainer(srcPath, fd));
}

/** La cabecera nombra ficheros; más de esto no es una cabecera nuestra. */
const MAX_HEADER_BYTES = 64 * 1024 * 1024;

function parseContainer(srcPath: string, fd: number): OpenContainer {
  const size = statSync(srcPath).size;
  const readAt = (offset: number, length: number): Buffer => {
    const out = Buffer.alloc(Math.max(0, Math.min(length, size - offset)));
    let at = 0;
    while (at < out.length) {
      const n = readSync(fd, out, at, out.length - at, offset + at);
      if (n <= 0) break;
      at += n;
    }
    return out.subarray(0, at);
  };
  const head = readAt(0, 64 * 1024);
  if (head.length < 8 || !head.subarray(0, 4).equals(MAGIC)) {
    if (looksLikePhoneBackup(head)) throw new BackupFromPhoneError();
    throw new BackupError("el fichero no es un respaldo de NIDO PC (magia desconocida)");
  }
  const headerLen = head.readUInt32LE(4);
  if (headerLen <= 0 || headerLen > MAX_HEADER_BYTES || 8 + headerLen > size) {
    throw new BackupError("la cabecera del respaldo está corrupta");
  }
  let manifest: BackupManifest | BackupManifestV1;
  try {
    manifest = JSON.parse(readAt(8, headerLen).toString("utf8")) as BackupManifest | BackupManifestV1;
  } catch {
    throw new BackupError("la cabecera del respaldo no es JSON válido");
  }
  if (manifest.format !== BACKUP_FORMAT) throw new BackupError("el manifiesto no es de un respaldo de NIDO PC");
  if (typeof manifest.version !== "number") throw new BackupError("el manifiesto no declara versión");
  if (manifest.version > BACKUP_FORMAT_VERSION) throw new BackupTooNewError(manifest.version);
  if (manifest.version === 3) {
    // Formato vigente: la envoltura (blob v2, con la cabecera como AAD)
    // se valida entera en la lectura.
    assertSealedKeyWrap((manifest as BackupManifest).keyWrap, 2);
  } else if (manifest.version === 2) {
    // Formato 2: la envoltura (blob v1) no ata la cabecera.
    assertSealedKeyWrap((manifest as BackupManifest).keyWrap, 1);
  } else if (manifest.version === 1) {
    // Vía legada: la clave viaja en la cabecera; se valida su forma.
    normalizeBackupKey((manifest as BackupManifestV1).databaseKeyHex);
  } else {
    throw new BackupError("la versión del respaldo no es válida");
  }
  const payloads = new Map<string, PayloadRef>();
  const seenPaths = new Set<string>();
  const seenCanonical = new Set<string>();
  let offset = 8 + headerLen;
  for (const entry of manifest.entries ?? []) {
    const canonical = entryPathSegments(entry.path).join("/");
    // D-3 (ATAQUE4-P2, de F-08/F-08b): un manifiesto con dos entradas
    // del mismo nombre es malformado por definición. Sin este rechazo,
    // la segunda carga sobrescribe a la primera en el mapa y, en la
    // sustitución, destruye el .pre-restore-bak de la primera: un
    // rollback posterior perdía la base original entera.
    if (seenPaths.has(entry.path)) {
      throw new BackupError(`el manifiesto trae la entrada ${entry.path} duplicada: respaldo malformado`);
    }
    seenPaths.add(entry.path);
    // La misma entrada en dos grafías (`store\x.db` y `store/x.db`)
    // es el mismo nombre canónico: malformado también, cobrado
    // aquí, en la lectura. El mapa se indexa por la canónica.
    if (seenCanonical.has(canonical)) {
      throw new BackupError(`el manifiesto trae la entrada ${entry.path} duplicada: respaldo malformado`);
    }
    seenCanonical.add(canonical);
    if (entry.sha256Kind !== "bytes") throw new BackupError(`huella de clase desconocida en ${entry.path}`);
    if (!Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || offset + entry.bytes > size) {
      throw new BackupError(`el respaldo está truncado en ${entry.path}`);
    }
    if (pumpRange(fd, offset, entry.bytes) !== entry.sha256) {
      throw new BackupError(`la huella de ${entry.path} no coincide: respaldo manipulado o corrupto`);
    }
    payloads.set(canonical, new PayloadRef(srcPath, offset, entry.bytes, entry.sha256, entry.path));
    offset += entry.bytes;
  }
  if (offset !== size) throw new BackupError("el respaldo trae bytes de más tras la última entrada");
  return { manifest, payloads };
}

/**
 * Crea un respaldo de las bases dadas (formato 2). Exige la bóveda
 * desbloqueada (la sesión): sin sesión abierta no hay DEK y no hay
 * respaldo. Y exige la contraseña DE RESPALDO: la DEK se envuelve con
 * ella antes de tocar una sola base, así que sin contraseña (o con
 * una que el mínimo de B-7 rechace al envolver) no nace fichero.
 * Antes de leer los bytes, cada base se consolida (checkpoint) para
 * que el respaldo no dependa de un -wal suelto.
 */
/**
 * La forma canónica de un nombre de entrada: los segmentos unidos con
 * «/», sea cual sea la grafía de la plataforma que lo escribió
 * (path.relative en Windows escribe «\\»).
 */
export function canonicalEntryPath(raw: string): string {
  return raw.split(/[\\/]/).join("/");
}

export async function createBackup(opts: {
  dir: string;
  dbNames: string[];
  session: VaultSession;
  destPath: string;
  /** La contraseña de respaldo: cierra el fichero. Distinta de la de la bóveda. */
  backupPassword: string;
  /** Desde qué tamaño un fichero se copia por tramos (costura de la batería). */
  streamMinBytes?: number;
}): Promise<BackupManifest> {
  const { dir, dbNames, session, destPath, backupPassword } = opts;
  if (session.locked) {
    throw new BackupError("la bóveda está bloqueada: el respaldo exige la bóveda desbloqueada");
  }
  if (typeof backupPassword !== "string" || backupPassword.length === 0) {
    throw new BackupError("crear un respaldo exige su contraseña de respaldo: sin ella el fichero no quedaría cerrado");
  }
  const dek = session.dek;
  const entries: BackupManifestEntry[] = [];
  const payloads: Array<Buffer | PayloadRef> = [];
  const streamMin = opts.streamMinBytes ?? STREAM_MIN_BYTES;
  const addFile = (absPath: string, rawEntryPath: string) => {
    // El nombre de entrada se escribe SIEMPRE en su forma canónica,
    // con «/» (auditoría n.º 3 de Claude a PC, medido en la máquina
    // Windows de la CI): los nombres llegan de path.relative, que en
    // Windows escribe «store\nido_memory.db», y el manifiesto salía
    // con la grafía de la plataforma. La lectura ya admitía las dos
    // (entryPathSegments), pero la vista previa y el censo de
    // entradas comparan por el nombre canónico.
    const entryPath = canonicalEntryPath(rawEntryPath);
    const size = statSync(absPath).size;
    if (size >= streamMin) {
      const sha256 = hashFile(absPath);
      entries.push({ path: entryPath, bytes: size, sha256, sha256Kind: "bytes" });
      payloads.push(new PayloadRef(absPath, 0, size, sha256, entryPath));
      return;
    }
    const bytes = readFileSync(absPath);
    entries.push({ path: entryPath, bytes: bytes.length, sha256: sha256Hex(bytes), sha256Kind: "bytes" });
    payloads.push(bytes);
  };
  for (const name of dbNames) {
    const dbPath = path.join(dir, name);
    const db = openSecureDatabase(dbPath, dek);
    // El resultado del checkpoint se cobra (cura 5 de
    // la ronda 2, hallazgo 13): la pragma devuelve su
    // fila (busy, log, checkpointed) y un busy distinto
    // de cero dice que una lectura en curso retiene la
    // cola del -wal, así que los bytes a copiar NO son
    // la base entera y sus huellas mentirían. Sin
    // checkpoint completo no nace contenedor.
    const rows = db.pragma("wal_checkpoint(TRUNCATE)") as Array<{ busy: number }>;
    db.close();
    if (!rows[0] || rows[0].busy !== 0) {
      throw new BackupError(
        `el respaldo no pudo fijar la base entera: hay una lectura en curso sobre ${name}`,
      );
    }
    addFile(dbPath, name);
    const marker = formatMarkerPath(dbPath);
    if (existsSync(marker)) addFile(marker, `${name}.format.json`);
  }
  // Los compañeros sellados viajan también (cura 1,
  // hallazgo 9): el respaldo es completo y
  // autoconsistente, y restaurar con otra DEK ya no deja
  // el historial, los ajustes ni el almacén seguro
  // sellados con una clave que la bóveda ya no guarda.
  // Viaja cada compañero que exista, con su ruta relativa
  // a la base, la misma gramática de entradas que las
  // bases; el almacén seguro se censa al crear (los alias
  // ya los validó la casa al escribirlos).
  const addCompanion = (rel: string) => {
    const abs = path.join(dir, rel);
    if (existsSync(abs)) addFile(abs, rel);
  };
  for (const rel of SEALED_COMPANIONS) addCompanion(rel);
  const secureDir = path.join(dir, SECURE_STORE_PREFIX);
  if (existsSync(secureDir)) {
    for (const name of readdirSync(secureDir).sort()) {
      if (name.endsWith(".sealed")) addCompanion(`${SECURE_STORE_PREFIX}${name}`);
    }
  }
  // La partición del historial se censa como el almacén
  // seguro (ESC-P1 §5): viaja cada fichero con la
  // gramática de parte o de índice que el directorio
  // guarde, y solo esos (las cuarentenas `.corrupt-*` no
  // viajan: son el registro local de un daño, no datos).
  // El monolito, si aún vive (el estado mixto de una
  // migración cortada), ya viajó por la lista fija de
  // arriba: viajan las dos formas y la fusión de la
  // carga dirime al abrir.
  const convDir = path.join(dir, CONVERSATIONS_PREFIX);
  if (existsSync(convDir)) {
    for (const name of readdirSync(convDir).sort()) {
      if (isPartitionEntryName(name)) addCompanion(`${CONVERSATIONS_PREFIX}${name}`);
    }
  }
  const head: Omit<BackupManifest, "keyWrap"> = {
    format: BACKUP_FORMAT,
    version: BACKUP_FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    app: "nido-pc",
    entries,
  };
  // Formato 3: la envoltura ata la cabecera entera (AAD).
  const keyWrap = await new PasswordCustodyProvider(backupPassword).wrap(dek, backupHeaderContext(head));
  const manifest: BackupManifest = { ...head, keyWrap };
  writeContainer(destPath, manifest, payloads);
  return manifest;
}

/**
 * Restaura un respaldo sobre la BASE dada (el directorio de
 * userData). Orden: aviso aceptado → contenedor verificado entero
 * → la DEK se desenvuelve con la contraseña de respaldo (v2; en v1
 * se lee de la cabecera, vía legada) → resolución de cada nombre a
 * su ruta efectiva dentro de la base → lista blanca →
 * comprobación previa de destino (M-3) → cada base del respaldo
 * abre con su clave (en un árbol temporal bajo la base) →
 * sustitución atómica con rollback → re-envoltura de la DEK
 * restaurada con la custodia local, que vive en la bóveda
 * (`vaultDir`) → la sesión, si está abierta, adopta la DEK
 * restaurada.
 * El resultado declara si el respaldo era de la vía legada
 * (`legacyCleartextKey`): un v1 trae su clave en claro y se dice.
 */
/**
 * Cura 2 de la ronda 2 (H-10): el diario durable de la
 * restauración, en la bóveda. Se escribe ANTES de la
 * primera sustitución, junto a la copia del blob previo,
 * y se borra en el punto de compromiso: si el proceso
 * muere entre medias, el diario queda y la recuperación
 * del arranque (`recoverPendingRestore`) deshace la
 * sustitución a medias con la misma red que el rollback
 * en proceso, en vez de dejar `.pre-restore-bak`
 * huérfanos que ningún código recogía.
 */
export const RESTORE_JOURNAL_FILE = "restore-journal.json";

interface RestoreJournalEntry {
  path: string;
  hadOriginal: boolean;
  sha256: string | null;
}

interface RestoreJournal {
  stamp: string;
  entries: RestoreJournalEntry[];
  hadBlob: boolean;
  blobSha256: string | null;
}

/**
 * El censo de huérfanas de la restauración (M-3),
 * extraído en la cura 4 de la ronda 2 (H-12) para que
 * la restauración y el pre-vuelo de la carcasa corran
 * EL MISMO censo: una base gestionada del destino que
 * no viaja en el respaldo, y cada compañero sellado que
 * el destino guarda y el respaldo no trae. Base
 * gestionada = fichero con su marcador
 * `<base>.format.json` al lado; no lo son la bóveda, el
 * staging de rotación ni los restos de operaciones
 * (temporales y respaldos de la propia restauración).
 * El escaneo corre SOBRE LA BASE: la recorre y recorre
 * cada subdirectorio inmediato (UN nivel: store/,
 * knowledge/ y la propia vault/), saltando los nombres
 * que empiezan por punto (los temporales de la casa,
 * `.restore-check-…` entre ellos). La identidad de una
 * base gestionada es su ruta relativa a la base con
 * `/`, y el rechazo la nombra por ella
 * (`knowledge/nido_knowledge.db`); las exclusiones de
 * siempre se aplican al SEGMENTO FINAL del nombre, y
 * la definición de base gestionada no cambia.
 */
export function findRestoreOrphans(
  dir: string,
  restoredNames: ReadonlySet<string>,
  restoredEntries: ReadonlySet<string>,
): string[] {
  const orphans: string[] = [];
  const scanLevel = (absDir: string, prefix: string) => {
    for (const name of readdirSync(absDir)) {
      if (!name.endsWith(".format.json")) continue;
      const base = name.slice(0, -".format.json".length);
      if (base === VAULT_BLOB_FILE || base === ROTATION_STAGING_FILE) continue;
      if (base.endsWith(".pre-restore-bak") || base.includes(".tmp-") || base.includes(".restore-tmp-")) continue;
      if (!existsSync(path.join(absDir, base))) continue;
      const identity = prefix + base;
      if (!restoredNames.has(identity)) orphans.push(identity);
    }
  };
  scanLevel(dir, "");
  for (const dent of readdirSync(dir, { withFileTypes: true })) {
    if (dent.name.startsWith(".")) continue;
    if (dent.isDirectory()) scanLevel(path.join(dir, dent.name), `${dent.name}/`);
  }
  // Los compañeros (cura 1, hallazgo 9, la doctrina M-3
  // aplicada al conjunto entero): un compañero sellado
  // que el destino guarda y el respaldo no trae quedaría
  // sellado con la DEK vieja al re-envolver la custodia,
  // ilegible para siempre y sin aviso. Se nombra con la
  // misma salida que las bases. Consecuencia deliberada:
  // un respaldo viejo, creado antes de que los
  // compañeros viajaran, ya no restaura sobre una bóveda
  // con historial sin nombrar el coste.
  for (const rel of SEALED_COMPANIONS) {
    if (existsSync(path.join(dir, rel)) && !restoredEntries.has(rel)) orphans.push(rel);
  }
  const secureDirDest = path.join(dir, SECURE_STORE_PREFIX);
  if (existsSync(secureDirDest)) {
    for (const name of readdirSync(secureDirDest).sort()) {
      if (!name.endsWith(".sealed")) continue;
      const rel = `${SECURE_STORE_PREFIX}${name}`;
      if (!restoredEntries.has(rel)) orphans.push(rel);
    }
  }
  // El censo de huérfanas censa también el directorio de
  // la partición en el destino (ESC-P1 §5): una parte que
  // el destino guarda y el respaldo no trae quedaría
  // sellada con la DEK vieja al re-envolver la custodia,
  // y la carga la adoptaría como huérfana resucitando una
  // conversación que la restauración creía sustituir. Se
  // nombra con la misma salida que las bases.
  const convDirDest = path.join(dir, CONVERSATIONS_PREFIX);
  if (existsSync(convDirDest)) {
    for (const name of readdirSync(convDirDest).sort()) {
      if (!isPartitionEntryName(name)) continue;
      const rel = `${CONVERSATIONS_PREFIX}${name}`;
      if (!restoredEntries.has(rel)) orphans.push(rel);
    }
  }
  return orphans;
}

/** El texto entero del rechazo por huérfanas, el que el núcleo nombra. */
export function restoreOrphansMessage(orphans: readonly string[]): string {
  return (
    `el destino guarda bases que no vienen en el respaldo: ${orphans.join(", ")}. ` +
    "Si se restaura, esas bases quedan ilegibles para siempre: su clave deja de guardarla la bóveda. " +
    "Inclúyelas en el respaldo o apártalas a mano antes de restaurar."
  );
}

/**
 * El censo de huérfanas de un manifiesto, para el
 * pre-vuelo (cura 4 de la ronda 2): resuelve los
 * nombres del manifiesto a sus rutas efectivas (Forma
 * A, sin la validación estricta de restoreBackup, que
 * sigue siendo la red) y corre el mismo censo que la
 * restauración.
 */
export function censusManifestOrphans(
  dir: string,
  manifest: BackupManifest | BackupManifestV1,
): string[] {
  const entries = manifest.entries.map((entry) => {
    const canonical = entryPathSegments(entry.path).join("/");
    return canonical.startsWith("../") ? canonical.slice(3) : canonical;
  });
  const dbNames = entries.filter((p) => !p.endsWith(".format.json") && !isSealedCompanion(p));
  return findRestoreOrphans(dir, new Set(dbNames), new Set(entries));
}

export async function restoreBackup(opts: {
  srcPath: string;
  /** La base (userData): los nombres del respaldo resuelven dentro de ella. */
  dir: string;
  /**
   * El directorio de la bóveda: la custodia vive en vault/,
   * FUERA de la base. Obligatorio y sin defecto a propósito:
   * un olvido tiene que ser un error de compilación, no una
   * restauración que re-envuelve la clave en el sitio
   * equivocado. En la batería plana de E2, vaultDir === dir
   * es la verdad de aquel diseño.
   */
  vaultDir: string;
  providers: readonly KeyCustodyProvider[];
  session?: VaultSession;
  /** El aviso de restauración debe aceptarse ANTES de ejecutar. */
  noticeAccepted: boolean;
  /** La contraseña de respaldo (solo v2): sin ella no se desenvuelve nada. */
  backupPassword?: string;
  /** Costura de la batería: el espacio libre del volumen. */
  freeBytes?: (dir: string) => number;
}): Promise<{ restored: string[]; custodyLevel: CustodyLevel; legacyCleartextKey: boolean }> {
  const { srcPath, dir, vaultDir, providers, session } = opts;
  if (!opts.noticeAccepted) {
    throw new BackupError(`aviso de restauración no aceptado: ${restoreNoticeText()}`);
  }
  const { manifest, payloads } = openBackupContainer(srcPath);
  let restoredDek: Buffer;
  let legacyCleartextKey: boolean;
  if (manifest.version !== 1) {
    if (typeof opts.backupPassword !== "string" || opts.backupPassword.length === 0) {
      throw new BackupError("este respaldo está cerrado con su contraseña de respaldo: sin ella no se puede restaurar");
    }
    try {
      restoredDek = await unwrapBackupKey(manifest, opts.backupPassword);
    } catch (err) {
      // VaultUnlockError envuelto en BackupError: el destino no se ha tocado.
      // En un v3 la misma salida cubre una cabecera manipulada.
      throw new BackupError(`la contraseña de respaldo no abre este respaldo: ${(err as Error).message}`);
    }
    legacyCleartextKey = false;
  } else {
    restoredDek = normalizeBackupKey(manifest.databaseKeyHex);
    legacyCleartextKey = true;
  }
  const stamp = randomBytes(4).toString("hex");

  // RESOLUCIÓN (Forma A): cada nombre del manifiesto ya viene
  // canonizado por la lectura; aquí se resuelve a su ruta
  // EFECTIVA dentro de la base: la forma legada pierde su única
  // subida (su ancla era la bóveda, que cuelga de la base) y la
  // forma nueva ya es relativa a la base. Desde aquí la función
  // solo mira rutas efectivas: la lista blanca, la comprobación
  // de huérfanas, el temporal, la sustitución y el resultado
  // hablan de ellas. Dos nombres con el mismo destino
  // (`store/x.db` y `../store/x.db`) son el malformado de D-3
  // cobrado en esta capa, antes de tocar el destino; y la
  // contención dentro de la base se AFIRMA por entrada (la ruta
  // resuelta, estrictamente dentro de la base resuelta) aunque
  // la gramática la haga verdad por construcción: es la red
  // bajo la gramática, y la composición del destino en la
  // sustitución queda cubierta por ella.
  const baseResolved = path.resolve(dir);
  const effective = new Map<string, PayloadRef>();
  const effectiveOrder: string[] = [];
  for (const entry of manifest.entries) {
    const canonical = entryPathSegments(entry.path).join("/");
    const eff = canonical.startsWith("../") ? canonical.slice(3) : canonical;
    if (effective.has(eff)) {
      throw new BackupError(`el manifiesto trae la entrada ${entry.path} duplicada: respaldo malformado`);
    }
    const dest = path.resolve(baseResolved, eff);
    if (dest === baseResolved || !dest.startsWith(baseResolved + path.sep)) {
      throw new BackupError(`el respaldo trae una ruta insegura: ${entry.path}`);
    }
    effective.set(eff, payloads.get(canonical) as PayloadRef);
    effectiveOrder.push(eff);
  }
  const dbEffective = effectiveOrder.filter(
    (p) => !p.endsWith(".format.json") && !isSealedCompanion(p),
  );
  const companionEffective = effectiveOrder.filter((p) => isSealedCompanion(p));

  // LISTA BLANCA (arreglo ATAQUE4-P5, de D-7/F-13d): solo se escriben
  // las bases del respaldo y los marcadores de formato DE esas bases.
  // Cualquier otro nombre (un .json ajeno como el staging de rotación,
  // la propia bóveda, un sidecar suelto) se rechaza aquí, en la
  // verificación previa, antes de tocar el destino: un respaldo no
  // puede plantar ficheros que la app no espera. Se juzga sobre las
  // rutas EFECTIVAS: el marcador `<efectiva>.format.json` exige su
  // base efectiva, así que un marcador que viaja en el otro ancla
  // que su base queda fuera de la lista.
  for (const eff of effectiveOrder) {
    if (eff.endsWith(".format.json")) {
      const base = eff.slice(0, -".format.json".length);
      if (!effective.has(base)) {
        throw new BackupError(`el respaldo trae el marcador ${eff} sin su base: fuera de la lista blanca`);
      }
    } else if (isSealedCompanion(eff)) {
      // Los compañeros sellados se admiten en su forma
      // exacta (cura 1, hallazgo 9): los tres nombrados,
      // literales, y los del almacén seguro con el alias
      // cobrado contra la regex del propio almacén. Un
      // `.sealed` en cualquier otra forma no se abre.
    } else if (
      eff.endsWith(".json") ||
      eff.endsWith(".sealed") ||
      eff.endsWith("-wal") ||
      eff.endsWith("-shm") ||
      eff.endsWith("-journal")
    ) {
      throw new BackupError(`el respaldo trae una entrada fuera de la lista blanca de restauración: ${eff}`);
    }
  }

  // COMPROBACIÓN PREVIA DE DESTINO (M-3): una base GESTIONADA del
  // destino que no viaja en el respaldo quedaría huérfana al restaurar:
  // la sustitución re-envuelve la custodia con la DEK del respaldo y
  // la clave de esa base dejaría de guardarla nadie, ilegible para
  // siempre y sin aviso. Se detecta AQUÍ, antes de abrir una sola
  // base, y se rechaza nombrándola una a una con su salida: la app
  // nunca la borra ni la re-cifra por su cuenta. El censo vive en
  // findRestoreOrphans (extraído en la cura 4 de la ronda 2 para
  // que el pre-vuelo de la carcasa lo corra antes de desmontar;
  // esta comprobación del núcleo no se retira: es la red bajo el
  // pre-vuelo).
  const orphans = findRestoreOrphans(dir, new Set(dbEffective), new Set(effectiveOrder));
  if (orphans.length > 0) {
    throw new BackupError(restoreOrphansMessage(orphans));
  }

  // Verificación previa: cada base abre con la clave del respaldo,
  // desde un temporal, antes de tocar el destino. El temporal es
  // un ÁRBOL por corrida bajo la base (`.restore-check-<stamp>/`
  // con la ruta efectiva dentro): los sidecars de la apertura
  // caen dentro del árbol, la limpieza es el árbol entero en un
  // finally y ningún resto queda en la base, lo acierte o lo
  // falle la verificación.
  // F6-3: lo restaurado convive con lo que sustituye hasta el final, así
  // que hace falta sitio para el respaldo entero. Se mira antes de escribir.
  assertFreeSpace(dir, backupPayloadBytes(manifest), opts.freeBytes);
  const checkRoot = path.join(dir, `.restore-check-${stamp}`);
  try {
    for (const eff of dbEffective) {
      const tmpPath = path.join(checkRoot, eff);
      mkdirSync(path.dirname(tmpPath), { recursive: true });
      (effective.get(eff) as PayloadRef).copyTo(tmpPath, `${tmpPath}.tmp`);
      try {
        const db = rawOpenEncrypted(tmpPath, restoredDek);
        try {
          verifyHandle(db);
        } finally {
          db.close();
        }
      } catch (err) {
        throw new BackupError(`la base ${eff} del respaldo no abre con su clave: ${(err as Error).message}`);
      }
    }
    // Cada compañero se desella EN MEMORIA con la DEK
    // restaurada, sin fichero (cura 1, hallazgo 9): un
    // compañero que no abre rechaza la restauración
    // entera aquí, en el pre-vuelo, antes de tocar el
    // destino — nunca tras sustituir, cuando su silencio
    // era la pérdida.
    for (const eff of companionEffective) {
      try {
        unseal(restoredDek, (effective.get(eff) as PayloadRef).read());
      } catch (err) {
        throw new BackupError(`el compañero ${eff} del respaldo no abre con su clave: ${(err as Error).message}`);
      }
    }
  } finally {
    rmSync(checkRoot, { recursive: true, force: true });
  }

  // Sustitución atómica con red de rollback. El rollback devuelve el
  // destino ENTERO: la principal Y sus sidecars (arreglo ATAQUE4-P2,
  // de D-2/F-14: el -wal del destino puede guardar la cola no
  // consolidada, y perderla era perder exactamente las filas que el
  // rollback existe para proteger), y también el blob de custodia si
  // la re-envoltura llegó a tocarlo.
  const SIDECAR_SUFFIXES = ["-wal", "-shm", "-journal"] as const;
  interface SubBackup {
    dest: string;
    bak: string | null;
    sidecars: Array<{ src: string; bak: string }>;
  }
  const backups: SubBackup[] = [];
  const hadOriginalAt = new Set(effectiveOrder.map((eff) => path.join(dir, eff)).filter((dest) => existsSync(dest)));
  const blobPath = vaultBlobPath(vaultDir);
  const prevBlobRaw = existsSync(blobPath) ? readFileSync(blobPath) : null;
  const journalPath = path.join(vaultDir, RESTORE_JOURNAL_FILE);
  const blobBakPath = `${blobPath}.pre-restore-bak`;
  let provider: KeyCustodyProvider;
  // Restos de una restauración ya comprometida cuya limpieza se cortó: si
  // se quedaran, un rollback de ESTA los tomaría por suyos.
  for (const eff of effectiveOrder) {
    for (const suffix of ["", ...SIDECAR_SUFFIXES]) {
      rmSync(`${path.join(dir, eff)}${suffix}.pre-restore-bak`, { force: true });
    }
  }
  try {
    // El diario y la copia del blob se escriben ANTES de
    // la primera sustitución (H-10): la copia primero y el
    // diario después, porque el diario es la marca de que
    // la recuperación es posible. Si el proceso muere tras
    // este punto, el arranque deshace con el diario.
    if (prevBlobRaw) {
      writeFileDurable(blobBakPath, prevBlobRaw, {
        tmpPath: `${blobBakPath}.tmp-${process.pid}`,
        mode: 0o600,
      });
    }
    const journal: RestoreJournal = {
      stamp,
      entries: effectiveOrder.map((eff) => {
        const dest = path.join(dir, eff);
        const had = existsSync(dest);
        return {
          path: eff,
          hadOriginal: had,
          sha256: had ? hashFile(dest) : null,
        };
      }),
      hadBlob: prevBlobRaw !== null,
      blobSha256: prevBlobRaw ? sha256Hex(prevBlobRaw) : null,
    };
    writeFileDurable(journalPath, Buffer.from(JSON.stringify(journal), "utf8"), {
      tmpPath: `${journalPath}.tmp-${process.pid}`,
      mode: 0o600,
    });
    for (const eff of effectiveOrder) {
      const dest = path.join(dir, eff);
      // El área de la ruta efectiva puede no existir en una base
      // recién nacida (una instalación de prueba sin store/
      // todavía): se crea antes de escribir cada destino.
      mkdirSync(path.dirname(dest), { recursive: true });
      const sub: SubBackup = { dest, bak: null, sidecars: [] };
      backups.push(sub);
      // Primero los sidecars del original a su propio respaldo: dejan
      // de estar junto a la principal antes de que esta se mueva.
      for (const suffix of SIDECAR_SUFFIXES) {
        const src = `${dest}${suffix}`;
        if (existsSync(src)) {
          const bak = `${src}.pre-restore-bak`;
          sub.sidecars.push({ src, bak });
          moveDurable(src, bak);
        }
      }
      if (existsSync(dest)) {
        const bak = `${dest}.pre-restore-bak`;
        moveDurable(dest, bak);
        sub.bak = bak;
      }
      const tmp = `${dest}.restore-tmp-${stamp}`;
      (effective.get(eff) as PayloadRef).copyTo(dest, tmp);
    }
    // Re-envoltura local VERIFICADA desenvolviendo lo recién guardado
    // (ATAQUE4-P3, de D-4): la bóveda de este PC pasa a guardar la DEK
    // restaurada con la credencial de este PC, y si la comprobación
    // falla la restauración entera se deshace. La custodia vive en
    // la bóveda (vaultDir), fuera de la base.
    provider = await selectCustodyProvider(providers);
    await writeVaultBlobVerified(vaultDir, provider, restoredDek);
  } catch (err) {
    // Rollback: fuera lo restaurado, vuelta a lo guardado (principal,
    // sidecars y blob de custodia, byte a byte).
    for (const { dest, bak, sidecars } of [...backups].reverse()) {
      // S-04: si la principal no llegó a apartarse, la que hay es la
      // original y no se toca. Y vuelve ANTES que sus sidecars: la
      // recuperación del arranque lee «queda respaldo de la principal»
      // como «los sidecars aún no han vuelto».
      if (bak !== null || !existsSync(dest) || !hadOriginalAt.has(dest)) {
        rmSync(dest, { force: true });
        for (const suffix of SIDECAR_SUFFIXES) rmSync(`${dest}${suffix}`, { force: true });
        if (bak && existsSync(bak)) moveDurable(bak, dest);
      }
      for (const { src, bak: sidecarBak } of sidecars) {
        if (existsSync(sidecarBak)) moveDurable(sidecarBak, src);
      }
    }
    if (prevBlobRaw) {
      const tmp = `${blobPath}.tmp-${process.pid}`;
      writeFileDurable(blobPath, prevBlobRaw, { tmpPath: tmp });
    } else {
      rmSync(blobPath, { force: true });
    }
    // El rollback en proceso ya deshizo todo: el diario y
    // la copia del blob sobran (H-10).
    rmSync(journalPath, { force: true });
    rmSync(blobBakPath, { force: true });
    throw new BackupError(`la restauración falló y se deshizo: ${(err as Error).message}`);
  }
  // Punto de compromiso (H-10): la restauración quedó entera, y lo que
  // lo dice es que el diario ya no está. Se borra PRIMERO: con los
  // respaldos por delante, un corte en medio de la limpieza dejaba el
  // diario apuntando a respaldos ya borrados y la app no volvía a abrir
  // («no se adivina, se detiene») con todo restaurado y sano (N-07).
  rmSync(journalPath, { force: true });
  syncDir(vaultDir);
  // Desde aquí nada puede volver falsa la restauración: un resto que no
  // se deja borrar se queda y lo recoge la siguiente.
  for (const leftover of [
    ...backups.flatMap(({ bak, sidecars }) => [...(bak ? [bak] : []), ...sidecars.map((sc) => sc.bak)]),
    blobBakPath,
  ]) {
    try {
      rmSync(leftover, { force: true });
    } catch {
      /* la restauración ya está comprometida */
    }
  }
  if (session && !session.locked) session.adoptDek(restoredDek);
  // El resultado DECLARA el nivel de custodia con el que se re-envolvió
  // (ATAQUE4-P8, de D-9/H-08): si este PC solo tiene contraseña y el
  // respaldo venía de un PC con TPM, el nivel baja y se dice. Y declara
  // si el respaldo era de la vía legada (A-3): un v1 traía su clave en
  // claro dentro del fichero, y quien restaura tiene que saberlo.
  return { restored: dbEffective, custodyLevel: provider.id, legacyCleartextKey };
}

/**
 * La recuperación del arranque de una restauración
 * cortada (H-10), en la forma de recoverPendingRotation:
 * sin diario, "none" y ni un byte tocado. Con diario, la
 * validación corre ENTERA antes de tocar nada: una
 * entrada sustituida sin su `.pre-restore-bak`, o una
 * entrada que el diario dice intacta y no casa con su
 * huella, detiene la recuperación con error nombrado y
 * el diario en su sitio (fail-closed: se prefiere una
 * casa parada y nombrada a una casa adivinada). Validado
 * todo, el rollback corre en reversa con la misma red
 * que el rollback en proceso — principal, sidecars y el
 * blob desde su copia — y el diario y la copia se borran
 * al cerrar: "recovered".
 */
export async function recoverPendingRestore(opts: {
  dir: string;
  vaultDir: string;
}): Promise<"none" | "recovered"> {
  const { dir, vaultDir } = opts;
  const journalPath = path.join(vaultDir, RESTORE_JOURNAL_FILE);
  if (!existsSync(journalPath)) return "none";
  let journal: RestoreJournal;
  try {
    journal = JSON.parse(readFileSync(journalPath, "utf8")) as RestoreJournal;
    if (!Array.isArray(journal.entries)) throw new Error("sin entradas");
  } catch (err) {
    throw new BackupError(
      `el diario de la restauración cortada no se puede leer: ${(err as Error).message}`,
    );
  }
  const blobPath = vaultBlobPath(vaultDir);
  const blobBakPath = `${blobPath}.pre-restore-bak`;
  const SIDECAR_SUFFIXES = ["-wal", "-shm", "-journal"] as const;
  interface Plan {
    dest: string;
    bak: string | null;
    substituted: boolean;
    hadOriginal: boolean;
  }
  // Validación entera antes de tocar: por entrada, o su
  // respaldo está al lado, o el fichero vigente ES el
  // original del diario, byte a byte.
  const plans: Plan[] = [];
  for (const entry of journal.entries) {
    const dest = path.join(dir, entry.path);
    const bak = `${dest}.pre-restore-bak`;
    const hasBak = existsSync(bak);
    const currentSha = existsSync(dest) ? hashFile(dest) : null;
    if (!entry.hadOriginal) {
      // Sin original: lo que haya en el destino es
      // restaurado y se borra; nada que validar.
      plans.push({ dest, bak: hasBak ? bak : null, substituted: true, hadOriginal: false });
      continue;
    }
    if (hasBak) {
      plans.push({ dest, bak, substituted: true, hadOriginal: true });
      continue;
    }
    if (currentSha === null || currentSha !== entry.sha256) {
      throw new BackupError(
        `la restauración cortada dejó ${entry.path} sustituido sin su respaldo: no se adivina, se detiene`,
      );
    }
    plans.push({ dest, bak: null, substituted: false, hadOriginal: true });
  }
  // El blob: con su copia al lado se repone de ella; sin
  // copia, el vigente tiene que ser el del diario.
  const blobBak = existsSync(blobBakPath) ? readFileSync(blobBakPath) : null;
  if (journal.hadBlob && !blobBak) {
    const currentBlob = existsSync(blobPath) ? readFileSync(blobPath) : null;
    if (!currentBlob || sha256Hex(currentBlob) !== journal.blobSha256) {
      throw new BackupError(
        "la restauración cortada dejó el blob de custodia sustituido sin su copia: no se adivina, se detiene",
      );
    }
  }
  // Rollback en reversa: fuera lo restaurado, vuelta a lo
  // guardado (principal y sidecars), y el blob desde su
  // copia si la hay.
  for (const plan of [...plans].reverse()) {
    // S-04: los sidecars se apartan ANTES que la principal, así que un
    // corte entre los dos deja la principal intacta y su -wal (las últimas
    // escrituras) en el respaldo. Aquí se saltaba por «no sustituida» y
    // esas filas se perdían: ahora los sidecars vuelven siempre.
    // La principal va primero para que otra muerte a mitad de ESTA
    // recuperación no borre un -wal que ya había vuelto.
    if (plan.substituted) {
      rmSync(plan.dest, { force: true });
      for (const suffix of SIDECAR_SUFFIXES) rmSync(`${plan.dest}${suffix}`, { force: true });
      if (plan.bak && existsSync(plan.bak)) moveDurable(plan.bak, plan.dest);
    }
    for (const suffix of SIDECAR_SUFFIXES) {
      const src = `${plan.dest}${suffix}`;
      const sidecarBak = `${src}.pre-restore-bak`;
      if (existsSync(sidecarBak)) moveDurable(sidecarBak, src);
    }
  }
  if (blobBak) {
    writeFileDurable(blobPath, blobBak, { tmpPath: `${blobPath}.tmp-${process.pid}` });
    rmSync(blobBakPath, { force: true });
  } else if (!journal.hadBlob) {
    rmSync(blobPath, { force: true });
  }
  rmSync(journalPath, { force: true });
  return "recovered";
}
