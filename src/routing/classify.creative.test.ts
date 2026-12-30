/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

// 0.1.34 (prueba física, Tab A9+): el ejemplo «Cocina creativa» del
// carrusel buscaba en la enciclopedia offline y la respuesta quedaba en
// «[1] Quesadilla [2] Ginataang langka». Pedir ideas o un texto creativo
// no se busca: lo responde el modelo.
import { describe, expect, it } from "vitest";
import { classifyTask, isCreativeRequest, isRetrievalIrrelevant } from "./classify.js";

describe("peticiones creativas sin búsqueda offline", () => {
  it.each([
    "Tengo arroz, frijoles, cebolla, tomate y queso. ¿Qué puedo cocinar con esto? Dame 3 ideas con instrucciones.",
    "I have rice, beans, onion, tomato and cheese. What can I cook with this? Give me 3 ideas with instructions.",
    "Tenho arroz, feijão, cebola, tomate e queijo. O que posso cozinhar com isso? Dê-me 3 ideias com instruções.",
    "escribe un poema corto sobre el mar",
    "write me a story about a dragon",
    "me dá três ideias de presente",
  ])("%s", (q) => {
    expect(isRetrievalIrrelevant(classifyTask(q))).toBe(true);
  });

  it.each(["qué es la fotosíntesis", "dame información sobre Roma", "ideas de la ilustración francesa"])(
    "«%s» sigue buscando",
    (q) => {
      expect(isRetrievalIrrelevant(classifyTask(q))).toBe(false);
    },
  );
});

// 2026-10-30 (prueba física, Tab A9+): «Cuéntame un cuento largo sobre un
// zorro que vive en un faro» no casaba con ninguna forma creativa y el
// turno se iba a búsqueda; el acta importada por el propio usuario casó
// al 85 % y el verificador sustituyó el cuento por su extracto. La
// familia de «cuéntame» tiene que ser creativa — pero solo con el objeto
// creado detrás: el objeto manda, no el verbo.
describe("la familia de «cuéntame»: creativa solo con objeto creado", () => {
  it.each([
    "Cuéntame un cuento largo sobre un zorro que vive en un faro",
    "¿Me cuentas una historia de piratas?",
    "Cuéntanos una leyenda",
    "Nárrame un relato corto",
    "redacta un cuento sobre el invierno",
    "tell me a story about a dragon",
    "Conta-me um conto",
    "Conte uma história",
  ])("%s", (q) => {
    expect(isRetrievalIrrelevant(classifyTask(q))).toBe(true);
    expect(isCreativeRequest(q)).toBe(true);
  });

  it.each([
    // El objeto es un dato, no una creación: sigue yendo a datos.
    "cuéntame el número de emergencias de Chile",
    "Cuéntame el número de habitaciones del hotel",
    "dime el número de emergencias de Chile",
    "tell me the emergency number for Chile",
  ])("%s", (q) => {
    expect(isRetrievalIrrelevant(classifyTask(q))).toBe(false);
    expect(isCreativeRequest(q)).toBe(false);
  });
});

// 2026-12-30 (relevo, prueba rápida; puerto del móvil, PR #898): el
// mensaje corriente CON contenido es una creación y no se busca en
// las guías ni en los paquetes. La señal de contenido es un adjetivo
// que describe el mensaje o el texto dictado (tras los dos puntos o
// con «diciendo»/«saying»/«dizendo»); el mensaje pelado a una
// persona, sin adjetivo ni contenido, sigue siendo un recado y NO
// entra (decisión 2026-12-24): los casos de Ana quedan clavados
// aquí, y el destinatario con posesivo, solo, tampoco basta. La
// nota con la lista de la compra tras los dos puntos también sigue
// fuera: el dictado solo vale para «mensaje».
describe("mensajes corrientes con contenido: creativos", () => {
  it.each([
    // Las tres de la prueba rápida (quickSet, una por idioma).
    "Escribe un mensaje corto y amable para mi vecina: mañana no puedo regar sus plantas.",
    "Write a short, kind message to my neighbor: I can't water her plants tomorrow.",
    "Escreva uma mensagem curta e gentil para minha vizinha: amanhã não posso regar as plantas dela.",
    // Solo el adjetivo ya es contenido.
    "escribe un mensaje breve para mi jefe",
    "write a kind message for my sister",
    "escreva uma mensagem gentil para o meu irmão",
    // Solo el texto dictado ya es contenido.
    "escribe un mensaje diciendo que llegaré tarde",
    "write a message saying I will be late",
    "escreva uma mensagem para a minha vizinha: amanhã não posso regar as plantas dela",
  ])("%s", (q) => {
    expect(isCreativeRequest(q)).toBe(true);
    expect(isRetrievalIrrelevant(classifyTask(q))).toBe(true);
  });

  it.each([
    // Sin adjetivo ni contenido dictado: un recado, sigue buscando.
    "escribe un mensaje a Ana",
    "write a message to Ana",
    "escreva uma mensagem para a Ana",
    "escribe un mensaje para mi vecina",
    "write a message to my neighbor",
    "escreva uma mensagem para minha vizinha",
    "write a note: buy milk",
    "escribe una nota: comprar leche",
  ])("«%s» no es creativa", (q) => {
    expect(isCreativeRequest(q)).toBe(false);
  });
});

// Núcleo 3 · N-07: la petición creativa en forma cortés de pregunta.
// La familia «cuentas» ya entraba (2026-10-30) y el inglés cortés
// también (por subcadena); el hueco medido era es «me + verbo
// conjugado» fuera de cuentas y pt el infinitivo tras cortesía.
describe("N-07 · creativo cortés", () => {
  it.each([
    "¿Me escribes un poema sobre el mar?",
    "¿Me inventas una historia corta?",
    "¿Puedes escribirme un poema?",
    "¿Me puedes escribir un cuento?",
    "Podes escrever um poema sobre o mar?",
    // Controles que ya entraban y no se tocan:
    "¿Me cuentas un cuento de miedo?",
    "Can you write me a poem about the sea?",
    "Você me escreve um poema sobre o mar?",
  ])("%s", (q) => {
    expect(isCreativeRequest(q)).toBe(true);
  });

  it.each([
    // Negativas obligadas de la preparación: consulta de guía y
    // objeto que no es creación.
    "¿Me cuentas el número de emergencias de Chile?",
    "¿Me escribes la lista de la compra?",
  ])("%s", (q) => {
    expect(isCreativeRequest(q)).toBe(false);
  });
});
