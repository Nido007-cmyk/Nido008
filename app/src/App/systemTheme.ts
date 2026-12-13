/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * «Como el sistema» (UI común, aprobada por Aldo el 2026-12-11): la
 * preferencia de tema puede ser día, noche o seguir al sistema operativo.
 * Electron deja nativeTheme.themeSource en «system», así que
 * prefers-color-scheme refleja el tema del sistema y avisa cuando cambia.
 */
import { useEffect, useState } from "react";

export { resolvedTheme, type ThemePref } from "./themePref.ts";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Si el sistema pide tema oscuro ahora; se actualiza en vivo. */
export function useSystemDark(): boolean {
  const query = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
  const [dark, setDark] = useState<boolean>(query?.matches ?? false);
  useEffect(() => {
    if (!query) return;
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches);
    setDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
    // La consulta es la misma durante toda la vida de la ventana.
  }, []);
  return dark;
}
