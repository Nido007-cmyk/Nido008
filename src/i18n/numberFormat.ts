/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Las cifras con decimales en el idioma de la interfaz (auditoría
 * 2026-12-15, PF14/PF15; espejo de safeFormat.formatDecimal del
 * móvil). Antes la superficie forzaba la coma decimal en todos los
 * idiomas («3,4 GiB» también en inglés) y algunas listas dejaban el
 * punto en español y portugués. Ahora: punto en inglés, coma en
 * español y portugués. Las fechas que pasan por Intl usan la misma
 * etiqueta de región en las tres pantallas: el portugués de NIDO PC
 * es el de Brasil («arquivo», «configurações»).
 *
 * El idioma vigente lo fija la superficie al aplicar sus
 * preferencias (setNumberLang); los ayudantes que no reciben idioma
 * leen ese valor. Sin preferencia aplicada, español, el idioma por
 * defecto de NIDO PC.
 */

export type NumberLang = "es" | "en" | "pt";

let current: NumberLang = "es";

export function setNumberLang(lang: string): void {
  current = lang === "en" || lang === "pt" ? lang : "es";
}

export function numberLang(): NumberLang {
  return current;
}

/** n con `digits` decimales y el separador decimal del idioma. */
export function fixedDecimal(n: number, digits: number, lang: NumberLang = current): string {
  const s = n.toFixed(digits);
  return lang === "en" ? s : s.replace(".", ",");
}

/** La etiqueta BCP 47 que Intl recibe para el idioma de la interfaz. */
export function localeTag(lang: string): "en-US" | "pt-BR" | "es-ES" {
  return lang === "en" ? "en-US" : lang === "pt" ? "pt-BR" : "es-ES";
}
