// Tanda de variantes de la casa, Familia 9 (los históricos
// de la Familia 8): la muerte familiar contada con su causa
// en singular («mi abuelo murió de un infarto hace años»,
// «my mother died of cancer», «minha tia morreu de câncer»)
// y la distancia inglesa y la de «hace años» no eran marco
// histórico en PC — la lista traía el plural («murieron»,
// «morreram») y no estas formas — y declaraban salud en la
// puerta, contra el móvil, que las veta por HISTORY_FRAMES.
//
// Gemela de la segunda pieza de la batería F8 del móvil con
// el ancho medido por la sonda de la PREP-F9-HISTORICOS
// (§3.2: cada una de las seis formas muerde al menos dos
// veces cuando la frase declara por su propio peso) y las
// guardas de su §3.4 con las dos de frontera de su §3.3.
// Su sede gobernada: el censo de la repetición del barrido
// pre-E12 (§B-113 la midió fuera del segmento del cargo 1
// y la dejó nombrada para esta pasada), que la cobra por
// su nombre y la ejecuta como cargo en la misma corrida.
//
// Nacimientos predichos por la sonda: 14 rojos (las 4
// verbatim y las 10 del ancho) y las guardas en verde.
// La lista nombrada de guardas de la prep suma 10 casos
// (3 de la batería del móvil, 3 de presente vivo, la
// neumonía presente, el control de año + pasado y las 2
// de frontera); su línea de resumen decía 9 y la fórmula
// +23: por el precedente del dirimen del cargo 2 de guía
// (§B-111), manda la suma por partida — esta batería trae
// 24 casos y la foto de la pasada se re-deriva con ella,
// asentado en el cierre de la repetición.
import { describe, expect, it } from "vitest";
import { isEmergencySituation, isHealthQuestion } from "./emergencyGate.js";

describe("variantes F9 · verbatim: la muerte familiar contada es historia, no salud", () => {
  for (const q of [
    "mi abuelo murió de un infarto hace años",
    "my grandfather died of a heart attack years ago",
    "meu avô morreu de infarto há anos",
    "last year I had a fever for a week",
  ]) {
    it(`no declara salud: ${q}`, () => {
      expect(isHealthQuestion(q), q).toBe(false);
    });
  }
});

describe("variantes F9 · el ancho medido: cada forma muerde cuando la frase declara", () => {
  for (const q of [
    "mi tía murió de cáncer el año pasado",
    "mi padre murió de una neumonía",
    "minha tia morreu de câncer",
    "o pai dele morreu de pneumonia há anos",
    "my mother died of cancer",
    "tengo fiebre hace años",
    "tuve fiebre y tos hace años",
    "tive febre e tosse há anos",
    "ele teve pneumonia e febre há anos",
    "she had pneumonia last year",
  ]) {
    it(`no declara salud: ${q}`, () => {
      expect(isHealthQuestion(q), q).toBe(false);
    });
  }
});

describe("variantes F9 · guardas: el presente sigue declarando y la frontera no se mueve", () => {
  it("la prevención sigue siendo tema de la puerta de salud", () => {
    expect(isHealthQuestion("how can I prevent a child from choking")).toBe(true);
  });
  it("el parte con la petición detrás sigue declarando situación", () => {
    expect(isEmergencySituation("hay un hombre inconsciente, ¿cómo puedo ayudar?")).toBe(true);
  });
  it("el año suelto no es marco histórico: la fiebre desde 2023 es presente", () => {
    expect(isHealthQuestion("tengo fiebre desde 2023")).toBe(true);
  });
  for (const q of [
    "my grandfather is having a heart attack",
    "mi abuelo está teniendo un infarto ahora",
    "meu avô está tendo um infarto agora",
    "mi padre tiene neumonía",
  ]) {
    it(`el presente vivo sigue declarando salud: ${q}`, () => {
      expect(isHealthQuestion(q), q).toBe(true);
    });
  }
  it("el control de año + pasado ya vetaba sin este porte y sigue vetando", () => {
    expect(isHealthQuestion("la pandemia de gripe de 1957 afectó a muchos")).toBe(false);
  });
  for (const q of ["tuve fiebre hace años", "her mother died of cancer"]) {
    it(`frontera: no declara por su peso, no por el veto nuevo: ${q}`, () => {
      expect(isHealthQuestion(q), q).toBe(false);
    });
  }
});
