/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * streamBuffer.ts — la cadencia de pintado del streaming
 * (OPT-3, censo de optimización S-1), como pieza pura sin React.
 *
 * Los trozos del turno llegan del principal a la cadencia del
 * motor (20–40 por segundo) y cada uno, tal cual, era un
 * repintado de la vista entera del chat. Este buffer los acumula
 * y los entrega a un ritmo con techo: una ventana FIJA de
 * `intervalMs` desde el primer trozo sin vaciar (no deslizante:
 * la cadencia es un techo de vaciados por segundo, no un retraso
 * añadido a cada trozo). El vaciado emite el texto acumulado
 * entero y solo si hay texto: nunca emite una cadena vacía.
 *
 * Invariante de identidad, el corazón de su batería: la
 * concatenación de todo lo emitido por `onFlush` es, en todo
 * momento tras un vaciado y siempre al cerrar, exactamente la
 * concatenación de todo lo empujado. El buffer no trocea, no
 * reordena, no descarta: `flushNow` y `dispose` vacían lo
 * pendiente antes de cerrar el paso, para que el último
 * fotograma de la burbuja lleve el texto entero.
 *
 * Los temporizadores son inyectables para que la batería lo
 * conduzca con un planificador falso, sin DOM.
 */
export interface StreamBufferOptions {
  /** Ventana de la cadencia, en ms (por defecto 100: como mucho 10 vaciados por segundo). */
  intervalMs?: number;
  /** Recibe el texto acumulado en cada vaciado; nunca una cadena vacía. */
  onFlush: (text: string) => void;
  setTimer?: (cb: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface StreamBuffer {
  push: (chunk: string) => void;
  flushNow: () => void;
  dispose: () => void;
}

export function createStreamBuffer(options: StreamBufferOptions): StreamBuffer {
  const intervalMs = options.intervalMs ?? 100;
  const setTimer =
    options.setTimer ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const clearTimer =
    options.clearTimer ??
    ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let pending = "";
  let timer: unknown = null;
  let closed = false;

  const cancelTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  const emit = () => {
    if (pending.length === 0) return;
    const text = pending;
    pending = "";
    options.onFlush(text);
  };

  return {
    push(chunk: string) {
      if (closed) return;
      pending += chunk;
      if (timer === null && pending.length > 0) {
        timer = setTimer(() => {
          timer = null;
          emit();
        }, intervalMs);
      }
    },
    flushNow() {
      if (closed) return;
      cancelTimer();
      emit();
    },
    dispose() {
      if (closed) return;
      cancelTimer();
      emit();
      closed = true;
    },
  };
}
