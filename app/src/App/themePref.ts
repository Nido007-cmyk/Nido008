/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Resolución pura del tema, sin DOM ni React: así la prueba de la raíz
 * (que compila sin las tipos del navegador) puede importarla.
 */
export type ThemePref = "daylight" | "night" | "system";

/** El tema que se pinta, con «system» resuelto. */
export function resolvedTheme(pref: ThemePref, systemDark: boolean): "daylight" | "night" {
  if (pref === "system") return systemDark ? "night" : "daylight";
  return pref;
}
