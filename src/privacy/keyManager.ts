/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * keyManager.ts — EL CONTRATO DEL ALMACÉN SEGURO DEL MÓVIL SOBRE E2
 * (alineación al móvil, cierre R3; R1 añade la clave de la base).
 *
 * En el móvil, este módulo guarda claves y ajustes privados en
 * expo-secure-store (Android Keystore) detrás de un backend inyectable
 * (`SecureBackend`). Aquí entra la parte del contrato que consumen las
 * piezas adoptadas: el backend inyectable con su doble en memoria para las
 * baterías, y `readPrivateSetting` / `writePrivateSetting` con la
 * semántica del 0.1.108, copiadas tal cual.
 *
 * Suelo: el backend real de PC es el almacén cifrado de la app
 * (`security/appStore.ts`). Cada clave es un fichero sellado con la DEK de
 * la bóveda de E2, bajo `secure-store/` del directorio de datos de la app.
 * Sin proveedor de DEK no hay backend, lo mismo que en el móvil cuando
 * falta SecureStore: leer devuelve `undefined` y escribir devuelve
 * `false`, y quien llama decide.
 *
 * Cierre R1: `getDatabaseKey` entrega la clave de la base de la app
 * (`security/databaseManager`) como Buffer, nunca como texto (CPC-1).
 * En el móvil sale de SecureStore, envuelta o no por la bóveda de
 * hardware; en PC es la DEK de la bóveda de E2 que entrega el proveedor
 * del almacén de la app. Falla cerrada: sin proveedor o sin clave
 * lanza, y nunca devuelve null en producción, como el móvil sin
 * SecureStore en producción.
 *
 * Mensajería NIDO a NIDO (A-1): entran las claves P2P del móvil
 * (identidad X25519 y firma Ed25519) con su semántica fail-closed
 * (M-2), copiadas tal cual sobre el mismo `realBackend()`. Un fallo de
 * lectura o un valor corrupto lanza `SecureStoreReadError`: nunca se
 * genera ni se sobrescribe una identidad en silencio.
 *
 * Lo demás del keyManager del móvil (bóveda de hardware, pérdida de
 * clave) no entra: la custodia de la DEK en PC es de E2 (keyVault,
 * vaultSession).
 */

import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { appStoreDek, appStoreDir, appStoreHasDekProvider, seal, unseal } from "../security/appStore.js";
import { writeFileDurable } from "../security/durableFs.js";
import i18n from "../i18n/index.js";

/** Alias de la clave privada de identidad P2P (X25519), como en el móvil. */
export const P2P_SK_ALIAS = "nido_p2p_sk";

/** Alias de la clave privada de FIRMA P2P (Ed25519), como en el móvil. */
export const P2P_SIGN_SK_ALIAS = "nido_p2p_sign_sk";
/** Semilla de la identidad poscuántica (ML-DSA-65, ver p2p/pqIdentity.ts). */
export const P2P_PQ_SEED_ALIAS = "nido_p2p_pq_seed";

/**
 * Error de lectura del almacén seguro (copia del móvil). `branch` es una
 * etiqueta de diagnóstico de la rama que lanzó; nunca lleva material de
 * claves.
 */
export class SecureStoreReadError extends Error {
  readonly alias: string;
  readonly branch: string;
  constructor(alias: string, message: string, branch = "unspecified", cause?: unknown) {
    super(message);
    this.name = "SecureStoreReadError";
    this.alias = alias;
    this.branch = branch;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

interface P2PKeyStoreStrings {
  p2pKeyReadFailed: string;
  p2pKeyCorrupt: string;
  p2pSignKeyReadFailed: string;
  p2pSignKeyCorrupt: string;
}

const EN_P2P_KEYSTORE_STRINGS: P2PKeyStoreStrings = {
  p2pKeyReadFailed:
    "NIDO could not read this device's identity key from the secure store. " +
    "Fail-closed: no new identity will be created, because that would silently " +
    "break all your pairings. Restart the app and try again.",
  p2pKeyCorrupt:
    "This device's stored identity key is damaged or has an unexpected format. " +
    "Fail-closed: NIDO will not replace it silently. Reset the identity to " +
    "create a new one (you will need to re-pair your contacts).",
  p2pSignKeyReadFailed:
    "NIDO could not read this device's message-signing key from the secure store. " +
    "Fail-closed: no new signing key will be created. Restart the app and try again.",
  p2pSignKeyCorrupt:
    "This device's stored message-signing key is damaged or has an unexpected format. " +
    "Fail-closed: NIDO will not replace it silently. Reset the identity to create a new one.",
};

function keyStoreStrings(): P2PKeyStoreStrings {
  try {
    const t = (k: keyof P2PKeyStoreStrings): string => {
      const v = i18n.t(`keyStore.${k}`);
      return v === `keyStore.${k}` ? EN_P2P_KEYSTORE_STRINGS[k] : v;
    };
    return {
      p2pKeyReadFailed: t("p2pKeyReadFailed"),
      p2pKeyCorrupt: t("p2pKeyCorrupt"),
      p2pSignKeyReadFailed: t("p2pSignKeyReadFailed"),
      p2pSignKeyCorrupt: t("p2pSignKeyCorrupt"),
    };
  } catch {
    return EN_P2P_KEYSTORE_STRINGS;
  }
}

/** Lanza un SecureStoreReadError con su rama; el log nunca lleva claves. */
function failClosed(alias: string, message: string, branch: string, cause?: unknown): never {
  console.warn(`[keyManager] fail-closed (branch=${branch}, alias=${alias})`);
  throw new SecureStoreReadError(alias, message, branch, cause);
}

export interface SecureBackend {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

let testBackend: SecureBackend | null = null;

/** Solo para tests: inyecta un backend en memoria. */
export function setTestSecureBackend(b: SecureBackend | null): void {
  testBackend = b;
}

/** Backend en memoria para tests. */
export function createMemorySecureBackend(): SecureBackend {
  const map = new Map<string, string>();
  return {
    getItemAsync: async (k: string) => (map.has(k) ? map.get(k)! : null),
    setItemAsync: async (k: string, v: string) => {
      map.set(k, v);
    },
    deleteItemAsync: async (k: string) => {
      map.delete(k);
    },
  };
}

/** Las claves del almacén son alias fijos del código: letras, dígitos y `_`. */
function itemPath(key: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(key)) throw new Error("keyManager: alias de almacén no válido.");
  return join(appStoreDir(), "secure-store", `${key}.sealed`);
}

/** El backend real de PC: ficheros sellados con la DEK de E2. */
const sealedBackend: SecureBackend = {
  async getItemAsync(key: string): Promise<string | null> {
    const p = itemPath(key);
    if (!existsSync(p)) return null;
    return unseal(await appStoreDek(), readFileSync(p)).toString("utf8");
  },
  async setItemAsync(key: string, value: string): Promise<void> {
    const p = itemPath(key);
    const dek = await appStoreDek();
    mkdirSync(join(appStoreDir(), "secure-store"), { recursive: true });
    // Durable, nunca directo (cura de la cola de PC, espejo
    // del #473 del móvil): un corte a mitad dejaba el fichero
    // sellado a medias y el desellado de la siguiente lectura
    // fallaba — la clave se leía como ausente y el ajuste
    // privado guardado se perdía en silencio.
    writeFileDurable(p, seal(dek, Buffer.from(value, "utf8")));
  },
  async deleteItemAsync(key: string): Promise<void> {
    rmSync(itemPath(key), { force: true });
  },
};

function realBackend(): SecureBackend | null {
  if (testBackend) return testBackend;
  return appStoreHasDekProvider() ? sealedBackend : null;
}

export async function readPrivateSetting(key: string): Promise<string | null | undefined> {
  if (!key.startsWith("nido_private_")) throw new Error("keyManager: clave privada no permitida.");
  const backend = realBackend();
  if (!backend) return undefined;
  try {
    return await backend.getItemAsync(key);
  } catch {
    return undefined;
  }
}

/** true si quedó guardado en SecureStore; false si no se pudo (quien llama decide). */
export async function writePrivateSetting(key: string, value: string | null): Promise<boolean> {
  if (!key.startsWith("nido_private_")) throw new Error("keyManager: clave privada no permitida.");
  const backend = realBackend();
  if (!backend) return false;
  try {
    if (value === null) await backend.deleteItemAsync(key);
    else await backend.setItemAsync(key, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * La clave de la base de la app como Buffer (32 bytes): una COPIA de la
 * DEK del proveedor. Quien la recibe es dueño de la copia y puede
 * ponerla a ceros al terminar; la DEK de la sesión (la del proveedor)
 * no se toca desde aquí. Fail-closed: si no hay DEK, lanza
 * (`AppStoreLockedError`) y la base no se abre.
 *
 * CPC-1: la forma anterior degradaba la DEK a una cadena hex inmutable
 * que nadie podía borrar, para que el único consumidor la volviera a
 * convertir a Buffer al instante. El proveedor ya entrega Buffer y el
 * motor ya lo acepta (cierre B-5): el texto no compraba nada.
 */
export async function getDatabaseKey(): Promise<Buffer> {
  return Buffer.from(await appStoreDek());
}


/** Guarda la clave privada de identidad P2P en el almacén seguro. */
export async function storeP2PPrivateKey(skHex: string): Promise<void> {
  const backend = realBackend();
  if (!backend) throw new Error("keyManager: SecureStore no disponible.");
  if (!/^[0-9a-f]{64}$/i.test(skHex)) throw new Error("keyManager: sk inválida.");
  await backend.setItemAsync(P2P_SK_ALIAS, skHex.toLowerCase());
}

/**
 * Lee la clave privada P2P (null si no existe). M-2: un fallo de lectura
 * o un valor corrupto lanza, nunca devuelve null, para no generar una
 * identidad nueva que rompa los emparejamientos en silencio.
 */
export async function loadP2PPrivateKey(): Promise<string | null> {
  const backend = realBackend();
  if (!backend) return null;
  let v: string | null;
  try {
    v = await backend.getItemAsync(P2P_SK_ALIAS);
  } catch (e) {
    failClosed(P2P_SK_ALIAS, keyStoreStrings().p2pKeyReadFailed, "p2p/read-throw", e);
  }
  if (v !== null && !/^[0-9a-f]{64}$/i.test(v)) {
    failClosed(P2P_SK_ALIAS, keyStoreStrings().p2pKeyCorrupt, "p2p/read-corrupt");
  }
  return v ? v.toLowerCase() : null;
}

/** Borra la clave privada P2P (p. ej. al restablecer la identidad). */
export async function deleteP2PPrivateKey(): Promise<void> {
  const backend = realBackend();
  if (!backend) return;
  await backend.deleteItemAsync(P2P_SK_ALIAS).catch(() => {});
}

/** Guarda la clave privada de FIRMA P2P (Ed25519), distinta de la de cifrado. */
export async function storeP2PSigningKey(skHex: string): Promise<void> {
  const backend = realBackend();
  if (!backend) throw new Error("keyManager: SecureStore no disponible.");
  if (!/^[0-9a-f]{64}$/i.test(skHex)) throw new Error("keyManager: sk de firma inválida.");
  await backend.setItemAsync(P2P_SIGN_SK_ALIAS, skHex.toLowerCase());
}

/** Lee la clave privada de firma P2P (null si no existe); M-2 como la de identidad. */
export async function loadP2PSigningKey(): Promise<string | null> {
  const backend = realBackend();
  if (!backend) return null;
  let v: string | null;
  try {
    v = await backend.getItemAsync(P2P_SIGN_SK_ALIAS);
  } catch (e) {
    failClosed(P2P_SIGN_SK_ALIAS, keyStoreStrings().p2pSignKeyReadFailed, "p2p-sign/read-throw", e);
  }
  if (v !== null && !/^[0-9a-f]{64}$/i.test(v)) {
    failClosed(P2P_SIGN_SK_ALIAS, keyStoreStrings().p2pSignKeyCorrupt, "p2p-sign/read-corrupt");
  }
  return v ? v.toLowerCase() : null;
}

/** Borra la clave privada de firma P2P. */
export async function deleteP2PSigningKey(): Promise<void> {
  const backend = realBackend();
  if (!backend) return;
  await backend.deleteItemAsync(P2P_SIGN_SK_ALIAS).catch(() => {});
}

/** Guarda la semilla de la identidad poscuántica en el almacén seguro. */
export async function storeP2PPqSeed(seedHex: string): Promise<void> {
  const backend = realBackend();
  if (!backend) throw new Error("keyManager: SecureStore no disponible.");
  if (!/^[0-9a-f]{64}$/i.test(seedHex)) throw new Error("keyManager: semilla poscuántica inválida.");
  await backend.setItemAsync(P2P_PQ_SEED_ALIAS, seedHex.toLowerCase());
}

/** Lee la semilla poscuántica (null si no existe). Falla cerrado como loadP2PSigningKey. */
export async function loadP2PPqSeed(): Promise<string | null> {
  const backend = realBackend();
  if (!backend) return null;
  let v: string | null;
  try {
    v = await backend.getItemAsync(P2P_PQ_SEED_ALIAS);
  } catch (e) {
    failClosed(P2P_PQ_SEED_ALIAS, keyStoreStrings().p2pSignKeyReadFailed, "p2p-pq/read-throw", e);
  }
  if (v !== null && !/^[0-9a-f]{64}$/i.test(v)) {
    failClosed(P2P_PQ_SEED_ALIAS, keyStoreStrings().p2pSignKeyCorrupt, "p2p-pq/read-corrupt");
  }
  return v ? v.toLowerCase() : null;
}

/** Borra la semilla poscuántica. */
export async function deleteP2PPqSeed(): Promise<void> {
  const backend = realBackend();
  if (!backend) return;
  // silencio-justificado: borrar lo que no existe no es un fallo.
  await backend.deleteItemAsync(P2P_PQ_SEED_ALIAS).catch(() => {}); // silencio-justificado: ver arriba
}
