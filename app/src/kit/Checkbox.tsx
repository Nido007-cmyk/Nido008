/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Casilla de verdad (input checkbox nativo, enfocable y con espacio para
 * marcar) en lugar de las ☐ ☑ escritas como texto. La caja dibujada
 * lleva la marca de check, no solo color.
 */
import React from "react";
import { Icon } from "../icons";

export type CheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
};

export function Checkbox({ checked, onChange, label, disabled = false }: CheckboxProps) {
  return (
    <label className={disabled ? "k-check k-check-disabled" : "k-check"}>
      <input type="checkbox" className="k-check-input" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="k-check-box" aria-hidden="true">
        {checked ? <Icon name="check" size={16} /> : null}
      </span>
      <span>{label}</span>
    </label>
  );
}
