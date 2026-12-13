/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * startupBackground.ts: la parte del módulo del móvil (CM-2, auditoría
 * 0.1.138 H-06) que el PC necesita. Una entrada del registro de acciones
 * que no se pudo guardar ya no se traga en silencio: queda contada, el
 * estado pasa a "failed" y el primer fallo de la sesión deja una línea en
 * el diagnóstico local (console.warn con la etiqueta `[startup]`, solo el
 * mensaje del error, nunca datos de la persona).
 *
 * El resto del módulo del móvil no viaja: en el PC el registro arranca de
 * forma síncrona en services.ts (no hay import que pueda fallar ni nada
 * que reintentar), y la carga de herramientas deshabilitadas con su
 * cierre por fallo ya vive en toolPermissionsLoad.ts.
 */

type WarnFn = (message: string, detail: string) => void;

const defaultWarn: WarnFn = (message, detail) => {
  console.warn(`[startup] ${message}:`, detail);
};

function detailOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export type ActionLogPersistenceState = "pending" | "started" | "failed";

let actionLogPersistenceState: ActionLogPersistenceState = "pending";
let actionLogSaveFailures = 0;

/** El estado del registro de acciones en esta sesión. */
export function getActionLogPersistenceState(): ActionLogPersistenceState {
  return actionLogPersistenceState;
}

/** Cuántas entradas del registro no se pudieron guardar en esta sesión. */
export function getActionLogSaveFailures(): number {
  return actionLogSaveFailures;
}

/** El registro quedó conectado con la base (lo marca actionLogStore al arrancar). */
export function markActionLogPersistenceStarted(): void {
  if (actionLogPersistenceState === "pending") actionLogPersistenceState = "started";
}

/**
 * Una entrada no se pudo guardar: la entrada sigue en memoria, el fallo
 * queda contado y el estado marcado. Solo el primer fallo de la sesión
 * deja línea en el diagnóstico, para no inundarlo si la base sigue sin
 * estar.
 */
export function reportActionLogSaveFailure(e: unknown, warn: WarnFn = defaultWarn): void {
  actionLogSaveFailures++;
  actionLogPersistenceState = "failed";
  if (actionLogSaveFailures === 1) {
    warn("una entrada del registro de acciones no se pudo guardar; queda solo en memoria", detailOf(e));
  }
}

/** Solo para tests: restablece el estado entre casos. */
export function resetActionLogPersistenceStateForTests(): void {
  actionLogPersistenceState = "pending";
  actionLogSaveFailures = 0;
}
