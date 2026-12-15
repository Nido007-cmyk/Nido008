/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Campo de texto: una línea, varias, búsqueda o secreto. Etiqueta visible
 * enlazada, borde fuerte (3:1 o más), foco con anillo, y el error escrito
 * debajo con icono (aria-invalid y aria-describedby), nunca solo en rojo.
 */
import React, { useId } from "react";
import { Icon } from "../icons";

export type TextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  variant?: "single" | "multi" | "search" | "secret";
  error?: string;
  hint?: string;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
  /** Pista para el autocompletado del sistema, p. ej. "new-password" u "off". */
  autoComplete?: string;
};

export function TextField({ label, value, onChange, variant = "single", error, hint, placeholder, disabled = false, autoFocus, onEnter, autoComplete }: TextFieldProps) {
  const id = useId();
  const msgId = `${id}-msg`;
  const describedBy = error || hint ? msgId : undefined;
  const common = {
    id,
    value,
    placeholder,
    disabled,
    autoFocus,
    autoComplete,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  } as const;
  return (
    <div className={error ? "k-field k-field-error" : "k-field"}>
      <label className="k-field-label" htmlFor={id}>
        {label}
      </label>
      <div className={variant === "multi" ? "k-field-box k-field-box-multi" : "k-field-box"}>
        {variant === "search" ? (
          <span className="k-field-icon" aria-hidden="true">
            <Icon name="search" size={18} />
          </span>
        ) : null}
        {variant === "multi" ? (
          <textarea {...common} className="k-field-input" rows={4} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <input
            {...common}
            className="k-field-input"
            type={variant === "secret" ? "password" : variant === "search" ? "search" : "text"}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              // PF29: el Intro que confirma una composición no envía.
              if (e.key === "Enter" && !e.nativeEvent.isComposing && onEnter) onEnter();
            }}
          />
        )}
      </div>
      {error ? (
        <p id={msgId} className="k-field-msg k-field-msg-error" role="alert">
          <Icon name="error" size={16} />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={msgId} className="k-field-msg">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
