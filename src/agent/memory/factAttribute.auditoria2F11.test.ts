/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Segunda auditoría de Claude a PC (F-11): tres formas de
 * residencia sin clave, y la causa española que las
 * medía mal. La pela de muletillas probaba «ah» antes que
 * «ahora» y «ahora vivo en Sevilla» quedaba «ora vivo en
 * Sevilla», que ningún marco casa: la pela rompía TODOS
 * los marcos tras «ahora», no solo el de residencia. La
 * cura reordena la familia «ah» (las largas delante), suma
 * las contracciones «no|na» a la forma portuguesa y
 * «relocated to» a la inglesa. El hermano de la puerta de
 * al lado (IMPLICIT_LEAD_RE, sin «ahora» y con el mismo
 * orden) entra en la misma tanda como pieza nombrada.
 */
import { describe, expect, it } from "vitest";
import { factAttribute } from "./factAttribute.js";
import { extractImplicitFact } from "../loop/rememberRouter.js";

describe("F-11 · la residencia tras la muletilla y en sus formas", () => {
  it("«ahora vivo en Sevilla» firma residencia", () => {
    const f = factAttribute("ahora vivo en Sevilla");
    expect(f?.key).toBe("residence");
    expect(f?.value).toBe("sevilla");
  });
  it("«agora moro no Porto» firma residencia (la contracción)", () => {
    const f = factAttribute("agora moro no Porto");
    expect(f?.key).toBe("residence");
    expect(f?.value).toBe("porto");
  });
  it("«moro no Brasil» y «agora moro na Madeira» firman", () => {
    expect(factAttribute("moro no Brasil")?.value).toBe("brasil");
    expect(factAttribute("agora moro na Madeira")?.value).toBe("madeira");
  });
  it("«I relocated to Denver» firma residencia", () => {
    const f = factAttribute("I relocated to Denver");
    expect(f?.key).toBe("residence");
    expect(f?.value).toBe("denver");
  });
  it("controles que no cambian: sin muletilla y con «ah» a secas", () => {
    expect(factAttribute("vivo en Sevilla")?.value).toBe("sevilla");
    expect(factAttribute("agora moro em Lisboa")?.value).toBe("lisboa");
    expect(factAttribute("ah, vivo en Sevilla")?.value).toBe("sevilla");
  });
  it("negativos: la compuesta sigue sin clave y «num» no entra", () => {
    expect(factAttribute("ahora vivo en Sevilla con mi hermano y mi cuñada")).toBeNull();
    expect(factAttribute("moro num apartamento em Lisboa")).toBeNull();
  });
});

describe("F-11 · la familia entera tras «ahora» (la pela compartida)", () => {
  it("«ahora mi perro se llama Rex» llega a su marco de mascota", () => {
    const f = factAttribute("ahora mi perro se llama Rex");
    expect(f?.key).toBe("name:pet:perro");
    expect(f?.value).toBe("rex");
  });
  it("«ahora trabajo en una escuela» llega a su marco", () => {
    const f = factAttribute("ahora trabajo en una escuela");
    expect(f?.key).toBe("work");
    expect(f?.value).toBe("escuela");
  });
  it("«ah, e o meu gato chama-se Toby» pela entera, sin la «e» colgando", () => {
    const f = factAttribute("ah, e o meu gato chama-se Toby");
    expect(f?.key).toBe("name:pet:gato");
    expect(f?.value).toBe("toby");
  });
});

describe("F-11 · el hermano: la ruta implícita tras «ahora»", () => {
  it("«ahora soy vegetariano» se extrae como dato implícito", () => {
    expect(extractImplicitFact("ahora soy vegetariano")).not.toBeNull();
  });
  it("«agora sou vegetariano» y «now I am vegetarian» también", () => {
    expect(extractImplicitFact("agora sou vegetariano")).not.toBeNull();
    expect(extractImplicitFact("now I am vegetarian")).not.toBeNull();
  });
});
