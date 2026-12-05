/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Segunda auditoría de Claude a PC (F-12): dos formas
 * naturales de temporizador sin efecto, y su familia.
 * Entran «programa(?:me)?» en español, «liga» en
 * portugués y la preposición «por» en las cuatro formas
 * con hueco, todo aditivo al final de cada alternancia.
 * Lo que no entra, nombrado: la etiqueta con «por» (la
 * forma natural es «para», que ya casa) y «prográmame»
 * acentuado (ninguna forma vigente trae enclítico
 * acentuado).
 */
import { describe, expect, it } from "vitest";
import { extractTimerAction, timerOutOfRange } from "./actionRouter.js";

describe("F-12 · los verbos y la preposición que faltaban", () => {
  it("las dos de Claude, con su duración exacta", () => {
    expect(extractTimerAction("programa un temporizador de 2 minutos")?.durationMs).toBe(120_000);
    expect(extractTimerAction("liga o temporizador de 3 minutos")?.durationMs).toBe(180_000);
  });
  it("la familia medida", () => {
    expect(extractTimerAction("programa el temporizador de 2 minutos")?.durationMs).toBe(120_000);
    expect(extractTimerAction("programame un temporizador de 2 minutos")?.durationMs).toBe(120_000);
    expect(extractTimerAction("liga um temporizador de 3 minutos")?.durationMs).toBe(180_000);
    expect(extractTimerAction("coloca um temporizador por 3 minutos")?.durationMs).toBe(180_000);
    expect(extractTimerAction("pon un temporizador por 2 minutos")?.durationMs).toBe(120_000);
    expect(extractTimerAction("temporizador por 3 minutos")?.durationMs).toBe(180_000);
  });
  it("el fuera de rango nuevo avisa en vez de caer a la charla", () => {
    expect(timerOutOfRange("programa un temporizador de 0 minutos")).toBe("zero");
  });
  it("negativos que se sostienen", () => {
    expect(extractTimerAction("programa una grabación de 2 minutos")).toBeNull();
    expect(extractTimerAction("programa un temporizador")).toBeNull();
    expect(extractTimerAction("liga para mim")).toBeNull();
    expect(extractTimerAction("pon un temporizador por la pasta")).toBeNull();
  });
  it("control de etiqueta intacto: «para la pasta» sigue firmando", () => {
    const t = extractTimerAction("pon un temporizador de 2 minutos para la pasta");
    expect(t?.durationMs).toBe(120_000);
    expect(t?.label).toBe("la pasta");
  });
});
