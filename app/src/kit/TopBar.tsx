/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Barra superior de vista: atrás opcional, título y como mucho dos acciones (por tipo). */
import React from "react";
import { IconButton, type IconButtonProps } from "./IconButton";

export type TopBarAction = Pick<IconButtonProps, "icon" | "label" | "onClick">;

export type TopBarProps = {
  title: string;
  back?: { label: string; onClick: () => void };
  actions?: [] | [TopBarAction] | [TopBarAction, TopBarAction];
};

export function TopBar({ title, back, actions = [] }: TopBarProps) {
  return (
    <header className="k-topbar">
      {back ? <IconButton icon="back" label={back.label} onClick={back.onClick} /> : null}
      <h1 className="k-topbar-title">{title}</h1>
      <div className="k-topbar-actions">
        {actions.map((a) => (
          <IconButton key={a.label} {...a} />
        ))}
      </div>
    </header>
  );
}
