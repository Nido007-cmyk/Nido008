/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La limpieza de citas que el modelo inventa. Es SOLO de
 * presentación: el mensaje guardado conserva el texto tal
 * como el modelo lo generó, y quien llama decide cuándo
 * limpiar (al mostrar o al imprimir), nunca al guardar.
 * La app enseña las fuentes reales bajo cada respuesta,
 * así que un marcador que no resuelve a una de ellas es
 * ruido: el literal «[n]», los numerados fuera del rango
 * de fuentes recuperadas y la lista final de referencias
 * que el modelo a veces se escribe a sí mismo.
 *
 * `sourceCount` es cuántas fuentes se recuperaron para
 * esta respuesta, o `undefined` cuando no se sabe (un
 * chat reabierto, por ejemplo): sin conteo, los
 * numerados no se tocan, porque no hay vara para juzgarlos.
 */

/** ¿Es esta línea un encabezado de lista de referencias?
 *  «References:», «**Sources:**» y sus formas: la palabra
 *  en inglés, con negrita opcional a ambos lados y los
 *  dos puntos que la cierran. */
const REFERENCE_HEADING_RE = /^[ \t]*(?:\*\*|__)?(?:references?|sources?)(?:\*\*|__)?[ \t]*:(?:\*\*|__)?/i;

export function cleanCitations(text: string, sourceCount: number | undefined): string {
  let out = text;

  // Paso 1: la lista final de referencias se corta entera.
  // Se busca la primera línea que sea el encabezado y se
  // corta desde el salto que la precede; la guarda es que
  // haya respuesta antes de ese salto (un texto que
  // EMPIEZA por el encabezado no se corta: no hay nada
  // que la lista venga a cerrar).
  const lines = out.split("\n");
  let cutAt = -1;
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    if (i > 0 && offset - 1 > 0 && REFERENCE_HEADING_RE.test(lines[i]!)) {
      cutAt = offset - 1; // el salto de línea que precede al encabezado
      break;
    }
    offset += lines[i]!.length + 1;
  }
  if (cutAt >= 0) out = out.slice(0, cutAt);

  // Paso 2: el marcador literal «[n]» (o «[N]») cae con
  // los espacios o tabuladores que lo preceden.
  out = out.replace(/(?<![ \t])[ \t]*\[n\]/gi, "");

  // Paso 3: con conteo conocido, todo numerado fuera de
  // 1..sourceCount cae igual; el que está dentro se
  // conserva EXACTO, con sus espacios, porque es la cita
  // que la pantalla resuelve contra la lista de fuentes.
  if (sourceCount !== undefined) {
    out = out.replace(/(?<![ \t])[ \t]*\[(\d+)\]/g, (whole, digits: string) => {
      const n = Number(digits);
      return n >= 1 && n <= sourceCount ? whole : "";
    });
  }

  // Paso 4: la ordenación tipográfica de lo que las
  // retiradas dejan atrás, en este orden: el espacio
  // antes de la puntuación se va; una secuencia repetida
  // de comas o punto y coma se reduce al primer signo;
  // los espacios múltiples se reducen a uno; y se
  // recortan los extremos.
  out = out.replace(/(?<![ \t])[ \t]+([.,;:!?])/g, "$1");
  out = out.replace(/([,;])(\s*[,;])+/g, "$1");
  out = out.replace(/[ \t]{2,}/g, " ");
  return out.trim();
}
