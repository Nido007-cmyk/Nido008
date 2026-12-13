/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Hoja lateral de PC (el equivalente de la hoja inferior del móvil):
 * <dialog> modal pegado al borde derecho, con su título y su cerrar.
 */
import React, { useEffect, useId, useRef } from "react";
import { IconButton } from "./IconButton";

export type SheetProps = {
  open: boolean;
  title: string;
  closeLabel: string;
  onDismiss: () => void;
  children: React.ReactNode;
};

export function Sheet({ open, title, closeLabel, onDismiss, children }: SheetProps) {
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
      className="k-sheet"
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
    >
      <div className="k-sheet-head">
        <h2 id={titleId} className="k-sheet-title">
          {title}
        </h2>
        <IconButton icon="close" label={closeLabel} onClick={onDismiss} />
      </div>
      {children}
    </dialog>
  );
}
