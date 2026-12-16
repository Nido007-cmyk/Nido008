/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * vaultWipe.ts — Superficies de bóveda (PAQ-2): la
 * primitiva extendida de borrado total. La que había,
 * `wipeDatabase` (databaseManager.ts), borra UN fichero
 * (nido_memory.db) y su delegado no tenía llamante: un
 * botón «borrar todo» apuntado a ella vendería un
 * borrado que deja intactas las conversaciones selladas
 * y la bóveda. Esta primitiva borra el estado ENTERO de
 * NIDO en esta computadora, con la forma del móvil
 * (`appReset.ts`, la verdad base): censo canónico único,
 * marcador durable escrito ANTES de la primera
 * operación destructiva (si el proceso muere a mitad,
 * el próximo arranque lo detecta y completa el borrado
 * antes de enseñar nada: fail-closed), triturado
 * criptográfico primero y verificación al final que
 * nombra lo que quede, sin callar nada.
 *
 * El censo (los 10 puntos de §1 de
 * PREP-SUPERFICIES-BOVEDA, rutas relativas a la base de
 * userData): el blob de custodia y el staging de
 * rotación en vault/; store/ entero (la memoria con sus
 * sidecars y restos, el índice de búsqueda, las
 * conversaciones selladas con sus cuarentenas y los
 * paquetes añadidos); knowledge/ (la base de
 * conocimiento); nido-prefs.json; el estado de la
 * ventana y su temporal (window-state.json y
 * window-state.json.tmp, en la base: la cura de
 * escritura atómica lo escribe por renombrado con un
 * temporal de nombre fijo, y ese nombre entra en el
 * censo como hizo el móvil con los suyos en su
 * appReset); models/ y assets/
 * (descargas: no son datos personales, pero la letra de
 * la superficie los nombra parte del borrado y se
 * vuelven a descargar); export-tmp/ y paste-tmp/
 * (temporales con material de la persona EN CLARO).
 * Fuera del censo, declarado: las cachés propias de
 * Electron no son estado de NIDO y el renderizador no
 * usa localStorage (0 usos en app/src), así que este
 * censo SÍ es el estado entero de la app.
 *
 * El orden del censo ES la semántica: el blob de
 * custodia va primero porque borrarlo es el triturado
 * criptográfico — sin él, todo lo cifrado que pudiera
 * sobrevivir a un borrado a medias es irrecuperable
 * aunque el fichero quede en disco.
 *
 * La costura de prueba (el removedor inyectado) es la
 * forma del sabotaje de deleteAsync en la batería del
 * móvil: la primitiva corre entera (marcador, orden,
 * verificación) y solo la hoja que borra puede fingir
 * un fallo donde una batería lo pide. En producción
 * nadie la inyecta: el removedor es rmSync recursivo.
 */
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { writeFileDurable } from "./durableFs.js";

/** El marcador durable de un borrado en curso, en la base de userData. */
export const WIPE_MARKER = ".nido-wipe-in-progress";

/**
 * La lista canónica y única del estado entero, en su
 * orden de borrado: el blob de custodia primero
 * (triturado), el resto de la bóveda detrás, y cada
 * área por su nombre. Cada nombre del censo de §1 está
 * aquí por su nombre o por su directorio.
 */
export const WIPE_CENSUS: readonly string[] = [
  "vault/nido-keyvault.json",
  "vault/nido-rotation-staging.json",
  "vault",
  "store",
  "knowledge",
  "nido-prefs.json",
  "window-state.json",
  "window-state.json.tmp",
  "models",
  "assets",
  "export-tmp",
  "paste-tmp",
  // Auditoría 2026-12-15 (PS10): la agenda cifrada de avisos y el
  // registro de la mesa M-02 también viven en la base de userData.
  "notice-agenda.bin",
  "m02-registro.jsonl",
];

/** La hoja que borra un punto del censo (fichero o directorio entero). */
export type WipeRemover = (absPath: string) => void;

const defaultRemove: WipeRemover = (abs) => {
  rmSync(abs, { recursive: true, force: true });
};

/** ¿Quedó un borrado a mitad? El arranque lo pregunta antes de enseñar nada. */
export function wipeInterrupted(baseDir: string): boolean {
  return existsSync(path.join(baseDir, WIPE_MARKER));
}

/**
 * Los ganchos del borrado (#116, cola de adopciones de la casa:
 * «borrar todo olvida también lo no ejecutado»). El estado del censo vive en disco; el
 * pendiente del enrutador vive en memoria del proceso y
 * ningún fichero lo alcanza: el llamador lo olvida por
 * este gancho, inyectado porque el sentido de
 * dependencias manda (esta capa, la de seguridad, no
 * importa la del agente).
 */
export interface WipeHooks {
  /** Olvida el estado en memoria que el borrado arrastra (lo pendiente del enrutador). */
  forgetInMemoryState?: () => void;
}

/**
 * Borra el estado entero bajo la base dada y devuelve
 * los nombres del censo que NO se pudieron borrar
 * (vacío = limpio). El marcador se escribe antes de la
 * primera operación destructiva y solo se retira tras
 * verificar que no queda nada: si la lista no sale
 * vacía, el marcador permanece puesto y el próximo
 * arranque (o la siguiente llamada) completa el
 * borrado. Lo que no está en el censo no se toca.
 */
export function wipeAllState(baseDir: string, remove: WipeRemover = defaultRemove, hooks?: WipeHooks): string[] {
  // El olvido en memoria va primero y no puede tumbar el
  // borrado: si el gancho fallara, el censo se borra
  // igual (la forma del sumidero del registro de
  // acciones: guardar nunca rompe lo registrado).
  try {
    hooks?.forgetInMemoryState?.();
  } catch {
    /* el borrado manda: el olvido es su compañero, no su condición */
  }
  if (!existsSync(baseDir)) return [];
  writeFileDurable(path.join(baseDir, WIPE_MARKER), new Date().toISOString());
  for (const entry of WIPE_CENSUS) {
    const abs = path.join(baseDir, entry);
    if (!existsSync(abs)) continue;
    try {
      remove(abs);
    } catch {
      /* la verificación de abajo lo nombra: aquí no se calla ni se finge */
    }
  }
  const leftovers = WIPE_CENSUS.filter((entry) => existsSync(path.join(baseDir, entry)));
  if (leftovers.length === 0) {
    rmSync(path.join(baseDir, WIPE_MARKER), { force: true });
  }
  return leftovers;
}
