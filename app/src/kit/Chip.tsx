/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Chip (filtro que se pulsa, aria-pressed) y StatusPill (estado que solo se lee). Los dos llevan icono y texto. */
import React from "react";
import { Icon } from "../icons";

export function Chip({ label, icon, selected = false, onClick }: { label: string; icon: string; selected?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={selected ? "k-chip k-chip-on" : "k-chip"} aria-pressed={selected} onClick={onClick}>
      <Icon name={selected ? "check" : icon} size={16} />
      <span>{label}</span>
    </button>
  );
}

export type PillTone = "neutral" | "ok" | "warning" | "danger";
const PILL_ICON: Record<PillTone, string> = { neutral: "info", ok: "success", warning: "warning", danger: "error" };

export function StatusPill({ label, tone = "neutral", icon }: { label: string; tone?: PillTone; icon?: string }) {
  return (
    <span className={`k-pill k-pill-${tone}`}>
      <Icon name={icon ?? PILL_ICON[tone]} size={14} />
      <span>{label}</span>
    </span>
  );
}
