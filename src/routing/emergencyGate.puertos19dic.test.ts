/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Puertos del barrido de puertas y paridad (2026-12-19),
 * tanda D de PC: tres piezas que el móvil traía y PC no,
 * medidas contra el código servido de las dos plataformas
 * en BARRIDO-PUERTAS-PARIDAD-19DIC.md (§3.2, §3.3, §3.5).
 *
 * §3.2 · Los 10 bigramas de narración de caída que le
 * faltaban a FALL_DISTANCE_BIGRAMS: una caída contada a
 * distancia no es una situación viva (salvo signo de
 * inmovilidad, que manda en las dos plataformas).
 * §3.3 · «garganta fechando» en HEALTH_TERMS.pt: la frase
 * declaraba por signo pero no abría la cara de salud; las
 * formas con causa figurada siguen enmascaradas.
 * §3.5 vive en toolRouter (su caso va en su batería).
 */
import { describe, expect, it } from "vitest";
import { isEmergencySituation, isHealthQuestion } from "./emergencyGate.js";

describe("§3.2 · la caída contada a distancia es narración, no situación viva", () => {
  it.each([
    "mi abuelo se cayo el lunes pasado",
    "mi abuela se cayo esta manana",
    "my grandfather fell last month",
    "my grandmother fell last night",
    "my father fell this morning",
    "my mother fell on monday",
    "my grandfather fell last monday",
    "meu avo caiu outro dia",
    "minha avo caiu esta manha",
    "minha avo caiu na segunda passada",
  ])("no declara situación: %s", (t) => {
    expect(isEmergencySituation(t)).toBe(false);
  });

  it("el signo de inmovilidad manda sobre la narración, como en el móvil", () => {
    expect(isEmergencySituation("mi abuelo se cayo el lunes pasado y no se puede mover")).toBe(true);
    expect(isEmergencySituation("my grandfather fell last month and he cannot move")).toBe(true);
  });

  it("la caída en presente sigue declarando", () => {
    expect(isEmergencySituation("mi abuelo se acaba de caer")).toBe(true);
    expect(isEmergencySituation("my grandfather just fell")).toBe(true);
  });
});

describe("§3.3 · «garganta fechando» abre también la cara de salud", () => {
  it("el término abre la cara de salud donde antes no casaba nada", () => {
    expect(isHealthQuestion("minha garganta fechando")).toBe(true);
    expect(isHealthQuestion("garganta fechando e labios roxos")).toBe(true);
  });

  it("la causa figurada sigue enmascarada y no abre la salud", () => {
    expect(isHealthQuestion("minha garganta fechando de ansiedade com a prova")).toBe(false);
    expect(isHealthQuestion("minha garganta fechando de nervos com a prova")).toBe(false);
  });
});
