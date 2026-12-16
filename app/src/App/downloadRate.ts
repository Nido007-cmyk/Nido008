/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI-1: la velocidad y el tiempo restante de una
 * descarga, como módulo puro del renderizador. La regla
 * es R7: la cifra nace de bytes contados o no nace. La
 * vista sondea la foto ligera mientras hay transferencia
 * y guarda una muestra por lectura; este módulo convierte
 * la serie en tasa, y solo cuando la serie mide algo.
 */

import { fixedDecimal } from "../../../src/i18n/numberFormat.js";

export interface RateSample {
  t: number;
  bytes: number;
}

export interface DownloadRate {
  bytesPerSec: number;
  etaSeconds: number | null;
}

/** La ventana de muestras: diez segundos. Fuera de ella, una pausa vieja envenenaría la tasa de hoy. */
export const RATE_WINDOW_MS = 10_000;
/** Sin dos lecturas separadas por al menos esto, no hay tasa: una sola foto no mide velocidad. */
export const RATE_MIN_SPAN_MS = 2_000;

/**
 * La tasa de una serie de muestras contra el ahora dado.
 *
 * Se descartan las muestras fuera de la ventana y toda
 * muestra anterior a una caída de bytes (una serie nueva
 * tras un reinicio de descarga empieza de cero, no
 * resta). Sin al menos dos muestras con un arco de
 * RATE_MIN_SPAN_MS, null: no hay tasa que enseñar.
 *
 * La tasa es la media de las tasas de los intervalos
 * dentro de la ventana (cada intervalo pesa lo mismo:
 * un solo salto no la dobla). Si la tasa es 0, la tasa
 * ES 0 y se pinta, porque es un hecho contado; su tiempo
 * restante es null, porque no se pinta «quedan ∞»
 * disfrazado. Con tasa > 0, el tiempo restante es el de
 * los bytes que faltan a esa tasa.
 */
export function rateFromSamples(
  samples: readonly RateSample[],
  totalBytes: number,
  now: number,
): DownloadRate | null {
  // La serie vigente: todo lo anterior a la última caída
  // de bytes pertenece a una descarga anterior.
  let start = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].bytes < samples[i - 1].bytes) start = i;
  }
  const series = samples
    .slice(start)
    .filter((sm) => sm.t >= now - RATE_WINDOW_MS);
  if (series.length < 2) return null;
  const first = series[0];
  const last = series[series.length - 1];
  if (last.t - first.t < RATE_MIN_SPAN_MS) return null;
  let sum = 0;
  let intervals = 0;
  for (let i = 1; i < series.length; i++) {
    const dt = series[i].t - series[i - 1].t;
    if (dt <= 0) continue;
    sum += (series[i].bytes - series[i - 1].bytes) / (dt / 1000);
    intervals += 1;
  }
  if (intervals === 0) return null;
  const bytesPerSec = sum / intervals;
  return {
    bytesPerSec,
    etaSeconds:
      bytesPerSec > 0 ? Math.max(0, totalBytes - last.bytes) / bytesPerSec : null,
  };
}

/** La forma de gb()/rate() de la superficie: un decimal, separador del idioma. Los MB/s se cuentan en MiB, como gb(). */
export function formatRate(bytesPerSec: number): string {
  return fixedDecimal(bytesPerSec / 1024 ** 2, 1);
}
