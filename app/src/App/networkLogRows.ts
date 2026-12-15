/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * networkLogRows — la derivación pura de las filas de la
 * tarjeta de registro de red (D-8). La tarjeta pinta lo que
 * el canal `nido:network-log` sirve, sin derivar nada en el
 * componente: esta función convierte la foto en filas, en
 * la forma de la tarjeta del móvil (tipo localizado, fecha,
 * destino, bytes recibido/esperado con sus cortes y el
 * error solo en la fallida).
 *
 * Los cortes de bytes son los del móvil: «0 B» en cero,
 * sin decimales en B, uno en KB y MB, dos en GB. Una
 * entrada sin destino (la comprobación de actualizaciones
 * sin fuente) no pinta línea de destino; una entrada sin
 * bytes (la misma comprobación) no pinta línea de bytes:
 * la fila dice la comprobación y nada más, porque nada
 * más pasó.
 */

import { fixedDecimal } from "../../../src/i18n/numberFormat.js";

export interface NetworkLogEntryLike {
  ts: string;
  kind: string;
  endpoint: string;
  assetId: string;
  bytesExpected: number;
  bytesReceived: number;
  error?: string;
}

export interface NetworkLogRow {
  kind: string;
  kindLabel: string;
  ts: string;
  /** El destino, o null cuando la entrada no fue a ningún sitio. */
  endpoint: string | null;
  /** «recibido / esperado» con los cortes del móvil, o "" cuando no hubo bytes. */
  bytesText: string;
  /** El error, solo en las fallidas. */
  error: string | null;
}

export interface NetworkLogView {
  empty: boolean;
  shown: number;
  total: number;
  rows: NetworkLogRow[];
}

/** Las filas que la tarjeta pinta, como máximo. */
export const NETWORK_LOG_MAX_ROWS = 30;

/** Los cortes del móvil: «0 B» en cero, sin decimales en B, uno en KiB y MiB, dos en GiB.
 * La cuenta es binaria (1024), así que la etiqueta nombra esa unidad, y el
 * separador decimal es el del idioma de la interfaz (auditoría 2026-12-15). */
export function formatNetworkBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${fixedDecimal(n / 1024, 1)} KiB`;
  if (n < 1024 * 1024 * 1024) return `${fixedDecimal(n / (1024 * 1024), 1)} MiB`;
  return `${fixedDecimal(n / (1024 * 1024 * 1024), 2)} GiB`;
}

export function networkLogView(
  entries: readonly NetworkLogEntryLike[],
  total: number,
  kindLabel: (kind: string) => string,
): NetworkLogView {
  const rows: NetworkLogRow[] = entries.slice(0, NETWORK_LOG_MAX_ROWS).map((e) => ({
    kind: e.kind,
    kindLabel: kindLabel(e.kind),
    ts: e.ts,
    endpoint: e.endpoint !== "" ? e.endpoint : null,
    bytesText:
      e.bytesExpected === 0 && e.bytesReceived === 0
        ? ""
        : `${formatNetworkBytes(e.bytesReceived)}${
            e.bytesExpected > 0 ? ` / ${formatNetworkBytes(e.bytesExpected)}` : ""
          }`,
    error: typeof e.error === "string" && e.error !== "" ? e.error : null,
  }));
  return {
    empty: total === 0,
    shown: rows.length,
    total,
    rows,
  };
}
