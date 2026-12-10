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

/**
 * El código que la respuesta cita es texto del código: ni un
 * marcador de cita vive dentro de él ni sus espacios son
 * ruido (la sangría de Python, las columnas alineadas). Un
 * bloque ``` (cerrado, o abierto al final mientras llega) y
 * un tramo `en línea` se cambian por un marcador privado
 * antes de cualquier limpieza y vuelven intactos después.
 * Auditoría del PC (2026-12-09), la misma cura que el
 * móvil (#504): «`lista[5]`» perdía el índice como
 * marcador fuera de rango, y la ordenación de espacios
 * aplanaba la sangría dentro de los bloques — también en
 * el documento de Prensa, que llama aquí siempre con
 * conteo (0 sin fuentes: todo índice caía).
 */
const CODE_RE = /```[\s\S]*?(?:```|$)|`[^`\n]+`/g;
const MASK_OPEN = "\uE000";
const MASK_CLOSE = "\uE001";

/** Aparta el código; `null` si el texto ya trae los caracteres del marcador. */
export function maskCode(text: string): { masked: string; pieces: string[] } | null {
  if (text.includes(MASK_OPEN) || text.includes(MASK_CLOSE)) return null;
  const pieces: string[] = [];
  const masked = text.replace(CODE_RE, (piece) => {
    pieces.push(piece);
    return `${MASK_OPEN}${pieces.length - 1}${MASK_CLOSE}`;
  });
  return { masked, pieces };
}

/** Devuelve a su sitio el código que maskCode apartó. */
export function unmaskCode(text: string, pieces: string[]): string {
  return text.replace(/\uE000(\d+)\uE001/g, (_m, i: string) => pieces[Number(i)] ?? "");
}

/**
 * Un marcador que repite el de justo antes cae: pegados
 * («[2] [2]»), a través de un punto («[1]. [1]»), con el
 * espacio antes del punto («[1] . [1]») o con su propio
 * punto («[1]. [1].»). Entre los dos solo caben espacios o
 * tabuladores y como mucho un signo de fin de frase, y los
 * números tienen que coincidir. Un marcador pegado a una
 * palabra o a otro corchete («m[1][1]», «arr[2]») es un
 * índice, no una cita; uno que abre un párrafo nuevo es la
 * cita de ese párrafo. Llega del móvil (#492, #498), con su
 * misma batería de casos.
 */
function dropRepeatedMarkers(text: string): string {
  const markers = [...text.matchAll(/\[(\d+)\]/g)].filter((m) => {
    const before = text[m.index - 1];
    return before === undefined || !/[\p{L}\p{N}_\]]/u.test(before);
  });
  if (markers.length < 2) return text;
  const drops: Array<[number, number]> = [];
  let prevNum: string | null = null;
  let prevEnd = -1;
  for (const m of markers) {
    const start = m.index;
    if (prevNum !== null && m[1] === prevNum) {
      const gap = text.slice(prevEnd, start);
      if (/^[ \t]*[.!?]?[ \t]*$/.test(gap)) {
        let end = start + m[0].length;
        if (/[.!?]/.test(gap) && /[.!?]/.test(text[end] ?? "")) end += 1;
        drops.push([start, end]);
        continue;
      }
    }
    prevNum = m[1]!;
    prevEnd = start + m[0].length;
  }
  if (drops.length === 0) return text;
  let out = "";
  let cursor = 0;
  for (const [a, b] of drops) {
    out += text.slice(cursor, a);
    cursor = b;
  }
  return out + text.slice(cursor);
}

/**
 * Los marcadores que quedan tras el último punto entran en
 * la frase («…menú [3]. [2]» → «…menú [3][2].»), solo al
 * final del texto y solo cuando la frase ya acaba en un
 * marcador. Llega del móvil (#492).
 */
function moveTrailingMarkersInside(text: string): string {
  const m = /(\[\d+\])[ \t]*([.!?])((?:[ \t]*\[\d+\])+)[ \t]*$/.exec(text);
  if (!m) return text;
  const moved = m[3]!.replace(/[ \t]/g, "");
  return text.slice(0, m.index) + m[1] + moved + m[2];
}

export function cleanCitations(text: string, sourceCount: number | undefined): string {
  const mask = maskCode(text);
  const cleaned = cleanProse(mask ? mask.masked : text, sourceCount);
  return mask ? unmaskCode(cleaned, mask.pieces) : cleaned;
}

function cleanProse(text: string, sourceCount: number | undefined): string {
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

  // Paso 3b (del móvil): con conteo conocido, un marcador
  // repetido se muestra una vez y los que quedan tras el
  // último punto entran en la frase.
  if (sourceCount !== undefined) {
    out = dropRepeatedMarkers(out);
    out = moveTrailingMarkersInside(out);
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
