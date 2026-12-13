/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Aviso breve: información, éxito o error, con icono y texto. Vive en
 * una región viva (status, o alert si es error) para que el lector lo
 * anuncie sin mover el foco. Quien lo muestra decide cuándo se va.
 */
import React from "react";
import { Icon } from "../icons";

export type ToastTone = "info" | "success" | "error";
const ICON: Record<ToastTone, string> = { info: "info", success: "success", error: "error" };

export type ToastProps = {
  message: string;
  tone?: ToastTone;
  action?: { label: string; onClick: () => void };
  dismiss?: { label: string; onClick: () => void };
};

export function Toast({ message, tone = "info", action, dismiss }: ToastProps) {
  return (
    <div className={`k-toast k-toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon name={ICON[tone]} size={18} />
      <span className="k-toast-text">{message}</span>
      {action ? (
        <button type="button" className="k-toast-action" onClick={action.onClick}>
          {action.label}
        </button>
      ) : null}
      {dismiss ? (
        <button type="button" className="k-toast-dismiss" aria-label={dismiss.label} title={dismiss.label} onClick={dismiss.onClick}>
          <Icon name="close" size={16} />
        </button>
      ) : null}
    </div>
  );
}
