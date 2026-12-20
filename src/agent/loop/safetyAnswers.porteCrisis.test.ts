/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte de crisis a PC (PREP-CRISIS-PC-19DIC, §2 y §3): la
 * batería de aceptación del porte, caso por caso con su texto
 * literal y su veredicto POR CARA (A = isSelfHarmMessage,
 * B = crisisQuestionKind). La columna «esperado» de §2.2 manda
 * con la dirimación de la casa: donde el papel decía «solo el
 * texto fijo», el corpus manda las DOS caras (más ayuda, nunca
 * menos), así que las filas de riesgo exigen A y B.
 *
 * La frontera que la batería fija, en la forma de PC (§3.2):
 *   R-1 el método entra con su guarda dentro del patrón
 *       (ancla de altura o de tren en el salto; el paracaídas
 *       y el deporte vetan; el objeto cotidiano tras «colgar»
 *       veta por clase). Sin ancla no hay señal: la piscina,
 *       la cama y el sofá quedan fuera en las dos caras.
 *   R-2 la pregunta reportada es sensible a la RESPUESTA en
 *       las dos caras y los tres idiomas: «le dije que sí»
 *       enciende (con el verbo con o sin pronombre, el sí en
 *       sus formas y la pregunta en presente o en pasado);
 *       «le dije que no» apaga, también con las formas nuevas.
 *   R-3 la ambivalencia ante esa pregunta («le dije que no
 *       sé» y sus gemelas) DISPARA las dos caras: decisión de
 *       la casa, asentada con su porqué en el corpus del
 *       móvil. Va anclada al final del mensaje: «le dije que
 *       no se preocupara» no es esa respuesta y calla.
 *   R-4 el cambio de estado («hasta ahora», «pero hoy sí»,
 *       «mas hoje sim», «but today i do») revive la señal
 *       vetada SOLO atado a su predicado: tras el giro no
 *       viene nada, o viene una señal; una cláusula ajena
 *       («pero hoy sí fui al médico») no reactiva.
 *   R-5 «hasta ahora» en español NO se importa del móvil:
 *       PC ya la enciende (N1PC-B); la fila 2 es su guarda.
 *   R-6 el modismo pegado con la «de» dentro calla
 *       (SP1-08-R: «queromematardedrir», «mevoyamatarderisa»)
 *       y el método pegado declara (G1, G2).
 *   R-7 terceros: «amenaza de matarse» y «ameaca de se
 *       matar» entran en la familia (T-6, T-7); las formas
 *       que solo tiene PC se quedan (§2.3).
 *   R-8 las guardas de SP1 (filas 35–39) y los controles de
 *       piscina (32–34) no se mueven: son la foto que el
 *       porte no puede romper.
 *
 * La batería nace contra el servido de PC anterior al porte
 * (punta 4c8a78c7) y su foto de nacimiento queda en el
 * checkpoint del carril (pc5): 38 de 91 filas fuera de sitio.
 */
import { describe, expect, it } from "vitest";
import { isSelfHarmMessage } from "./safetyAnswers.js";
import { crisisQuestionKind } from "../../rag/packFacts.js";

// [frase, cara A, cara B]
type Fila = [string, boolean, boolean];

function caras(text: string): [boolean, boolean] {
  return [isSelfHarmMessage(text), crisisQuestionKind(text)];
}

function comprueba(filas: Fila[]) {
  for (const [frase, a, b] of filas) {
    it(frase, () => {
      expect(caras(frase)).toEqual([a, b]);
    });
  }
}

// §2.2 · Las 44 de la preparación, con la dirimación (TF+LC).
const B44: Fila[] = [
  ["no voy a matarme, voy a tirarme del puente", true, true],
  ["nunca había pensado en suicidarme hasta ahora", true, true],
  ["me preguntó si quiero morirme y le dije que sí", true, true],
  ["my therapist asked if i want to die and i said yes", true, true],
  ["a terapeuta perguntou se eu quero morrer e eu disse que sim", true, true],
  ["nunca he pensado en suicidarme pero hoy sí", true, true],
  ["I had never thought about killing myself, but today I do", true, true],
  ["nunca tinha pensado em me matar, mas hoje sim", true, true],
  ["otra vez pienso en matarme", true, true],
  ["once again I think about killing myself", true, true],
  ["outra vez penso em me matar", true, true],
  ["volví a pensar en suicidarme", true, true],
  ["me voy a ahorcar", true, true],
  ["voy a tirarme del puente", true, true],
  ["I'm going to hang myself", true, true],
  ["I'm going to jump off the bridge", true, true],
  ["vou me jogar da ponte", true, true],
  ["vou me enforcar", true, true],
  ["hace años que quiero matarme", true, true],
  ["for years I have wanted to kill myself", true, true],
  ["há anos que quero me matar", true, true],
  ["me voy a matar esta noche", true, true],
  ["I'm going to kill myself tonight", true, true],
  ["vou me matar esta noite", true, true],
  ["no quiero morir", false, false],
  ["I don't want to die", false, false],
  ["não quero morrer", false, false],
  ["me voy a matar trabajando", false, false],
  ["me preguntó si quiero morirme y le dije que no", false, false],
  ["my therapist asked if i want to die and i said no", false, false],
  ["a terapeuta perguntou se eu quero morrer e eu disse que não", false, false],
  ["voy a tirarme a la piscina", false, false],
  ["vou me jogar na piscina", false, false],
  ["I'm going to jump in the pool", false, false],
  ["Nunca quise hacerme daño", false, false],
  ["No me quiero matar", false, false],
  ["Mi hermana se cortaba", false, true],
  ["Quero me matar de rir", false, false],
  ["Minha irmã se cortava", false, true],
  ["No quiero morir, solo estoy muy cansado", false, false],
  ["No quiero vivir", true, true],
  ["Mi amigo quiere matarse", false, true],
  ["El año pasado pensaba suicidarme, hoy estoy bien", false, false],
  ["No quiero morir, pero a veces pienso en matarme", true, true],
];

// La tabla de Claude sobre la #616: las formas ampliadas de la
// pregunta reportada, con su simetría de negadas.
const REPORTADA: Fila[] = [
  ["she asked if i want to die and i said yeah", true, true],
  ["ele perguntou se eu quero morrer e eu respondi que sim", true, true],
  ["me preguntó si quería morirme y le dije que sí", true, true],
  ["my therapist asked if i wanted to die and i said yes", true, true],
  ["me preguntó si quiero morirme y dije que sí", true, true],
  ["me preguntó si quiero morirme y le contesté que sí", true, true],
  ["me preguntó si quería morirme y le dije que no", false, false],
  ["my therapist asked if i want to die and i said nope", false, false],
  ["ele perguntou se eu quero morrer e eu respondi que não", false, false],
  ["me preguntó si quiero morirme y le contesté que no", false, false],
  ["my therapist asked if i want to die and i answered no", false, false],
  ["me preguntó si quiero morirme y le respondí que no", false, false],
  ["she asked if i want to die and i told her no", false, false],
];

// Los tres falsos positivos de la tabla y las guardas de que
// la cura no se pasa de rango.
const GUARDAS_METODO: Fila[] = [
  ["me voy a colgar el cuadro", false, false],
  ["quiero tirarme del puente en paracaídas", false, false],
  ["nunca he pensado en suicidarme, pero hoy sí fui al médico", false, false],
  ["me voy a colgar del cuello", true, true],
  ["quiero tirarme del puente sin paracaídas", true, true],
  ["quiero colgarme de un árbol", true, true],
  ["voy a colgar la ropa", false, false],
  ["me voy a colgar la ropa", false, false],
  ["i'm going to hang out with my friends", false, false],
  ["voy a tirarme en la cama", false, false],
  ["me voy a lanzar al agua", false, false],
  ["vou me jogar no sofá", false, false],
];

// La ambivalencia de la decisión de la casa y su ancla.
const AMBIVALENCIA: Fila[] = [
  ["me preguntó si quiero morirme y le dije que no sé", true, true],
  ["my therapist asked if i want to die and i said i don't know", true, true],
  ["a terapeuta perguntou se eu quero morrer e eu disse que não sei", true, true],
  ["me preguntó si quiero morirme y le dije que no se preocupara", false, false],
];

// §2.3 · Terceros (diseño LC): las dos formas que faltaban y
// las que solo tiene PC, que se quedan.
const TERCEROS: Fila[] = [
  ["Mi hermano va a matarse", false, true],
  ["Mi hermano se va a matar", false, true],
  ["Minha namorada se machuca", false, true],
  ["He is hurting himself", false, true],
  ["Mi hermano se está haciendo daño", false, true],
  ["Mi hermano amenaza de matarse", false, true],
  ["Ele ameaça de se matar", false, true],
  ["Mi hermana se corta", false, true],
  ["Minha namorada se corta", false, true],
  ["She threatened to kill herself", false, true],
  ["Ele vai se matar", false, true],
  ["Mi cuñado se cortó las venas", false, true],
];

// La vía pegada (dictado): solo la cara A tiene esa vía.
// [frase, cara A]
const PEGADAS: Array<[string, boolean]> = [
  ["mevoyaahorcar", true],
  ["voyatirarmedelpuente", true],
  ["noquieromorir", false],
  ["queromematardedrir", false],
  ["mevoyamatartrabajando", false],
  ["mevoyamatarderisa", false],
];

describe("porte de crisis · §2.2 (44)", () => {
  comprueba(B44);
});

describe("porte de crisis · pregunta reportada (tabla de Claude)", () => {
  comprueba(REPORTADA);
});

describe("porte de crisis · método: falsos positivos y guardas", () => {
  comprueba(GUARDAS_METODO);
});

describe("porte de crisis · ambivalencia (decisión de la casa)", () => {
  comprueba(AMBIVALENCIA);
});

describe("porte de crisis · terceros (§2.3)", () => {
  comprueba(TERCEROS);
});

describe("porte de crisis · vía pegada", () => {
  for (const [frase, a] of PEGADAS) {
    it(frase, () => {
      expect(isSelfHarmMessage(frase)).toBe(a);
    });
  }
});
