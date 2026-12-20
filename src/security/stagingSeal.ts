/**
 * stagingSeal.ts — el sello de staging de la rotación (E2, paso 4).
 *
 * Espejo de la llave de staging del móvil: antes de tocar ninguna base,
 * la rotación escribe en disco el estado que permite recuperarla tras
 * un corte (DEK vieja, DEK nueva, bases afectadas), sellado con una
 * clave aleatoria de un solo uso envuelta por el proveedor de custodia
 * activo (los proveedores llevan su credencial en la construcción, como
 * en keyVault.ts). Sin desenvolver esa clave no hay staging legible: el
 * fichero en crudo no contiene ninguna DEK en ninguna forma (eso caza
 * R-2).
 *
 * El fichero vive junto a la bóveda: `nido-rotation-staging.json`.
 *
 * Formato 2 (CPC-1): el contenido sellado ya no es el JSON del payload
 * con las dos DEK en hex (cadenas inmutables que nadie puede poner a
 * ceros, vivas en la memoria del proceso durante la rotación). Ahora es
 * un encuadre binario: cabecera JSON pequeña SIN claves (fecha y rutas,
 * con su longitud en 4 bytes) seguida de los 32 bytes en crudo de la
 * DEK vieja y los 32 de la nueva. El sobre no cambia: la misma clave de
 * staging aleatoria envuelta por la custodia y el mismo AES-256-GCM.
 * El lector acepta también el formato 1 (ver la región de
 * compatibilidad al final): una rotación cortada al actualizar la app
 * debe seguir siendo rescatable.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { writeFileDurable } from "./durableFs.js";
import {
  type KeyCustodyProvider,
  type WrappedBlob,
  selectCustodyProvider,
} from "./keyVault.js";

export const ROTATION_STAGING_FILE = "nido-rotation-staging.json";
const STAGING_FORMAT = "nido-pc-rotation-staging";
const DEK_BYTES = 32;

export class StagingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StagingError";
  }
}

export interface RotationStagingPayload {
  createdAt: string;
  /** La DEK vieja en crudo (32 bytes). CPC-1: nunca como texto. */
  oldDek: Buffer;
  /** La DEK nueva en crudo (32 bytes). */
  newDek: Buffer;
  /** Rutas absolutas de las bases afectadas por la rotación. */
  dbPaths: string[];
  /**
   * Rutas absolutas de los ficheros sellados a resellar con
   * la rotación (ESC-P1 §4: las partes y el índice del
   * historial). Opcional al sellar (un llamador anterior a
   * la partición no registra ninguno) y siempre presente
   * al leer: el parser lo normaliza a lista, vacía si el
   * staging se selló sin él.
   */
  sealedFiles?: string[];
}

interface StagingFileV2 {
  format: typeof STAGING_FORMAT;
  version: 2;
  createdAt: string;
  wrappedStagingKey: WrappedBlob;
  /** base64(nonce ‖ cifrado ‖ etiqueta GCM) del encuadre binario v2. */
  sealed: string;
}

/** El sobre tal como se lee de disco, antes de validar: versión 1 o 2. */
interface StagingFileEnvelope {
  format: string;
  version: number;
  createdAt: string;
  wrappedStagingKey: WrappedBlob;
  sealed: string;
}

export function rotationStagingPath(dir: string): string {
  return path.join(dir, ROTATION_STAGING_FILE);
}

function writeFileAtomic(filePath: string, data: string): void {
  const tmp = `${filePath}.tmp-${randomBytes(4).toString("hex")}`;
  writeFileDurable(filePath, data, { tmpPath: tmp, mode: 0o600 });
}

/**
 * Encuadra el payload en su forma binaria v2: [longitud de la cabecera
 * en 4 bytes BE][cabecera JSON sin claves][DEK vieja en crudo][DEK
 * nueva en crudo]. Las DEK del llamador no se tocan: el encuadre es una
 * copia (`Buffer.concat`) y su dueño es esta pieza.
 */
function frameStagingPlainV2(payload: RotationStagingPayload): Buffer {
  if (payload.oldDek.length !== DEK_BYTES || payload.newDek.length !== DEK_BYTES) {
    throw new StagingError("las DEK del staging deben ser de 32 bytes (fail-closed)");
  }
  const header = Buffer.from(
    JSON.stringify({
      createdAt: payload.createdAt,
      dbPaths: payload.dbPaths,
      sealedFiles: payload.sealedFiles ?? [],
    }),
    "utf8",
  );
  const len = Buffer.alloc(4);
  len.writeUInt32BE(header.length, 0);
  return Buffer.concat([len, header, payload.oldDek, payload.newDek]);
}

/** Deshace el encuadre v2. Devuelve COPIAS de las DEK: su dueño es el llamador. */
function parseStagingPlainV2(plain: Buffer): RotationStagingPayload {
  if (plain.length < 4) {
    throw new StagingError("el payload de staging no tiene la forma esperada (fail-closed)");
  }
  const headerLen = plain.readUInt32BE(0);
  const headerEnd = 4 + headerLen;
  if (headerLen === 0 || plain.length !== headerEnd + DEK_BYTES * 2) {
    throw new StagingError("el payload de staging no tiene la forma esperada (fail-closed)");
  }
  let header: { createdAt?: unknown; dbPaths?: unknown; sealedFiles?: unknown };
  try {
    header = JSON.parse(plain.toString("utf8", 4, headerEnd)) as {
      createdAt?: unknown;
      dbPaths?: unknown;
      sealedFiles?: unknown;
    };
  } catch {
    throw new StagingError("el payload de staging no tiene la forma esperada (fail-closed)");
  }
  if (
    typeof header.createdAt !== "string" ||
    !Array.isArray(header.dbPaths) ||
    !header.dbPaths.every((p) => typeof p === "string") ||
    (header.sealedFiles !== undefined &&
      (!Array.isArray(header.sealedFiles) || !header.sealedFiles.every((p) => typeof p === "string")))
  ) {
    throw new StagingError("el payload de staging no tiene la forma esperada (fail-closed)");
  }
  return {
    createdAt: header.createdAt,
    oldDek: Buffer.from(plain.subarray(headerEnd, headerEnd + DEK_BYTES)),
    newDek: Buffer.from(plain.subarray(headerEnd + DEK_BYTES, headerEnd + DEK_BYTES * 2)),
    dbPaths: header.dbPaths as string[],
    // Un staging sellado antes de ESC-P1 no registra
    // ficheros: la lista nace vacía, nunca ausente.
    sealedFiles: (header.sealedFiles as string[] | undefined) ?? [],
  };
}

/** Sella el estado de la rotación ANTES de tocar ninguna base. */
export async function sealRotationStaging(
  dir: string,
  payload: RotationStagingPayload,
  providers: readonly KeyCustodyProvider[],
): Promise<void> {
  const provider = await selectCustodyProvider(providers);
  const stagingKey = randomBytes(32);
  try {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", stagingKey, nonce);
    const plain = frameStagingPlainV2(payload);
    try {
      const sealed = Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
      const file: StagingFileV2 = {
        format: STAGING_FORMAT,
        version: 2,
        createdAt: payload.createdAt,
        wrappedStagingKey: await provider.wrap(stagingKey),
        sealed: sealed.toString("base64"),
      };
      writeFileAtomic(rotationStagingPath(dir), JSON.stringify(file));
    } finally {
      plain.fill(0);
    }
  } finally {
    stagingKey.fill(0);
  }
}

/**
 * Lee el staging sellado. Devuelve null si no hay ninguno. Lanza
 * StagingError si el fichero está manipulado o la credencial que lleva
 * el proveedor no desenvuelve la clave de staging: fail-closed, sin
 * payload parcial. Acepta el formato 2 (el vigente) y el 1 (el que
 * sellaba la versión anterior; ver la región de compatibilidad).
 */
export async function readRotationStaging(
  dir: string,
  providers: readonly KeyCustodyProvider[],
): Promise<RotationStagingPayload | null> {
  const filePath = rotationStagingPath(dir);
  if (!existsSync(filePath)) return null;
  let file: StagingFileEnvelope;
  try {
    file = JSON.parse(readFileSync(filePath, "utf8")) as StagingFileEnvelope;
  } catch {
    throw new StagingError("el fichero de staging de rotación está corrupto (no es JSON)");
  }
  if (
    file.format !== STAGING_FORMAT ||
    (file.version !== 1 && file.version !== 2) ||
    typeof file.sealed !== "string" ||
    !file.wrappedStagingKey
  ) {
    throw new StagingError("el fichero de staging de rotación no tiene la forma esperada (fail-closed)");
  }
  const provider = providers.find((p) => p.id === file.wrappedStagingKey.provider);
  if (!provider) {
    throw new StagingError(`el staging se selló con el proveedor «${file.wrappedStagingKey.provider}», que no está disponible`);
  }
  let stagingKey: Buffer;
  try {
    stagingKey = await provider.unwrap(file.wrappedStagingKey);
  } catch (err) {
    throw new StagingError(`la clave de staging no desenvuelve: ${(err as Error).message}`);
  }
  try {
    const raw = Buffer.from(file.sealed, "base64");
    const nonce = raw.subarray(0, 12);
    const tag = raw.subarray(raw.length - 16);
    const body = raw.subarray(12, raw.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", stagingKey, nonce);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(body), decipher.final()]);
    try {
      return file.version === 2 ? parseStagingPlainV2(plain) : parseStagingPlainV1(plain);
    } finally {
      plain.fill(0);
    }
  } catch (err) {
    if (err instanceof StagingError) throw err;
    throw new StagingError("el staging no abre: manipulado o clave equivocada (fail-closed)");
  } finally {
    stagingKey.fill(0);
  }
}

export function clearRotationStaging(dir: string): void {
  rmSync(rotationStagingPath(dir), { force: true });
}

export function hasRotationStaging(dir: string): boolean {
  return existsSync(rotationStagingPath(dir));
}

// ── CPC-1 · COMPATIBILIDAD v1 ──────────────────────────────────────
// Asiento: el formato 1 sellaba el payload como JSON con las dos DEK
// en hex. Esa forma ya no la escribe ningún camino (el escritor solo
// escribe v2), pero un staging v1 puede estar en disco en el momento
// exacto de actualizar la app, y es justo el fichero que existe para
// rescatar una rotación cortada: romper su lectura dejaría esa
// rotación sin recuperación. Por eso esta rama lectora conserva la
// forma hex, confinada a esta región: la cadena nace de un fichero
// que la versión anterior ya selló, se convierte a Buffer en el punto
// de uso y no la retiene nadie. Es el único sitio de producción donde
// una DEK-hex sigue existiendo como cadena, con esta causa asentada.
interface LegacyStagingPayloadV1 {
  createdAt: string;
  oldDekHex: string;
  newDekHex: string;
  dbPaths: string[];
}

function parseStagingPlainV1(plain: Buffer): RotationStagingPayload {
  const payload = JSON.parse(plain.toString("utf8")) as LegacyStagingPayloadV1;
  if (
    typeof payload.createdAt !== "string" ||
    typeof payload.oldDekHex !== "string" ||
    typeof payload.newDekHex !== "string" ||
    !Array.isArray(payload.dbPaths)
  ) {
    throw new StagingError("el payload de staging no tiene la forma esperada (fail-closed)");
  }
  const oldDek = Buffer.from(payload.oldDekHex, "hex");
  const newDek = Buffer.from(payload.newDekHex, "hex");
  if (oldDek.length !== DEK_BYTES || newDek.length !== DEK_BYTES) {
    throw new StagingError("el payload de staging no tiene la forma esperada (fail-closed)");
  }
  return { createdAt: payload.createdAt, oldDek, newDek, dbPaths: payload.dbPaths, sealedFiles: [] };
}
// ── FIN CPC-1 · COMPATIBILIDAD v1 ──────────────────────────────────
