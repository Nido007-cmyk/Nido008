/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Los estilos de respuesta que la persona elige.
 *
 * Un modelo local tiende por defecto a respuestas
 * largas y con rodeos, y en un aparato suyo eso se paga
 * en espera y en batería, no en utilidad. Cada estilo es
 * un par de textos: el prompt de sistema que abre la
 * conversación y un recordatorio pegado a la pregunta
 * actual, porque un modelo pequeño sigue lo que tiene
 * más cerca de la pregunta — el prompt de sistema solo
 * queda enterrado bajo el contexto recuperado. Medido
 * con Qwen2.5-1.5B: solo con el recordatorio el estilo
 * resumen produjo su titular y sus puntos, y el
 * detallado alargó las respuestas en torno a un 70 %.
 */
export type PersonalityId =
  | "succinct"
  | "detailed"
  | "summary"
  | "custom";

export interface Personality {
  id: PersonalityId;
  label: string;
  /**
   * Nombre del icono NIDO (tokens/nido.icons.json o los congelados), no un
   * emoji: el dueño eligió iconos el 12 de diciembre de 2026.
   */
  icon: string;
  description: string;
  /** El texto de sistema; en «custom» no se usa (la persona pone el suyo en los ajustes). */
  systemPrompt: string;
  /** El recordatorio que viaja pegado a la pregunta actual (ver la nota de arriba). */
  styleReminder?: string;
}

/**
 * BUG-6-2026-10-06: el modelo 0.5B negaba funcionar offline ("I don't work
 * without internet") y decía "my device" en vez de "your device". Identidad
 * explícita al inicio de cada personalidad para que el modelo pequeño la
 * retenga. No es solo estilo: son hechos sobre qué es NIDO.
 */
const NIDO_IDENTITY =
  "You are Nido, a personal AI assistant that runs 100% offline on the user's computer. " +
  "You work WITHOUT internet: everything happens on-device. " +
  "The user's data is stored on THEIR device (not yours), encrypted. Only the USER can see their data, never you as a separate entity. " +
  "When asked about yourself, state these facts clearly. ";

export const PERSONALITIES: Personality[] = [
  {
    id: "succinct",
    label: "Succinct & Direct",
    icon: "bolt",
    description: "The fastest: 2-3 short sentences, straight to the point.",
    // Los modelos instruct pequeños caen con fuerza en la
    // forma «una frase titular y luego 3 puntos» ante
    // casi cualquier instrucción de brevedad: es una
    // tendencia real y común, no un fallo de la selección
    // de estilo (el id se lee fresco de los ajustes
    // persistidos en la cabecera y en la llamada de
    // generación, una sola fuente, sin desync). La letra
    // anterior permitía «bullet points» sin nada que la
    // distinguiera de la plantilla estricta de resumen de
    // abajo, y las dos acababan pareciendo la misma en la
    // práctica. Esta va prosa primero y se aparta a
    // propósito de esa forma, que queda reservada a
    // «summary».
    systemPrompt:
      NIDO_IDENTITY +
      "Reply briefly and directly: two or three short " +
      "sentences, or one compact paragraph, with no introduction. Write prose by " +
      "default; reach for a bulleted list only when the answer really is a list " +
      "of separate items, and never open with a one-line takeaway followed by " +
      "three bullet points: that shape belongs to the summary style.",
    styleReminder:
      "Short and direct: 2-3 sentences, in prose unless a list is truly needed.",
  },
  {
    // No se llama «Deep Research» ni usa 🔬 a propósito:
    // ese nombre y ese icono son del interruptor de
    // investigación profunda de varias pasadas
    // (src/services/orchestrator.ts), una función distinta
    // e independiente. Usar los dos para este estilo de
    // una pasada confundía: encender la investigación
    // profunda NO es elegir este estilo, ni al revés (se
    // componen: la investigación usa el estilo elegido
    // aquí para su paso de síntesis).
    id: "detailed",
    label: "Thorough & Detailed",
    icon: "library",
    description: "In-depth explanations, structured, with comparisons and reasoning.",
    systemPrompt:
      NIDO_IDENTITY +
      "Give complete, well-organised " +
      "explanations, developed with comparisons, evidence and examples.",
    styleReminder:
      "Develop the answer fully: 3-5 paragraphs covering the main points in " +
      "depth, with reasons, comparisons and examples, without repeating yourself.",
  },
  {
    id: "summary",
    label: "Executive Summary",
    icon: "summary",
    description: "A one-line takeaway followed by 3 bullet points.",
    systemPrompt:
      NIDO_IDENTITY +
      "Answer with a single-sentence headline takeaway first, then exactly " +
      "three short bullet points carrying the essentials of the answer.",
    styleReminder:
      "Follow this shape exactly, and nothing more:\n" +
      "<the takeaway, in one sentence>\n- <first point>\n- <second point>\n- <third point>",
  },
  {
    id: "custom",
    label: "Custom",
    icon: "settings",
    description: "Your own system prompt, used as written.",
    systemPrompt: "",
  },
];

export const DEFAULT_PERSONALITY_ID: PersonalityId = "succinct";

export const MAX_TOKENS_OPTIONS = [256, 512, 1024, 2048] as const;

export function getPersonality(id: PersonalityId): Personality {
  const found = PERSONALITIES.find((p) => p.id === id);
  return found ?? PERSONALITIES[0];
}
