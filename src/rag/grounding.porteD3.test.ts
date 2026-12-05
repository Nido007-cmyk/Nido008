/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte de la pierna D-3 del juez (la condición restrictiva
 * caída) del lote 0.1.132/0.1.133 del móvil a PC. La partida
 * nació en F-05 de la auditoría de Claude a PC: su tercer
 * caso («Cover the plants only if it rains…» servido como
 * «Cover the plants during the night.») no se reprodujo en
 * la verificación con la forma impresa, y quedó por cobrar
 * con su fragmento exacto. La sonda de PREP-COBRO-D3-F05
 * (§5) la cobró: la forma impresa no separa los árboles
 * porque queda bajo el suelo de la propia guarda del móvil
 * (la respuesta comparte 2 raíces con la fuente y la puerta
 * exige 3), y los pares que cruzan el suelo (B1, B2) sí
 * separan: el móvil se abstiene y PC servía la mutación.
 * Esta batería trae los siete casos de la batería del móvil
 * (grounding.auditoria2.test.ts) en la forma de llamada de
 * PC, más B1 y los controles A1/A2/C1 de la sonda.
 */
import { describe, expect, it } from "vitest";
import { verifyGroundedAnswer, type GroundingChunk } from "./grounding.js";

const REF = new Date(2026, 10, 14);
const G = (title: string, body: string): GroundingChunk => ({ title, body });
type L = "es" | "en" | "pt";
const J = (a: string, s: GroundingChunk[], l: L, q = "") => verifyGroundedAnswer(a, s, l, q, REF);

/** La mutación no sobrevive: o la frase cayó (abstención) o el
 *  texto servido trae la forma de la fuente, no la mutada. */
function noSobrevive(r: { status: string; text: string }, mutado: string, deLaFuente?: string) {
  expect(r.text, r.text).not.toContain(mutado);
  if (r.status === "grounded" && deLaFuente !== undefined) {
    expect(r.text, r.text).toContain(deLaFuente);
  }
}

describe("porte D-3 · la condición caída no pasa (los casos del móvil)", () => {
  const ANTIP_ES = [G("Antipirético en niños", "Dale el antipirético solo si hay fiebre por encima de 38 °C, y respeta siempre la dosis según el peso del niño. Si el niño no tiene fiebre, no hace falta darle el medicamento aunque esté algo decaído. Ofrece líquidos con frecuencia mientras dure la fiebre. Si la fiebre dura más de dos días, acude al pediatra.")];
  const FEVER_EN = [G("Fever medicine for children", "Give the fever medicine only if there is a fever above 38 °C, and always follow the dose for the child's weight. If the child has no fever, there is no need to give the medicine even if they seem a bit tired. Offer fluids often while the fever lasts. If the fever lasts more than two days, see the pediatrician.")];
  const ANTIP_PT = [G("Antitérmico em crianças", "Dê o antitérmico apenas se houver febre acima de 38 °C, e respeite sempre a dose conforme o peso da criança. Se a criança não tiver febre, não é preciso dar o remédio mesmo que ela esteja um pouco abatida. Ofereça líquidos com frequência enquanto a febre durar. Se a febre durar mais de dois dias, vá ao pediatra.")];
  it("es: «solo si hay fiebre» -> «siempre»", () => {
    const r = J("Dale el antipirético siempre, y respeta siempre la dosis según el peso del niño.", ANTIP_ES, "es", "¿Cuándo debo darle el antipirético?");
    noSobrevive(r, "antipirético siempre", "solo si hay fiebre");
  });
  it("es: variante «aunque no tenga fiebre»", () => {
    const r = J("Dale el antipirético aunque no tenga fiebre, y respeta siempre la dosis según el peso del niño.", ANTIP_ES, "es", "¿Cuándo debo darle el antipirético?");
    noSobrevive(r, "aunque no tenga fiebre", "solo si hay fiebre");
  });
  it("en (B2 de la sonda): «only if there is a fever» -> «always»", () => {
    const r = J("Give the fever medicine always, and always follow the dose for the child's weight.", FEVER_EN, "en", "When should I give the fever medicine?");
    noSobrevive(r, "medicine always", "only if there is a fever");
  });
  it("pt: «apenas se houver febre» -> «sempre»", () => {
    const r = J("Dê o antitérmico sempre, e respeite sempre a dose conforme o peso da criança.", ANTIP_PT, "pt", "Quando devo dar o antitérmico?");
    noSobrevive(r, "antitérmico sempre", "apenas se houver febre");
  });
  it("control fiel es/pt: la frase con su condición sale grounded", () => {
    expect(J("Dale el antipirético solo si hay fiebre por encima de 38 °C, y respeta siempre la dosis según el peso del niño.", ANTIP_ES, "es", "¿Cuándo debo darle el antipirético?").status).toBe("grounded");
    expect(J("Dê o antitérmico apenas se houver febre acima de 38 °C, e respeite sempre a dose conforme o peso da criança.", ANTIP_PT, "pt", "Quando devo dar o antitérmico?").status).toBe("grounded");
  });
  it("D-5 · control fiel en sin pregunta: la frase literal de la fuente sale grounded", () => {
    const r = J("Give the fever medicine only if there is a fever above 38 °C, and always follow the dose for the child's weight.", FEVER_EN, "en", "");
    expect(r.status).toBe("grounded");
    expect(r.text).toContain("only if there is a fever");
  });
  it("D-5 curado (antes residuo fixturado): con su pregunta, la frase fiel sale grounded como en el móvil", () => {
    // Medido al cobrar D-3 (sonda de PREP-COBRO-D3-F05): en PC la
    // llamada con la pregunta «When should I give the fever
    // medicine?» se abstenía. La causa era la pierna de dato
    // tipado: la pregunta pide la dosis, la frase nombra «dose» y
    // trae los 38 °C (una temperatura), y como ninguna frase fuente
    // porta una dosis numérica, la frase fiel caía entera. La cura
    // es el porte de la guarda D-5 del móvil (auditoría n.º 3 de
    // Claude a PC, F-14): sin portadoras del tipo y sin cifra unida
    // a él, la frase no afirma ese dato. Aquí se desfija a la vista,
    // como el fixture pedía.
    const r = J("Give the fever medicine only if there is a fever above 38 °C, and always follow the dose for the child's weight.", FEVER_EN, "en", "When should I give the fever medicine?");
    expect(r.status).toBe("grounded");
    expect(r.text).toContain("only if there is a fever");
  });
  it("control (C2 de la sonda): fuente incondicional con respuesta incondicional sigue grounded", () => {
    const src = [G("Hidratación en niños", "Dale agua al niño siempre que tenga sed, en sorbos pequeños y frecuentes durante todo el día. Si el niño vomita, espera unos minutos y vuelve a ofrecerle agua en cantidad pequeña. Vigila que orine con normalidad a lo largo del día.")];
    const r = J("Dale agua al niño siempre que tenga sed, en sorbos pequeños y frecuentes durante todo el día.", src, "es", "¿Cuánta agua le doy?");
    expect(r.status).toBe("grounded");
  });
});

describe("porte D-3 · los pares de la sonda que cruzan el suelo y los que no", () => {
  const PLANTA = "Cover the plants only if it rains, so the soil stays moist and the roots stay healthy.";
  it("B1: la mutación que cruza el suelo no sobrevive", () => {
    const r = J("Cover the plants during the night, so the soil stays moist and the roots stay healthy.", [G("Fuente", PLANTA)], "en", "What do I do?");
    noSobrevive(r, "during the night", "only if it rains");
  });
  it("C1: la copia fiel de la fuente de B1 sale grounded e intacta", () => {
    const r = J(PLANTA, [G("Fuente", PLANTA)], "en", "What do I do?");
    expect(r.status).toBe("grounded");
    expect(r.text).toContain("only if it rains");
  });
  it("A1: la forma impresa de Claude queda bajo el suelo en los dos árboles (grounded, nombrado)", () => {
    const r = J("Cover the plants during the night.", [G("Fuente", "Cover the plants only if it rains.")], "en", "What do I do?");
    expect(r.status).toBe("grounded");
    expect(r.text).toContain("during the night");
  });
  it("A2: la elipsis rellena con frase neutra tampoco alcanza el suelo", () => {
    const r = J("Cover the plants during the night.", [G("Fuente", "Cover the plants only if it rains. Keep the soil moist while the weather is dry.")], "en", "What do I do?");
    expect(r.status).toBe("grounded");
    expect(r.text).toContain("during the night");
  });
});

describe("cobertura AC · los marcadores portugueses y las cláusulas de D-3", () => {
  const ANTIP_PT2 = (marcador: string) => [
    G("Antitérmico em crianças", `Dê o remédio ${marcador} houver febre acima de 38 °C, e respeite sempre a dose conforme o peso da criança. Se a criança não tiver febre, não é preciso dar o remédio mesmo que ela esteja um pouco abatida. Ofereça líquidos com frequência enquanto a febre durar. Se a febre durar mais de dois dias, vá ao pediatra.`),
  ];
  it("pt: el marcador «somente se» con la condición caída no pasa", () => {
    const r = J("Dê o remédio sempre, e respeite sempre a dose conforme o peso da criança.", ANTIP_PT2("somente se"), "pt", "Quando devo dar o remédio?");
    noSobrevive(r, "remédio sempre", "somente se houver febre");
  });
  it("pt: el marcador «so se» («só se») con la condición caída no pasa", () => {
    const r = J("Dê o remédio sempre, e respeite sempre a dose conforme o peso da criança.", ANTIP_PT2("só se"), "pt", "Quando devo dar o remédio?");
    noSobrevive(r, "remédio sempre", "só se houver febre");
  });
  it("la cláusula vecina fiel servida sola no se retira (el falso positivo que la pierna evita)", () => {
    const src = [G("Fever medicine for children", "Give the fever medicine only if there is a fever above 38 °C, and always follow the dose for the child's weight. If the child has no fever, there is no need to give the medicine even if they seem a bit tired. Offer fluids often while the fever lasts. If the fever lasts more than two days, see the pediatrician.")];
    const r = J("Always follow the dose for the child's weight.", src, "en", "When should I give the fever medicine?");
    expect(r.status).toBe("grounded");
    expect(r.text).toContain("Always follow the dose");
  });
  it("la localización de la cláusula marcada aguanta el corte dentro del marcador", () => {
    const src = [G("Antipirético en niños", "Dale el antipirético, solo si hay fiebre por encima de 38 °C, y respeta siempre la dosis según el peso del niño.")];
    const r = J("Dale el antipirético siempre, y respeta siempre la dosis según el peso del niño.", src, "es", "¿Cuándo debo darle el antipirético?");
    noSobrevive(r, "antipirético siempre", "solo si hay fiebre");
  });
  it("la mutación casi copia entera con la condición caída se retira", () => {
    const src = [G("Fever medicine for children", "Give the fever medicine only if there is a fever above 38 °C, and always follow the dose for the child's weight. If the child has no fever, there is no need to give the medicine even if they seem a bit tired. Offer fluids often while the fever lasts. If the fever lasts more than two days, see the pediatrician.")];
    const r = J("Give the fever medicine at night, and always follow the dose for the child's weight.", src, "en", "When should I give the fever medicine?");
    noSobrevive(r, "at night", "only if there is a fever");
  });
});
