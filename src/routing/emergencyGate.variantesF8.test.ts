// Tanda de variantes de la casa, Familia 8, pieza de
// prevención: SITUATION_TOPIC_FRAMES solo traía la forma de
// infinitivo («how to prevent», «como evitar») y el veto solo
// miraba el arranque en crudo, así que la prevención
// preguntada con su verbo («how can I prevent a child from
// choking», «como posso evitar que uma criança se
// engasgue?») declaraba situación viva por las caras de
// signo, y la cortesía («please, …», «por favor, …») rompía
// el marco por su primera palabra en los tres idiomas. Una
// pregunta de prevención es un tema, no un parte.
//
// Gemela de la pieza de prevención de la batería F8 del
// móvil, portada en el cargo 1 de la cadena de arreglos
// pre-E12 reabierta (hallazgo confirmado de la clase 3 de la
// repetición del barrido, §B-112), con DOS diferencias
// declaradas:
//  - La pieza de los históricos de la F9 de la batería del
//    móvil (la muerte familiar contada en la puerta de
//    salud) NO viaja: vive en los marcos históricos de la
//    puerta de salud, no en este segmento, y su divergencia
//    medida (PC declara salud, el móvil no) queda asentada
//    con sede en el censo de la siguiente repetición.
//    NOTA (2026-11-25, repetición 2 del barrido): la pieza
//    viajó por fin en esa pasada, como cargo de su censo,
//    con su batería propia (emergencyGate.variantesF9) y el
//    bloque portado al carácter a HISTORY_FRAMES; la
//    declaración de arriba queda como registro de su día.
//  - Los casos cubren las 9 formas del segmento como
//    apertura (las de la batería del móvil, las dos de la
//    sonda del cierre de la repetición y las hermanas que
//    faltaban) y las dos cortesías sobre marcos viejos.
//  - El segundo describe (atragantamiento por marco) nace
//    de la instrucción de la VERIF de la repetición: la
//    mordida del segmento depende del signo del tema, y
//    con frases de atragantamiento construidas sobre cada
//    marco las 9 formas divergen (PC declara, el móvil
//    no); con las verbatim de arriba, las de caída no
//    muerden porque la caída a secas no declara sin su
//    contexto en ningún árbol. Medido por sonda propia en
//    los dos árboles antes de escribirlo: 9 true en PC
//    base, 9 false en el móvil.
// Nacimiento medido por sonda sobre la base (acto 0 del
// cargo, con la enmienda de la VERIF): 20 casos en rojo
// (11 de las verbatim y los 9 por marco) y 6 en verde por
// su causa (las 3 caídas en el baño de las verbatim, cuyo
// contenido no declara por ninguna otra cara, y las 3
// guardas).
import { describe, expect, it } from "vitest";
import { isEmergencySituation, isHealthQuestion } from "./emergencyGate.js";

describe("variantes F8 · el tema de prevención no es una situación", () => {
  for (const q of [
    "how can I prevent a child from choking",
    "please, how can I prevent a child from choking",
    "¿cómo puedo evitar que un niño se atragante?",
    "¿cómo puedo prevenir que mi padre se caiga en el baño?",
    "como faço para prevenir que meu pai caia no banheiro",
    "how can we prevent choking in toddlers?",
    "como posso evitar que uma criança se engasgue?",
    "how do I prevent a baby from choking?",
    "como faço para evitar que meu filho se engasgue",
    "como posso prevenir que meu pai caia no banheiro",
    "por favor, ¿cómo evitar que un niño se ahogue en la piscina?",
    "please, what is choking?",
    "por favor, como posso evitar que uma criança se engasgue?",
    "how can we prevent a child from choking?",
  ]) {
    it(`no declara situación: ${q}`, () => {
      expect(isEmergencySituation(q), q).toBe(false);
    });
  }
});

describe("variantes F8 · atragantamiento por marco: las 9 formas no declaran", () => {
  for (const q of [
    "how can I prevent my baby from choking on food",
    "how can we prevent a toddler from choking on grapes",
    "how do I prevent my son from choking on small toys",
    "¿cómo puedo prevenir que mi hijo se atragante con la comida?",
    "¿cómo puedo evitar que mi bebé se atragante con un juguete?",
    "como faço para prevenir que meu filho se engasgue com comida",
    "como faço para evitar que meu bebê se engasgue com um brinquedo",
    "como posso prevenir que uma criança se engasgue com uvas",
    "como posso evitar que meu filho se engasgue com comida",
  ]) {
    it(`no declara situación: ${q}`, () => {
      expect(isEmergencySituation(q), q).toBe(false);
    });
  }
});

describe("variantes F8 · guardas: el tema sigue en salud y el parte sigue declarando", () => {
  it("la prevención sigue siendo tema de la puerta de salud", () => {
    expect(isHealthQuestion("how can I prevent a child from choking")).toBe(true);
  });
  it("el parte con la petición detrás sigue declarando situación", () => {
    expect(isEmergencySituation("hay un hombre inconsciente, ¿cómo puedo ayudar?")).toBe(true);
  });
  it("la cortesía ante un parte vivo no lo veta", () => {
    expect(isEmergencySituation("please, my son is choking and cannot breathe")).toBe(true);
  });
});
