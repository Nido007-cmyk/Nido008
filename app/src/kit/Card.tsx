/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Tarjeta: plana (borde), elevada (sombra en día, superficie más alta en noche) o de aviso (borde ámbar e icono). */
import React from "react";
import { Icon } from "../icons";

export type CardProps = {
  variant?: "flat" | "raised" | "warning";
  children: React.ReactNode;
  className?: string;
  /** Para una tarjeta que es una región con nombre. */
  label?: string;
};

export function Card({ variant = "flat", children, className, label }: CardProps) {
  const cls = ["k-card", `k-card-${variant}`, className ?? ""].filter(Boolean).join(" ");
  return (
    <section className={cls} aria-label={label}>
      {variant === "warning" ? (
        <>
          <span className="k-card-icon">
            <Icon name="warning" size={20} />
          </span>
          <div className="k-card-body">{children}</div>
        </>
      ) : (
        children
      )}
    </section>
  );
}
