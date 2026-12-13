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
import { extractToolAction, runToolAction, searchNotes } from "./toolRouter.js";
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

/**
 * Auditoría de la casa sobre la 0.1.146 del móvil (A-05), traída a PC: la puerta de coste
 * medía solo los extractores; la ejecución (runToolAction) no estaba
 * medida, y la búsqueda de notas recalculaba lo invariante por cada
 * nota. Aquí: muchas notas con cuerpos largos y la consulta hostil de
 * 4.000 caracteres, por las tres rutas que recorren las notas.
 */
describe("coste de runToolAction con muchas notas", () => {
  const NOTES = Array.from({ length: 1500 }, (_, i) => ({
    id: `n${i}`,
    title: `Nota ${i} receta de pan con flores ${i % 7}`,
    body: "Harina, agua, sal y levadura; amasar diez minutos y dejar reposar. ".repeat(15),
  }));
  const deps = {
    dispatch: async () => ({ status: "ok" as const, text: "ok" }),
    isDisabled: () => false,
    listNotes: async () => NOTES.map(({ id, title }) => ({ id, title })),
    listNotesFull: async () => NOTES,
  } as unknown as Parameters<typeof runToolAction>[1];
  const queries: Array<[string, string]> = [
    ["común", "receta flores"],
    ["sin coincidencia", "bicicleta montaña"],
    ["hostil", "pan ".repeat(1000)],
    ["hostil sin espacios", "x".repeat(N)],
  ];
  async function medianAsync(fn: () => Promise<unknown>): Promise<number> {
    await fn();
    const runs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      await fn();
      runs.push(performance.now() - t0);
    }
    return runs.sort((a, b) => a - b)[1];
  }
  for (const [label, q] of queries) {
    it(`«${label}»: buscar, leer y borrar por título bajo ${BUDGET_MS * 2} ms`, async () => {
      const actions = [
        { kind: "noteSearch", query: q, lang: "es" },
        { kind: "noteRead", query: q, lang: "es" },
        { kind: "noteDelete", target: { type: "one", query: q }, lang: "es" },
      ] as unknown as Array<Parameters<typeof runToolAction>[0]>;
      for (const a of actions) {
        const ms = await medianAsync(() => runToolAction(a, deps));
        if (process.env.COST_PRINT) console.log(label, a.kind, ms.toFixed(1));
        expect(ms, `${a.kind} tardó ${ms.toFixed(1)} ms`).toBeLessThan(BUDGET_MS * 2);
      }
    });
  }
  it("la búsqueda pura da lo mismo que antes (equivalentes entre idiomas)", () => {
    const hits = searchNotes([{ title: "Flores", body: "" }, { title: "Pan", body: "con flowers" }, { title: "x", body: "y" }], "flowers");
    expect(hits.map((h) => h.title)).toEqual(["Flores", "Pan"]);
    expect(searchNotes([{ title: "Receta", body: "pan de flores" }], "pan flores").length).toBe(1);
    expect(searchNotes([{ title: "Receta", body: "pan" }], "pan flores")).toEqual([]);
  });
});

describe("A-05: la poda de blancos de norm() da lo mismo que /\\s+/g", () => {
  it("mismas salidas en blancos sueltos, tiras y blancos raros", () => {
    const inputs = ["a b", "a  b", "a\tb", "a \t b", "a\n\nb", " a ", "a b", "a　 b", "", "   ", "a\r\nb", "x  y"];
    for (const t of inputs) expect(t.replace(/\s{2,}|[^\S ]/g, " "), JSON.stringify(t)).toBe(t.replace(/\s+/g, " "));
  });
});
