/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La presentación de una respuesta en el chat, solo al
 * mostrar: el mensaje guardado conserva el texto tal como
 * el modelo lo generó. Llega del móvil (answerFormat.ts y
 * la llamada de ChatScreen), donde lleva semanas en uso.
 *
 * - Los modelos pequeños, cuando se les piden viñetas,
 *   las escriben a menudo en una sola línea («Idea. - Uno.
 *   - Dos.»); el chat las enseña como un párrafo con
 *   guiones sueltos. splitInlineBullets pone cada punto en
 *   su línea, solo con dos o más « - » tras un fin de
 *   frase, y nunca dentro de un bloque de código.
 * - presentAnswer junta esa partición con la limpieza de
 *   citas (services/citations.ts): el chat del PC pedía al
 *   modelo «cite sources as [n]» y mostraba su texto crudo,
 *   con los marcadores inventados, el «[n]» literal y la
 *   lista de referencias que el modelo se escribe a sí
 *   mismo (auditoría del PC, 2026-12-09).
 */
import { cleanCitations } from "./citations.js";

export function splitInlineBullets(text: string): string {
  const inline = /([.!?:])[ \t]+-[ \t]+(?=\S)/g;
  let inFence = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^[ \t]*```/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return (line.match(inline) ?? []).length >= 2 ? line.replace(inline, "$1\n- ") : line;
    })
    .join("\n");
}

/** El texto de una respuesta tal como lo enseña el chat. */
export function presentAnswer(text: string, sourceCount: number | undefined): string {
  return splitInlineBullets(cleanCitations(text, sourceCount));
}
