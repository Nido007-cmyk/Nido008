/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Porte de las formas de memoria del lote 0.1.132 del
 * móvil (A-1, A-2, A-9 y la pierna PT de la mascota) a PC
 * (auditoría de Claude a PC, hallazgo F-08; verificación
 * de la casa en VERIFICACION-CLAUDE-PC-27620e2): ocho
 * formas naturales daban null en PC y su clave en el
 * móvil — el nombre del cónyuge en las tres lenguas, la
 * mascota portuguesa con artículo y énclise, la mudanza
 * como corrección de residencia y el favorito en grafía
 * británica. La sonda es la de la verificación, corrida
 * idéntica en los dos árboles.
 */
import { describe, expect, it } from "vitest";
import { factAttribute } from "./factAttribute.js";

describe("porte 0.1.132 · el nombre del cónyuge firma (F-08, A-1)", () => {
  it("en inglés, con el posesivo pegado", () => {
    const a = factAttribute("my wife's name is Sarah");
    expect(a?.key).toBe("name:rel:esposa");
    expect(a?.value).toBe("sarah");
    expect(a?.singleValued).toBe(true);
  });
  it("en español, con la construcción «el nombre de…»", () => {
    const a = factAttribute("el nombre de mi esposa es Carmen");
    expect(a?.key).toBe("name:rel:esposa");
    expect(a?.value).toBe("carmen");
  });
  it("en portugués, con la construcción «o nome da minha…»", () => {
    const a = factAttribute("o nome da minha esposa é Maria");
    expect(a?.key).toBe("name:rel:esposa");
    expect(a?.value).toBe("maria");
  });
  it("la corrección dirime: dos nombres, una sola clave", () => {
    const a = factAttribute("mi esposa se llama Ana");
    const b = factAttribute("mi esposa se llama María");
    expect(a?.key).toBe("name:rel:esposa");
    expect(b?.key).toBe(a?.key);
  });
});

describe("porte 0.1.132 · la mascota portuguesa entera (F-08)", () => {
  it("«o meu cão chama-se Toby» firma name:pet:perro", () => {
    const a = factAttribute("o meu cão chama-se Toby");
    expect(a?.key).toBe("name:pet:perro");
    expect(a?.value).toBe("toby");
  });
  it("el posesivo inglés pegado de la mascota también firma", () => {
    const a = factAttribute("my dog's name is Rex");
    expect(a?.key).toBe("name:pet:perro");
    expect(a?.value).toBe("rex");
  });
});

describe("porte 0.1.132 · la mudanza corrige la residencia (F-08, A-2)", () => {
  it("en las tres lenguas, con la clave de siempre", () => {
    expect(factAttribute("me mudé a Valencia")?.key).toBe("residence");
    expect(factAttribute("me mudé a Valencia")?.value).toBe("valencia");
    expect(factAttribute("I moved to Boston")?.key).toBe("residence");
    expect(factAttribute("I moved to Boston")?.value).toBe("boston");
    expect(factAttribute("mudei-me para Lisboa")?.key).toBe("residence");
    expect(factAttribute("mudei-me para Lisboa")?.value).toBe("lisboa");
  });
});

describe("porte 0.1.132 · el favorito en grafía británica (F-08, A-9)", () => {
  it("«my favourite colour is blue» firma favorite:color", () => {
    const a = factAttribute("my favourite colour is blue");
    expect(a?.key).toBe("favorite:color");
  });
  it("las dos grafías firman la misma clave", () => {
    expect(factAttribute("my favorite color is blue")?.key).toBe(
      factAttribute("my favourite colour is blue")?.key,
    );
  });
});

describe("cobertura AC · los marcos hermanos de F-08 sin caso", () => {
  it("el marido firma name:rel:esposo en las tres lenguas y sus marcos", () => {
    expect(factAttribute("mi marido se llama Jorge")?.key).toBe("name:rel:esposo");
    expect(factAttribute("mi marido se llama Jorge")?.value).toBe("jorge");
    expect(factAttribute("my husband is called George")?.key).toBe("name:rel:esposo");
    expect(factAttribute("my husband is called George")?.value).toBe("george");
    expect(factAttribute("o nome do meu marido é Jorge")?.key).toBe("name:rel:esposo");
    expect(factAttribute("o nome do meu marido é Jorge")?.value).toBe("jorge");
  });
  it("la gata firma name:pet:gato en portugués e inglés", () => {
    expect(factAttribute("a minha gata chama-se Luna")?.key).toBe("name:pet:gato");
    expect(factAttribute("a minha gata chama-se Luna")?.value).toBe("luna");
    expect(factAttribute("my cat's name is Luna")?.key).toBe("name:pet:gato");
    expect(factAttribute("my cat's name is Luna")?.value).toBe("luna");
  });
  it("las variantes de la mudanza firman residence", () => {
    expect(factAttribute("me he mudado a Valencia")?.key).toBe("residence");
    expect(factAttribute("me he mudado a Valencia")?.value).toBe("valencia");
    expect(factAttribute("mudei para Lisboa")?.key).toBe("residence");
    expect(factAttribute("mudei para Lisboa")?.value).toBe("lisboa");
  });
  it("la mudanza con compañía firma con la cola entera, igual que en el móvil (paridad medida)", () => {
    // El papel AC esperaba un nulo por una guarda compuesta
    // que no existe en ningún árbol: medida contra el móvil
    // 0.1.133, la misma frase firma residence con el mismo
    // valor entero en los dos. Se afirma la paridad, no el
    // nulo imaginado.
    expect(factAttribute("me mudé a Valencia con mi familia")?.key).toBe("residence");
    expect(factAttribute("me mudé a Valencia con mi familia")?.value).toBe("valencia con mi familia");
  });
  it("el plato favorito portugués firma favorite:prato", () => {
    expect(factAttribute("o meu prato favorito é paella")?.key).toBe("favorite:prato");
    expect(factAttribute("o meu prato favorito é paella")?.value).toBe("paella");
  });
  it("el esposo firma name:rel:esposo en los marcos hermanos que faltaban (tanda 16 §1)", () => {
    // Cobertura AC: la cara «esposo/marido» de los marcos
    // de nombre — «se llama» en es, «is named» y el
    // posesivo pegado en en, «se chama» y «chama-se» en pt.
    expect(factAttribute("mi esposo se llama Jorge")?.key).toBe("name:rel:esposo");
    expect(factAttribute("mi esposo se llama Jorge")?.value).toBe("jorge");
    expect(factAttribute("my husband is named George")?.key).toBe("name:rel:esposo");
    expect(factAttribute("my husband is named George")?.value).toBe("george");
    expect(factAttribute("my husband's name is George")?.key).toBe("name:rel:esposo");
    expect(factAttribute("my husband's name is George")?.value).toBe("george");
    expect(factAttribute("o meu marido se chama Jorge")?.key).toBe("name:rel:esposo");
    expect(factAttribute("o meu marido se chama Jorge")?.value).toBe("jorge");
    expect(factAttribute("o meu marido chama-se Jorge")?.key).toBe("name:rel:esposo");
    expect(factAttribute("o meu marido chama-se Jorge")?.value).toBe("jorge");
  });
  it("el gato portugués con «se chama» firma la clave de la mascota (tanda 16 §1)", () => {
    expect(factAttribute("o meu gato se chama Rex")?.key).toBe("name:pet:gato");
    expect(factAttribute("o meu gato se chama Rex")?.value).toBe("rex");
  });
  it("la comida favorita en grafía británica firma favorite:food (tanda 16 §1)", () => {
    // La clave se lee del atribuidor: la pierna de
    // favoritos firma `favorite:` + el sustantivo plegado,
    // sin canonización para «food».
    expect(factAttribute("my favourite food is pizza")?.key).toBe("favorite:food");
    expect(factAttribute("my favourite food is pizza")?.value).toBe("pizza");
  });
});
