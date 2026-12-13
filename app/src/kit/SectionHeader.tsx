/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** Titular de sección: papel label en texto secundario, sin mayúsculas forzadas. */
import React from "react";

export function SectionHeader({ title, level = 2 }: { title: string; level?: 2 | 3 }) {
  return level === 3 ? <h3 className="k-section-header">{title}</h3> : <h2 className="k-section-header">{title}</h2>;
}
