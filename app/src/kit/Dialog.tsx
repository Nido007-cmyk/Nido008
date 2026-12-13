/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Diálogo modal sobre el <dialog> nativo (showModal): el foco queda
 * dentro, Escape cierra (onDismiss) y lo de detrás no se puede pulsar.
 * Título, texto y de una a tres acciones, la principal primero.
 */
import React, { useEffect, useId, useRef } from "react";
import { Button, type ButtonVariant } from "./Button";

export type DialogAction = { label: string; onClick: () => void; variant?: ButtonVariant };

export type DialogProps = {
  open: boolean;
  title: string;
  message?: string;
  actions: [DialogAction] | [DialogAction, DialogAction] | [DialogAction, DialogAction, DialogAction];
  onDismiss: () => void;
  children?: React.ReactNode;
};

export function Dialog({ open, title, message, actions, onDismiss, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="k-dialog"
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
    >
      <h2 id={titleId} className="k-dialog-title">
        {title}
      </h2>
      {message ? <p className="k-dialog-text">{message}</p> : null}
      {children}
      <div className="k-dialog-actions">
        {actions.map((a, i) => (
          <Button key={a.label} label={a.label} onClick={a.onClick} variant={a.variant ?? (i === 0 ? "primary" : "secondary")} />
        ))}
      </div>
    </dialog>
  );
}
