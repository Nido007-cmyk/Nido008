/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Ventana de turnos del chat (auditoría 0.1.146 del móvil, C-01, traída
 * a PC): qué turno es el primero que se pinta. Pura, para probarla.
 */

/** Turnos que se pintan por tanda. */
export const TURN_PAGE = 60;

/** Dónde empieza la ventana al abrir una conversación de `turnCount` turnos. */
export function initialTurnWindow(turnCount: number): number {
  return Math.max(0, turnCount - TURN_PAGE);
}

/**
 * El primer turno que se pinta: el inicio pedido, ampliado hasta el
 * turno que busca el buscador o el salto global, y nunca más allá del
 * último turno (una conversación que se acorta no se queda en blanco).
 */
export function firstShownTurn(
  shownFrom: number,
  turnCount: number,
  findHit: number | null,
  jumpIndex: number | null | undefined,
): number {
  const lastStart = Math.max(0, turnCount - 1);
  const wanted = Math.min(
    shownFrom,
    findHit ?? Number.POSITIVE_INFINITY,
    jumpIndex ?? Number.POSITIVE_INFINITY,
  );
  return Math.max(0, Math.min(wanted, lastStart));
}

/** El inicio tras «Ver mensajes anteriores». */
export function earlierTurnWindow(firstShown: number): number {
  return Math.max(0, firstShown - TURN_PAGE);
}
