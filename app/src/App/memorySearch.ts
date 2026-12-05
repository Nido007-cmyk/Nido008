/**
 * UI B · UI-7: el buscador de la Memoria, como módulo
 * puro. Filtra las cuatro listas (hechos, notas,
 * personas, recordatorios) con la regla del buscador
 * de Ajustes: el plegado de mayúsculas y acentos de
 * settingsSearch y cada palabra de la consulta
 * presente en el texto buscable de la fila.
 *
 * El texto buscable es el de la persona: el hecho por
 * su contenido, la nota por su título y su cuerpo, la
 * persona por su nombre y sus notas, el recordatorio
 * por su texto. La etiqueta de vencimiento del
 * recordatorio NO se busca: buscar «mañana» no puede
 * traer todos los de mañana.
 *
 * Con la consulta en blanco devuelve null: sin
 * búsqueda no hay resultados, hay pestañas.
 */
import { foldSettingsSearchText } from "./settingsSearch.ts";

export type MemorySearchKind = "facts" | "notes" | "people" | "reminders";

export interface MemorySearchData {
  facts: { id: string; content: string }[];
  notes: { id: string; title: string; body: string }[];
  people: { id: string; name: string; notes?: string }[];
  reminders: { id: string; text: string; dueLabel: string | null }[];
}

export interface MemorySearchHit {
  kind: MemorySearchKind;
  row: { id: string };
  primary: string;
  secondary?: string;
}

function matchesAll(haystack: string, words: string[]): boolean {
  const folded = foldSettingsSearchText(haystack);
  return words.every((w) => folded.includes(w));
}

export function filterMemoryRows(
  data: MemorySearchData,
  query: string,
): MemorySearchHit[] | null {
  const words = foldSettingsSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const hits: MemorySearchHit[] = [];
  for (const row of data.facts) {
    if (matchesAll(row.content, words)) {
      hits.push({ kind: "facts", row, primary: row.content });
    }
  }
  for (const row of data.notes) {
    if (matchesAll(`${row.title} ${row.body}`, words)) {
      hits.push({ kind: "notes", row, primary: row.title, secondary: row.body });
    }
  }
  for (const row of data.people) {
    if (matchesAll(`${row.name} ${row.notes ?? ""}`, words)) {
      hits.push({
        kind: "people",
        row,
        primary: row.name,
        secondary: row.notes ? row.notes : undefined,
      });
    }
  }
  for (const row of data.reminders) {
    if (matchesAll(row.text, words)) {
      hits.push({ kind: "reminders", row, primary: row.text });
    }
  }
  return hits;
}
