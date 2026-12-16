/**
 * savePathGrant.ts — auditoría 2026-12-15 (PS3).
 *
 * Los canales que escriben un fichero fuera de la app (exportar
 * una conversación, la agenda, el respaldo o la memoria) recibían
 * la ruta del renderizador tal cual: una página comprometida podía
 * escribir donde quisiera. Ahora la ruta solo vale si la eligió la
 * persona en el diálogo de guardar del proceso principal, y vale
 * una sola vez.
 */
import path from "node:path";

const granted = new Set<string>();

/** El diálogo de guardar del principal concede la ruta elegida. */
export function grantSavePath(chosen: string): void {
  granted.add(path.resolve(chosen));
}

/** Consume la concesión: true solo para una ruta del diálogo, una vez. */
export function takeSavePath(candidate: unknown): boolean {
  if (typeof candidate !== "string" || candidate.length === 0) return false;
  return granted.delete(path.resolve(candidate));
}

/** Al bloquear la bóveda se olvidan las concesiones sin usar. */
export function clearSavePaths(): void {
  granted.clear();
}
