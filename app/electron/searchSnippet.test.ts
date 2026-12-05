/**
 * UI B · UI-9: la búsqueda global enseña el hallazgo.
 * El módulo puro src/App/searchSnippet.ts recorta una
 * ventana de 90 caracteres alrededor de la coincidencia
 * (unas 30 antes) y devuelve los offsets de la
 * coincidencia SOBRE EL RECORTE, para pintarla en
 * fuerte. La búsqueda es literal primero y, si no
 * casa, sobre el texto plegado (sin acentos ni
 * mayúsculas) llevando el mapa de posiciones al
 * original. Sin coincidencia, la cabeza de hoy y
 * matchStart en −1.
 */
import { describe, expect, it } from "vitest";

import { snippetAround } from "../src/App/searchSnippet.ts";

describe("UI B · UI-9 · searchSnippet", () => {
  it("un texto corto vuelve entero con su coincidencia localizada (R)", () => {
    const r = snippetAround("La capital de Francia es París.", "Francia");
    expect(r.text).toBe("La capital de Francia es París.");
    expect(r.matchStart).toBe(14);
    expect(r.matchLength).toBe(7);
  });

  it("la coincidencia al principio de un texto largo abre la ventana en cero (R)", () => {
    const text = `Francia ${"x".repeat(200)}`;
    const r = snippetAround(text, "Francia");
    expect(r.text).toBe(text.slice(0, 90));
    expect(r.matchStart).toBe(0);
  });

  it("la coincidencia en el medio lleva unas treinta letras antes (R)", () => {
    const text = `${"a".repeat(100)}aguja${"b".repeat(100)}`;
    const r = snippetAround(text, "aguja");
    expect(r.text).toHaveLength(90);
    expect(r.matchStart).toBe(30);
    expect(r.text.slice(r.matchStart, r.matchStart + r.matchLength)).toBe("aguja");
  });

  it("la coincidencia al final clava la ventana al final del texto (R)", () => {
    const text = `${"a".repeat(190)}aguja`;
    const r = snippetAround(text, "aguja");
    expect(r.text).toBe(text.slice(105));
    expect(r.matchStart).toBe(85);
    expect(r.text.slice(r.matchStart)).toBe("aguja");
  });

  it("la búsqueda literal manda cuando la forma exacta está (R)", () => {
    const r = snippetAround("La Canción suena y la canción calla.", "Canción");
    expect(r.matchStart).toBe(3);
    expect(r.matchLength).toBe(7);
  });

  it("si la literal no casa, la plegada encuentra sin acentos ni mayúsculas y los offsets son del original (R)", () => {
    const r = snippetAround("La canción suena en la radio.", "CANCION");
    expect(r.matchStart).toBe(3);
    expect(r.matchLength).toBe(7);
    expect(r.text.slice(r.matchStart, r.matchStart + r.matchLength)).toBe("canción");
  });

  it("sin coincidencia vuelve la cabeza de noventa y matchStart en −1 (R)", () => {
    const text = "z".repeat(200);
    const r = snippetAround(text, "aguja");
    expect(r.text).toBe(text.slice(0, 90));
    expect(r.matchStart).toBe(-1);
    expect(r.matchLength).toBe(0);
  });

  it("la consulta en blanco es como no encontrar: la cabeza y −1 (R)", () => {
    const r = snippetAround("Un texto cualquiera.", "   ");
    expect(r.text).toBe("Un texto cualquiera.");
    expect(r.matchStart).toBe(-1);
  });
});
