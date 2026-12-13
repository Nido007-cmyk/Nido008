/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Auditoría 0.1.146 del móvil (C-01), traída a PC: la ventana de turnos.
 */
import { describe, expect, it } from "vitest";
import { TURN_PAGE, earlierTurnWindow, firstShownTurn, initialTurnWindow } from "./turnWindow.ts";

describe("ventana de turnos del chat", () => {
  it("una conversación corta se pinta entera; una larga, sus últimos TURN_PAGE", () => {
    expect(initialTurnWindow(10)).toBe(0);
    expect(initialTurnWindow(500)).toBe(500 - TURN_PAGE);
  });
  it("«Ver mensajes anteriores» trae una tanda y no pasa del principio", () => {
    expect(earlierTurnWindow(440)).toBe(440 - TURN_PAGE);
    expect(earlierTurnWindow(20)).toBe(0);
  });
  it("el buscador y el salto global amplían la ventana hasta su turno", () => {
    expect(firstShownTurn(440, 500, 12, null)).toBe(12);
    expect(firstShownTurn(440, 500, null, 7)).toBe(7);
    expect(firstShownTurn(440, 500, 470, null)).toBe(440);
  });
  it("una conversación que se acorta no se queda en blanco", () => {
    expect(firstShownTurn(440, 3, null, null)).toBe(2);
    expect(firstShownTurn(0, 0, null, null)).toBe(0);
  });
});
