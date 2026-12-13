/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Banda de aviso: información, aviso o peligro. Icono, texto y como mucho una acción; se anuncia al aparecer. */
import React from "react";
import { Icon } from "../icons";
import { Button } from "./Button";

export type BannerTone = "info" | "warning" | "danger";
const ICON: Record<BannerTone, string> = { info: "info", warning: "warning", danger: "error" };

export type BannerProps = {
  tone?: BannerTone;
  title?: string;
  message: string;
  action?: { label: string; onClick: () => void };
};

export function Banner({ tone = "info", title, message, action }: BannerProps) {
  return (
    <div className={`k-banner k-banner-${tone}`} role={tone === "info" ? "status" : "alert"}>
      <span className="k-banner-icon">
        <Icon name={ICON[tone]} size={20} />
      </span>
      <div className="k-banner-body">
        {title ? <p className="k-banner-title">{title}</p> : null}
        <p className="k-banner-text">{message}</p>
        {action ? <Button label={action.label} onClick={action.onClick} variant={tone === "danger" ? "danger" : "secondary"} /> : null}
      </div>
    </div>
  );
}
