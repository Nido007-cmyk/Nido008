/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Botón del kit común de PC, gemelo del de NIDO para Android
 * (src/ui/kit/Button.tsx): primario, secundario, terciario y peligro.
 * 40 de alto (44 en ventana estrecha); texto en el papel label.
 * Cargando mantiene el ancho: el texto se queda invisible y la ruedita
 * va encima.
 */
import React from "react";
import { Icon } from "../icons";

export type ButtonVariant = "primary" | "secondary" | "tertiary" | "danger";

export type ButtonProps = {
  label: string;
  onClick: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: string;
  /** Texto de ayuda (title y descripción accesible). */
  hint?: string;
  fullWidth?: boolean;
  type?: "button" | "submit";
  className?: string;
  /** Nombre accesible cuando la etiqueta sola no basta (p. ej. «Bloquear a Ana»). */
  ariaLabel?: string;
};

export function Button({ label, onClick, variant = "primary", disabled = false, loading = false, icon, hint, fullWidth = false, type = "button", className, ariaLabel }: ButtonProps) {
  const classes = ["k-btn", `k-btn-${variant}`, fullWidth ? "k-btn-full" : "", loading ? "k-btn-loading" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <button
      type={type}
      className={classes}
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      title={hint}
    >
      <span className="k-btn-row">
        {icon ? <Icon name={icon} size={18} /> : null}
        <span>{label}</span>
      </span>
      {loading ? <span className="k-spinner k-btn-spinner" aria-hidden="true" /> : null}
    </button>
  );
}
