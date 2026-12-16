/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * photoQuestion.precedencia.test.ts — la batería de la precedencia
 * del turno de foto, portada tal cual de la línea móvil (L-9, #115):
 * la función pura decidePhotoRoute es la misma en las dos casas, y
 * sus 19 casos también. En PC la consume runTurn
 * (src/turn/turnPipeline.ts); la batería del pipeline cobra ese
 * cableado aparte.
 */
import { describe, it, expect } from "vitest";
import { decidePhotoRoute, type PhotoRouteHits } from "./photoQuestion.js";

const base: PhotoRouteHits = {
  hasPhoto: false,
  isResend: false,
  inert: false,
  coText: null,
  numberText: null,
  guideAnswer: null,
  smallTalkText: null,
  factsText: null,
};
const conFoto: PhotoRouteHits = { ...base, hasPhoto: true };

describe("L-9 · precedencia de foto · dispara visión (7)", () => {
  it("pregunta llana con foto (es)", () => {
    expect(decidePhotoRoute(conFoto)).toEqual({ route: "vision" });
  });

  it("pregunta llana con foto (en)", () => {
    expect(decidePhotoRoute(conFoto)).toEqual({ route: "vision" });
  });

  it("pregunta llana con foto (pt)", () => {
    expect(decidePhotoRoute(conFoto)).toEqual({ route: "vision" });
  });

  it("con cortesía al final, con foto (es): ninguna fija gana y contesta la visión", () => {
    expect(decidePhotoRoute(conFoto)).toEqual({ route: "vision" });
  });

  it("con cortesía al abrir, con foto (en): ninguna fija gana y contesta la visión", () => {
    expect(decidePhotoRoute(conFoto)).toEqual({ route: "vision" });
  });

  it("sin texto, con la pregunta por defecto y foto (pt): contesta la visión", () => {
    expect(decidePhotoRoute(conFoto)).toEqual({ route: "vision" });
  });

  it("con meta de guía presente y foto: la guía no manda, contesta la visión", () => {
    expect(decidePhotoRoute({ ...conFoto, guideAnswer: "la lección de fotos" })).toEqual({ route: "vision" });
  });
});

describe("L-9 · precedencia de foto · no dispara visión (9)", () => {
  it("la fija de seguridad gana con foto (es)", () => {
    expect(decidePhotoRoute({ ...conFoto, coText: "texto fijo de CO" })).toEqual({ route: "fixed", text: "texto fijo de CO" });
  });

  it("la fija de seguridad gana con foto (en)", () => {
    expect(decidePhotoRoute({ ...conFoto, coText: "fixed CO text" })).toEqual({ route: "fixed", text: "fixed CO text" });
  });

  it("la fija de seguridad gana con foto (pt)", () => {
    expect(decidePhotoRoute({ ...conFoto, coText: "texto fixo de CO" })).toEqual({ route: "fixed", text: "texto fixo de CO" });
  });

  it("la del número de emergencias gana con foto (es)", () => {
    expect(decidePhotoRoute({ ...conFoto, numberText: "En España, el número…" })).toEqual({ route: "fixed", text: "En España, el número…" });
  });

  it("el smalltalk con foto no contesta él: contesta la visión, sin su texto", () => {
    expect(decidePhotoRoute({ ...conFoto, smallTalkText: "¡Hola!" })).toEqual({ route: "vision" });
  });

  it("los hechos de pack con foto no contestan ellos: contesta la visión, sin su texto", () => {
    expect(decidePhotoRoute({ ...conFoto, factsText: "hechos del pack" })).toEqual({ route: "vision" });
  });

  it("el reenvío con foto pendiente nunca es ruta de foto", () => {
    expect(decidePhotoRoute({ ...conFoto, isResend: true })).toEqual({ route: "normal", text: null });
  });

  it("el contenido pegado o compartido (inerte) con foto no es ruta de foto", () => {
    expect(decidePhotoRoute({ ...conFoto, inert: true })).toEqual({ route: "normal", text: null });
  });

  it("sin foto no hay ruta de foto aunque la pregunta la nombre", () => {
    expect(decidePhotoRoute(base)).toEqual({ route: "normal", text: null });
  });
});

describe("L-9 · precedencia de foto · la cadena ordinaria no cambia", () => {
  it("sin foto, la guía manda sobre el resto de la cadena", () => {
    expect(
      decidePhotoRoute({ ...base, guideAnswer: "guía", smallTalkText: "hola", factsText: "hechos", numberText: "número" }),
    ).toEqual({ route: "normal", text: "guía" });
  });

  it("sin foto ni guía: smalltalk, hechos y número, en ese orden", () => {
    expect(decidePhotoRoute({ ...base, smallTalkText: "hola", factsText: "hechos", numberText: "número" })).toEqual({ route: "normal", text: "hola" });
    expect(decidePhotoRoute({ ...base, factsText: "hechos", numberText: "número" })).toEqual({ route: "normal", text: "hechos" });
    expect(decidePhotoRoute({ ...base, numberText: "número" })).toEqual({ route: "normal", text: "número" });
  });

  it("la fija de seguridad manda también sin foto", () => {
    expect(decidePhotoRoute({ ...base, coText: "texto fijo", guideAnswer: "guía" })).toEqual({ route: "fixed", text: "texto fijo" });
  });
});
