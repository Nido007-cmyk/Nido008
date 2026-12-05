/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · F-7 (sonda): «Busca el contacto
 * de Laura Vega» respondió «No encontré a «Laura Vega» en
 * tus contactos» con la ficha viva en la Agenda (medido
 * en superficie, afL). La sonda fija las dos piezas puras
 * del camino: el extractor saca «Laura Vega» de la frase
 * y el filtro de la agenda la encuentra por inclusión
 * normalizada. Si las dos pasan, el defecto vive en el
 * cableado del turno bajo la escena (familia de F-8) y
 * esta batería es su testigo.
 */
import { describe, it, expect } from "vitest";
import { extractContactAction } from "./contactRouter.js";
import { filterContacts } from "../tools/contactSearch.js";

describe("auditoría final · F-7: la búsqueda de Laura Vega, por piezas", () => {
  it("el extractor saca el nombre entero de la frase medida", () => {
    const a = extractContactAction("Busca el contacto de Laura Vega");
    expect(a?.kind).toBe("find");
    expect(a && "query" in a ? a.query : null).toBe("Laura Vega");
  });

  it("el filtro encuentra la ficha por el nombre normalizado", () => {
    const book = [{ name: "Laura Vega", phones: [{ number: "555 123 456" }] }];
    const found = filterContacts(book, "Laura Vega");
    expect(found).toHaveLength(1);
    expect(found[0]?.name).toBe("Laura Vega");
  });
});
