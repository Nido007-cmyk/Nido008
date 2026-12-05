/**
 * UI B · UI-7: el buscador de la Memoria. El módulo puro
 * src/App/memorySearch.ts filtra las cuatro listas con
 * la regla del buscador de Ajustes (plegado de
 * mayúsculas y acentos, cada palabra de la consulta
 * presente) y devuelve null con la consulta en blanco:
 * sin búsqueda no hay resultados, hay pestañas.
 *
 * El recordatorio se busca por su texto, NO por su
 * etiqueta de vencimiento: buscar «mañana» no puede
 * traer todos los de mañana.
 */
import { describe, expect, it } from "vitest";

import { filterMemoryRows, type MemorySearchData } from "../src/App/memorySearch.ts";

const data: MemorySearchData = {
  facts: [
    { id: "f1", content: "La canción favorita de Laura es una habanera" },
    { id: "f2", content: "El taller cierra los lunes" },
  ],
  notes: [
    { id: "n1", title: "Receta de pan", body: "Harina, agua y paciencia" },
    { id: "n2", title: "Viaje", body: "El tren sale de Valencia a las ocho" },
  ],
  people: [
    { id: "p1", name: "Laura", notes: "Le gustan los tulipanes" },
    { id: "p2", name: "Andrés", notes: "" },
  ],
  reminders: [
    { id: "r1", text: "Llamar al taller por la rueda", dueLabel: "mañana" },
    { id: "r2", text: "Comprar harina", dueLabel: "el viernes" },
  ],
};

describe("UI B · UI-7 · memorySearch", () => {
  it("la consulta en blanco devuelve null (sin búsqueda, las pestañas mandan) (R)", () => {
    expect(filterMemoryRows(data, "")).toBeNull();
    expect(filterMemoryRows(data, "   ")).toBeNull();
  });

  it("un hecho casa por su contenido, sin mayúsculas ni acentos (R)", () => {
    const hits = filterMemoryRows(data, "CANCION");
    expect(hits).toHaveLength(1);
    expect(hits?.[0]).toMatchObject({ kind: "facts", primary: data.facts[0].content });
    expect(hits?.[0].row.id).toBe("f1");
  });

  it("cada palabra de la consulta tiene que estar presente (R)", () => {
    expect(filterMemoryRows(data, "cancion laura")).toHaveLength(1);
    expect(filterMemoryRows(data, "cancion pedro")).toHaveLength(0);
  });

  it("una nota casa por su título y por su cuerpo, con el cuerpo de secundario (R)", () => {
    const byTitle = filterMemoryRows(data, "receta");
    expect(byTitle).toHaveLength(1);
    expect(byTitle?.[0]).toMatchObject({ kind: "notes", primary: "Receta de pan", secondary: "Harina, agua y paciencia" });
    const byBody = filterMemoryRows(data, "valencia");
    expect(byBody).toHaveLength(1);
    expect(byBody?.[0].row.id).toBe("n2");
  });

  it("una persona casa por su nombre y por sus notas, con las notas de secundario (R)", () => {
    const byNotes = filterMemoryRows(data, "tulipanes");
    expect(byNotes).toHaveLength(1);
    expect(byNotes?.[0]).toMatchObject({ kind: "people", primary: "Laura", secondary: "Le gustan los tulipanes" });
    expect(filterMemoryRows(data, "andres")).toHaveLength(1);
  });

  it("el recordatorio se busca por su texto y NO por su etiqueta de vencimiento (R)", () => {
    expect(filterMemoryRows(data, "mañana")).toHaveLength(0);
    const hits = filterMemoryRows(data, "taller");
    expect(hits?.map((h) => h.row.id)).toEqual(["f2", "r1"]);
    expect(hits?.[1]).toMatchObject({ kind: "reminders", primary: "Llamar al taller por la rueda" });
  });

  it("el orden es el de las clases (hechos, notas, personas, recordatorios) y dentro, el de las filas (R)", () => {
    const hits = filterMemoryRows(data, "la");
    expect(hits?.map((h) => h.kind)).toEqual(["facts", "notes", "people", "reminders"]);
    expect(hits?.map((h) => h.row.id)).toEqual(["f1", "n2", "p1", "r1"]);
  });

  it("sin aciertos devuelve la lista vacía, no null (R)", () => {
    expect(filterMemoryRows(data, "xilófono")).toEqual([]);
  });
});
