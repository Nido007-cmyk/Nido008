/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Fila de lista: alto mínimo del objetivo de PC, con icono, valor,
 * interruptor o flecha (si se puede pulsar). Separador border-subtle.
 */
import React from "react";
import { Icon } from "../icons";
import { Switch } from "./Switch";

export type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: string;
  value?: string;
  toggle?: { checked: boolean; onChange: (checked: boolean) => void };
  onClick?: () => void;
  disabled?: boolean;
};

export function ListRow({ title, subtitle, icon, value, toggle, onClick, disabled = false }: ListRowProps) {
  const body = (
    <>
      {icon ? (
        <span className="k-row-icon">
          <Icon name={icon} size={20} />
        </span>
      ) : null}
      <span className="k-row-texts">
        <span className="k-row-title">{title}</span>
        {subtitle ? <span className="k-row-subtitle">{subtitle}</span> : null}
      </span>
      {value ? <span className="k-row-value">{value}</span> : null}
    </>
  );
  if (toggle) {
    return (
      <div className="k-row">
        {body}
        <Switch checked={toggle.checked} onChange={toggle.onChange} label={title} disabled={disabled} />
      </div>
    );
  }
  if (onClick) {
    return (
      <button type="button" className="k-row k-row-button" onClick={onClick} disabled={disabled}>
        {body}
        <span className="k-row-chevron">
          <Icon name="chev-right" size={18} />
        </span>
      </button>
    );
  }
  return <div className="k-row">{body}</div>;
}
