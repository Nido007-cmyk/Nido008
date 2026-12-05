/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import type { SupportLang } from "../content/support.js";

/**
 * defaultLang.ts — la decisión del idioma de la primera
 * vez (tanda PV-idioma, cargo PV-1).
 *
 * Función pura: de la locale del sistema a uno de los
 * tres idiomas de la casa, en la forma del móvil (su
 * `deviceDefaultLanguage` en `src/models/settings.ts`):
 * es* → «es», pt* → «pt», cualquier otro → «en». La
 * entrada se normaliza a minúsculas y se acepta el guion
 * bajo de las locales POSIX (`pt_BR` vale como `pt-BR`).
 *
 * Solo decide cuando no hay preferencia guardada: su
 * único llamador es la rama sin fichero de `loadPrefs`
 * en el principal (`app/electron/services.ts`), que la
 * siembra sobre `prefs.lang`. No lee el almacén sellado
 * del núcleo ni sustituye a su lectora
 * (`deviceDefaultLanguage`): aquella sirve a otra
 * superficie y esta siembra cae en el fichero llano,
 * que es el que la puerta lee (costura de plataforma
 * asentada en la prep de la tanda).
 */
export function defaultLangForLocale(locale: string): SupportLang {
  const l = locale.toLowerCase();
  if (l.startsWith("es")) return "es";
  if (l.startsWith("pt")) return "pt";
  return "en";
}
