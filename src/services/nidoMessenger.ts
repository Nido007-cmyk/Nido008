/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * nidoMessenger.ts — singleton compartido del messenger P2P.
 *
 * La UI (pantalla NIDO) y el agente (handlers) deben usar LA MISMA instancia:
 * las sesiones cifradas y los reensambladores viven en memoria dentro del
 * messenger; dos instancias = sesiones separadas y mensajes perdidos.
 *
 * R6 (wipe-terminal): durante Clear All Data, el borrado llama a
 * `beginP2PDataReset()`: la instancia actual se destruye (transporte
 * detenido, sesiones/identidad en memoria descartadas) y el singleton se
 * desacopla. Ningún objeto viejo puede seguir operando ni ningún frame
 * entrante puede persistir nada.
 *
 * Copia del móvil (`src/services/nidoMessenger.ts`). Única adaptación de
 * PC: el aviso de mensaje nuevo con la app en segundo plano. En el móvil
 * lo decide AppState de React Native; en PC lo pone el proceso principal
 * de Electron con `setNidoBackgroundNotifier()` (ventana oculta o sin foco
 * → notificación genérica, sin remitente ni texto).
 */
import { NidoMessenger } from "../p2p/messenger.js";

let shared: NidoMessenger | null = null;
/**
 * Mientras sea true, getSharedNidoMessenger() se niega a crear una
 * instancia nueva: Clear All Data está en curso y un messenger nuevo podría
 * inicializarse contra estado parcialmente borrado. Se levanta solo cuando
 * el wipe termina con éxito (completeP2PDataReset) o cuando la app se
 * reinicia tras una recuperación. Si el wipe falla, permanece bloqueado:
 * fail closed.
 */
let resetInProgress = false;

let backgroundNotifier: (() => void | Promise<void>) | null = null;

/**
 * PC: quien muestra el aviso de mensaje NIDO nuevo cuando la app no está
 * en primer plano. El proceso principal decide qué es «segundo plano».
 */
export function setNidoBackgroundNotifier(fn: (() => void | Promise<void>) | null): void {
  backgroundNotifier = fn;
}

export function getSharedNidoMessenger(): NidoMessenger {
  if (resetInProgress) {
    throw new Error(
      "P2P no disponible: Clear All Data en curso. Se requiere completar el borrado."
    );
  }
  if (!shared) {
    shared = new NidoMessenger();
    // 0.1.47: aviso genérico de mensaje NIDO nuevo cuando la app no está en
    // primer plano (sin remitente ni texto).
    shared.onIncomingMessage = () => {
      void notifyIfBackground();
    };
  }
  return shared;
}

/**
 * Invalida el runtime P2P vivo como parte de Clear All Data. Se marca el
 * bloqueo ANTES del primer await (ningún messenger nuevo puede nacer en
 * medio del wipe), se desacopla el singleton y se destruye la instancia:
 * transporte detenido + sesiones/identidad en memoria descartadas.
 */
export async function beginP2PDataReset(): Promise<void> {
  resetInProgress = true;
  const old = shared;
  shared = null;
  if (old) {
    await old.destroy();
  }
}

/**
 * Levanta el bloqueo tras un wipe completado y verificado: el próximo
 * getSharedNidoMessenger() crea una instancia fresca del ciclo nuevo
 * (identidad nueva, sin sesiones heredadas).
 */
export function completeP2PDataReset(): void {
  resetInProgress = false;
}

/**
 * PC: al bloquear la bóveda, las claves P2P (selladas con su DEK) dejan de
 * estar disponibles, así que la instancia viva se destruye entera
 * (transporte detenido, sesiones descartadas). A diferencia del borrado, no
 * deja ningún bloqueo puesto: el próximo getSharedNidoMessenger(), tras
 * desbloquear, crea una instancia nueva con la misma identidad guardada.
 */
export async function shutdownSharedNidoMessenger(): Promise<void> {
  const old = shared;
  shared = null;
  if (old) {
    await old.destroy();
  }
}

/** Solo para tests: estado del bloqueo. */
export function isP2PDataResetInProgress(): boolean {
  return resetInProgress;
}

async function notifyIfBackground(): Promise<void> {
  try {
    await backgroundNotifier?.();
  } catch {
    /* un aviso que falla no tumba la recepción */
  }
}
