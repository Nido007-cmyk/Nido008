/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Lógica pura del kit, sin React, para poder probarla desde la raíz. */

/** Índice del segmento al que lleva una tecla (flechas, Inicio, Fin). */
export function nextSegment(count: number, current: number, key: string): number {
  if (count <= 0) return 0;
  if (key === "ArrowRight" || key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return current;
}

/** Progreso entre 0 y 1; lo que no es un número cuenta como 0. */
export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
