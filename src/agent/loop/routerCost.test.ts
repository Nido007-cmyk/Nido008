/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * 0.1.33: puerta de regresión del COSTE del pre-router.
 *
 * El router determinista corre antes del modelo en cada mensaje (varias
 * veces por turno: ChatScreen clasifica, y el loop vuelve a clasificar y a
 * extraer). Hoy cuesta microsegundos, frente a cientos de ms del modelo;
 * el peligro real no es la suma de patrones sino UNA regex con coste
 * cuadrático o peor ante una entrada larga (se encontró una: una tira de
 * miles de dígitos en la calculadora). El chat admite hasta 4.000
 * caracteres; aquí se prueban entradas hostiles de ese tamaño con un
 * presupuesto holgado (un caso lineal tarda ~1 ms; el cuadrático tardaba
 * >100 ms en un PC).
 */
import { describe, expect, it } from "vitest";
import { classifyIntent } from "./intent.js";
import { extractToolAction } from "./toolRouter.js";
import { extractCalcAction, extractReminderAction, extractTimerAction } from "./actionRouter.js";
import { extractContactAction } from "./contactRouter.js";

const N = 4000; // maxLength del campo de chat
const HOSTILE: Array<[string, string]> = [
  ["letras", "a".repeat(N)],
  ["espacios", "recuérdame " + " ".repeat(N - 12) + "x"],
  ["dígitos", "cuánto es " + "1".repeat(N - 11) + "+"],
  ["dígitos sin gatillo", "1".repeat(N - 1) + "+"],
  ["paréntesis", "cuánto es " + "(".repeat(N - 11) + "1"],
  ["destinatario", "manda un mensaje a " + "Ana ".repeat((N - 30) / 4) + "que hola"],
  ["fechas", "recuérdame " + "mañana a las 9 ".repeat(Math.floor((N - 11) / 15))],
  ["moneda", "convierte " + "100 dólares ".repeat(Math.floor((N - 20) / 12)) + "a euros"],
  ["repetición", "recuérdame " + "cada ".repeat(Math.floor((N - 20) / 5)) + "lunes"],
  ["prosa", "Estoy pensando en cambiar de trabajo porque me estresa, ".repeat(Math.floor(N / 57))],
];
const EXTRACTORS: Array<[string, (s: string) => unknown]> = [
  ["classifyIntent", classifyIntent],
  ["extractToolAction", (s) => extractToolAction(s)],
  ["extractReminderAction", (s) => extractReminderAction(s)],
  ["extractCalcAction", extractCalcAction],
  ["extractTimerAction", extractTimerAction],
  ["extractContactAction", extractContactAction],
];
const BUDGET_MS = 60;

function medianMs(fn: () => void): number {
  fn(); // calentamiento
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  return runs.sort((a, b) => a - b)[1];
}

describe("coste del pre-router con entradas hostiles del tamaño máximo", () => {
  for (const [label, text] of HOSTILE) {
    it(`«${label}» (${text.length} caracteres) no se dispara en ningún extractor`, () => {
      for (const [name, fn] of EXTRACTORS) {
        const ms = medianMs(() => fn(text));
        expect(ms, `${name} tardó ${ms.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
      }
    });
  }

  it("la calculadora rechaza una «cuenta» de más de 120 caracteres sin evaluarla", () => {
    expect(extractCalcAction("cuánto es " + "1".repeat(200) + "+1")).toBeNull();
    // Una cuenta normal sigue funcionando.
    expect(extractCalcAction("cuánto es 245 * 38")?.result).toBe(9310);
  });
});

describe("curas #115 · H-6: el tope de 600 va antes de pelar", () => {
  // Auditoría profunda de #115, H-6: la pela es un bucle sobre la
  // cadena entera (cuadrático en una cola de cortesías) y corría
  // ANTES del tope de 600 de la cabeza: un pegado de 30.000
  // caracteres costaba ~220-230 ms medidos por llamada en una sola
  // extracción, y el chat admite 4.000. El enrutador ya rehúsa lo
  // que pasa de 600: el tope se cobra sobre el texto limpio, antes
  // de pelar, y la pela opera solo sobre ≤600 caracteres.
  it("una cola de cortesías de 30.000 caracteres se rehúsa por el tope, sin pelarla", () => {
    const hostile = "por favor ".repeat(3000);
    expect(hostile.length).toBe(30_000);
    expect(extractToolAction(hostile)).toBeNull();
    const ms = medianMs(() => extractToolAction(hostile));
    expect(ms, `extractToolAction tardó ${ms.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
  });
});
