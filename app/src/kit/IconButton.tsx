/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Botón de solo icono: el nombre accesible es obligatorio (aria-label y
 * el mismo texto como title, para el ratón) y la zona es la del objetivo
 * táctil de PC aunque el icono mida 20.
 */
import React from "react";
import { Icon } from "../icons";

export type IconButtonProps = {
  icon: string;
  label: string;
  onClick: () => void;
  variant?: "normal" | "onAccent";
  disabled?: boolean;
  /** Para un botón que se queda puesto (pressed): aria-pressed. */
  pressed?: boolean;
};

export function IconButton({ icon, label, onClick, variant = "normal", disabled = false, pressed }: IconButtonProps) {
  return (
    <button
      type="button"
      className={variant === "onAccent" ? "k-icon-btn k-icon-btn-on-accent" : "k-icon-btn"}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}
