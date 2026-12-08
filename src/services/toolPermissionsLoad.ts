/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * toolPermissionsLoad.ts — la carga de la lista de herramientas
 * apagadas con su política de fallo, espejo de la del móvil
 * (`loadDisabledToolsWithDiagnostic` en su startupBackground.ts;
 * PC no tiene ese fichero y la pieza vive aquí, con la misma
 * forma: la política testeable sin la carcasa).
 *
 * Espejo de H-10 del móvil (PR #470), decisión del dueño: falla
 * cerrado. Si los ajustes no se pueden leer, se reintenta una
 * vez; si vuelve a fallar se llama a `markUnreadable` (todas las
 * herramientas quedan apagadas en esta sesión, porque no se
 * sabe cuáles apagó el usuario) y el fallo queda en el
 * diagnóstico local. Antes la carcasa arrancaba la sesión con
 * todas activas (`.catch(() => [])` en el desbloqueo).
 * Devuelve true si los ajustes se leyeron y aplicaron. Nunca
 * lanza.
 */

type WarnFn = (message: string, detail: string) => void;

const defaultWarn: WarnFn = (message, detail) => {
  console.warn(`[startup] ${message}:`, detail);
};

function detailOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function loadDisabledToolsWithDiagnostic(
  load: () => Promise<readonly string[]>,
  apply: (names: readonly string[]) => void | Promise<void>,
  markUnreadable: () => void | Promise<void>,
  warn: WarnFn = defaultWarn,
): Promise<boolean> {
  // `apply` puede ser asíncrono; se espera, para que su fallo
  // cuente como fallo y no quede una promesa rechazada sin
  // capturar (la misma guarda que el móvil fijó en H-09).
  const attempt = async () => apply(await load());
  try {
    await attempt();
    return true;
  } catch (first) {
    warn("herramientas deshabilitadas no se pudieron leer; reintentando", detailOf(first));
  }
  try {
    await attempt();
    return true;
  } catch (second) {
    warn(
      "herramientas deshabilitadas no se pudieron leer; por seguridad, todas quedan apagadas en esta sesión",
      detailOf(second),
    );
  }
  try {
    await markUnreadable();
  } catch (e) {
    warn("no se pudo marcar los permisos como ilegibles", detailOf(e));
  }
  return false;
}
