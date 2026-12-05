/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * licenses.ts — F-26: qué licencia tiene cada modelo que la app usa o
 * descarga, con el enlace a su texto oficial y, cuando la licencia pone
 * condiciones que importan al usuario, una nota (clave i18n).
 *
 * Toda etiqueta `license` del catálogo (src/core/catalog.ts) DEBE estar
 * aquí: lo comprueba licenses.test.ts, para que ningún modelo nuevo
 * llegue a la app sin su información legal. Gemelo del registro del
 * móvil, con dos entradas de espejo inverso (Llama y Gemma) que el
 * catálogo del móvil no trae. Las URL de Llama y Gemma se cobraron
 * contra la fuente oficial en el paso 0 de la tanda (el acuerdo en el
 * repo oficial de Meta y los términos en ai.google.dev); la del LFM es
 * la registrada del móvil, la del LICENSE oficial de LiquidAI.
 */

export interface LicenseInfo {
  /** Nombre completo de la licencia. */
  name: string;
  /** Texto oficial de la licencia. */
  url: string;
  /** Clave i18n con las condiciones que conviene saber (opcional). */
  noteKey?: string;
}

export const LICENSES: Readonly<Record<string, LicenseInfo>> = {
  MIT: { name: "MIT License", url: "https://opensource.org/license/mit" },
  "Apache-2.0": {
    name: "Apache License 2.0",
    url: "https://www.apache.org/licenses/LICENSE-2.0",
  },
  "LFM Open License v1.0": {
    name: "LFM Open License v1.0 (Liquid AI)",
    url: "https://huggingface.co/LiquidAI/LFM2.5-8B-A1B-GGUF/raw/main/LICENSE",
    noteKey: "licenses.notes.lfm",
  },
  "Llama 3.1 Community License": {
    name: "Llama 3.1 Community License",
    url: "https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE",
    noteKey: "licenses.notes.llama",
  },
  "Gemma Terms of Use": {
    name: "Gemma Terms of Use",
    url: "https://ai.google.dev/gemma/terms",
    noteKey: "licenses.notes.gemma",
  },
};

export function licenseInfo(label: string): LicenseInfo | null {
  return LICENSES[label] ?? null;
}

/** La atribución que la Llama 3.1 Community License ordena enseñar
 *  (§1.b.i) cuando se ponen los Materiales a disposición: viaja como
 *  dato propio de la tarjeta del modelo, no como letra de la
 *  superficie, y la ficha la pinta solo desde ese dato. */
export const LLAMA_ATTRIBUTION = "Built with Llama";
