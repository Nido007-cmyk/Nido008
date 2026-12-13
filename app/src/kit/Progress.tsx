/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * ProgressBar (determinada o no), Spinner y Skeleton: los tres dicen qué
 * se espera. Con movimiento reducido la barra indeterminada y el
 * esqueleto se quedan quietos (lo hace la hoja).
 */
import React from "react";
import { clampProgress } from "./logic";

export { clampProgress };

export function ProgressBar({ label, value }: { label: string; value?: number }) {
  const indeterminate = value === undefined;
  const pct = Math.round(clampProgress(value ?? 0) * 100);
  return (
    <div className="k-progress">
      <span className="k-progress-label">{indeterminate ? label : `${label} · ${pct} %`}</span>
      <div
        className={indeterminate ? "k-progress-track k-progress-indeterminate" : "k-progress-track"}
        role="progressbar"
        aria-label={label}
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : 100}
        aria-valuenow={indeterminate ? undefined : pct}
      >
        <div className="k-progress-fill" style={indeterminate ? undefined : { width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="k-spinner-row" role="status">
      <span className="k-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ label, lines = 3 }: { label: string; lines?: number }) {
  const n = Math.max(1, lines);
  return (
    <div className="k-skeleton" role="status" aria-label={label}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={i === n - 1 && n > 1 ? "k-bone k-bone-short" : "k-bone"} />
      ))}
    </div>
  );
}
