/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Estado vacío: con mascota o sin ella, una frase y como mucho una acción. */
import React from "react";
import { Button } from "./Button";

export type EmptyStateProps = {
  title: string;
  message?: string;
  art?: React.ReactNode;
  action?: { label: string; onClick: () => void };
};

export function EmptyState({ title, message, art, action }: EmptyStateProps) {
  return (
    <div className="k-empty">
      {art}
      <h2 className="k-empty-title">{title}</h2>
      {message ? <p className="k-empty-text">{message}</p> : null}
      {action ? <Button label={action.label} onClick={action.onClick} /> : null}
    </div>
  );
}
