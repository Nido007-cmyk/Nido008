/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte de las formas de temporizador de los lotes
 * 0.1.132 (E-3 y su barrido) y 0.1.133 (hallazgo 7 de
 * Claude) del móvil a PC (auditoría de Claude a PC: las
 * formas naturales de temporizador caían al modelo;
 * verificación de la casa en VERIFICACION-CLAUDE-PC-
 * 27620e2): la tabla TIMER_FORMS de PC era la anterior a
 * esos lotes — sin «cronómetro», sin el artículo definido,
 * sin las preposiciones vecinas de cada lengua («en»,
 * «a», «to», «on», «em», «para») y sin «coloca» como
 * verbo es — y siete formas medidas daban null en PC y
 * su duración en el móvil. La sonda es la de la
 * verificación, corrida idéntica en los dos árboles, con
 * el control que ya casaba en ambos.
 */
import { describe, expect, it } from "vitest";
import { extractTimerAction } from "./actionRouter.js";

describe("porte 0.1.132/0.1.133 · las formas naturales de temporizador (F-11)", () => {
  it.each([
    ["set the timer to 3 minutes", 180_000],
    ["pon el temporizador en 3 minutos", 180_000],
    ["coloca o temporizador em 3 minutos", 180_000],
    ["pon el temporizador a 3 minutos", 180_000],
    ["put the timer on for 3 minutes", 180_000],
    ["põe o temporizador para 3 minutos", 180_000],
    ["pon un cronómetro de 5 minutos", 300_000],
  ])("«%s» da su duración (%i ms)", (frase, ms) => {
    expect(extractTimerAction(frase)?.durationMs).toBe(ms);
  });

  it("el control que ya casaba sigue casando", () => {
    expect(extractTimerAction("set a timer for 3 minutes")?.durationMs).toBe(180_000);
    expect(extractTimerAction("pon un temporizador de 5 minutos")?.durationMs).toBe(300_000);
  });

  it("la forma sin duración válida sigue sin ser temporizador", () => {
    expect(extractTimerAction("pon el temporizador en la cocina")).toBeNull();
    expect(extractTimerAction("set the timer to the kitchen")).toBeNull();
  });
});

describe("cobertura AC · las combinaciones de la tabla TIMER_FORMS", () => {
  it.each([
    // «coloca» (el verbo nuevo es) cruzado con sus preposiciones y nombres.
    ["coloca el temporizador a 3 minutos", 180_000],
    ["coloca el temporizador en 3 minutos", 180_000],
    ["coloca un cronómetro de 5 minutos", 300_000],
    ["coloca un temporizador para 10 minutos", 600_000],
    // Los verbos viejos con las preposiciones nuevas.
    ["inicia el temporizador en 3 minutos", 180_000],
    ["activa un temporizador para 10 minutos", 600_000],
    ["empieza el cronómetro a 2 minutos", 120_000],
    ["ponme un temporizador en 4 minutos", 240_000],
    // El nombre desnudo con las preposiciones nuevas.
    ["temporizador en 3 minutos", 180_000],
    ["cronómetro a 5 minutos", 300_000],
    // Inglés: el verbo nuevo con las formas viejas y el nombre desnudo.
    ["start the timer for 3 minutes", 180_000],
    ["start a timer to 5 minutes", 300_000],
    ["timer to 3 minutes", 180_000],
    ["timer for 10 minutes", 600_000],
    // Portugués: los demás verbos de su fila.
    ["ativa o temporizador para 3 minutos", 180_000],
    ["começa o cronômetro em 5 minutos", 300_000],
    ["ponha um temporizador de 10 minutos", 600_000],
    ["inicia um cronômetro para 2 minutos", 120_000],
    // La duración en letra entra por el mismo camino.
    ["pon un temporizador de cinco minutos", 300_000],
  ])("«%s» da su duración (%i ms)", (frase, ms) => {
    expect(extractTimerAction(frase)?.durationMs).toBe(ms);
  });

  it("la etiqueta se conserva con las formas nuevas", () => {
    const a = extractTimerAction("pon un temporizador de 3 minutos para la pasta");
    expect(a?.durationMs).toBe(180_000);
    expect(a?.label).toBe("la pasta");
    const b = extractTimerAction("coloca el temporizador a 3 minutos para los huevos");
    expect(b?.durationMs).toBe(180_000);
    expect(b?.label).toBe("los huevos");
  });

  it.each([
    "activa el cronómetro",
    "inicia el temporizador en la cocina",
    "start the timer",
    "coloca o temporizador na cozinha",
  ])("sin duración válida, «%s» sigue sin ser temporizador", (frase) => {
    expect(extractTimerAction(frase)).toBeNull();
  });
});
