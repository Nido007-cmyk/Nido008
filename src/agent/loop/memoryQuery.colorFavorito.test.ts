/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · F-4: el dato «mi color
 * favorito es el verde» consta en el almacén (la vista
 * de Memoria lo enseña) y la pregunta directa «¿Cuál es
 * mi color favorito?» NO lo traía al turno: el turno
 * cayó al modelo, que contestó «Mi favorito es el
 * azul», un color inventado (medido en superficie,
 * af3c). La ruta determinista de memoria debe citar el
 * hecho guardado en los tres idiomas. Nace contra la
 * punta 7742b6f para fijar dónde se pierde: si la ruta
 * responde bien aquí, el defecto vive en el cableado
 * del turno y esta batería es su testigo.
 */
import { describe, it, expect } from "vitest";
import {
  answerMemoryQuery,
  memoryGateHit,
  type MemoryQueryData,
} from "./memoryQuery.js";

const MEM: MemoryQueryData = {
  facts: [
    { content: "mi gato se llama Simba", category: "general" },
    { content: "mi color favorito es el verde", category: "preference" },
    { content: "me gusta el té", category: "preference" },
  ],
  people: [],
};

describe("auditoría final · F-4: el color favorito guardado llega a la respuesta", () => {
  it("la puerta de memoria reconoce la pregunta en los tres idiomas", () => {
    expect(memoryGateHit("¿Cuál es mi color favorito?", MEM)).toBe(true);
    expect(memoryGateHit("What is my favorite color?", MEM)).toBe(true);
    expect(memoryGateHit("Qual é a minha cor favorita?", MEM)).toBe(true);
  });

  it("la respuesta determinista cita el verde guardado, no un color inventado", () => {
    const es = answerMemoryQuery("¿Cuál es mi color favorito?", MEM, "es");
    expect(es).not.toBeNull();
    expect(es).toContain("verde");
    const en = answerMemoryQuery("What is my favorite color?", MEM, "en");
    expect(en).not.toBeNull();
    expect(en).toContain("verde");
    const pt = answerMemoryQuery("Qual é a minha cor favorita?", MEM, "pt");
    expect(pt).not.toBeNull();
    expect(pt).toContain("verde");
  });
});
