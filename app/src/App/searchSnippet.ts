/**
 * UI B · UI-9: el fragmento que enseña el hallazgo,
 * como módulo puro. La búsqueda global pintaba la
 * cabeza del texto y la coincidencia quedaba fuera:
 * este módulo recorta una ventana de 90 caracteres
 * alrededor de la coincidencia (unas 30 letras antes,
 * clavada a los bordes del texto) y devuelve los
 * offsets de la coincidencia SOBRE EL RECORTE, para
 * pintarla en fuerte.
 *
 * La búsqueda es literal primero (la forma exacta de
 * la persona) y, si no casa, sobre el texto plegado
 * (sin acentos ni mayúsculas) llevando el mapa de
 * posiciones al original: los offsets devueltos son
 * siempre del texto original. Sin coincidencia, la
 * cabeza de siempre y matchStart en −1.
 */

export interface SearchSnippet {
  text: string;
  matchStart: number;
  matchLength: number;
}

const WINDOW = 90;
const BEFORE = 30;

function foldChar(ch: string): string {
  return ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}


function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    for (const ch of foldChar(text[i])) {
      folded += ch;
      map.push(i);
    }
  }
  return { folded, map };
}

export function snippetAround(text: string, query: string): SearchSnippet {
  const q = query.trim();
  let matchAt = -1;
  let matchLen = 0;
  if (q.length > 0) {
    const literal = text.indexOf(q);
    if (literal >= 0) {
      matchAt = literal;
      matchLen = q.length;
    } else {
      const { folded, map } = foldWithMap(text);
      const foldedQuery = [...q].map((ch) => foldChar(ch)).join("");
      const at = foldedQuery.length > 0 ? folded.indexOf(foldedQuery) : -1;
      if (at >= 0) {
        matchAt = map[at];
        matchLen = map[at + foldedQuery.length - 1] - map[at] + 1;
      }
    }
  }
  if (matchAt < 0) {
    return { text: text.slice(0, WINDOW), matchStart: -1, matchLength: 0 };
  }
  let start = Math.max(0, matchAt - BEFORE);
  if (start + WINDOW > text.length) start = Math.max(0, text.length - WINDOW);
  return {
    text: text.slice(start, start + WINDOW),
    matchStart: matchAt - start,
    matchLength: matchLen,
  };
}
