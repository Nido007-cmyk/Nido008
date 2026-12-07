/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * memoryExportCaller.ts — CPC-3: el llamante que adopta la memoria
 * portable (`nido-memory` v1, memoryExport.ts) y la pone al alcance
 * de la persona en Ajustes, en la sesión de la bóveda. Es una
 * adopción por nombre, sin lógica nueva, en la forma de
 * backupCaller.ts: cada función llama a la pieza con los argumentos
 * de la superficie y devuelve lo que la pieza devuelve.
 *
 * La identidad de una exportación (AGE-SECRET-KEY-1…) viaja al
 * render SOLO en la respuesta del gesto de exportar, para enseñarla
 * una vez; no se guarda en ningún sitio, como la pieza manda.
 *
 * Importar descifra dos veces a propósito: la vista previa
 * (descifrar, validar entero, enseñar conteos, sin fusionar nada) y
 * el gesto confirmado vuelven a descifrar y validar el fichero
 * entero antes de fusionar, porque entre la previa y el gesto el
 * fichero podría haber cambiado; la fusión solo consume lo
 * revalidado en el mismo gesto.
 */
import { readFileSync, statSync } from "node:fs";
import { writeFileDurable } from "./durableFs.js";
import { MAX_IMPORT_BYTES } from "./memoryExport.pure.js";
import {
  decryptMemoryFile,
  exportMemoryEncrypted,
  importMemory,
  MemoryImportError,
  type MemoryImportCounts,
} from "./memoryExport.js";
import { memoryExportCounts, type MemoryExportV1 } from "./memoryExport.pure.js";

/** El tope de lectura del fichero cifrado, el mismo que la pieza aplica. */
const MAX_ENCRYPTED_BYTES = MAX_IMPORT_BYTES + 1024 * 1024;

/**
 * Lee un fichero de importación con su tope ANTES de descifrar: un
 * fichero mayor ni se lee entero en memoria. Un fichero que no se
 * puede leer o medir se anuncia con la razón `read-failed` del canal.
 */
function readImportFile(srcPath: string): Uint8Array {
  const size = statSync(srcPath).size;
  if (size > MAX_ENCRYPTED_BYTES) throw new MemoryImportError("too-large");
  return new Uint8Array(readFileSync(srcPath));
}

/**
 * Exportar la memoria portable: la colecta, la cifra con la clave
 * nueva de esta exportación y escribe el .age con la escritura
 * durable del árbol. Devuelve el nombre, los conteos y la identidad
 * que hay que enseñar una vez.
 */
export async function exportPortableMemory(opts: { destPath: string }): Promise<{
  fileName: string;
  counts: ReturnType<typeof memoryExportCounts>;
  identity: string;
}> {
  const out = await exportMemoryEncrypted();
  writeFileDurable(opts.destPath, Buffer.from(out.file), { mode: 0o600 });
  const base = opts.destPath.split(/[\\/]/).pop();
  return { fileName: base && base.length > 0 ? base : opts.destPath, counts: out.counts, identity: out.identity };
}

/**
 * La vista previa de una importación: lee, descifra y valida el
 * fichero entero y devuelve sus conteos y su cabecera, SIN fusionar
 * nada. Los errores salen con el código tipado de la pieza
 * (MemoryImportError), que el canal traduce a su razón.
 */
export function previewPortableMemoryImport(opts: { srcPath: string; keyText: string }): {
  counts: ReturnType<typeof memoryExportCounts>;
  exportedAt: string;
  appVersion: string;
} {
  const m: MemoryExportV1 = decryptMemoryFile(readImportFile(opts.srcPath), opts.keyText);
  return { counts: memoryExportCounts(m), exportedAt: m.exportedAt, appVersion: m.appVersion };
}

/**
 * Importar de verdad: vuelve a leer, descifrar y validar el fichero
 * entero (ver la cabecera) y lo fusiona en la memoria de este equipo.
 * La fusión nunca borra ni sustituye: es la de la pieza.
 */
export async function importPortableMemory(opts: {
  srcPath: string;
  keyText: string;
}): Promise<MemoryImportCounts> {
  const m: MemoryExportV1 = decryptMemoryFile(readImportFile(opts.srcPath), opts.keyText);
  return importMemory(m);
}
