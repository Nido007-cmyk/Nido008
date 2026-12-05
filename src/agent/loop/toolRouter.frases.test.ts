/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * toolRouter.frases.test.ts — #115 (cola de adopciones de la casa):
 * el método de baterías de frases del enrutador, en la
 * forma que la casa adoptó con la partida #115: dos
 * listas por idioma sobre la misma superficie de
 * clasificación (`extractToolAction`), las que disparan
 * y las que no, con la cortesía pelada en los dos
 * extremos, el asunto en dos líneas, el asunto que
 * empieza por dígito, el modismo que no dispara y la
 * excepción que nombra el artefacto. 42 casos:
 * 23 que disparan (8 es / 8 en / 7 pt) y 19 que no
 * (7 es / 6 en / 6 pt). Dentro de los que disparan,
 * un caso por idioma corre además por la ejecución
 * con la herramienta apagada y cobra que la línea de
 * «desactivada» nombra la casa real del interruptor
 * (Ajustes → permisos del agente; la guarda de la adopción: el
 * mensaje de «está apagado» nombra el
 * interruptor que de verdad lo enciende).
 *
 * El recordatorio completo no es de esta superficie:
 * su entrada es `extractReminderAction` (actionRouter)
 * y el bucle los compone; la ruta de recordatorios
 * entra aquí por su forma de arranque, que sí vive en
 * `extractToolAction`.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  extractToolAction,
  resetConversationState,
  runToolAction,
  type ToolAction,
  type ToolRouterDeps,
} from "./toolRouter.js";

const NOW = new Date(2026, 10, 28, 10, 0); // sábado 28 nov 2026, 10:00 local

beforeEach(() => {
  resetConversationState();
});

function fire(phrase: string): ToolAction {
  const a = extractToolAction(phrase, NOW);
  expect(a, `debía disparar: «${phrase}»`).not.toBeNull();
  return a!;
}

function noFire(phrase: string): void {
  expect(extractToolAction(phrase, NOW), `no debía disparar: «${phrase}»`).toBeNull();
}

/** La ejecución con `save_note` apagada: la línea de
 * «desactivada» debe nombrar la casa real del
 * interruptor en el idioma de la acción. */
async function disabledLine(action: ToolAction): Promise<string> {
  const deps: ToolRouterDeps = {
    dispatch: async () => ({ status: "executed", text: "ok" }),
    isDisabled: (t) => t === "save_note",
    now: () => NOW,
  };
  const out = await runToolAction(action, deps);
  return out.response;
}

// ---------------------------------------------------------------------
// Español · disparan (8)
// ---------------------------------------------------------------------

describe("#115 · frases que disparan · español", () => {
  it("directa canónica de nota, y su línea de desactivada nombra Ajustes", async () => {
    const a = fire("anota que el tren sale a las seis");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("el tren sale a las seis");
    const line = await disabledLine(a);
    // Curas #115 (H-4): la frase ENTERA asentada, no tres toContain:
    // cualquier otra casa que contenga «Ajustes» ya no pasa en verde.
    expect(line).toBe("La herramienta «save_note» está desactivada. Puedes activarla en Ajustes, en los permisos del agente.");
  });

  it("directa canónica de recordatorio (su forma de arranque)", () => {
    const a = fire("recuérdame");
    expect(a.kind).toBe("reminderStarter");
    expect(a.lang).toBe("es");
  });

  it("con cortesía al abrir: el evento", () => {
    const a = fire("por favor, crea un evento mañana a las 10: reunión con Ana");
    expect(a.kind).toBe("calendarCreate");
    expect(a.lang).toBe("es");
  });

  it("con cortesía al cerrar: el arranque de recordatorio", () => {
    const a = fire("recuérdame, por favor");
    expect(a.kind).toBe("reminderStarter");
    expect(a.lang).toBe("es");
  });

  it("con cortesía al cerrar: el arranque de nota", () => {
    const a = fire("crea una nota, por favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("el asunto en dos líneas: la nota guarda las dos", () => {
    const a = fire("anota que el tren sale a las seis\ny llega a las ocho");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("el tren sale a las seis y llega a las ocho");
  });

  it("el asunto empieza por dígito: la nota lo guarda entero", () => {
    const a = fire("anota 3 kilos de arroz para el viernes");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("3 kilos de arroz para el viernes");
  });

  it("variante léxica asentada: apúntame", () => {
    const a = fire("apúntame que el tren sale a las seis");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("el tren sale a las seis");
  });
});

// ---------------------------------------------------------------------
// Inglés · disparan (8)
// ---------------------------------------------------------------------

describe("#115 · phrases that fire · English", () => {
  it("canonical direct: the time", () => {
    const a = fire("what time is it");
    expect(a.kind).toBe("time");
    expect(a.lang).toBe("en");
  });

  it("canonical direct: the NIDO message", () => {
    const a = fire("send a nido message to Ana: running late");
    expect(a.kind).toBe("nidoSend");
    expect(a.lang).toBe("en");
    if (a.kind === "nidoSend") expect(a.to).toBe("Ana");
  });

  it("opening courtesy: the event", () => {
    const a = fire("please create an event tomorrow at 10: meeting with Ana");
    expect(a.kind).toBe("calendarCreate");
    expect(a.lang).toBe("en");
  });

  it("closing courtesy: the reminder starter", () => {
    const a = fire("remind me, please");
    expect(a.kind).toBe("reminderStarter");
    expect(a.lang).toBe("en");
  });

  it("closing courtesy: the note starter", () => {
    const a = fire("save a note, please");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("en");
  });

  it("two-line subject: the note keeps both lines", () => {
    const a = fire("take a note saying the train leaves at six\nand arrives at eight");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("en");
    if (a.kind === "noteSave") expect(a.body).toBe("the train leaves at six and arrives at eight");
  });

  it("digit-first subject: the note keeps it whole", () => {
    const a = fire("write a note: 3 kilos of rice for Friday");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("en");
    if (a.kind === "noteSave") expect(a.body).toBe("3 kilos of rice for Friday");
  });

  it("settled lexical variant: jot down, and its disabled line names Settings", async () => {
    const a = fire("jot down that the train leaves at six");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("en");
    if (a.kind === "noteSave") expect(a.body).toBe("the train leaves at six");
    const line = await disabledLine(a);
    // Curas #115 (H-4): la frase entera asentada, como en la canónica.
    expect(line).toBe("The “save_note” tool is turned off. You can turn it on in Settings, in the agent permissions.");
  });
});

// ---------------------------------------------------------------------
// Portugués · disparan (7)
// ---------------------------------------------------------------------

describe("#115 · frases que disparam · português", () => {
  it("direta canônica de nota, e a sua linha de desativada nomeia os Ajustes", async () => {
    const a = fire("anota aí que o trem sai às seis");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("pt");
    if (a.kind === "noteSave") expect(a.body).toBe("o trem sai às seis");
    const line = await disabledLine(a);
    // Curas #115 (H-4): la frase entera asentada, como en la canónica.
    expect(line).toBe("A ferramenta “save_note” está desativada. Você pode ativá-la nos Ajustes, nas permissões do agente.");
  });

  it("direta canônica: as horas", () => {
    const a = fire("que horas são");
    expect(a.kind).toBe("time");
    expect(a.lang).toBe("pt");
  });

  it("com cortesia ao abrir: o evento", () => {
    const a = fire("por favor, cria um evento amanhã às 10: reunião com a Ana");
    expect(a.kind).toBe("calendarCreate");
    expect(a.lang).toBe("pt");
  });

  it("com cortesia ao fechar: o arranque de nota (cria)", () => {
    const a = fire("cria uma nota, por favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("pt");
  });

  it("com cortesia ao fechar: o arranque de nota (salva)", () => {
    const a = fire("salva uma nota, por favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("pt");
  });

  it("o assunto em duas linhas: a nota guarda as duas", () => {
    const a = fire("anota aí que o trem sai às seis\ne chega às oito");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("pt");
    if (a.kind === "noteSave") expect(a.body).toBe("o trem sai às seis e chega às oito");
  });

  it("o assunto começa por dígito: a nota guarda-o inteiro", () => {
    const a = fire("anota aí: 3 quilos de arroz para sexta");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("pt");
    if (a.kind === "noteSave") expect(a.body).toBe("3 quilos de arroz para sexta");
  });
});

// ---------------------------------------------------------------------
// Español · no disparan (7)
// ---------------------------------------------------------------------

describe("#115 · frases que no disparan · español", () => {
  it("el modismo con la palabra de la ruta: dar la nota", () => {
    noFire("eso fue dar la nota en la fiesta");
  });

  it("la palabra de la ruta en su otro sentido: la nota es la calificación", () => {
    noFire("qué mala nota sacó en el examen");
  });

  it("la pregunta de cómo se hace, con «con» y sin artefacto", () => {
    noFire("¿cómo creo una nota con la aplicación?");
  });

  it("la petición a mitad de frase, sin anclaje", () => {
    noFire("mi hermana siempre anota que el tren sale temprano");
  });

  it("la cortesía sola, sin petición", () => {
    noFire("por favor, gracias");
  });

  it("la palabra de otra ruta en su forma engañosa: la nota física al calendario de la cocina", () => {
    noFire("pon la nota en el calendario de la cocina");
  });

  it("el nombre de la ruta como cosa, en una noticia: la agenda del congreso", () => {
    noFire("la agenda del congreso se publicó hoy");
  });
});

// ---------------------------------------------------------------------
// Inglés · no disparan (6)
// ---------------------------------------------------------------------

describe("#115 · phrases that do not fire · English", () => {
  it("the route word in a statement: a note left on the table", () => {
    noFire("she left a note on the table");
  });

  it("the idiom: a note of caution", () => {
    noFire("there was a note of caution in his voice");
  });

  it("the how-do-I question, with «with» and no artifact", () => {
    noFire("how do I create a note with the app?");
  });

  it("the request mid-sentence, unanchored", () => {
    noFire("my sister always writes a note saying the train leaves early");
  });

  it("politeness alone, no request", () => {
    noFire("please and thank you");
  });

  it("another route's word in its misleading form: the note on the fridge calendar", () => {
    noFire("put the note on the fridge calendar");
  });
});

// ---------------------------------------------------------------------
// Portugués · no disparan (6)
// ---------------------------------------------------------------------

describe("#115 · frases que não disparam · português", () => {
  it("a palavra da rota no outro sentido: a nota é a classificação", () => {
    noFire("ele tirou uma nota alta na prova");
  });

  it("o modismo: a nota de rodapé", () => {
    noFire("uma nota de rodapé explica o termo");
  });

  it("o verbo da rota a apontar para outra coisa: aponta para o céu", () => {
    noFire("aponta para o céu e faz um pedido");
  });

  it("a pergunta de como se faz, com «com» e sem artefacto", () => {
    noFire("como crio uma nota com o aplicativo?");
  });

  it("o pedido a meio da frase, sem âncora", () => {
    noFire("a minha irmã sempre anota que o trem sai cedo");
  });

  it("a cortesia sozinha, sem pedido", () => {
    noFire("por favor, obrigado");
  });
});

// ---------------------------------------------------------------------
// Curas de la auditoría profunda de #115 · H-2: la sobre-pela.
// La pela de la cabeza no distingue la cortesía dirigida a NIDO del
// contenido dictado que TERMINA en forma de cortesía, y la nota o la
// consulta de olvido se guardaban truncadas en silencio. La cura es la
// doble pasada: si la acción pelada captura contenido y el texto sin
// pelar clasifica al mismo tipo y lengua, manda la captura íntegra.
// Los seis casos son la tabla medida de la auditoría, por su cuerpo
// exacto; hoy los seis dan la captura truncada.
// ---------------------------------------------------------------------

describe("#115-curas · sobre-pela (H-2)", () => {
  it("el contenido que termina en «por favor» se guarda entero", () => {
    const a = fire("anota que hay que decir por favor");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("hay que decir por favor");
  });

  it("el contenido que termina en «please» se guarda entero", () => {
    const a = fire("anota la palabra please");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("la palabra please");
  });

  it("«say please» tras los dos puntos se guarda entero", () => {
    const a = fire("write a note: say please");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("en");
    if (a.kind === "noteSave") expect(a.body).toBe("say please");
  });

  it("«la contraseña es por favor» se guarda entero", () => {
    const a = fire("anota que la contraseña es por favor");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("la contraseña es por favor");
  });

  it("la consulta de olvido que termina en «please» va entera", () => {
    const a = fire("olvida la palabra please");
    expect(a.kind).toBe("memoryForget");
    expect(a.lang).toBe("es");
    if (a.kind === "memoryForget") expect(a.query).toBe("la palabra please");
  });

  it("«saying please»: manda la captura del texto sin pelar", () => {
    const a = fire("save a note saying please");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("en");
    if (a.kind === "noteSave") expect(a.body).toBe("please");
  });

  it("la nota que solo era la cortesía no se crea ni se resucita", () => {
    noFire("anota: por favor");
  });
});

// ---------------------------------------------------------------------
// Curas de la auditoría profunda de #115 · H-3: la bajo-pela.
// La pela solo conocía «por favor|please»: las variantes que la gente
// usa (porfa, porfavor pegado de dictado, gracias, pls, thanks, se faz
// favor, por gentileza, pfv, el emoji al cerrar) devolvían null o
// disparaban mal en los tres idiomas, y la pela podía destapar una
// puntuación final que mataba los patrones anclados a $. Cada forma
// aquí es una forma medida por la auditoría, afirmando tipo e idioma.
// ---------------------------------------------------------------------

describe("#115-curas · bajo-pela (H-3)", () => {
  it("es: «crea una nota, porfa» llega al arranque", () => {
    const a = fire("crea una nota, porfa");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("es: «crea una nota, porfavor» (la forma pegada del dictado)", () => {
    const a = fire("crea una nota, porfavor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("es: «crea una nota, gracias» llega al arranque", () => {
    const a = fire("crea una nota, gracias");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("en: «save a note, pls» llega al arranque", () => {
    const a = fire("save a note, pls");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("en");
  });

  it("en: «save a note, thank you» llega al arranque", () => {
    const a = fire("save a note, thank you");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("en");
  });

  it("en: «save a note, thanks» llega al arranque", () => {
    const a = fire("save a note, thanks");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("en");
  });

  it("pt: «salva uma nota, se faz favor» llega al arranque", () => {
    const a = fire("salva uma nota, se faz favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("pt");
  });

  it("pt: «salva uma nota, faz favor» llega al arranque", () => {
    const a = fire("salva uma nota, faz favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("pt");
  });

  it("pt: «salva uma nota, por gentileza» llega al arranque", () => {
    const a = fire("salva uma nota, por gentileza");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("pt");
  });

  it("pt: «salva uma nota, pfv» llega al arranque", () => {
    const a = fire("salva uma nota, pfv");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("pt");
  });

  it("es: el emoji al cerrar no mata el arranque («por favor 🙏»)", () => {
    const a = fire("crea una nota, por favor 🙏");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("en: el emoji al cerrar no mata el arranque («please 🙏»)", () => {
    const a = fire("save a note, please 🙏");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("en");
  });

  it("la doble cortesía no crea la nota basura: «crea una nota por favor gracias»", () => {
    const a = fire("crea una nota por favor gracias");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("«crea una nota porfa» es el arranque, no una nota con cuerpo «porfa»", () => {
    const a = fire("crea una nota porfa");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("la puntuación que la pela destapa no mata el patrón: «crea una nota. Por favor»", () => {
    const a = fire("crea una nota. Por favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("la puntuación que la pela destapa no mata el patrón: «crea una nota; por favor»", () => {
    const a = fire("crea una nota; por favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("guarda: la nota con cuerpo y cortesía al cerrar guarda su cuerpo", () => {
    const a = fire("anota que el tren sale a las seis, por favor");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("el tren sale a las seis");
  });

  it("guarda: la cortesía encadenada pela entera y el bucle termina", () => {
    const a = fire("crea una nota, por favor, por favor");
    expect(a.kind).toBe("noteStarter");
    expect(a.lang).toBe("es");
  });

  it("guarda: la cortesía sola a secas no dispara nada", () => {
    noFire("por favor");
  });

  it("guarda: el «gracias» de contenido no se lo come la ampliación", () => {
    const a = fire("anota que la carta dice gracias");
    expect(a.kind).toBe("noteSave");
    expect(a.lang).toBe("es");
    if (a.kind === "noteSave") expect(a.body).toBe("la carta dice gracias");
  });
});
