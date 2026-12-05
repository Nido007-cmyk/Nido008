/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Separar el razonamiento de la respuesta.
 *
 * Los modelos que razonan escriben primero su cadena de
 * pensamiento y después la respuesta, y cada familia lo
 * marca a su manera: unos con <think>…</think> (LFM2.5,
 * Qwen3) y otros con el canal de Gemma 4
 * (<|channel>thought … <channel|>). Este módulo parte el
 * texto en las dos piezas para que el chat pueda esconder
 * el razonamiento tras su interruptor y para que ni el
 * texto copiado ni el historial carguen con él.
 */
export interface SplitThinking {
  /** La respuesta que se enseña. */
  answer: string;
  /** El razonamiento, o null si el modelo no razonó. */
  thinking: string | null;
  /** El bloque abrió y aún no ha cerrado: el razonamiento sigue llegando. */
  thinkingInProgress: boolean;
}

/** Un par apertura/cierre, como tupla [apertura, cierre]. */
type MarkerPair = readonly [open: string, close: string];

// Las marcas son dato de los modelos, no elección de la
// casa: así las escriben las plantillas de cada familia.
const MARKER_PAIRS: MarkerPair[] = [
  ["<think>", "</think>"],
  ["<|channel>thought", "<channel|>"],
];

const NO_THINKING: Omit<SplitThinking, "answer"> = {
  thinking: null,
  thinkingInProgress: false,
};

/** El texto de un tramo, recortado; vacío a null. */
function trimmedOrNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Parte el texto con un par de marcas concreto, o
 * devuelve null si ese par no aparece en ninguna de sus
 * formas. Hay dos formas con apertura y una sin ella:
 * algunas plantillas abren el bloque en el propio prompt
 * y del modelo solo llega el cierre, con el razonamiento
 * delante.
 */
function splitWithPair(text: string, pair: MarkerPair): SplitThinking | null {
  const [open, close] = pair;
  const openAt = text.indexOf(open);
  if (openAt === -1) {
    const closeAt = text.indexOf(close);
    if (closeAt === -1) return null;
    return {
      ...NO_THINKING,
      answer: text.slice(closeAt + close.length).trim(),
      thinking: trimmedOrNull(text.slice(0, closeAt)),
    };
  }
  const before = text.slice(0, openAt);
  const body = text.slice(openAt + open.length);
  const closeAt = body.indexOf(close);
  if (closeAt === -1) {
    // Abierto y sin cierre: lo que hay es razonamiento en curso.
    return {
      answer: before.trim(),
      thinking: trimmedOrNull(body),
      thinkingInProgress: true,
    };
  }
  return {
    ...NO_THINKING,
    answer: `${before}${body.slice(closeAt + close.length)}`.trim(),
    thinking: trimmedOrNull(body.slice(0, closeAt)),
  };
}

export function splitThinking(text: string): SplitThinking {
  for (const pair of MARKER_PAIRS) {
    const result = splitWithPair(text, pair);
    if (result !== null) return result;
  }
  // A mitad de la emisión puede haber llegado solo un
  // trozo de la marca de apertura («<|chan»): si el texto
  // entero es prefijo de alguna apertura, el razonamiento
  // está empezando y aún no hay respuesta.
  const head = text.trimStart();
  const partialOpen =
    head.length > 0 && MARKER_PAIRS.some(([open]) => open.startsWith(head));
  if (partialOpen) {
    return { answer: "", ...NO_THINKING, thinkingInProgress: true };
  }
  return { answer: text, ...NO_THINKING };
}

/** Solo la respuesta, para copiar y para el historial. */
export function stripThinking(text: string): string {
  return splitThinking(text).answer;
}
