/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda de curas cruzadas de cortesía (§B-162): la batería del módulo
 * compartido `courtesy.ts` y de las superficies que envuelve. Fuente:
 * la verificación línea a línea del móvil publicado 0.1.128 contra PC
 * (`VERIFICACION-CRUZADA-0128-PC.md`, 2026-11-28) y la prep firmada
 * `estudios/PREP-CURAS-CRUZADAS-CORTESIA.md`. Un caso es una fila de
 * `it.each` o un `it` suelto; la partición por pieza va en cada
 * describe (X-2: 17 = 12R/5V · D10: 14 = 9R/5V · X-3: 12 = 7R/5V).
 */

import { describe, it, expect } from "vitest";
import { extractRememberFact, extractImplicitFact } from "./rememberRouter.js";
import { extractReminderAction, extractTimerAction } from "./actionRouter.js";
import { extractToolAction } from "./toolRouter.js";

// ---------------------------------------------------------------------
// Pieza X-2 (MEDIA): los hechos guardan la cortesía en la memoria larga.
// El módulo nace adoptado del móvil publicado y los dos extractores de
// rememberRouter se envuelven con su classifyPeelingCourtesy y la
// puerta de la cópula (sameCapture: () => true).
// ---------------------------------------------------------------------

describe("X-2 · el módulo de la pela (nace con la pieza)", () => {
  it("peelTrailingCourtesy pela dos encadenadas: agradecimiento y emoji", async () => {
    const { peelTrailingCourtesy } = await import("./courtesy.js");
    expect(peelTrailingCourtesy("lista mis notas, gracias 🙏")).toBe("lista mis notas");
  });

  it("peelTrailingCourtesy no pela un título: la forma con mayúscula es contenido", async () => {
    const { peelTrailingCourtesy } = await import("./courtesy.js");
    expect(peelTrailingCourtesy("la canción se llama Por favor")).toBe("la canción se llama Por favor");
  });

  it("peelTrailingCourtesy nunca deja el texto vacío", async () => {
    const { peelTrailingCourtesy } = await import("./courtesy.js");
    expect(peelTrailingCourtesy("por favor")).toBe("por favor");
  });

  it("§B-396: la pela sigue pelando tras una corrida larga de espacios, y no pela lo que no termina en forma", async () => {
    const { peelTrailingCourtesy } = await import("./courtesy.js");
    // La puerta de la condición necesaria no cambia el desenlace:
    // la forma al final pela igual con mil espacios delante.
    expect(peelTrailingCourtesy("recuérdame" + " ".repeat(1000) + "por favor")).toBe("recuérdame");
    // Sin forma al final (la entrada hostil de la puerta de coste),
    // el texto queda intacto.
    const hostil = "recuérdame " + " ".repeat(3988) + "x";
    expect(peelTrailingCourtesy(hostil)).toBe(hostil);
  });

  it("classifyPeelingCourtesy: manda el pelado; si no clasifica, el crudo; tras la cópula con sameCapture, el crudo íntegro", async () => {
    const { classifyPeelingCourtesy } = await import("./courtesy.js");
    const corta = (t: string) => (t.startsWith("anota ") ? t.slice("anota ".length) : null);
    // El pelado clasifica: su captura, sin la cortesía.
    expect(classifyPeelingCourtesy("anota comprar pan, por favor", corta)).toBe("comprar pan");
    // El pelado no clasifica: manda el de siempre, sobre el crudo.
    const soloConCortesia = (t: string) => (t.includes("por favor") ? t : null);
    expect(classifyPeelingCourtesy("anota comprar pan, por favor", soloConCortesia)).toBe("anota comprar pan, por favor");
    // Tras la cópula, con sameCapture: la captura íntegra del crudo.
    const trasQue = (t: string) => (t.startsWith("anota que ") ? t.slice("anota que ".length) : null);
    expect(classifyPeelingCourtesy("anota que la contraseña es por favor", trasQue, undefined, () => true)).toBe(
      "la contraseña es por favor",
    );
  });
});

describe("X-2 · los hechos ya no guardan la cortesía final (explícito)", () => {
  it.each([
    ["recuerda que mi color favorito es el azul, por favor", "mi color favorito es el azul"],
    ["remember that my favorite color is blue, please", "my favorite color is blue"],
    ["lembre que minha cor favorita é azul, obrigado", "minha cor favorita é azul"],
    // Sin cópula tras la coma: manda la captura pelada.
    ["recuerda que el tren sale a las seis, por favor", "el tren sale a las seis"],
  ])("«%s» se guarda sin la cortesía", (input, content) => {
    expect(extractRememberFact(input)?.content).toBe(content);
  });

  it.each([
    // La cópula: la cortesía ES el contenido atribuido y se guarda íntegra.
    ["recuerda que mi contraseña es por favor", "mi contraseña es por favor"],
    ["lembre que minha senha é por favor", "minha senha é por favor"],
    ["recuerda que mi palabra favorita es gracias", "mi palabra favorita es gracias"],
  ])("guarda íntegro «%s»", (input, content) => {
    expect(extractRememberFact(input)?.content).toBe(content);
  });
});

describe("X-2 · los hechos ya no guardan la cortesía final (implícito)", () => {
  it.each([
    ["mi color favorito es el azul, por favor", "mi color favorito es el azul"],
    ["mi color favorito es el azul, gracias", "mi color favorito es el azul"],
    ["my favorite color is blue, please", "my favorite color is blue"],
    ["minha cor favorita é azul, por favor", "minha cor favorita é azul"],
  ])("«%s» se guarda sin la cortesía", (input, content) => {
    expect(extractImplicitFact(input)?.content).toBe(content);
  });

  it.each([
    ["mi palabra favorita es por favor", "mi palabra favorita es por favor"],
    // Sin cortesía: la envoltura no toca nada.
    ["mi color favorito es el azul", "mi color favorito es el azul"],
  ])("guarda íntegro «%s»", (input, content) => {
    expect(extractImplicitFact(input)?.content).toBe(content);
  });
});

// ---------------------------------------------------------------------
// Pieza D10 (MEDIA): el recordatorio completo y el temporizador no
// pelan la cortesía final. La misma envoltura de la pieza X-2 sobre
// actionRouter, con la forma de llamada del móvil para esta superficie
// (sin sameCapture: el recordatorio compone fecha y repetición sobre
// el texto) y la envoltura FUERA de la capa de repetición.
// ---------------------------------------------------------------------

const D10_NOW = new Date("2026-11-28T10:00:00");

describe("D10 · el recordatorio ya no guarda la cortesía en su texto", () => {
  it.each([
    ["recuérdame comprar leche, por favor", "comprar leche"],
    ["remind me to buy milk, please", "buy milk"],
    ["lembra-me de comprar leite, por favor", "comprar leite"],
    ["remind me to call mom 🙏", "call mom"],
  ])("«%s» → texto «%s»", (input, text) => {
    expect(extractReminderAction(input, D10_NOW)?.text).toBe(text);
  });

  it("con fecha: el texto sale sin la cortesía ni el espacio colgando, y la fecha es la misma", () => {
    const conCortesia = extractReminderAction("recuérdame comprar leche mañana, por favor", D10_NOW);
    const limpio = extractReminderAction("recuérdame comprar leche mañana", D10_NOW);
    expect(conCortesia?.text).toBe("comprar leche");
    expect(conCortesia?.dueAt).toBe(limpio?.dueAt);
  });

  it("con repetición: la envoltura va fuera de la capa de repetición y el ritmo se conserva", () => {
    const r = extractReminderAction("recuérdame todos los días tomar la pastilla, por favor", D10_NOW);
    expect(r?.text).toBe("tomar la pastilla");
    expect(r?.repeat).toBe("day");
  });

  it.each([
    // Lo dicho es el contenido: no se pela, en los dos árboles.
    ["recuérdame decir por favor", "decir por favor"],
    ["lembra-me de dizer obrigado", "dizer obrigado"],
    ["recuérdame comprar leche", "comprar leche"],
  ])("guarda íntegro «%s»", (input, text) => {
    expect(extractReminderAction(input, D10_NOW)?.text).toBe(text);
  });

  it("la observación compartida queda pinada: «recuérdame a las seis, por favor» no se mueve en silencio", () => {
    const r = extractReminderAction("recuérdame a las seis, por favor", D10_NOW);
    expect(r?.text).toBe(", por favor");
    expect(r?.dueAt).not.toBeNull();
  });
});

describe("D10 · el temporizador tolera la cortesía final", () => {
  it.each(["pon un temporizador de 5 minutos, por favor", "ponme un temporizador de 5 minutos, por favor", "set a timer for 5 minutes please"])(
    "«%s» → 300 000 ms",
    (input) => {
      expect(extractTimerAction(input)?.durationMs).toBe(300_000);
    },
  );

  it("sin cortesía: el mismo temporizador de siempre", () => {
    expect(extractTimerAction("pon un temporizador de 5 minutos")?.durationMs).toBe(300_000);
  });
});

// ---------------------------------------------------------------------
// Pieza X-3 (BAJA): el emoji desnudo al cerrar crea una nota basura.
// La pela de la cabeza común (toolRouter) admite el pictográfico
// desnudo solo del conjunto cerrado del módulo {🙏, 😊, 🙂}, tras una
// forma que clasifica por sí misma. El sufijo tras forma verbal, que
// admite cualquier pictográfico desde #115, no se toca.
// ---------------------------------------------------------------------

const X3_NOW = new Date("2026-11-28T10:00:00");

describe("X-3 · el pictográfico desnudo del conjunto cerrado se pela en la cabeza común", () => {
  it.each([
    ["crea una nota 🙏", "es"],
    ["save a note 🙏", "en"],
    ["salva uma nota 🙏", "pt"],
    ["crea una nota 🙏🙏", "es"],
  ])("«%s» → noteStarter (%s), no una nota con el emoji como cuerpo", (input, lang) => {
    expect(extractToolAction(input, X3_NOW)).toEqual({ kind: "noteStarter", lang });
  });

  it("«qué hora es 😊» → time: la ampliación vive en la cabeza común, no en la ruta de notas", () => {
    expect(extractToolAction("qué hora es 😊", X3_NOW)).toMatchObject({ kind: "time", lang: "es" });
  });

  it("«lista mis notas 😊» → noteList", () => {
    expect(extractToolAction("lista mis notas 😊", X3_NOW)).toEqual({ kind: "noteList", lang: "es" });
  });

  it("«anota 🙏» → null: una nota cuyo único contenido es la cortesía no se crea (dirección segura de PC, divergencia deliberada frente al móvil)", () => {
    expect(extractToolAction("anota 🙏", X3_NOW)).toBeNull();
  });

  it.each([
    // Tras dos puntos, el emoji es todo lo dictado: se sigue guardando.
    ["anota: 🙏", "🙏"],
    // Fuera del conjunto cerrado: se sigue guardando, como hoy.
    ["crea una nota 👍", "👍"],
    // En mitad del texto: el cuerpo va íntegro.
    ["anota el emoji 🙏 de su mensaje", "el emoji 🙏 de su mensaje"],
  ])("se sigue guardando «%s»", (input, body) => {
    expect(extractToolAction(input, X3_NOW)).toMatchObject({ kind: "noteSave", body });
  });

  it("«🙏» a secas sigue dando null: pelarlo dejaría la cadena vacía", () => {
    expect(extractToolAction("🙏", X3_NOW)).toBeNull();
  });

  it("el sufijo tras forma verbal no se toca: «crea una nota, por favor 🙏» → noteStarter", () => {
    expect(extractToolAction("crea una nota, por favor 🙏", X3_NOW)).toEqual({ kind: "noteStarter", lang: "es" });
  });
});
