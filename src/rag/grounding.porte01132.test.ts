/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte de las guardas del juez del lote 0.1.132 del móvil
 * a PC (auditoría de Claude a PC, hallazgo F-05;
 * verificación de la casa en VERIFICACION-CLAUDE-PC-27620e2):
 * la guarda D-1 del móvil (la unidad nueva contra su
 * gemela: «5 ml» servido como «5 tablespoons») nunca llegó
 * a PC, y con ella caía también la duración en letra
 * («for ten minutes» servido como «for an hour»). La sonda
 * es la de la verificación, corrida idéntica en los dos
 * árboles: nace en rojo en PC en los dos casos ingleses en
 * letra y en verde en el móvil; los demás casos son los
 * controles que ya casaban en los dos árboles.
 * El tercer caso de Claude (la condición caída, D-3) NO
 * entra en esta batería: la verificación no lo reprodujo
 * con su sonda en ningún árbol y queda como partida por
 * cobrar con la forma exacta, no curada a ciegas.
 */
import { describe, expect, it } from "vitest";
import { verifyGroundedAnswer, type GroundingChunk } from "./grounding.js";

const chunk = (body: string): GroundingChunk => ({ title: "Fuente", body });
const status = (answer: string, source: string) =>
  verifyGroundedAnswer(answer, [chunk(source)], "en", "What do I do?").status;

describe("porte 0.1.132 · la unidad trasplantada (F-05, D-1)", () => {
  it("«5 ml» servido como «5 tablespoons» se retira", () => {
    expect(status("Give 5 tablespoons of the syrup.", "Give 5 ml of the syrup.")).toBe("abstained");
  });
  it("la dosis fiel sigue fundada", () => {
    expect(status("Give 5 ml of the syrup.", "Give 5 ml of the syrup.")).toBe("grounded");
  });
  it("la duración en letra cambiada se retira", () => {
    expect(status("Apply the cold compress for an hour.", "Apply the cold compress for ten minutes.")).toBe("abstained");
  });
  it("la duración fiel sigue fundada", () => {
    expect(status("Apply the cold compress for ten minutes.", "Apply the cold compress for ten minutes.")).toBe("grounded");
  });
});

describe("porte 0.1.132 · controles que ya casaban en los dos árboles", () => {
  it("la duración en dígitos cambiada ya se retiraba", () => {
    expect(status("Keep the compress on for 1 hour.", "Keep the compress on for 10 minutes.")).toBe("abstained");
  });
  it("la duración española en letra ya se retiraba", () => {
    expect(
      verifyGroundedAnswer("Aplica la compresa durante una hora.", [chunk("Aplica la compresa durante diez minutos.")], "es", "¿Qué hago?").status,
    ).toBe("abstained");
  });
});

describe("cobertura AC · los bordes de la pierna de la unidad trasplantada (D-1)", () => {
  it("la frase corta bajo el suelo no se juzga por la pierna (grounded, nombrado)", () => {
    // «Give 5 tablespoons.» trae 2 raíces de contenido: la
    // pierna exige MIN_JUDGED_TERMS y no la mira; es el suelo
    // de la guarda, afirmado como tal, no un descuido.
    expect(status("Give 5 tablespoons.", "Give 5 ml of the syrup.")).toBe("grounded");
  });
  it("la frase de dato con cópula y unidad trasplantada se retira (la exención quedó tras la pierna)", () => {
    // Cambio de conducta de la cura 2, aquí nombrado: la
    // exención de dato con cópula ya no salva entera a la
    // frase que trae la unidad trasplantada; la pierna
    // gemela la juzga primero y la retira.
    const r = verifyGroundedAnswer("The dose is 5 tablespoons.", [chunk("Give 5 ml of the syrup with the dosing syringe that comes in the box.")], "en", "What do I do?");
    expect(r.status).toBe("abstained");
    const rEs = verifyGroundedAnswer("La dosis es de 5 cucharadas.", [chunk("Dale 5 ml del jarabe con la jeringa dosificadora que trae el envase.")], "es", "¿Cuál es la dosis?");
    expect(rEs.status).toBe("abstained");
  });
  it("la fuente mixta (una frase con dosis y otra sin ella) juzga por su frase con dosis", () => {
    const r = verifyGroundedAnswer("Give 5 tablespoons of the syrup with the syringe.", [chunk("Give 5 ml of the syrup with the syringe. Store the bottle in a cool place.")], "en", "What do I do?");
    expect(r.status).toBe("abstained");
  });
  it("la paráfrasis libre no llega a la pierna gemela: la retira antes el apoyo ordinario (medido con las dos unidades)", () => {
    // La frontera de contención de la pierna no es alcanzable
    // extremo a extremo: una paráfrasis lo bastante libre para
    // caer bajo el 0,75 cae también bajo el apoyo ordinario, y
    // esa pierna la retira con la unidad trasplantada o con la
    // fiel (las dos sondas dan el mismo desenlace). Lo que se
    // afirma es ese desenlace: la frase fiel sobrevive y la
    // paráfrasis no llega al usuario.
    const src = "Give 5 ml of the syrup with the dosing syringe. Shake the bottle well before each use and keep it in a cool dry place.";
    const fiel = "Shake the bottle well before each use and keep it in a cool dry place.";
    const r = verifyGroundedAnswer(`Pour 5 tablespoons into the dosing syringe and give the syrup slowly. ${fiel}`, [chunk(src)], "en", "What do I do?");
    expect(r.status).toBe("partial");
    expect(r.text).toContain("Shake the bottle well");
    expect(r.text).not.toContain("tablespoons");
  });
});
