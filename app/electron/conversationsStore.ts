/**
 * ESC-P1 · El almacén particionado del historial: una
 * parte sellada por conversación y un índice sellado con
 * el censo, en `store/conversations/`, junto al monolito
 * de siempre (`store/conversations.sealed`), que es la
 * forma vieja y el donante de la migración.
 *
 * Este módulo es solo disco y sello: conoce la gramática
 * de los nombres, el formato del índice y las escrituras
 * durables; no conoce la lista en memoria ni la
 * validación CM-1, que viven en services.ts (la carga y
 * el guardado dirigido mandan allí; aquí manda la forma).
 *
 * Quién manda, por pregunta (PREP-ESCP1 §2.2): el
 * contenido de una conversación, en su parte; la
 * existencia y el orden, en el índice; y el índice es
 * censo reconstruible por las partes (§3.5), nunca una
 * segunda verdad.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { seal, unseal } from "../../src/security/appStore.js";
import { renameDurable, syncDir, writeFileDurable } from "../../src/security/durableFs.js";

export const CONVERSATIONS_DIR_NAME = "conversations";
export const CONVERSATIONS_INDEX_FILE = "index.sealed";
export const CONVERSATIONS_MONOLITH_FILE = "conversations.sealed";
export const CONVERSATIONS_INDEX_FORMAT = 1;

export interface ConversationsIndexPart {
  id: string;
  file: string;
  updatedAt: string;
  turns: number;
}

export interface ConversationsIndex {
  format: typeof CONVERSATIONS_INDEX_FORMAT;
  parts: ConversationsIndexPart[];
  gone: string[];
}

/** El censo mínimo que una parte declara de sí misma. */
export interface PartitionConversation {
  id: string;
  updatedAt: string;
  turns: readonly unknown[];
}

export function conversationsDir(storeDir: string): string {
  return path.join(storeDir, CONVERSATIONS_DIR_NAME);
}

export function monolithPath(storeDir: string): string {
  return path.join(storeDir, CONVERSATIONS_MONOLITH_FILE);
}

export function indexPath(storeDir: string): string {
  return path.join(conversationsDir(storeDir), CONVERSATIONS_INDEX_FILE);
}

/**
 * El nombre de la parte de una conversación: el sha256
 * hex de su id. El id lo elige la superficie y nunca se
 * convierte en ruta en claro (§2.1); el hex cumple además
 * la gramática de segmento del respaldo sin excepciones.
 */
export function partFileFor(id: string): string {
  return `${createHash("sha256").update(id, "utf8").digest("hex")}.sealed`;
}

const PART_FILE_RE = /^[0-9a-f]{64}\.sealed$/;

/** ¿Es este nombre de fichero una parte o el índice, por su gramática? */
export function isPartitionFileName(name: string): boolean {
  return name === CONVERSATIONS_INDEX_FILE || PART_FILE_RE.test(name);
}

/** La foto del almacén en disco: qué forma hay, sin abrir nada. */
export function censusStore(storeDir: string): {
  monolith: boolean;
  index: boolean;
  partFiles: string[];
} {
  const dir = conversationsDir(storeDir);
  let partFiles: string[] = [];
  let index = false;
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (name === CONVERSATIONS_INDEX_FILE) index = true;
      else if (PART_FILE_RE.test(name)) partFiles.push(name);
    }
    partFiles.sort();
  }
  return { monolith: existsSync(monolithPath(storeDir)), index, partFiles };
}

/** Sella un JSON con la DEK de la sesión, en el formato NSF1 de siempre. */
export function sealJson(dek: Buffer, value: unknown): Buffer {
  return seal(dek, Buffer.from(JSON.stringify(value), "utf8"));
}

/** Desella y parsea un JSON sellado. Lanza si no abre o no parsea. */
export function unsealJson(dek: Buffer, raw: Buffer): unknown {
  return JSON.parse(unseal(dek, raw).toString("utf8"));
}

export function writePart(storeDir: string, dek: Buffer, conv: PartitionConversation): void {
  writeFileDurable(path.join(conversationsDir(storeDir), partFileFor(conv.id)), sealJson(dek, conv));
}

export function writeIndex(storeDir: string, dek: Buffer, index: ConversationsIndex): void {
  writeFileDurable(indexPath(storeDir), sealJson(dek, index));
}

/** El censo de una lista, en su orden: la entrada del índice por conversación. */
export function censusOf(list: readonly PartitionConversation[]): ConversationsIndexPart[] {
  return list.map((c) => ({
    id: c.id,
    file: partFileFor(c.id),
    updatedAt: c.updatedAt,
    turns: c.turns.length,
  }));
}

export function emptyIndex(): ConversationsIndex {
  return { format: CONVERSATIONS_INDEX_FORMAT, parts: [], gone: [] };
}

/** ¿Tiene este valor la forma del índice de la partición? */
export function asIndex(value: unknown): ConversationsIndex | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { format?: unknown; parts?: unknown; gone?: unknown };
  if (v.format !== CONVERSATIONS_INDEX_FORMAT || !Array.isArray(v.parts) || !Array.isArray(v.gone)) {
    return null;
  }
  for (const p of v.parts) {
    if (!p || typeof p !== "object") return null;
    const part = p as { id?: unknown; file?: unknown; updatedAt?: unknown; turns?: unknown };
    if (
      typeof part.id !== "string" ||
      typeof part.file !== "string" ||
      !PART_FILE_RE.test(part.file) ||
      typeof part.updatedAt !== "string" ||
      typeof part.turns !== "number"
    ) {
      return null;
    }
  }
  if (!v.gone.every((g) => typeof g === "string")) return null;
  return v as ConversationsIndex;
}

/** ¿Tiene este valor la forma mínima de una parte (su id y su censo)? */
export function asPartitionConversation(value: unknown): PartitionConversation | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { id?: unknown; updatedAt?: unknown; turns?: unknown };
  if (typeof v.id !== "string" || typeof v.updatedAt !== "string" || !Array.isArray(v.turns)) {
    return null;
  }
  return v as PartitionConversation;
}

/** Pone un fichero del almacén en cuarentena con su nombre fechado, como el monolito de hoy. */
export function quarantineFile(absPath: string): void {
  renameDurable(absPath, `${absPath}.corrupt-${Date.now()}`);
}

/** Borra un fichero del almacén y sincroniza su directorio (la clase M de durableFs). */
export function deleteStoreFile(absPath: string): void {
  rmSync(absPath, { force: true });
  syncDir(path.dirname(absPath));
}
