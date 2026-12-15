/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Las tareas de fondo del proceso principal (auditoría 2026-12-15,
 * PF4). index.ts trata un rechazo sin atender como error fatal:
 * enseña el diálogo y cierra la app. Varias tareas que se lanzan sin
 * esperar (avisar del bloqueo, abrir la mensajería, resumir la
 * conversación, caducar un borrado pendiente) no tenían catch, así
 * que un fallo pasajero de cualquiera de ellas cerraba NIDO entero.
 * Con este ayudante el fallo se anota en la consola de diagnóstico,
 * con la tarea nombrada, y la app sigue abierta. No es un catch
 * mudo: el fallo queda escrito.
 */
export function runInBackground(label: string, task: Promise<unknown> | undefined | null): void {
  if (!task) return;
  task.catch((err: unknown) => {
    console.warn(`[NIDO] tarea de fondo «${label}» falló: ${err instanceof Error ? err.message : String(err)}`);
  });
}
