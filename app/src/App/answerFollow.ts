/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cada respuesta se lee desde su principio (el arreglo del móvil,
 * «Una guía no espera al modelo, y cada respuesta se lee desde su
 * principio»). Mientras NIDO contesta, la lista sigue al final solo
 * mientras la respuesta cabe: una guía larga llega entera de golpe y
 * con «ir al final» se abría por su última línea. Cuando la respuesta
 * ya no cabe, se queda con su principio arriba.
 *
 * `answerTop` es dónde empieza la respuesta dentro del contenido de la
 * lista (en píxeles desde arriba del todo); `gap` el aire que se deja
 * encima. Devuelve el scrollTop al que ir.
 */
export function followAnswerTop(scrollHeight: number, clientHeight: number, answerTop: number | null, gap = 12): number {
  const end = Math.max(0, scrollHeight - clientHeight);
  if (answerTop === null || !Number.isFinite(answerTop)) return end;
  return Math.max(0, Math.min(end, answerTop - gap));
}
