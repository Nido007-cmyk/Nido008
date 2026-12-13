/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Interruptor: botón con role="switch" y aria-checked; la posición del pulgar y el texto de la fila dicen el estado, no solo el color. */
import React from "react";

export type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
};

export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={checked ? "k-switch k-switch-on" : "k-switch"}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span className="k-switch-thumb" aria-hidden="true" />
    </button>
  );
}
